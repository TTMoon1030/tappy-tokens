# 另一個可以選的環境：白色弧形工作台的辦公室，踢踢在好幾台裝置間打字。用法：
#   blender -b -P office.py -- <輸出資料夾> set                     拍沒有人的辦公室（螢幕是透明的）
#   blender -b -P office.py -- <輸出資料夾> busy wait calm nap cheer   拍踢踢；「busy@8,10」只重拍那幾格
import json
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import numpy as np
import model as m
from mathutils import Vector

import render as r


def cutout():
    """螢幕：鏡頭直接看到的地方挖空，內容由 hooks/office.ts 墊在後面，前面的主機櫃自然會擋住它；反光裡還是深色的玻璃。"""
    if "cutout" in m._made:
        return m._made["cutout"]
    mat = m.paint("#14161b", rough=0.2, coat=0.5)
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    glass = next(n for n in nodes if n.type == "BSDF_PRINCIPLED")
    out = next(n for n in nodes if n.type == "OUTPUT_MATERIAL")
    path, hole, both = (nodes.new(f"ShaderNode{one}") for one in ("LightPath", "Holdout", "MixShader"))
    links.new(path.outputs["Is Camera Ray"], both.inputs[0])
    links.new(glass.outputs[0], both.inputs[1])
    links.new(hole.outputs[0], both.inputs[2])
    links.new(both.outputs[0], out.inputs[0])
    m._made["cutout"] = mat
    return mat


