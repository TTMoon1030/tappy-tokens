# 把模型拍成一格一格。用法：
#   blender -b -P render.py -- <輸出資料夾> look:mood        先看幾張（或 look:desk）
#   blender -b -P render.py -- <輸出資料夾> mood:idle ...    拍指定的片段（見 MOODS、OFFICE）
#   blender -b -P render.py -- <輸出資料夾> set              拍沒有人的工作台當背景
#   blender -b -P render.py -- <輸出資料夾> save            存成 tappy-tokens.blend
import json
import math
import os
import sys

import bpy
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import model as m  # noqa: E402
from mathutils import Vector  # noqa: E402

TAU = math.pi * 2


def setup(width, height, samples=160):
    s = bpy.context.scene
    s.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    for kind in ("OPTIX", "CUDA", "METAL"):
        try:
            prefs.compute_device_type = kind
            prefs.get_devices()
            break
        except TypeError:
            continue
    for device in prefs.devices:
        device.use = device.type != "CPU"
    s.cycles.device = "GPU"
    s.cycles.samples = samples
    s.cycles.use_adaptive_sampling = True
    s.cycles.adaptive_threshold = 0.006
    s.cycles.use_denoising = True
    s.cycles.denoiser = "OPENIMAGEDENOISE"
    s.cycles.denoising_prefilter = "ACCURATE"
    s.cycles.max_bounces = 7
    s.cycles.transparent_max_bounces = 12
    s.render.use_persistent_data = True
    s.render.film_transparent = True
    s.render.resolution_x, s.render.resolution_y, s.render.resolution_percentage = width, height, 100
    s.render.image_settings.file_format = "PNG"
    s.render.image_settings.color_mode = "RGBA"
    # 這個轉換會保留原色；AgX 會把琥珀色洗成粉橘。
    s.view_settings.view_transform = "Khronos PBR Neutral"
    s.view_settings.look = "None"
    s.view_settings.exposure = 0.0


def camera(at, aim, lens=70, ortho=None):
    data = bpy.data.cameras.new("鏡頭")
    data.lens = lens
    if ortho:
        data.type, data.ortho_scale = "ORTHO", ortho
    obj = m.link(bpy.data.objects.new("鏡頭", data), None, at)
    obj.rotation_euler = (Vector(aim) - Vector(at)).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.camera = obj
    return obj


def shoot(path):
    bpy.context.scene.render.filepath = path
    bpy.ops.render.render(write_still=True)


def pixels(path):
    """讀回拍好的圖；Blender 的第一列在最下面。"""
    image = bpy.data.images.load(path, check_existing=False)
    image.alpha_mode = "CHANNEL_PACKED"
    held = np.empty(len(image.pixels), dtype=np.float32)
    image.pixels.foreach_get(held)
    held = held.reshape(image.size[1], image.size[0], 4)
    bpy.data.images.remove(image)
    return held


def keep(path, held):
    image = bpy.data.images.new("合成", held.shape[1], held.shape[0], alpha=True)
    image.alpha_mode = "CHANNEL_PACKED"
    image.pixels.foreach_set(held.astype(np.float32).ravel())
    image.filepath_raw, image.file_format = path, "PNG"
    image.save()
    bpy.data.images.remove(image)


