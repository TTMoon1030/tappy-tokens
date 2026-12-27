# 首頁大畫面的共用底：鏡位、打光、弧形桌、拍片流程。每個環境一個檔案（office.py、saucer.py、kitchen.py），繼承 Place。
# 一律透過 blend.sh 排隊執行，才不會同時開太多個 Blender：
#   bash blend.sh saucer.py <輸出資料夾> look            先看每個動作各一張完整的畫面
#   bash blend.sh saucer.py <輸出資料夾> set             拍沒有人的背景
#   bash blend.sh saucer.py <輸出資料夾> busy wait calm nap cheer   拍踢踢；「busy@8,10」只重拍那幾格
#
# 風格（每個環境都一樣）：簡單、乾淨。圓滑的大形狀、柔和的淺色、大片留白、東西少而大；只有少數零件是珊瑚色，主角才跳得出來。
# 背景完全不動：會動的背景看了頭暈，也最耗效能。
import json
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import model as m
import numpy as np
from mathutils import Vector

import render as r


def solid(alpha, shape):
    """縮成影子那張的大小：他和道具蓋住的地方是 1，那裡算出來的不是影子。"""
    rows, cols = (np.arange(n) * alpha.shape[i] // n for i, n in enumerate(shape))
    step = [max(1, alpha.shape[i] // n) for i, n in enumerate(shape)]
    return np.max([alpha[np.minimum(rows + a, alpha.shape[0] - 1)][:, np.minimum(cols + b, alpha.shape[1] - 1)] for a in range(step[0]) for b in range(step[1])], axis=0) > 0.02


def soften(shade, covered, reach=2, times=2):
    """影子抹勻，去掉算圖的雜訊；被蓋住的地方不算進去，才不會從他的邊緣滲出黑邊。"""
    weight = np.where(covered, 0.0, 1.0)
    total = shade * weight
    for _ in range(times):
        for axis in (0, 1):
            total = np.mean([np.roll(total, k, axis) for k in range(-reach, reach + 1)], axis=0)
            weight = np.mean([np.roll(weight, k, axis) for k in range(-reach, reach + 1)], axis=0)
    return np.where(weight > 0.01, total / np.maximum(weight, 0.01), 0)


def enlarge(small, high, wide):
    """平滑地放大，不會有一格一格的邊。"""
    rows, cols = (np.clip((np.arange(n) + 0.5) * m / n - 0.5, 0, m - 1) for n, m in ((high, small.shape[0]), (wide, small.shape[1])))
    a, b = rows.astype(int), cols.astype(int)
    c, d = np.minimum(a + 1, small.shape[0] - 1), np.minimum(b + 1, small.shape[1] - 1)
    u, v = (rows - a)[:, None], (cols - b)[None, :]
    return (small[a][:, b] * (1 - v) + small[a][:, d] * v) * (1 - u) + (small[c][:, b] * (1 - v) + small[c][:, d] * v) * u


class Place(m.Desk):
    """一個環境。子類別要有：
    NAME       檔名的開頭
    YAW        操作一輪時，每一格身體朝哪裡（度，負的是畫面左邊）
    build()    建背景和桌子；會跟著主角動的道具放進 self.props（拍背景時不入鏡）
    busy(f)、wait(t)、calm(t)、nap(t)、cheer(t)   每種狀態怎麼擺；busy 給第幾格，其他給 0～1
    places()   會變的東西要畫在畫面上的哪裡
    """

    WIDE, HIGH, SPAN = 600, 250, 7.3
    # 踢踢（和他手上的東西）活動的範圍，畫面上的點；hooks/stage.ts 的 CELL 要一致。
    CELL = (160, 0, 440, 214)
    NAME, YAW = "place", [0]
    # 手放在桌面按鍵上的位置，和手肘怎麼彎。
    KEYS = ((-0.24, -1.08, m.Desk.TOUCH), (0.24, -1.08, m.Desk.TOUCH))
    BENT = ((-0.2, 0.1, 0.02), (0.2, 0.1, 0.02))

    def __init__(self, scale=2, samples=110):
        m.fresh()
        r.setup(self.WIDE * scale, self.HIGH * scale, samples)
        m.studio()
        self.root, self.props = m.pivot(name=self.NAME), []
        self.slide, self.empty = 0.0, None
        self.build()
        moving = {one for prop in self.props for one in (prop, *prop.children_recursive)}
        self.rest = [one for one in bpy.data.objects if one.type in ("MESH", "CURVE", "FONT") and one not in moving]
        tilt, aim = math.radians(27), Vector((0, 0, 1.46))
        self.camera = r.camera(aim + Vector((0, -14 * math.cos(tilt), 14 * math.sin(tilt))), aim)
        self.camera.data.type, self.camera.data.ortho_scale = "ORTHO", self.SPAN
        self.bot = m.Pal()

    # ---------- 共用的家具 ----------

    def counter(self, top, body, low=0.0):
        """弧形的桌子：桌面一圈、前面一片擋板。"""
        self.arc(self.INNER, self.OUTER, 122, self.TOP - 0.09, self.TOP, top, "桌面")
        self.arc(self.OUTER - 0.12, self.OUTER - 0.07, 112, low, self.TOP - 0.08, body, "前擋板")

    # ---------- 拍 ----------

    def flat(self, spot):
        """世界裡的一點在畫面上的哪裡。"""
        from bpy_extras.object_utils import world_to_camera_view as project

        v = project(bpy.context.scene, self.camera, Vector(spot))
        return [v.x * self.WIDE, (1 - v.y) * self.HIGH]

    def places(self):
        """會變的東西（螢幕、燈帶、火焰、蒸氣）由 hooks/ 即時畫在背景上，這裡說要畫在哪：{名字: [畫面上的點, …]}。"""
        return {}

    def mine(self):
        return [one for root in (self.bot.root, *self.props) for one in (root, *root.children_recursive)]

    def ghost(self, is_ghost):
        """拍背景時主角和道具不入鏡、也沒有影子，但他的珊瑚色光照樣映在桌面上。"""
        for one in self.mine():
            one.visible_camera = one.visible_shadow = not is_ghost

    def background(self, path):
        self.play("calm", 0)
        self.ghost(True)
        r.shoot(path)
        self.ghost(False)

    def crop(self):
        s, (a, b, c, d) = bpy.context.scene, self.CELL
        s.render.use_border = s.render.use_crop_to_border = True
        s.render.border_min_x, s.render.border_max_x = a / self.WIDE, c / self.WIDE
        s.render.border_min_y, s.render.border_max_y = 1 - d / self.HIGH, 1 - b / self.HIGH

    def take(self, path):
        """去背拍他；影子用「有他」和「沒他」兩張相減得出來，影子很柔，用一半的解析度就夠。"""
        scene = bpy.context.scene
        fine = scene.render.resolution_percentage, scene.cycles.samples

        def shot(name, is_ghost, is_cut, is_soft):
            self.ghost(is_ghost)
            for one in self.rest:
                one.is_holdout = is_cut
            scene.render.resolution_percentage, scene.cycles.samples = (50, 64) if is_soft else fine
            r.shoot(f"{path}.{name}.png")
            held = r.pixels(f"{path}.{name}.png")
            os.remove(f"{path}.{name}.png")
            return held

        if self.empty is None:
            self.empty = shot("empty", True, False, True)
        full, cut = shot("full", False, False, True), shot("cut", False, True, False)
        scene.render.resolution_percentage, scene.cycles.samples = fine
        # 透明的地方先墊白底再比亮度；深色的東西上看不出影子，也最容易有雜訊，所以墊高一點。
        bright = lambda held: held[..., :3].mean(2) * held[..., 3] + 1 - held[..., 3] + 0.03
        shade = np.clip((1 - bright(full) / bright(self.empty) - 0.035) * 1.1, 0, 0.6)
        # 黑色的東西（爐頭、鍋子）上看不出影子，只會看到雜訊。
        shade *= np.clip((bright(self.empty) - 0.09) * 8, 0, 1)
        high, wide = cut.shape[:2]
        shade = enlarge(soften(shade, solid(cut[..., 3], shade.shape)), high, wide)
        # 左右兩邊和底下慢慢淡掉，才不會看到切線（陣列的第一列在最下面）。
        across, up = np.linspace(0, 1, wide), np.linspace(0, 1, high)
        shade = shade * np.clip(np.minimum(across, 1 - across) * 9, 0, 1) * np.clip(up * 12, 0, 1)[:, None]
        alpha, out = cut[..., 3], np.empty_like(cut)
        out[..., 3] = alpha + shade * (1 - alpha)
        out[..., :3] = cut[..., :3] * (alpha / np.maximum(1e-4, out[..., 3]))[..., None]
        r.keep(path, out)

    # ---------- 動 ----------

    @classmethod
    def swing(cls, f):
        """這一格轉得多快，一格幾度。"""
        lap = len(cls.YAW)
        return (cls.YAW[(f + 1) % lap] - cls.YAW[(f - 1) % lap]) / 2

    @classmethod
    def is_steady(cls, f):
        """身體和頭都不動、只有手和道具在動的格子。"""
        lap = len(cls.YAW)
        return abs(cls.swing(f)) < 3 and cls.YAW[f] == cls.YAW[(f + 1) % lap]

    @classmethod
    def stands(cls):
        """身體連續不動的幾段，每一段是哪幾格；打包時那幾段的身體只存一張。"""
        runs, run = [], []
        for f in range(len(cls.YAW)):
            if cls.is_steady(f):
                run.append(f)
            elif run:
                runs, run = runs + [run], []
        return [one for one in runs + [run] if len(one) >= 4]

    def turn(self, f, hands, **more):
        """操作的時候，身體朝 YAW 的方向：頭先到、手慢半拍；轉得快時手收高、靠近身體，才不會掃到桌上的東西。
        hands 是兩隻手在身體座標裡的位置（面向哪裡，-y 就是那個方向）。"""
        lap = len(self.YAW)
        yaw, speed = self.YAW[f % lap], 0 if self.is_steady(f % lap) else self.swing(f % lap)
        tuck, lag = m.ease(r.clamp((abs(speed) - 5) / 16)), math.radians(max(-14, min(14, -speed * 0.3)))
        held = []
        for k, spot in zip((-1, 1), hands):
            x, y = k * 0.42, -0.86
            held.append(r.mix(spot, (x * math.cos(lag) - y * math.sin(lag), x * math.sin(lag) + y * math.cos(lag), self.TOUCH + 0.36), tuck))
        ahead = math.radians(max(-26, min(26, self.YAW[(f + 1) % lap] - yaw)))
        self.bot.root.rotation_euler = (0, 0, math.radians(yaw + self.slide * speed))
        pose = dict(
            head=(-0.06, 0.0012 * speed, ahead - math.radians(yaw) * 0.16), lean=(-0.0016 * speed, -0.13), look=(0, -0.03),
            lid=0.88 - 0.74 * r.clamp((abs(speed) - 16) / 16), hands=held, elbows=((-0.2, 0.08, 0.04), (0.2, 0.08, 0.04)), tall=0.989 - 0.012 * tuck,
        )
        self.bot.pose(**{**pose, **more})
        return tuck

    @staticmethod
    def around(yaw, spot):
        """身體座標換成世界座標：身體朝 yaw 度時，手在哪裡、道具就擺哪裡。"""
        a, (x, y, z) = math.radians(yaw), spot
        return Vector((x * math.cos(a) - y * math.sin(a), x * math.sin(a) + y * math.cos(a), z))

    def play(self, kind, t):
        self.bot.root.rotation_euler = (0, 0, 0)
        if kind == "busy":
            self.busy(round(t * len(self.YAW)) % len(self.YAW))
        else:
            getattr(self, kind)(t)
        bpy.context.view_layer.update()

    def wait(self, t):
        self.bot.pose(head=(-0.16, 0.07 * r.wave(t), 0.05), lean=(0, -0.08), eyes="big", hands=(self.KEYS[0], (1.42 + 0.14 * r.wave(t, 2), -0.5, 1.98)), elbows=(self.BENT[0], (0.36, 0, -0.3)))

    def calm(self, t):
        tilt = math.sin(t * math.pi)
        self.bot.pose(head=(-0.13, tilt * 0.05, tilt * 0.1), lean=(0, -0.08), look=(tilt * 0.03, 0), lid=r.shut(t) if t else 1, hands=self.KEYS, elbows=self.BENT)

    def nap(self, _):
        self.bot.pose(head=(0.2, 0.2, 0), lean=(0.08, -0.4), eyes="shut", tall=0.9, hands=self.KEYS, elbows=self.BENT)

    def cheer(self, t):
        up = math.sin(t * math.pi)
        self.bot.pose(head=(-0.16, r.wave(t) * 0.05, 0), eyes="happy", tall=0.94 + 0.03 * up, hands=[(k * 1.36, -0.45, 1.6 + 0.34 * up) for k in (-1, 1)], elbows=((-0.3, 0, -0.25), (0.3, 0, -0.25)))

    # ---------- 執行 ----------

    @classmethod
    def clips(cls):
        return {"busy": r.EVEN(len(cls.YAW)), "wait": r.EVEN(16), "calm": r.BLINK, "nap": [0], "cheer": r.EVEN(16)}

    def film(self, out, job):
        kind, _, some = job.partition("@")
        only = {int(i) for i in some.split(",")} if some else None
        for i, t in enumerate(self.clips()[kind]):
            path = f"{out}/{self.NAME}-{kind}-{i:02}.png"
            if only and i not in only:
                continue
            if kind == "busy" and abs(self.swing(i)) > r.BLUR and not self.is_steady(i):
                def play(slide):
                    self.slide = slide
                    self.play(kind, t)

                r.smear(path, play, self.take)
            else:
                self.slide = 0.0
                self.play(kind, t)
                self.take(path)
            print("SAVED", path, flush=True)

    def look(self, out, frames=()):
        """每個動作各一張完整的畫面；frames 是 busy 要看哪幾格。"""
        lap = len(self.YAW)
        jobs = [("busy", f / lap) for f in frames or range(0, lap, max(1, lap // 8))] + [("wait", 0.1), ("calm", 0), ("nap", 0), ("cheer", 0.5)]
        for kind, t in jobs:
            self.play(kind, t)
            path = f"{out}/{self.NAME}-look-{kind}{round(t * lap) if kind == 'busy' else ''}.png"
            r.shoot(path)
            print("SAVED", path, flush=True)

    @classmethod
    def main(cls):
        args = sys.argv[sys.argv.index("--") + 1 :]
        out, jobs = os.path.abspath(args[0]), args[1:]
        os.makedirs(out, exist_ok=True)
        what = jobs[0].partition("@")[0]
        wrong = [job for job in jobs if job.partition("@")[0] not in cls.clips()]
        if wrong and (len(jobs) > 1 or what not in ("look", "set", "save")):
            sys.exit(f"看不懂 {wrong}；look、set、save 要單獨執行，其他的是 {', '.join(cls.clips())}")
        if what == "look":
            # look@3,9 只看 busy 的那幾格（後面照樣附上其他狀態）。
            cls(2, 48).look(out, [int(i) for i in jobs[0].partition("@")[2].split(",") if i])
        elif what == "set":
            one = cls(3, 384)
            one.background(f"{out}/{cls.NAME}.png")
            with open(f"{out}/{cls.NAME}.json", "w") as file:
                json.dump({**one.places(), "yaw": cls.YAW, "steady": cls.stands()}, file)
            print("SAVED", f"{out}/{cls.NAME}.png")
        elif what == "save":
            one = cls(3, 128)
            one.play("busy", 0.4)
            bpy.ops.wm.save_as_mainfile(filepath=f"{out}/{cls.NAME}.blend", compress=True)
        else:
            one = cls()
            one.crop()
            for job in jobs:
                one.film(out, job)