class Bench(m.Desk):
    """辦公室的弧形工作台：左右兩台筆電、平板、手機，後面兩台落地大螢幕、主機櫃和植物。"""

    def __init__(self):
        self.root, self.screens = m.pivot(name="工作台"), {}
        white, dark = m.paint("#f4f1ee", rough=0.45, coat=0.15), m.paint("#3a3d45", rough=0.45, coat=0.2)
        self.arc(self.INNER, self.OUTER, 122, self.TOP - 0.09, self.TOP, white, "桌面")
        self.arc(self.OUTER - 0.12, self.OUTER - 0.07, 112, 0.0, self.TOP - 0.08, m.paint("#e6e0dc", rough=0.6), "前擋板")
        self.keyboard(0, dark)
        self.laptop("left", -self.SIDE, m.steel(), 5)
        self.laptop("right", self.SIDE, m.paint("#ff8a63", rough=0.42, coat=0.2), 2)
        self.slate("tablet", -34, dark, 0.27, 0.2)
        self.slate("phone", 33, dark, 0.13, 0.22)
        self.monitor("wide_left", -133, 2.75, 1.27, 1.06, 0.57, dark)
        self.monitor("wide_right", 133, 2.75, 1.27, 1.06, 0.57, dark)
        self.rack((-3.06, 0.7))
        self.plant((3.12, 0.8))
        cup = m.IcedAmericano()
        cup.fill(0.7)
        cup.cup.parent, cup.cup.location, cup.cup.scale = self.root, (*self.spot(103, 1.3), self.TOP), (0.18,) * 3
        book = m.pivot(self.root, (*self.spot(-103, 1.3), self.TOP), "筆記本")
        book.rotation_euler = (0, 0, math.radians(-14))
        m.slab((0.17, 0.23, 0.024), m.paint("#ff6a3d", rough=0.7), book, (0, 0, 0.024), 0.01)
        m.slab((0.16, 0.22, 0.02), white, book, (0.005, 0.005, 0.068), 0.008)

    def keep(self, name, one, x, z, y):
        """記下螢幕的四個角（左上、右上、左下、右下，從他那一側看）。"""
        bpy.context.view_layer.update()
        self.screens[name] = [one.matrix_world @ Vector(v) for v in ((-x, y, z), (x, y, z), (-x, y, -z), (x, y, -z))]

    def slate(self, name, angle, mat, wide, tall):
        """平板和手機：斜躺在小腳架上，朝著他的臉。"""
        base = self.seat(angle, self.REACH + 0.14, self.TOP, name)
        m.slab((wide * 0.6, 0.02, 0.05), m.steel(), base, (0, tall * 0.72, 0.05), 0.015)
        body = m.pivot(base, (0, -tall * 0.8, 0.02))
        body.rotation_euler = (math.radians(-79), 0, 0)
        m.slab((wide, 0.018, tall), mat, body, (0, 0, tall), 0.016)
        self.keep(name, m.slab((wide - 0.02, 0.004, tall - 0.02), cutout(), body, (0, -0.017, tall), 0.0035), wide - 0.02, tall - 0.02, -0.005)

    def monitor(self, name, angle, far, high, wide, tall, mat):
        """落地架撐著的大螢幕，站在地上。"""
        base = self.seat(angle, far, 0, name)
        m.disc(0.4, 0.05, m.steel(), base, (0, 0.12, 0.025), "Z", 0.4)
        m.tube([(0, 0.12, 0.04), (0, 0.12, high * 0.5), (0, 0.12, high)], 0.05, m.steel(), base)
        m.slab((0.16, 0.05, 0.1), m.paint("#2b2e35", rough=0.4, metal=0.5), base, (0, 0.07, high), 0.02)
        head = m.pivot(base, (0, 0, high))
        head.rotation_euler = (-0.06, 0, 0)
        m.slab((wide, 0.04, tall), mat, head, (0, 0, 0), 0.035)
        self.keep(name, m.slab((wide - 0.05, 0.006, tall - 0.05), cutout(), head, (0, -0.038, 0), 0.005), wide - 0.05, tall - 0.05, -0.007)

    def rack(self, at):
        """主機櫃：一直在閃燈；燈貼在櫃子上，不挖空。"""
        base = m.pivot(self.root, (*at, 0), "主機櫃")
        base.rotation_euler = (0, 0, math.radians(24))
        m.slab((0.42, 0.36, 0.86), m.paint("#2f323a", rough=0.45, coat=0.2), base, (0, 0, 0.9), 0.05)
        for i in range(6):
            m.slab((0.35, 0.012, 0.1), m.paint("#1b1d23", rough=0.4), base, (0, -0.362, 1.55 - i * 0.24), 0.01)
        self.keep("rack", m.slab((0.34, 0.002, 0.72), m.paint("#1b1d23", rough=0.4, alpha=0), base, (0, -0.375, 0.95), 0.001), 0.33, 0.7, 0)

    def plant(self, at):
        base = m.pivot(self.root, (*at, 0), "植物")
        m.blob((0.3, 0.3, 0.3), m.paint("#f4f1ee", rough=0.6), base, (0, 0, 0.3), p=2.8)
        m.disc(0.25, 0.04, m.paint("#4a3a33", rough=0.9), base, (0, 0, 0.58), "Z", 0.3)
        leaf = m.paint("#7fa58c", rough=0.6, coat=0.15)
        for i in range(9):
            turn, lean, tall = i * 2.4, 0.22 + 0.07 * (i % 4), 0.62 + 0.13 * (i % 3)
            one = m.pivot(base, (0.05 * math.cos(turn), 0.05 * math.sin(turn), 0.55))
            one.rotation_euler = (lean, 0, turn)
            m.blob((0.15, 0.025, tall / 2), leaf, one, (0, 0, tall / 2), p=2, n=32)


