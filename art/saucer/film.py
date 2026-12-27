# 首頁的大場景：踢踢在飛碟裡操控面板。背景（駕駛艙）和踢踢分開拍，疊起來就是完整的畫面。用法：
#   blender -b -P film.py -- <輸出資料夾> look                       先看每個動作各一張完整的畫面
#   blender -b -P film.py -- <輸出資料夾> set                        拍沒有人的駕駛艙（窗外和螢幕是透明的）
#   blender -b -P film.py -- <輸出資料夾> busy wait calm nap cheer   拍踢踢；「busy@8,10」只重拍那幾格
#   blender -b -P film.py -- <輸出資料夾> save                       存成 tappy-tokens.blend
import json
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import numpy as np

import kit
from kit import m
from mathutils import Vector
import light
import render as r
import console
import front
import hull
import side

# ---------- 操控飛碟的一輪 ----------

# 每一格身體朝哪裡（度），一格 0.04 秒：正面按鍵和點火、轉到左邊推油門、甩到右邊調導航、回正。
# 轉身前先往反方向蓄力，轉到了多轉一點再回正，看得出重量。hooks/scenery.ts 的 TURNS 和 pack.cjs 的 HOLDS 要跟著改。
YAW = [0] * 12 + [6, -10, -40, -65, -74, -70] + [-68] * 10 + [-73, -57, -17, 30, 62, 75, 70] + [68] * 8 + [72, 52, 20, -4, 0]
LAP = len(YAW)
FRONT, LEFT, RIGHT = range(0, 12), range(18, 28), range(35, 43)
# 油門：推到底、停一下、再拉回來。
PUSH = {19: 0.08, 20: 0.2, 21: 0.31, 22: 0.35, 23: 0.35, 24: 0.33, 25: 0.24, 26: 0.1}
# 右手離開按鍵去按點火鈕：離多遠（1 是到按鈕上方）、抬多高。
IGNITE = {3: (0.4, 0.26), 4: (0.9, 0.24), 5: (1.0, 0.05), 6: (1.0, 0.0), 7: (1.0, 0.03), 8: (0.92, 0.2), 9: (0.42, 0.24)}
BEAT = 6


def swing(f):
    """這一格轉得多快，一格幾度。"""
    return (YAW[(f + 1) % LAP] - YAW[(f - 1) % LAP]) / 2


def is_steady(f):
    return f in FRONT or f in LEFT or f in RIGHT


