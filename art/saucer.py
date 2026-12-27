# 環境之一：小飛碟的駕駛艙，踢踢敲按鍵、推油門、轉旋鈕。用法見 place.py。
# 船身從頭到尾不傾斜、窗外的天空也不動，看久了才不會暈；會動的只有他和他手上的油門、旋鈕。
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import model as m
from mathutils import Vector
from place import Place

import render as r

TAU = math.pi * 2


# ---------- 造形 ----------


def soften(corners, steps=7):
    """把一條折線的轉角磨圓；corners 是 (橫, 直, 圓角半徑)。"""
    dots = []
    for i, (x, y, far) in enumerate(corners):
        here = Vector((x, y))
        if not far or i in (0, len(corners) - 1):
            dots.append((x, y))
            continue
        before, after = Vector(corners[i - 1][:2]) - here, Vector(corners[i + 1][:2]) - here
        half = before.angle(after) / 2
        cut = min(far / math.tan(half), before.length * 0.499, after.length * 0.499)
        a, b = here + before.normalized() * cut, here + after.normalized() * cut
        core = here + (before.normalized() + after.normalized()).normalized() * (cut / math.cos(half))
        start, end = a - core, b - core
        turn = start.angle_signed(end)
        for k in range(steps + 1):
            t = -turn * k / steps
            dots.append((core.x + start.x * math.cos(t) - start.y * math.sin(t), core.y + start.x * math.sin(t) + start.y * math.cos(t)))
    return dots


def lathe(corners, mat, parent, at=(0, 0, 0), seg=96, bite=None, name="車件"):
    """車床件：(半徑, 高度, 圓角) 由下往上，繞 z 軸轉一圈。bite(角度, 高度) 是側面要往內縮多少。"""
    rings = [(max(1e-4, far), high) for far, high in soften(corners)]
    verts = []
    for far, high in rings:
        for k in range(seg):
            a = TAU * k / seg
            q = far - (bite(a, high) if bite and far > 0.05 else 0)
            verts.append((q * math.cos(a), q * math.sin(a), high))
    return m.solid(verts, m.grid(len(rings), seg, True), mat, parent, at, name)


def tile(wide, deep, corner, thick, mat, parent, at, edge=0.012, hole=None, name="底座"):
    """圓角的厚片：四個角是大圓角，上下的邊也磨圓。wide、deep 是一半的寬和深；hole 是中間挖空的 (寬, 深, 圓角)。"""
    curve = bpy.data.curves.new(name, "CURVE")
    curve.dimensions, curve.fill_mode, curve.extrude, curve.bevel_depth, curve.bevel_resolution = "2D", "BOTH", thick / 2 - edge, edge, 4
    # 磨圓的邊會往外長（洞會往內長），先扣掉，成品才是說好的尺寸。
    for a, b, c in [(wide - edge, deep - edge, corner - edge)] + ([(hole[0] + edge, hole[1] + edge, hole[2] + edge)] if hole else []):
        dots = [(x + c * math.cos(math.radians(s + 90 * i / 10)), y + c * math.sin(math.radians(s + 90 * i / 10))) for x, y, s in ((a - c, b - c, 0), (c - a, b - c, 90), (c - a, c - b, 180), (a - c, c - b, 270)) for i in range(11)]
        line = curve.splines.new("POLY")
        line.points.add(len(dots) - 1)
        for dot, (x, y) in zip(line.points, dots):
            dot.co = (x, y, 0, 1)
        line.use_cyclic_u = True
    curve.materials.append(mat)
    x, y, z = at
    return m.link(bpy.data.objects.new(name, curve), parent, (x, y, z + thick / 2))


def ribbon(line, half, lift, mat, parent, name):
    """貼著剖面走的一條色帶；line 是 (離中心, 高度)，往 -y 的方向鋪。"""
    verts = []
    for i, (far, high) in enumerate(line):
        ahead = Vector(line[min(i + 1, len(line) - 1)]) - Vector(line[max(0, i - 1)])
        out = Vector((ahead.y, -ahead.x)).normalized()
        is_end = i in (0, len(line) - 1)
        for x, up in ((-half, -lift), (0.004 - half, lift), (half - 0.004, lift), (half, -lift)):
            up = -4 * lift if is_end else up
            verts.append((x, -(far + out.x * up), high + out.y * up))
    return m.solid(verts, [f[::-1] for f in m.grid(len(line), 4, False)], mat, parent, name=name)