def smear(path, play, shot):
    """動態模糊：快門打開的期間多拍幾張疊起來。每格都重新捏一次模型，Blender 內建的模糊用不上。"""
    samples = bpy.context.scene.cycles.samples
    bpy.context.scene.cycles.samples = max(24, samples // 4)
    total = None
    for slide in SHUTTER:
        play(slide)
        shot(path)
        one = pixels(path)
        one[..., :3] *= one[..., 3:]
        total = one if total is None else total + one
    bpy.context.scene.cycles.samples = samples
    total /= len(SHUTTER)
    total[..., :3] /= np.maximum(1e-4, total[..., 3:])
    keep(path, total)


def wave(t, k=1, shift=0.0):
    return math.sin((t * k + shift) * TAU)


def wave_lift(f, shift=0):
    """打字的手：四格一下，按下去那一格剛好碰到按鍵。"""
    return (0.0, 0.17, 0.25, 0.13)[(f + shift) % 4]


# ---------- 單人的每種狀態 ----------


class Stage:
    def __init__(self):
        m.fresh()
        setup(416, 416)
        m.studio()
        m.ground()
        self.bot = m.Pal()
        self.camera = camera((1.6, -12.6, 3.1), (0.0, 0, 1.62), 112)
        self.near = camera((0.8, -13.0, 6.4), (0.0, -0.35, 1.28), 100)
        self.desk, self.minis, self.pad = None, [], None

    def play(self, kind, t):
        s = bpy.context.scene
        s.camera = self.camera
        self.spots = None
        for one in (self.desk and self.desk.root, self.pad, *(mini.root for mini in self.minis)):
            if one:
                m.show(one, False)
        self.bot.root.location, self.bot.root.rotation_euler = (0, 0, 0), (0, 0, 0)
        getattr(self, kind)(t)
        bpy.context.view_layer.update()

    def idle(self, t):
        tilt = math.sin(t * math.pi)
        self.bot.pose(head=(0, tilt * 0.05, tilt * 0.12), look=(tilt * 0.03, 0), lid=0.08 if 0.42 < t < 0.58 else 1, tall=1 + 0.004 * tilt)

    def tired(self, t):
        self.bot.pose(head=(0.16, 0.05, 0), lean=(0, -0.12), eyes="open", lid=0.3, look=(0, -0.05), tall=0.985 + 0.012 * wave(t), hands=((-0.66, -0.2, 0.56), (0.66, -0.2, 0.56)))

    def think(self, t):
        turn = wave(t)
        self.bot.pose(head=(-0.03, 0.08, 0.1 + turn * 0.08), eyes="ring", turn=t, hands=((-0.3, -0.72, 1.12), (0.42, -0.98, 1.44)), elbows=((-0.3, -0.1, -0.05), (0.42, -0.1, -0.22)))

    def type(self, t):
        """桌上三台裝置輪流打。"""
        f = round(t * BUSY)
        if self.desk is None:
            self.desk = m.Desk(False)
        m.show(self.desk.root, True)
        bpy.context.scene.camera = self.near
        frantic(self.bot, f, getattr(self, "slide", 0.0))
        self.spots = self.desk.screens["board"]

    def read(self, t):
        sweep = wave(t)
        if self.pad is None:
            self.pad = m.pivot(name="平板")
            m.slab((0.46, 0.022, 0.3), m.paint("#3a3d45", rough=0.4, coat=0.2), self.pad, (0, 0, 0), 0.02)
            m.disc(0.05, 0.01, m.light_up("#fff1e6", 2), self.pad, (0, -0.024, 0), "Y", 0.3, "標誌")
        m.show(self.pad, True)
        # 螢幕那一面朝著他，我們看到的是背面。
        self.pad.location, self.pad.rotation_euler = (0, -1.16, 1.3), (-0.5, 0, 0)
        self.bot.pose(head=(0.1, 0, sweep * 0.12), eyes="big", lid=0.82, look=(sweep * 0.09, -0.07), hands=((-0.54, -1.08, 1.2), (0.54, -1.08, 1.2)), elbows=((-0.32, 0, -0.1), (0.32, 0, -0.1)))

    def team(self, t):
        if not self.minis:
            self.minis = [m.Pal(0.04), m.Pal(0.04)]
        ups = []
        for i, (mini, k) in enumerate(zip(self.minis, (-1, 1))):
            m.show(mini.root, True)
            up = max(0, wave(t, 1, i / 2)) * 0.14
            ups.append(up)
            mini.root.scale, mini.root.location, mini.root.rotation_euler = (0.4,) * 3, (k * 1.13, -0.62, up), (0, 0, k * 0.12)
            reach = 1.7 if up > 0.04 else 0.9
            mini.pose(eyes="happy" if up > 0.05 else "open", hands=((-1.05, -0.5, reach), (1.05, -0.5, reach)))
        look = -wave(t)
        # 拍拍小幫手的頭：他們跳起來，手也跟著被頂起來。
        self.bot.pose(head=(0.1, 0, look * 0.2), look=(look * 0.05, -0.05), eyes="ring", turn=t, hands=[(k * 1.0, -0.62, 1.34 + up) for k, up in zip((-1, 1), ups)], elbows=((-0.2, 0, 0.12), (0.2, 0, 0.12)))

    def wait(self, t):
        self.bot.pose(head=(-0.04, 0.07 * wave(t), 0.06), eyes="big", hands=((-0.72, -0.06, 0.66), (1.36 + 0.14 * wave(t, 2), -0.42, 2.02)), elbows=(None, (0.36, 0, -0.3)), tall=1 + 0.01 * wave(t, 2))

    def done(self, t):
        up = math.sin(t * math.pi)
        # 蹲一下、跳起來、落地。
        is_down = t < 0.09 or t > 0.9
        self.bot.root.location.z = 0 if is_down else up * 0.26
        self.bot.pose(head=(-0.06 * up, 0, 0), eyes="happy", tall=0.94 if is_down else 1 + 0.02 * up, hands=[(k * (1.16 + 0.1 * up), -0.35, 1.3 + 0.66 * up) for k in (-1, 1)], elbows=((-0.2, 0, -0.2), (0.2, 0, -0.2)))

    def oops(self, t):
        self.bot.pose(head=(0.1, 0.06, wave(t, 2) * 0.09), eyes="squint", hands=((-1.04, -0.4, 1.72), (1.04, -0.4, 1.72)), elbows=((-0.42, 0, -0.2), (0.42, 0, -0.2)))

    def sleep(self, _):
        self.bot.pose(head=(0.26, 0.14, 0), lean=(0, -0.1), eyes="shut", tall=0.97)

    def meter(self):
        """數字要貼在哪裡：平常在肚子上，有桌子或平板時貼在那上面。回傳左上、右上、左下（0 到 1）。"""
        from bpy_extras.object_utils import world_to_camera_view as project

        spots = self.spots or [self.bot.root.matrix_world @ self.bot.face(x, z, 0.02) for x, z in ((-0.36, 0.96), (0.36, 0.96), (-0.36, 0.58))]
        return [[v.x, 1 - v.y] for v in (project(bpy.context.scene, bpy.context.scene.camera, spot) for spot in spots)]


# ---------- 多台裝置間瘋狂打字 ----------

# 每一格身體朝哪裡（度）。正面打一陣，甩到左邊的筆電，再甩到右邊，最後回來；
# 剛轉到的那一格會多轉一點再回正，看得出重量。
YAW = [0, 0, 0, 0, 0, 5, -26, -73, -66, -68, -68, -68, -68, -72, -30, 30, 73, 66, 68, 68, 68, 68, 72, 26]
BUSY = len(YAW)
# 快門打開多久（格）；轉得快的那幾格才需要。
SHUTTER = [i / 8 * 0.44 - 0.22 for i in range(9)]


def swing(f):
    """這一格轉得多快，一格幾度。"""
    return (YAW[(f + 1) % BUSY] - YAW[(f - 1) % BUSY]) / 2


def frantic(bot, f, slide=0.0):
    """面向哪台就打哪台：身體整個轉過去，頭先到、手慢半拍；沒在轉的時候兩隻手輪流敲。"""
    f %= BUSY
    yaw, last, soon = YAW[f], YAW[(f - 1) % BUSY], YAW[(f + 1) % BUSY]
    speed = yaw - last
    is_turning = abs(speed) > 12
    hands = []
    for side, k in enumerate((-1, 1)):
        beat = (f + side * 2) // 4
        x, y, lift = k * 0.24 + 0.09 * math.sin(beat * 2.4 + side), -1.08 + 0.04 * math.cos(beat * 3.1), wave_lift(f, side * 2)
        if is_turning:
            # 轉身時手收高一點、落在身體後面，才不會掃到桌上的東西。
            lag = math.radians(-speed * 0.3)
            x, y, lift = k * 0.42, -0.86, 0.34
            x, y = x * math.cos(lag) - y * math.sin(lag), x * math.sin(lag) + y * math.cos(lag)
        elif side == 1 and f in (2, 3):
            # 正面打字的空檔，右手順便點一下手機。
            x, y = m.Desk.spot(33, m.Desk.REACH + 0.04)
            lift = 0.02 if f == 3 else 0.2
        hands.append((x, y, m.Desk.TOUCH + lift))
    ahead = math.radians(max(-28, min(28, soon - yaw)))
    # 看著側面的螢幕時，頭會比身體少轉一點。
    glance = -math.radians(yaw) * 0.16
    bounce = wave_lift(f)
    bot.root.rotation_euler = (0, 0, math.radians(yaw + slide * swing(f)))
    bot.pose(
        head=(-0.07 + bounce * 0.16, 0.0012 * speed, ahead + glance), lean=(-0.0016 * speed, -0.13), look=(0, -0.03),
        lid=0.14 if abs(speed) > 40 else 0.88, hands=hands, elbows=((-0.2, 0.08, 0.04), (0.2, 0.08, 0.04)), tall=0.975 if is_turning else 0.985 + bounce * 0.05,
    )


class Office:
    """首頁的大場景。背景、螢幕上的內容、珊瑚小子分三層，疊起來就是完整的畫面。"""

    WIDE, HIGH, SPAN = 600, 250, 7.3
    # 珊瑚小子活動的範圍（畫面上的點）。
    CELL = (160, 0, 440, 214)

    def __init__(self, is_empty=False):
        m.fresh()
        setup(self.WIDE * 2, self.HIGH * 2)
        m.studio()
        self.floor = m.ground()
        self.desk = m.Desk(True)
        tilt, aim = math.radians(27), Vector((0, 0, 1.46))
        self.camera = camera(aim + Vector((0, -14 * math.cos(tilt), 14 * math.sin(tilt))), aim, ortho=self.SPAN)
        if is_empty:
            return
        self.bot, s = m.Pal(), bpy.context.scene
        a, b, c, d = self.CELL
        s.render.use_border = s.render.use_crop_to_border = True
        s.render.border_min_x, s.render.border_max_x = a / self.WIDE, c / self.WIDE
        s.render.border_min_y, s.render.border_max_y = 1 - d / self.HIGH, 1 - b / self.HIGH
        self.empty = None

    def take(self, path):
        """去背拍他，影子用「有他」和「沒他」兩張相減得出來。"""
        def shot(name, is_there, is_cut):
            m.show(self.bot.root, is_there)
            for one in (*self.desk.root.children_recursive, self.floor):
                one.is_holdout = is_cut
            shoot(f"{path}.{name}.png")
            image = bpy.data.images.load(f"{path}.{name}.png")
            pixels = np.array(image.pixels[:], dtype=np.float32).reshape(image.size[1], image.size[0], 4)
            bpy.data.images.remove(image)
            os.remove(f"{path}.{name}.png")
            return pixels

        if self.empty is None:
            self.empty = shot("empty", False, False)
        full, cut = shot("full", True, False), shot("cut", True, True)
        # 地板是透明的，所以兩張都先墊白底再比亮度。
        bright = lambda shot: shot[..., :3].mean(2) * shot[..., 3] + 1 - shot[..., 3]
        shade = np.clip((1 - bright(full) / np.maximum(0.02, bright(self.empty)) - 0.03) * 1.1, 0, 0.7)
        # 黑色的螢幕上不會有影子，那是反光；左右兩邊慢慢淡掉，才不會看到切線。
        shade *= bright(self.empty) > 0.3
        side = np.linspace(0, 1, shade.shape[1])
        shade *= np.clip(np.minimum(side, 1 - side) * 9, 0, 1)
        alpha = cut[..., 3]
        out = np.empty_like(cut)
        out[..., 3] = alpha + shade * (1 - alpha)
        out[..., :3] = cut[..., :3] * (alpha / np.maximum(1e-4, out[..., 3]))[..., None]
        image = bpy.data.images.new("合成", out.shape[1], out.shape[0], alpha=True)
        image.pixels = out.ravel()
        image.filepath_raw, image.file_format = path, "PNG"
        image.save()
        bpy.data.images.remove(image)

    def corners(self):
        from bpy_extras.object_utils import world_to_camera_view as project

        return {name: [[v.x * self.WIDE, (1 - v.y) * self.HIGH] for v in (project(bpy.context.scene, self.camera, p) for p in spots)] for name, spots in self.desk.screens.items()}

    def play(self, kind, t):
        self.bot.root.rotation_euler = (0, 0, 0)
        getattr(self, kind)(t)

    KEYS = ((-0.24, -1.08, m.Desk.TOUCH), (0.24, -1.08, m.Desk.TOUCH))
    BENT = ((-0.2, 0.1, 0.02), (0.2, 0.1, 0.02))

    def busy(self, t):
        frantic(self.bot, round(t * BUSY), getattr(self, "slide", 0.0))

    def wait(self, t):
        self.bot.pose(head=(-0.16, 0.07 * wave(t), 0.05), lean=(0, -0.08), eyes="big", hands=(self.KEYS[0], (1.42 + 0.14 * wave(t, 2), -0.5, 1.98)), elbows=(self.BENT[0], (0.36, 0, -0.3)))

    def calm(self, t):
        tilt = math.sin(t * math.pi)
        self.bot.pose(head=(-0.13, tilt * 0.05, tilt * 0.1), lean=(0, -0.08), look=(tilt * 0.03, 0), lid=0.08 if 0.42 < t < 0.58 else 1, hands=self.KEYS, elbows=self.BENT)

    def nap(self, _):
        self.bot.pose(head=(0.2, 0.2, 0), lean=(0.08, -0.4), eyes="shut", tall=0.9, hands=self.KEYS, elbows=self.BENT)

    def cheer(self, t):
        up = math.sin(t * math.pi)
        self.bot.pose(head=(-0.16, wave(t) * 0.05, 0), eyes="happy", tall=0.94 + 0.03 * up, hands=[(k * 1.36, -0.45, 1.6 + 0.34 * up) for k in (-1, 1)], elbows=((-0.3, 0, -0.25), (0.3, 0, -0.25)))


# ---------- 拍片 ----------

BLINK = [0] + [i / 9 for i in range(1, 9)]
EVEN = lambda n: [i / n for i in range(n)]
MOODS = {"idle": BLINK, "tired": EVEN(9), "think": EVEN(14), "type": EVEN(BUSY), "read": EVEN(14), "team": EVEN(12), "wait": EVEN(14), "done": EVEN(12), "oops": EVEN(12), "sleep": [0]}
OFFICE = {"busy": EVEN(BUSY), "wait": EVEN(12), "calm": BLINK, "nap": [0], "cheer": EVEN(8)}


def film(out, job, stage={}):
    # 「desk:busy@8,10」只重拍第 8、10 格。
    job, _, some = job.partition("@")
    what, _, kind = job.partition(":")
    only = {int(i) for i in some.split(",")} if some else None
    if what in ("mood", "desk"):
        if stage.get("what") != what:
            stage.update(what=what, set=Stage() if what == "mood" else Office())
        spots = []
        for i, t in enumerate((MOODS if what == "mood" else OFFICE)[kind]):
            if only and i not in only:
                continue
            one, path = stage["set"], f"{out}/{what}-{kind}-{i:02}.png"
            shot = shoot if what == "mood" else one.take
            one.slide = 0.0
            if kind in ("busy", "type") and abs(swing(i)) > 14:
                def play(slide):
                    one.slide = slide
                    one.play(kind, t)

                smear(path, play, shot)
                one.slide = 0.0
            one.play(kind, t)
            if not (kind in ("busy", "type") and abs(swing(i)) > 14):
                shot(path)
            if what == "mood":
                spots.append(stage["set"].meter())
        if spots and not only:
            with open(f"{out}/mood-{kind}.json", "w") as file:
                json.dump(spots, file)
        return
    stage.clear()
    if what == "set":
        office = Office(True)
        shoot(f"{out}/set.png")
        with open(f"{out}/set.json", "w") as file:
            json.dump(office.corners(), file)
    elif what == "coffee":
        m.fresh()
        setup(288, 400, 64)
        m.studio()
        cup = m.IcedAmericano()
        camera((0, -11, 3.6), (0, 0, 1.78), 96)
        for i in range(11):
            cup.fill(i / 10)
            shoot(f"{out}/coffee-{i:02}.png")


def save(out):
    """存成 .blend，想在 Blender 裡直接調就打開它。"""
    office = Office(True)
    setup(1500, 640, 128)
    frantic(m.Pal(), 2)
    bpy.ops.wm.save_as_mainfile(filepath=f"{out}/tappy-tokens.blend", compress=True)


PEEK = {"mood": (("idle", 0), ("think", 0.2), ("type", 9 / BUSY), ("read", 0.2), ("team", 0.25), ("wait", 0.1), ("done", 0.5), ("oops", 0.2), ("tired", 0.5), ("sleep", 0)),
        "desk": (("busy", 3 / BUSY), ("busy", 6 / BUSY), ("busy", 9 / BUSY), ("busy", 15 / BUSY), ("busy", 19 / BUSY), ("wait", 0.1), ("calm", 0), ("nap", 0), ("cheer", 0.5))}


def look(out, what):
    one = {"mood": Stage, "desk": Office}[what]()
    for i, (kind, t) in enumerate(PEEK[what]):
        one.play(kind, t)
        (shoot if what == "mood" else one.take)(f"{out}/{what[0]}{i:02}.png")


if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--") + 1 :]
    out = os.path.abspath(args[0])
    os.makedirs(out, exist_ok=True)
    if args[1].startswith("look:"):
        look(out, args[1][5:])
    elif args[1] == "save":
        save(out)
    else:
        for job in args[1:]:
            film(out, job)