def tapping(f, side_):
    """按按鍵的手：按下去、抬起來移到下一顆、再按下去。兩隻手差半拍。"""
    count, step = divmod((f + side_ * BEAT // 2) % LAP, BEAT)
    up = r.clamp((step / BEAT - 0.14) / 0.86)
    spots = [((-1, 1)[side_] * 0.24 + 0.09 * math.sin(n * 2.4 + side_), -1.08 + 0.04 * math.cos(n * 3.1)) for n in (count, (count + 1) % (LAP // BEAT))]
    x, y = r.mix(*spots, m.ease(up))
    return x, y, m.Desk.TOUCH + 0.22 * math.sin(math.pi * up)


def gripping(side_, tilt, yaw):
    """搭在油門橫桿上的手：橫桿怎麼擺，手就在哪裡；身體已經開始轉的時候，手還留在橫桿上。"""
    far = side.PIVOT_FAR + side.ARM * math.sin(tilt) - 0.03
    high = side.PIVOT_HIGH + side.ARM * math.cos(tilt) + 0.1
    x, y, turn = (-1, 1)[side_] * side.GRASP, -far, math.radians(-kit.SIDE - yaw)
    return x * math.cos(turn) - y * math.sin(turn), x * math.sin(turn) + y * math.cos(turn), high


def fly(bot, lever, f, slide=0.0):
    """面向哪裡就操作哪裡：身體整個轉過去，頭先到、手慢半拍。"""
    f %= LAP
    yaw, speed, tilt = YAW[f], 0 if is_steady(f) else swing(f), PUSH.get(f, 0.0)
    lever.rotation_euler.x = tilt
    # 轉得越快，手收得越高、越靠近身體，才不會掃到面板上的東西。
    tuck = m.ease(r.clamp((abs(speed) - 5) / 16))
    lag = math.radians(max(-14, min(14, -speed * 0.3)))
    is_left = 16 <= f <= 28
    hands = []
    for s, k in enumerate((-1, 1)):
        spot = gripping(s, tilt, yaw) if is_left else tapping(f, s)
        if s == 1 and f in IGNITE:
            reach, lift = IGNITE[f]
            spot = r.mix(spot, (*kit.spot(kit.IGNITE, 1.17)[:2], kit.TOUCH + 0.02 + lift), reach)
        x, y = k * 0.42, -0.86
        # 快到油門時手先抬高，再從上面搭下去，才不會從旁邊掃過橫桿。
        over = 0.14 if f in (16, 29) else 0.0
        hands.append(r.mix(spot, (x * math.cos(lag) - y * math.sin(lag), x * math.sin(lag) + y * math.cos(lag), kit.TOUCH + 0.36), tuck))
        hands[-1] = (*hands[-1][:2], hands[-1][2] + over)
    ahead = math.radians(max(-26, min(26, YAW[(f + 1) % LAP] - yaw)))
    glance = -math.radians(yaw) * 0.16
    bot.root.rotation_euler = (0, 0, math.radians(yaw + slide * speed))
    bot.pose(
        head=(-0.06, 0.0012 * speed, ahead + glance), lean=(-0.0016 * speed, -0.13), look=(0, -0.03),
        lid=0.88 - 0.74 * r.clamp((abs(speed) - 16) / 16), hands=hands, elbows=((-0.2, 0.08, 0.04), (0.2, 0.08, 0.04)), tall=0.989 - 0.012 * tuck,
    )


# ---------- 場景 ----------


def bloom(path):
    """燈旁邊的光暈：很亮的地方抹開再加回去，看起來才是在發光。只加在不透明的地方，不會灑到窗外和螢幕上。"""
    held = r.pixels(path)
    rgb, alpha = held[..., :3], held[..., 3:]
    hot = rgb * np.clip((rgb.max(2, keepdims=True) - 0.86) / 0.14, 0, 1) * (alpha > 0.99)

    def soft(image, wide):
        for _ in range(3):
            for axis in (0, 1):
                edge = [(0, 0)] * 3
                edge[axis] = (wide + 1, wide)
                run = np.cumsum(np.pad(image, edge, mode="edge"), axis=axis)
                low, high = [slice(None)] * 3, [slice(None)] * 3
                high[axis], low[axis] = slice(2 * wide + 1, None), slice(0, -(2 * wide + 1))
                image = (run[tuple(high)] - run[tuple(low)]) / (2 * wide + 1)
        return image

    glow = soft(hot, 4) * 0.35 + soft(hot, 15) * 0.22
    # 像疊兩張幻燈片那樣加，亮的地方才不會爆掉。
    held[..., :3] = 1 - (1 - np.clip(rgb, 0, 1)) * (1 - np.clip(glow, 0, 1))
    r.keep(path, held)


class Cockpit:
    WIDE, HIGH = 600, 250
    # 踢踢活動的範圍（畫面上的點）；hooks/scenery.ts 的 CELL 要一致。
    CELL = (160, 0, 440, 214)

    def __init__(self, scale=2, samples=110):
        kit.fresh()
        r.setup(self.WIDE * scale, self.HIGH * scale, samples)
        light.build()
        self.root = m.pivot(name="飛碟")
        for part in (hull, console, front, side):
            part.build(self.root)
        self.rest = self.root.children_recursive[:]
        self.lever = side.throttle(self.root)
        self.bot, self.camera, self.slide, self.empty = m.Pal(), light.camera(), 0.0, None

    def ghost(self, is_ghost):
        """拍背景時主角不入鏡、也沒有影子，但他的珊瑚色光照樣映在面板上。"""
        for one in (self.lever, *self.lever.children_recursive, *self.bot.root.children_recursive):
            one.visible_camera = one.visible_shadow = not is_ghost

    def background(self, path):
        self.play("calm", 0)
        self.ghost(True)
        r.shoot(path)
        self.ghost(False)
        bloom(path)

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
        bright = lambda held: held[..., :3].mean(2) + 0.04
        shade = np.clip((1 - bright(full) / bright(self.empty) - 0.05) * 1.15, 0, 0.65) * (self.empty[..., 3] > 0.98)
        high, wide = cut.shape[:2]
        rows, cols = np.arange(high) * shade.shape[0] // high, np.arange(wide) * shade.shape[1] // wide
        shade = shade[rows][:, cols]
        # 左右兩邊慢慢淡掉，才不會看到切線。
        across = np.linspace(0, 1, wide)
        shade = shade * np.clip(np.minimum(across, 1 - across) * 9, 0, 1)
        alpha, out = cut[..., 3], np.empty_like(cut)
        out[..., 3] = alpha + shade * (1 - alpha)
        out[..., :3] = cut[..., :3] * (alpha / np.maximum(1e-4, out[..., 3]))[..., None]
        r.keep(path, out)

    def flat(self, spot):
        """世界裡的一點在畫面上的哪裡。"""
        from bpy_extras.object_utils import world_to_camera_view as project

        v = project(bpy.context.scene, self.camera, spot)
        return [v.x * self.WIDE, (1 - v.y) * self.HIGH]

    def places(self):
        """螢幕的四個角，和每次按下去的位置，給畫面上的動態內容用。"""
        presses = {"front": [(k * 0.24, -1.08, 1.0) for k in (-1, 1)], "ignite": [(*kit.spot(kit.IGNITE, 1.17)[:2], 1.0)]}
        turn = math.radians(kit.SIDE)
        presses["right"] = [(k * 0.24 * math.cos(turn) + 1.08 * math.sin(turn), k * 0.24 * math.sin(turn) - 1.08 * math.cos(turn), 1.0) for k in (-1, 1)]
        return {"screens": {name: [self.flat(p) for p in spots] for name, spots in kit.SCREENS.items()}, "presses": {name: [self.flat(Vector(p)) for p in spots] for name, spots in presses.items()}}

    def play(self, kind, t):
        self.bot.root.rotation_euler, self.lever.rotation_euler.x = (0, 0, 0), 0.0
        getattr(self, kind)(t)

    KEYS = ((-0.24, -1.08, m.Desk.TOUCH), (0.24, -1.08, m.Desk.TOUCH))
    BENT = ((-0.2, 0.1, 0.02), (0.2, 0.1, 0.02))

    def busy(self, t):
        fly(self.bot, self.lever, round(t * LAP), self.slide)

    def wait(self, t):
        # 手揮在頭旁邊，不要擋住後面的螢幕。
        self.bot.pose(head=(-0.16, 0.07 * r.wave(t), 0.05), lean=(0, -0.08), eyes="big", hands=(self.KEYS[0], (1.2 + 0.13 * r.wave(t, 2), -0.55, 2.2)), elbows=(self.BENT[0], (0.36, 0, -0.3)))

    def calm(self, t):
        tilt = math.sin(t * math.pi)
        self.bot.pose(head=(-0.13, tilt * 0.05, tilt * 0.1), lean=(0, -0.08), look=(tilt * 0.03, 0), lid=r.shut(t) if t else 1, hands=self.KEYS, elbows=self.BENT)

    def nap(self, _):
        self.bot.pose(head=(0.2, 0.2, 0), lean=(0.08, -0.4), eyes="shut", tall=0.9, hands=[(x, y, z + 0.02) for x, y, z in self.KEYS], elbows=self.BENT)

    def cheer(self, t):
        up = math.sin(t * math.pi)
        self.bot.pose(head=(-0.16, r.wave(t) * 0.05, 0), eyes="happy", tall=0.94 + 0.03 * up, hands=[(k * 1.17, -0.5, 1.98 + 0.34 * up) for k in (-1, 1)], elbows=((-0.3, 0, -0.25), (0.3, 0, -0.25)))


# ---------- 拍片 ----------

CLIPS = {"busy": r.EVEN(LAP), "wait": r.EVEN(16), "calm": r.BLINK, "nap": [0], "cheer": r.EVEN(16)}
PEEK = (("busy", 2 / LAP), ("busy", 6 / LAP), ("busy", 14 / LAP), ("busy", 18 / LAP), ("busy", 23 / LAP), ("busy", 31 / LAP), ("busy", 38 / LAP), ("wait", 0.1), ("calm", 0), ("nap", 0), ("cheer", 0.5))


def film(out, job, one):
    kind, _, some = job.partition("@")
    only = {int(i) for i in some.split(",")} if some else None
    for i, t in enumerate(CLIPS[kind]):
        path = f"{out}/desk-{kind}-{i:02}.png"
        if only and i not in only:
            continue
        is_fast = kind == "busy" and abs(swing(i)) > r.BLUR and not is_steady(i)
        if is_fast:
            def play(slide):
                one.slide = slide
                one.play(kind, t)

            r.smear(path, play, one.take)
        else:
            one.slide = 0.0
            one.play(kind, t)
            one.take(path)
        print("SAVED", path, flush=True)


if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--") + 1 :]
    out = os.path.abspath(args[0])
    os.makedirs(out, exist_ok=True)
    wrong = [job for job in args[1:] if job.partition("@")[0] not in CLIPS]
    if wrong and (len(args) > 2 or wrong[0] not in ("look", "set", "save")):
        sys.exit(f"看不懂 {wrong}；look、set、save 要單獨執行，其他的是 {', '.join(CLIPS)}")
    if args[1] == "look":
        one = Cockpit(2, 48)
        for i, (kind, t) in enumerate(PEEK):
            one.play(kind, t)
            r.shoot(f"{out}/look-{i:02}.png")
        print("SAVED", out)
    elif args[1] == "set":
        one = Cockpit(3, 256)
        one.background(f"{out}/set.png")
        with open(f"{out}/set.json", "w") as file:
            json.dump(one.places(), file)
        print("SAVED", out)
    elif args[1] == "save":
        one = Cockpit(3, 128)
        one.play("busy", 22 / LAP)
        bpy.ops.wm.save_as_mainfile(filepath=f"{out}/tappy-tokens.blend", compress=True)
    else:
        one = Cockpit(2)
        one.crop()
        for job in args[1:]:
            film(out, job, one)