def sky_paint(low, high, bottom, top):
    """天空：只看得到顏色、不受燈光影響，由下往上慢慢變深。low、high 是漸層頭尾的高度（物體自己的 y）。"""
    mat = bpy.data.materials.new("天空")
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    nodes.clear()
    where, split, span, ramp, glow, out = (nodes.new(f"ShaderNode{n}") for n in ("TexCoord", "SeparateXYZ", "MapRange", "ValToRGB", "Emission", "OutputMaterial"))
    span.inputs["From Min"].default_value, span.inputs["From Max"].default_value = low, high
    ramp.color_ramp.interpolation = "EASE"
    ramp.color_ramp.elements[0].color, ramp.color_ramp.elements[1].color = m.rgb(bottom), m.rgb(top)
    links.new(where.outputs["Object"], split.inputs[0])
    links.new(split.outputs["Y"], span.inputs["Value"])
    links.new(span.outputs[0], ramp.inputs[0])
    links.new(ramp.outputs[0], glow.inputs["Color"])
    links.new(glow.outputs[0], out.inputs[0])
    return mat


def only_seen(one):
    """只給鏡頭看：不照亮房間，也不擋住棚燈。"""
    one.visible_diffuse = one.visible_glossy = one.visible_shadow = one.visible_transmission = False
    return one


# ---------- 操控一輪 ----------

# 每個字母是一顆按鍵：左中右三排（a、b、c），1 離他近、2 離他遠。
COLUMNS, ROWS = {"a": -0.46, "b": -0.24, "c": -0.02}, {"1": -1.01, "2": -1.25}
# 大按鈕在哪裡。
BUTTON = (0.56, -1.08)
# 正面 11 格（和開始轉身的那一格）兩隻手各在哪裡：(在哪上面, 離它多高)；go 是大按鈕，mid 是半路。
LEFT = [("a1", 0.13), ("a1", 0.17), ("a1", 0.1), ("a1", 0), ("b1", 0.12), ("b1", 0.1), ("b1", 0), ("a2", 0.13), ("a2", 0), ("a2", 0.11), ("a1", 0.16), ("a1", 0.2)]
RIGHT = [("c1", 0.12), ("c1", 0), ("c1", 0.15), ("mid", 0.26), ("go", 0.18), ("go", 0), ("go", 0), ("go", 0.16), ("mid", 0.24), ("c2", 0.14), ("c2", 0), ("c1", 0.16)]
# 油門：慢慢推到底、停住、拉回來；旋鈕：往一邊轉、再往另一邊轉、回到原位（度）。
# 旋鈕一格最多轉 14 度，不到半個凹槽，看起來才不會像倒著轉。
PUSH = {18: 0.1, 19: 0.4, 20: 0.78, 21: 0.97, 22: 1, 23: 1, 24: 0.8, 25: 0.36, 26: 0.06}
SPIN = {34: 3, 35: 11, 36: 21, 37: 26, 38: 22, 39: 11, 40: -3, 41: -16, 42: -19, 43: -5}