class Office:
    """辦公室的大場景：平行投影，從斜上方看。"""

    WIDE, HIGH, SPAN = 600, 250, 7.3
    # 踢踢活動的範圍（畫面上的點）；跟飛碟一樣，hooks/stage.ts 的 CELL 要一致。
    CELL = (160, 0, 440, 214)

    def __init__(self, scale=2, samples=110):
        m.fresh()
        r.setup(self.WIDE * scale, self.HIGH * scale, samples)
        m.studio()
        self.floor, self.desk = m.ground(), Bench()
        tilt, aim = math.radians(27), Vector((0, 0, 1.46))
        self.camera = r.camera(aim + Vector((0, -14 * math.cos(tilt), 14 * math.sin(tilt))), aim)
        self.camera.data.type, self.camera.data.ortho_scale = "ORTHO", self.SPAN
        self.bot, self.empty, self.slide = None, None, 0.0

    def cast(self):
        self.bot, s = m.Pal(), bpy.context.scene
        a, b, c, d = self.CELL
        s.render.use_border = s.render.use_crop_to_border = True
        s.render.border_min_x, s.render.border_max_x = a / self.WIDE, c / self.WIDE
        s.render.border_min_y, s.render.border_max_y = 1 - d / self.HIGH, 1 - b / self.HIGH

    def take(self, path):
        """去背拍他，影子用「有他」和「沒他」兩張相減得出來。"""

        def shot(name, is_there, is_cut):
            m.show(self.bot.root, is_there)
            for one in (*self.desk.root.children_recursive, self.floor):
                one.is_holdout = is_cut
            r.shoot(f"{path}.{name}.png")
            held = r.pixels(f"{path}.{name}.png")
            os.remove(f"{path}.{name}.png")
            return held

        if self.empty is None:
            self.empty = shot("empty", False, False)
        full, cut = shot("full", True, False), shot("cut", True, True)
        # 地板是透明的，所以兩張都先墊白底再比亮度。
        bright = lambda held: held[..., :3].mean(2) * held[..., 3] + 1 - held[..., 3]
        shade = np.clip((1 - bright(full) / np.maximum(0.02, bright(self.empty)) - 0.03) * 1.1, 0, 0.7)
        # 深色的裝置上看不出影子；左右兩邊慢慢淡掉，才不會看到切線。
        shade *= bright(self.empty) > 0.3
        across = np.linspace(0, 1, shade.shape[1])
        shade *= np.clip(np.minimum(across, 1 - across) * 9, 0, 1)
        alpha, out = cut[..., 3], np.empty_like(cut)
        out[..., 3] = alpha + shade * (1 - alpha)
        out[..., :3] = cut[..., :3] * (alpha / np.maximum(1e-4, out[..., 3]))[..., None]
        r.keep(path, out)

    def corners(self):
        from bpy_extras.object_utils import world_to_camera_view as project

        flat = lambda spot: [spot.x * self.WIDE, (1 - spot.y) * self.HIGH]
        return {name: [flat(project(bpy.context.scene, self.camera, spot)) for spot in spots] for name, spots in self.desk.screens.items()}

    def play(self, kind, t):
        self.bot.root.rotation_euler = (0, 0, 0)
        getattr(self, kind)(t)

    KEYS = ((-0.24, -1.08, m.Desk.TOUCH), (0.24, -1.08, m.Desk.TOUCH))
    BENT = ((-0.2, 0.1, 0.02), (0.2, 0.1, 0.02))

    def busy(self, t):
        r.frantic(self.bot, round(t * r.BUSY), self.slide)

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


CLIPS = {"busy": r.EVEN(r.BUSY), "wait": r.EVEN(16), "calm": r.BLINK, "nap": [0], "cheer": r.EVEN(16)}


def film(out, job, one):
    kind, _, some = job.partition("@")
    only = {int(i) for i in some.split(",")} if some else None
    for i, t in enumerate(CLIPS[kind]):
        path = f"{out}/office-{kind}-{i:02}.png"
        if only and i not in only:
            continue
        if kind == "busy" and abs(r.swing(i)) > r.BLUR:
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
    if wrong and args[1:] != ["set"]:
        sys.exit(f"看不懂 {wrong}；set 要單獨執行，其他的是 {', '.join(CLIPS)}")
    if args[1] == "set":
        one = Office(3, 256)
        r.shoot(f"{out}/office.png")
        with open(f"{out}/office.json", "w") as file:
            json.dump(one.corners(), file)
        print("SAVED", out)
    else:
        one = Office()
        one.cast()
        for job in args[1:]:
            film(out, job, one)