class Saucer(Place):
    NAME = "saucer"
    # 正面 11 格 → 左邊油門 10 格 → 右邊旋鈕 10 格；轉身前先往反方向蓄力，轉到了多轉一點再回正。
    YAW = [0] * 11 + [6, -12, -42, -66, -74, -70] + [-68] * 10 + [-73, -55, -15, 32, 62, 75, 70] + [68] * 10 + [72, 52, 20, -4]
    # 休息時兩隻手搭在靠近他那一排、最左和最右的按鍵上。
    KEYS = ((-0.46, -1.01, 1.127), (-0.02, -1.01, 1.127))

    # 牆是一個大圓的一段：圓心在鏡頭這一側，所以兩邊會往前包過來。
    WALL, BACK = 7.5, 2.25
    HIGH_WALL, STRIP = 0.66, 0.445
    # 油門軸心離他多遠、多高，臂長，平常和推到底的角度，兩手抓在離中間多遠。
    AXLE, AXLE_HIGH, ARM, REST, FULL, GRASP = 1.16, 0.9, 0.36, -0.3, 0.5, 0.19
    # 旋鈕離他多遠、半徑、頂端高度，手離中心多遠；平常刻度偏向鏡頭幾度，側面那一段才看得到。
    DIAL, KNOB, CAP, HOLD, FACE = 1.17, 0.24, 1.135, 0.355, -24

    # ---------- 建 ----------

    def build(self):
        self.white, self.trim = m.paint("#d2d4d7", rough=0.45, coat=0.15), m.paint("#a9b0be", rough=0.45, coat=0.1)
        self.coral = m.paint("#ff7a50", rough=0.38, coat=0.3)
        # 房間是淺色的，光會在裡面彈來彈去；棚燈收一點，白色才留得住深淺。
        next(n for n in bpy.context.scene.world.node_tree.nodes if n.type == "BACKGROUND").inputs[1].default_value = 0.75
        self.sky()
        self.room()
        self.counter(self.white, m.paint("#cfcfd0", rough=0.6))
        self.keypad()
        self.button()
        self.throttle()
        self.dial()
        self.keep_wall_clean()

    def far(self, px, py, near=0.0):
        """畫面上的一點放到窗外的天空上；near 是比天空近多少。"""
        tilt, k = math.radians(27), self.SPAN / self.WIDE
        ahead, up = Vector((0, math.cos(tilt), -math.sin(tilt))), Vector((0, math.sin(tilt), math.cos(tilt)))
        return Vector((0, 0, 1.46)) + ahead * (9 - near) + Vector((1, 0, 0)) * (px - 300) * k + up * (125 - py) * k

    def sky(self):
        facing = (math.radians(63), 0, 0)
        back = m.solid([(-5, -3, 0), (5, -3, 0), (5, 3, 0), (-5, 3, 0)], [(0, 1, 2, 3)], sky_paint(0.0, 1.55, "#7f9fd0", "#46659f"), self.root, self.far(300, 125), "天空")
        back.rotation_euler = facing
        only_seen(back)
        shine = m.paint("#fff8ea", rough=1, glow=1.0)
        # 星星一顆一顆擺，大小不同、避開人和窗框，才不會像雜訊。
        for px, py, size in ((14, 22, 1.5), (21, 74, 0.9), (45, 12, 0.8), (98, 78, 1.0), (108, 14, 1.2), (186, 18, 1.7), (196, 60, 0.9), (212, 34, 0.7),
                             (396, 14, 1.0), (412, 50, 1.6), (448, 24, 0.8), (472, 62, 1.1), (490, 17, 1.8), (508, 82, 0.8), (569, 26, 1.0), (583, 60, 1.6), (592, 11, 0.8)):
            star = m.blob((size * self.SPAN / self.WIDE,) * 3, shine, self.root, self.far(px, py, 0.2), p=2, n=16, name="星星")
            only_seen(star)
        self.planet(self.far(151, 44, 1.5))

    def planet(self, at):
        """有環的行星：真的球和真的環，自己有一盞太陽，環的影子會落在球上。"""
        base = m.pivot(self.root, at, "行星")
        base.rotation_euler = (math.radians(-8), math.radians(-18), 0)
        ball = m.blob((0.29,) * 3, m.paint("#aaa2c4", rough=0.9), base, p=2, n=72, name="行星")
        ring = lathe([(0.4, 0.0, 0), (0.4, 0.008, 0.003), (0.52, 0.008, 0.003), (0.52, -0.008, 0.003), (0.4, -0.008, 0.003), (0.4, 0.0, 0)], m.paint("#cfc4b2", rough=0.9), base, name="行星環")
        lamp = bpy.data.lights.new("太陽", "SUN")
        lamp.energy, lamp.angle, lamp.color = 3.6, math.radians(20), (1, 0.97, 0.92)
        sun = m.link(bpy.data.objects.new("太陽", lamp), None, (0, 0, 9))
        sun.rotation_euler = Vector((1.05, 0.3, -0.95)).to_track_quat("-Z", "Y").to_euler()
        self.world = [ball, ring]
        lit = bpy.data.collections.new("只照行星")
        for one in (ball, ring):
            lit.objects.link(one)
            one.visible_diffuse = one.visible_glossy = False
        sun.light_linking.receiver_collection = lit

    def rim(self, angle, out=0.0):
        """牆那個大圓上的一點；angle 是從正後方往右幾度。"""
        a, far = math.radians(angle), self.WALL + out
        return far * math.sin(a), self.BACK - self.WALL + far * math.cos(a)

    def sweep(self, corners, mat, name, half=36, count=90):
        """沿著牆的弧線掃出一條；corners 是 (往外, 高度, 圓角)。"""
        line = soften(corners)
        verts = [(*self.rim(half * (2 * c / (count - 1) - 1), out), high) for out, high in line for c in range(count)]
        return m.solid(verts, m.grid(len(line), count, False), mat, self.root, name=name)

    def room(self):
        plain = m.paint("#d2d4d9", rough=0.6)
        ground = m.paint("#9fabc0", rough=0.7)
        # 地板只鋪到牆邊，再出去就是天空；中間一塊圓形平台高一點點，邊緣就是那一圈細細的線。
        lathe([(0, 0, 0), (self.WALL + 0.05, 0, 0)], ground, self.root, (0, self.BACK - self.WALL, 0), 256, name="地板")
        lathe([(2.42, -0.01, 0), (2.42, 0.022, 0.018), (0, 0.022, 0)], ground, self.root, seg=192, name="平台")
        s, h = self.STRIP, self.HIGH_WALL
        # 一條剖面分兩段：燈槽以下的牆面深一點、冷一點，燈帶才亮得出來；往前凸的圓邊窗台留白。
        self.walls = [
            self.sweep([(0, -0.02, 0), (0.02, s - 0.06, 0.012), (0.08, s - 0.06, 0.01), (0.08, s, 0)], m.paint("#a8aebb", rough=0.6), "牆"),
            self.sweep([(0.08, s, 0), (0.08, s + 0.06, 0.01), (-0.03, s + 0.06, 0.03), (-0.03, h, 0.11), (0.4, h, 0.05), (0.42, 0.2, 0)], plain, "窗台"),
        ]
        self.sweep([(0.075, s - 0.05, 0), (0.035, s - 0.05, 0.02), (0.035, s + 0.05, 0.02), (0.075, s + 0.05, 0)], m.paint("#ffeccb", rough=0.5, glow=1.7), "燈帶")
        # 真正照亮牆面的是一條看不到的細燈管，暖光才會往下暈開一小段。
        wash = m.tube([(*self.rim(36 * (i / 45 - 1), -0.05), s - 0.03) for i in range(91)], 0.012, m.paint("#ffb45c", rough=1, glow=6), self.root, name="燈管")
        for one in (wash, *wash.children):
            one.visible_camera = one.visible_glossy = one.visible_shadow = False
        for k in (-1, 1):
            a = k * 22
            foot = m.pivot(self.root, (*self.rim(a, 0.2), h), "窗框腳")
            self.walls.append(lathe([(0, 0.0, 0), (0.1, 0.0, 0), (0.1, 0.035, 0.015), (0, 0.035, 0)], plain, foot, name="窗框座"))
            line = []
            for i in range(40):
                up, (x, y) = 0.75 * i / 39, self.rim(a, 0.2)
                cy = self.BACK - self.WALL
                line.append((x * math.cos(up), cy + (y - cy) * math.cos(up), h + 4.6 * math.sin(up)))
            rib = m.tube(line, 0.055, plain, self.root, name="窗框")
            self.walls += [rib, *rib.children]

    def keep_wall_clean(self):
        """他的影子不落在牆上：影子只拍得到他身邊那一塊，落在牆上會被切掉一半，像一塊髒污。桌面和地板的影子照舊。
        做法是每盞棚燈拆成兩盞：一盞不照牆，另一盞只照牆、而且只有房間裡固定的東西擋得住它。"""
        still, only, never = (bpy.data.collections.new(name) for name in ("擋得住光", "只照牆", "不照牆"))
        moving = {one for prop in self.props for one in (prop, *prop.children_recursive)}
        for one in self.root.children_recursive:
            if one.type in ("MESH", "CURVE") and one not in moving and one.visible_shadow:
                still.objects.link(one)
        for one in self.walls:
            only.objects.link(one)
        # 行星有自己的太陽，棚燈照到它就看不出圓了。
        for one in self.walls + self.world:
            never.objects.link(one)
        for one in never.collection_objects:
            one.light_linking.link_state = "EXCLUDE"
        for lamp in [one for one in bpy.context.scene.objects if one.type == "LIGHT" and one.data.type == "AREA"]:
            twin = m.link(lamp.copy(), None, lamp.location)
            twin.light_linking.receiver_collection, twin.light_linking.blocker_collection = only, still
            lamp.light_linking.receiver_collection = never

    def keypad(self):
        # 靠他那一側多留一點：按鍵有高度，會擋住後面的邊。
        tile(0.35, 0.258, 0.06, 0.025, self.trim, self.root, (-0.24, -1.12, self.TOP), name="按鍵盤")
        cap = m.paint("#e9e7e5", rough=0.5)
        for x in COLUMNS.values():
            for y in ROWS.values():
                m.slab((0.09, 0.088, 0.024), cap, self.root, (x, y, self.TOP + 0.045), 0.022, "按鍵")

    def button(self):
        base = m.pivot(self.root, (*BUTTON, self.TOP), "大按鈕")
        lathe([(0, 0, 0), (0.2, 0, 0), (0.2, 0.035, 0.014), (0.165, 0.035, 0.004), (0.16, 0.02, 0)], self.trim, base, name="按鈕座")
        lathe([(0, 0, 0), (0.15, 0, 0), (0.15, 0.095, 0.03), (0, 0.105, 0)], self.coral, base, name="按鈕")

    def throttle(self):
        seat = self.seat(-self.SIDE, self.AXLE, self.TOP, "油門")
        tile(0.13, 0.2, 0.062, 0.048, self.trim, seat, (0, 0, 0), hole=(0.046, 0.116, 0.018), name="油門座")
        m.slab((0.06, 0.13, 0.003), m.paint("#7d8594", rough=0.8), seat, (0, 0, 0.002), 0.002, "油門槽")
        self.lever = m.pivot(seat, (0, 0, self.AXLE_HIGH - self.TOP), "油門桿")
        m.slab((0.034, 0.024, self.ARM / 2 - 0.012), self.white, self.lever, (0, 0, self.ARM / 2 + 0.012), 0.02, "油門臂")
        # 珊瑚色的握把，兩頭各露出一截白色，手握住的時候還看得出底下是一根桿子。
        bar = m.pivot(self.lever, (0, 0, self.ARM), "油門握把")
        bar.rotation_euler = (0, math.pi / 2, 0)
        lathe([(0, -0.36, 0), (0.066, -0.36, 0.006), (0.066, 0.36, 0.006), (0, 0.36, 0)], self.coral, bar, seg=48, name="油門握把")
        for k in (-1, 1):
            lathe([(0, 0.36, 0), (0.066, 0.36, 0.006), (0.066, 0.42, 0.04), (0, 0.42, 0)][:: k], self.white, bar, seg=48, name="握把頭").scale.z = k
        self.props.append(self.lever)

    def dial(self):
        at = (*self.spot(self.SIDE, self.DIAL), self.TOP)
        lathe([(0, 0, 0), (0.29, 0, 0), (0.29, 0.035, 0.015), (0, 0.035, 0)], self.trim, self.root, at, name="旋鈕座")
        self.knob = m.pivot(self.root, at, "旋鈕")
        high, low = self.CAP - self.TOP, 0.04
        # 側面十二道寬寬的淺凹，手才抓得住；比桌面深一點、冷一點，白桌上才看得到它。
        bite = lambda a, z: 0.012 * (0.5 - 0.5 * math.cos(a * 12)) * m.ease((high - 0.04 - z) / 0.06)
        tone = m.paint("#b3b9c8", rough=0.42, coat=0.2)
        side = [(self.KNOB, low + (high - 0.095 - low) * i / 8, 0) for i in range(1, 9)]
        lathe([(0, low, 0), (self.KNOB - 0.012, low, 0), *side, (self.KNOB, high, 0.045), (0, high, 0)], tone, self.knob, seg=240, bite=bite, name="旋鈕蓋")
        # 頭尾各多一個點：色帶只在最末端收進去，切口才是平的。
        edge = soften([(self.KNOB, high - 0.095, 0), (self.KNOB, high - 0.09, 0), (self.KNOB, high, 0.045), (0.095, high, 0), (0.09, high, 0)])
        ribbon(edge, 0.022, 0.004, self.coral, self.knob, "刻度")
        # 旋鈕一直都在原地，所以背景裡先放一個小一圈的替身，讓影子直接拍進背景：比去背時算出來的影子細緻得多。
        lathe([(0, low + 0.02, 0), (self.KNOB - 0.014, low + 0.02, 0), (self.KNOB - 0.014, high - 0.006, 0.045), (0, high - 0.006, 0)], tone, self.root, at, name="旋鈕替身")
        self.set_props()
        self.props.append(self.knob)

    # ---------- 動 ----------

    def background(self, path):
        # 拍背景時手先抬高，按鍵上才不會留下一團手的珊瑚色反光。
        self.KEYS = [(x, y + 0.2, z + 0.4) for x, y, z in type(self).KEYS]
        super().background(path)
        del self.KEYS

    def set_props(self, push=0.0, spin=0.0):
        self.lever.rotation_euler.x = -(self.REST + (self.FULL - self.REST) * push)
        self.knob.rotation_euler.z = math.radians(self.SIDE + self.FACE + spin)

    def play(self, kind, t):
        # 每個狀態都從原位開始，油門和旋鈕才不會停在上一格的樣子。
        self.set_props()
        super().play(kind, t)

    def over(self, name):
        """手按在哪顆按鍵上。"""
        if name in ("go", "mid"):
            return (*BUTTON, 1.165) if name == "go" else (0.27, -1.08, self.TOUCH)
        return (COLUMNS[name[0]], ROWS[name[1]], self.TOUCH + 0.012)

    def busy(self, f):
        yaw = self.YAW[f]
        push, spin = PUSH.get(f, 0.0), SPIN.get(f, 0.0)
        self.set_props(push, spin)
        if 13 <= f <= 28:
            # 兩手從上面搭到握把上；身體還在回正的時候，手跟著握把、不跟著身體。
            tilt = self.REST + (self.FULL - self.REST) * push
            far, high = self.AXLE + self.ARM * math.sin(tilt), self.AXLE_HIGH + self.ARM * math.cos(tilt) + 0.163
            lift = {14: 0.2, 15: 0.17, 16: 0.02, 27: 0.15, 28: 0.2}.get(f, 0.0 if 16 < f < 27 else 0.2)
            hands = [self.around(-self.SIDE - yaw, (k * self.GRASP, -far, high + lift)) for k in (-1, 1)]
        elif 29 <= f <= 45:
            # 兩手夾住旋鈕的兩側，跟著一起轉。
            lift = {32: 0.2, 33: 0.03, 44: 0.16}.get(f, 0.0 if 33 < f < 44 else 0.25)
            hands = []
            for k in (-1, 1):
                a, wide = math.radians(spin), k * (self.HOLD + lift * 0.3)
                hands.append(self.around(self.SIDE - yaw, (wide * math.cos(a), -self.DIAL + wide * math.sin(a), 1.1 + lift)))
        else:
            g = f if f < 12 else (0 if f > 40 else 11)
            hands = []
            for name, lift in (LEFT[g], RIGHT[g]):
                x, y, z = self.over(name)
                hands.append((x, y, z + lift))
        self.turn(f, [tuple(h) for h in hands])

    def cheer(self, t):
        # 手往兩旁舉、不往前伸，手臂才不會碰到油門的握把，也不會貼到臉。
        up = math.sin(t * math.pi)
        self.bot.pose(head=(-0.16, r.wave(t) * 0.05, 0), eyes="happy", tall=0.94 + 0.03 * up, hands=[(k * 1.4, -0.1, 1.86 + 0.13 * up) for k in (-1, 1)], elbows=((-0.3, 0, -0.05), (0.3, 0, -0.05)))

    # ---------- 畫面上的位置 ----------

    def places(self):
        half, count = 30, 25
        # 燈帶的上緣被窗台遮住一點點，看得到的中線比它真正的中線低。
        middle = self.STRIP - 0.014
        strip = [self.flat((*self.rim(a, 0.035), middle)) for a in (half * (2 * i / (2 * count - 2) - 1) for i in range(2 * count - 1))]
        ring = lambda at, far: [self.flat(at), self.flat((at[0] + far, at[1], at[2])), self.flat((at[0], at[1] - far, at[2]))]
        # 旋鈕和油門是會動的道具，蓋在背景上面，所以那裡什麼都畫不了，也就不回報位置。
        return {
            "strip_left": strip[:count], "strip_right": strip[count - 1 :],
            "strip_thick": [self.flat((*self.rim(20, 0.035), middle + k * 0.058)) for k in (1, -1)],
            "button": ring((*BUTTON, self.TOP + 0.085), 0.135),
            "keys": [self.flat((x, y, self.TOP + 0.069)) for y in ROWS.values() for x in COLUMNS.values()],
        }


if __name__ == "__main__":
    Saucer.main()
