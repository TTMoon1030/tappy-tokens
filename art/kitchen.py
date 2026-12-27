# 環境之一：明亮的小廚房，踢踢切菜、甩鍋、顧湯；cooking 就是「進行中」。用法見 place.py。
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import model as m
from mathutils import Matrix, Quaternion, Vector
from place import Place

import render as r

TAU = math.pi * 2
WHITE, OAK = "#f1eee9", ("#e4c8a3", "#d2ac80")


# ---------- 材質和造形 ----------


def wood(light, dark, how="x", fine=34.0, rough=0.42):
    """木紋：把雜訊沿著一個方向拉長。how 是 round 時順著桌子的弧度走，看起來是整塊彎木；x、z 是沿著零件自己的那個方向。"""
    key = ("wood", light, dark, how, fine)
    if key in m._made:
        return m._made[key]
    mat = bpy.data.materials.new("木頭")
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    skin = next(n for n in nodes if n.type == "BSDF_PRINCIPLED")
    skin.inputs["Roughness"].default_value, skin.inputs["Coat Weight"].default_value, skin.inputs["Coat Roughness"].default_value = rough, 0.12, 0.3

    def sums(how_, a, b):
        one = nodes.new("ShaderNodeMath")
        one.operation = how_
        for i, value in enumerate((a, b)):
            if isinstance(value, (int, float)):
                one.inputs[i].default_value = value
            else:
                links.new(value, one.inputs[i])
        return one.outputs[0]

    split, join = nodes.new("ShaderNodeSeparateXYZ"), nodes.new("ShaderNodeCombineXYZ")
    source = nodes.new("ShaderNodeTexCoord").outputs["Object"]
    links.new(source, split.inputs[0])
    x, y, z = split.outputs
    if how == "round":
        across = sums("SQRT", sums("ADD", sums("MULTIPLY", x, x), sums("MULTIPLY", y, y)), 0)
        # 從正後方剪開，接縫落在桌子的缺口裡。
        along = sums("ARCTAN2", x, sums("MULTIPLY", y, -1.0))
    else:
        along, across, z = (z, x, y) if how == "z" else (x, y, z)
    links.new(sums("MULTIPLY", along, 1.5), join.inputs[0])
    links.new(sums("MULTIPLY", across, fine), join.inputs[1])
    links.new(sums("MULTIPLY", z, fine), join.inputs[2])
    grain, broad = nodes.new("ShaderNodeTexNoise"), nodes.new("ShaderNodeTexNoise")
    grain.inputs["Scale"].default_value, grain.inputs["Detail"].default_value, grain.inputs["Distortion"].default_value = 1.0, 5, 0.5
    broad.inputs["Scale"].default_value, broad.inputs["Detail"].default_value = 0.22, 2
    links.new(join.outputs[0], grain.inputs["Vector"])
    links.new(join.outputs[0], broad.inputs["Vector"])
    ramp = nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position, ramp.color_ramp.elements[0].color = 0.3, m.rgb(dark)
    ramp.color_ramp.elements[1].position, ramp.color_ramp.elements[1].color = 0.62, m.rgb(light)
    links.new(sums("ADD", sums("MULTIPLY", grain.outputs[0], 0.55), sums("MULTIPLY", broad.outputs[0], 0.45)), ramp.inputs[0])
    links.new(ramp.outputs[0], skin.inputs["Base Color"])
    m._made[key] = mat
    return mat


def lathe(profile, mat, parent=None, at=(0, 0, 0), seg=72, name="車件"):
    """繞 z 軸轉一圈的東西：(半徑, 高度) 依序排，外側到內側就會有厚度。"""
    verts = [(max(1e-4, q) * math.cos(TAU * k / seg), max(1e-4, q) * math.sin(TAU * k / seg), z) for q, z in profile for k in range(seg)]
    one = m.solid(verts, m.grid(len(profile), seg, True), mat, parent, at, name)
    one.data.set_sharp_from_angle(angle=math.radians(40))
    return one


def curve(points, n=8):
    """把幾個控制點連成平滑的線（通過每一點），車床件的輪廓用。"""
    out = []
    for i in range(len(points) - 1):
        a, b, c, d = points[max(0, i - 1)], points[i], points[i + 1], points[min(len(points) - 1, i + 2)]
        for k in range(n):
            u = k / n
            out.append(tuple(0.5 * (2 * q + (s - p) * u + (2 * p - 5 * q + 4 * s - t) * u * u + (3 * q - p - 3 * s + t) * u**3) for p, q, s, t in zip(a, b, c, d)))
    return out + [points[-1]]


def track(keys, t):
    """依時間內插：keys 是 {格: (值, …)}，經過每一個關鍵值，中間平滑。"""
    spots = sorted(keys)
    if t <= spots[0]:
        return keys[spots[0]]
    if t >= spots[-1]:
        return keys[spots[-1]]
    i = max(k for k, s in enumerate(spots) if s <= t)
    return r.mix(keys[spots[i]], keys[spots[i + 1]], m.ease((t - spots[i]) / (spots[i + 1] - spots[i])))


# ---------- 菜 ----------


def broccoli(parent, size=1.0):
    one = m.pivot(parent, name="花椰菜")
    m.sleeve([Vector((0, 0, z)) for z in (-0.1, -0.06, -0.01, 0.03)], [0.034, 0.032, 0.038, 0.055], m.paint("#b9d488", rough=0.55, soft=0.1), one, "梗")
    leaf = m.paint("#6ea257", rough=0.75, soft=0.1, grain=0.6, scale=70)
    for i, (turn, far, high, big) in enumerate([(0, 0, 0.075, 0.062)] + [(k * TAU / 6, 0.058, 0.04 + 0.01 * (k % 2), 0.047) for k in range(6)]):
        m.blob((big,) * 3, leaf, one, (far * math.cos(turn), far * math.sin(turn), high), p=2, n=24)
    one.scale = (size,) * 3
    return one


def coin(parent, wide=0.066):
    """一片紅蘿蔔：外圈深、中心淡。"""
    one = m.pivot(parent, name="紅蘿蔔片")
    m.disc(wide, 0.026, m.paint("#f08a3c", rough=0.42, coat=0.2, soft=0.1), one, (0, 0, 0), "Z", 0.5)
    for k in (-1, 1):
        m.disc(wide * 0.5, 0.003, m.paint("#f9b169", rough=0.45), one, (0, 0, k * 0.0135), "Z", 0.3)
    return one


def pepper(parent):
    one = m.pivot(parent, name="黃椒")
    path = [Vector((0.1 * math.cos(a), 0.1 * math.sin(a) - 0.06, 0)) for a in (math.radians(20 + 140 * i / 12) for i in range(13))]
    strip = m.sleeve(path, [0.017 + 0.013 * math.sin(math.pi * i / 12) ** 0.5 for i in range(13)], m.paint("#f7c93e", rough=0.3, coat=0.4, soft=0.1), one, "條")
    strip.scale = (1.1, 1.1, 1.25)
    return one


def mushroom(parent):
    one = m.pivot(parent, name="香菇")
    lathe(curve([(0, 0.062), (0.045, 0.052), (0.076, 0.016), (0.07, -0.008), (0.035, -0.004), (0.026, -0.03), (0.03, -0.062), (0, -0.068)], 5), m.paint("#eaddc8", rough=0.6, soft=0.1), one, seg=32, name="菇")
    return one


# ---------- 廚房 ----------


class Kitchen(Place):
    NAME = "kitchen"
    # 正面切菜、甩到左邊甩鍋、再到右邊攪湯。轉身前先往反方向蓄力，轉到了多轉一點再回正。
    YAW = [0] * 13 + [5, -12, -48, -74, -70] + [-68] * 12 + [-72, -50, 0, 50, 74, 70] + [68] * 8 + [71, 40, 6, -4]
    # 休息時手扶在砧板兩側，不壓到刀和紅蘿蔔。
    KEYS = ((-0.53, -1.03, 1.12), (0.65, -0.88, 1.11))
    FAR = 1.27  # 兩側的爐子和湯鍋離他多遠
    BOARD = 0.975  # 砧板表面
    # 鍋子：口的半徑、深度、鍋底離地；鍋底和爐頭之間留空，火焰畫在那裡。
    RIM, DEPTH, SEAT = 0.37, 0.19, 1.075
    # 鍋柄：從鍋心往他的右前方伸，前半段是握的地方。
    REINS = Vector((0.8, 0.6, 0)).normalized()

    def build(self):
        # 淺色的房間會把光彈來彈去，整個畫面發白；環境光收一點、主光集中一點，才有乾淨的影子。
        next(n for n in bpy.context.scene.world.node_tree.nodes if n.type == "BACKGROUND").inputs[1].default_value = 0.6
        key = bpy.data.objects["主光"].data
        key.size, key.energy = 6.5, 620
        self.room()
        self.counter(wood(*OAK, "round"), m.paint(WHITE, rough=0.55))
        self.hob = Vector((*self.spot(-self.SIDE, self.FAR), 0))
        self.stew = Vector((*self.spot(self.SIDE, self.FAR), 0))
        self.stove()
        self.pot()
        self.timer()
        self.tools()
        self.pan()
        self.dish()

    # ---------- 不會動的 ----------

    def room(self):
        back, split = 2.9, 0.7
        plane = lambda spots, mat, name: m.solid(spots, [(0, 1, 2, 3)], mat, self.root, name=name)
        # 只有兩個色塊：上面奶油色，下面的牆和地板是同一家的灰綠，交界只是輕輕一階；地板夠深，白色的桌身才站得出來。
        floor = plane([(-9, -9, 0), (9, -9, 0), (9, back, 0), (-9, back, 0)], m.paint("#9dab9f", rough=0.85), "地板")
        walls = [
            plane([(-9, back, 0), (9, back, 0), (9, back, split), (-9, back, split)], m.paint("#c1d2c6", rough=0.85), "下半牆"),
            plane([(-9, back, split), (9, back, split), (9, back, 7), (-9, back, 7)], m.paint("#eee8da", rough=0.85), "上半牆"),
        ]
        # 牆不擋光：輪廓光在牆的後面。牆和地板的反光也不照到別的東西，主角的顏色才會跟在辦公室裡一樣。
        for one in walls:
            one.visible_shadow = False
        for one in (floor, *walls):
            one.visible_diffuse = False
        self.hood((-1.75, 0.35, 2.42))
        self.shelf((2.42, back - 0.218, 1.08))

    def hood(self, at):
        """抽油煙機：直直的一圈邊，往上微微內凹地收到風管，邊上只有一圈細鋼環。"""
        base, white = m.pivot(self.root, at, "抽油煙機"), m.paint("#e5e2dc", rough=0.45, coat=0.12)
        slope = curve([(0.588, 0.11), (0.44, 0.195), (0.3, 0.3), (0.2, 0.42)], 8)
        lathe([(0, 0.05), (0.56, 0.05), (0.572, 0.004), (0.588, 0), (0.597, 0.004), (0.6, 0.012), (0.6, 0.098), (0.597, 0.106)] + slope + [(0.195, 0.43), (0.172, 0.434), (0.17, 0.44), (0.17, 3)], white, base, seg=128, name="罩子")
        m.tube([(0.6 * math.cos(TAU * k / 96), 0.6 * math.sin(TAU * k / 96), 0.03) for k in range(96)], 0.012, m.steel(), base, closed=True, name="鋼環")

    def shelf(self, at):
        base = m.pivot(self.root, at, "層板")
        m.slab((0.66, 0.17, 0.03), wood(*OAK, "x"), base, (0, 0, 0), 0.02, "板")
        white = m.paint(WHITE, rough=0.35, coat=0.3)
        for x in (-0.43, -0.09):
            lathe(curve([(0, 0.03), (0.07, 0.03), (0.075, 0.042), (0.125, 0.09), (0.148, 0.165), (0.138, 0.168), (0.112, 0.095), (0.06, 0.055), (0, 0.052)], 6), white, base, (x, 0, 0), name="碗")
        herb = m.pivot(base, (0.36, 0, 0.03), "香草")
        lathe(curve([(0, 0), (0.1, 0), (0.115, 0.02), (0.132, 0.19), (0.12, 0.195), (0.115, 0.165), (0, 0.165)], 6), white, herb, name="盆")
        m.disc(0.116, 0.02, m.paint("#5a463c", rough=0.95), herb, (0, 0, 0.165), "Z", 0.3, "土")
        # 羅勒：八片圓圓的大葉子，五片往外、三片朝上。
        leaf = m.paint("#74a566", rough=0.55, coat=0.15)
        for i in range(8):
            turn, lean, high, big = (i * TAU / 5 + 0.3, 1.25, 0.18, 1.0) if i < 5 else (i * TAU / 3 + 0.2, 0.78, 0.225, 0.9)
            one = m.pivot(herb, (0, 0, high))
            one.rotation_euler, one.scale = (lean, 0, turn), (big,) * 3
            m.blob((0.074, 0.014, 0.08), leaf, one, (0, 0, 0.098), p=2, n=32, bend=lambda v: (v[0], v[1] + 1.8 * v[0] ** 2 - 1.8 * v[2] ** 2, v[2]))
        base.scale = (1.25,) * 3

    def stove(self):
        base = m.pivot(self.root, (*self.hob[:2], self.TOP), "爐頭")
        black, iron = m.paint("#25272c", rough=0.3, coat=0.35), m.paint("#33363c", rough=0.5, metal=0.4)
        m.disc(0.33, 0.022, black, base, (0, 0, 0.004), "Z", 0.6, "面板")
        m.disc(0.165, 0.03, m.paint("#8f939b", rough=0.35, metal=0.9), base, (0, 0, 0.026), "Z", 0.4, "火圈")
        m.disc(0.12, 0.028, iron, base, (0, 0, 0.045), "Z", 0.5, "火蓋")
        # 四支腳架托著鍋底，鍋子才不是浮著的；站在鍋子底下、只彎一次，才不搶眼。
        for i in range(4):
            a = TAU * (i + 0.5) / 4
            m.tube([(q * math.cos(a), q * math.sin(a), z) for q, z in curve([(0.235, 0.01), (0.235, 0.09), (0.21, 0.139), (0.135, 0.146)], 6)], 0.02, iron, base, name="腳架")

    def pot(self):
        base, red = m.pivot(self.root, (*self.stew[:2], self.TOP), "湯鍋"), m.paint("#ff8a63", rough=0.32, coat=0.45)
        lathe([(0, 0.004), (0.25, 0.004)] + curve([(0.25, 0.004), (0.278, 0.016), (0.292, 0.05), (0.297, 0.27), (0.304, 0.286)], 6), red, base, seg=96, name="鍋身")
        lathe(curve([(0.304, 0.284), (0.306, 0.296), (0.294, 0.303), (0.28, 0.296), (0.274, 0.27), (0.27, 0.06), (0.2, 0.03), (0, 0.03)], 6), m.paint("#f7f0e4", rough=0.3, coat=0.4), base, seg=96, name="內側")
        soup = m.paint("#eab464", rough=0.18, coat=0.5, soft=0.1)
        lathe([(0, 0.205), (0.262, 0.205), (0.275, 0.21)], soup, base, name="湯")
        # 料浮在中間和鍋邊，木匙畫圈的那一圈空著，才不會穿過去。
        for x, y, what, turn in ((0.03, -0.01, coin, 0.3), (-0.055, 0.03, coin, -0.2), (0.09, 0.195, coin, 0.2), (-0.2, 0.09, None, 0), (-0.02, -0.06, None, 0), (0.06, -0.215, None, 0), (0.215, 0.06, None, 0), (-0.13, -0.18, None, 0)):
            if what:
                bit = what(base, 0.045)
                bit.location, bit.rotation_euler = (x, y, 0.206), (0.12, turn * 0.4, 0)
            else:
                m.blob((0.022,) * 3, m.paint("#8fb765", rough=0.4, coat=0.3), base, (x, y, 0.208), p=2, n=20)
        for k in (-1, 1):
            m.tube([(k * (0.285 + 0.075 * math.sin(a)), 0.085 * math.cos(a), 0.215 + 0.012 * math.sin(a)) for a in (math.pi * i / 16 for i in range(17))], 0.019, red, base, name="鍋耳")

    def timer(self):
        """圓圓的計時器，斜斜地面向鏡頭；右下角一顆紅燈，等你的時候由 hooks/ 讓它亮起來。"""
        at = Vector((*self.spot(39, 1.45), self.TOP))
        base, white = m.pivot(self.root, at, "計時器"), m.paint("#f3f1ec", rough=0.35, coat=0.3)
        self.dial = m.pivot(base, (0, 0, 0.118), "錶面")
        # 自己的 z 軸朝外：往鏡頭倒 30 度，再轉一點朝向中間。
        self.dial.rotation_euler = (math.radians(30), 0, math.radians(8))
        lathe([(0, -0.045), (0.12, -0.045)] + curve([(0.12, -0.045), (0.14, -0.035), (0.146, 0.0), (0.142, 0.032), (0.128, 0.044), (0.118, 0.04)], 6) + [(0.114, 0.034), (0, 0.034)], white, self.dial, name="殼")
        lathe([(0, 0), (0.112, 0), (0.118, 0.006), (0.118, 0.07), (0, 0.07)], m.paint("#d9d4cc", rough=0.5), base, (0, 0.012, 0), name="底座")
        grey = m.paint("#a9a59e", rough=0.6)
        for i in range(12):
            if i % 3 or i in (3,):
                continue
            a = math.pi / 2 - TAU * i / 12
            tick = m.slab((0.0035, 0.009 if i % 3 else 0.014, 0.001), grey, self.dial, (0.095 * math.cos(a), 0.095 * math.sin(a), 0.035), 0.0009, "刻度")
            tick.rotation_euler = (0, 0, a - math.pi / 2)
        hand = m.slab((0.006, 0.036, 0.004), m.paint("#3a3d45", rough=0.4), self.dial, (-0.018, 0.026, 0.039), 0.003, "指針")
        hand.rotation_euler = (0, 0, 0.6)
        m.disc(0.014, 0.012, m.paint("#3a3d45", rough=0.4), self.dial, (0, 0, 0.04), "Z", 0.4)
        self.lamp = (0.048, -0.048, 0.04)
        m.disc(0.034, 0.01, m.paint("#e2604a", rough=0.25, coat=0.5), self.dial, self.lamp, "Z", 0.5, "燈")

    # ---------- 會動的 ----------

    def tools(self):
        m.disc(0.42, 0.055, wood("#dcb181", "#c08f5b", "x", 26), self.root, (0, -1.24, self.TOP + 0.0275), "Z", 0.45, "砧板")
        # 刀：自己的 +x 指向刀尖、刀刃朝 -z，原點在握的地方。刀面不用金屬，不然會映出他的珊瑚色、混進手裡。
        self.knife = m.pivot(name="刀")
        shape = [(0.09, 0.034), (0.36, 0.032), (0.42, 0.024), (0.465, 0.008), (0.495, -0.014), (0.512, -0.04), (0.507, -0.056), (0.475, -0.076), (0.42, -0.089), (0.35, -0.095), (0.1, -0.095)]
        n = len(shape)
        verts = [(x, k * (0.007 if z > -0.03 else 0.0015), z) for k in (-1, 1) for x, z in shape]
        blade = m.solid(verts, [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))] + [(i, i + n, (i + 1) % n + n, (i + 1) % n) for i in range(n)], m.paint("#cfd6de", rough=0.5), self.knife, name="刀身")
        blade.data.polygons.foreach_set("use_smooth", [False] * len(blade.data.polygons))
        m.slab((0.15, 0.021, 0.032), m.paint("#34363d", rough=0.45, coat=0.15), self.knife, (-0.05, 0, 0.004), 0.018, "刀柄")
        m.slab((0.012, 0.022, 0.034), m.paint("#c9ccd2", rough=0.3, metal=1), self.knife, (0.095, 0, 0.004), 0.01, "刀頸")
        # 紅蘿蔔：切口朝右前方，尖端在左手底下。
        self.axis, self.cut = Vector((0.8, -0.6, 0)), Vector((-0.06, -1.22, self.BOARD))
        self.carrot = m.pivot(name="紅蘿蔔")
        body = [Vector((-0.27 * (1 - i / 14), 0, 0)) for i in range(15)]
        m.sleeve(body, [0.012 + 0.054 * (i / 14) ** 0.6 for i in range(15)], m.paint("#f08a3c", rough=0.42, coat=0.2, soft=0.1), self.carrot, "身")
        m.disc(0.033, 0.003, m.paint("#f9b169", rough=0.45), self.carrot, (0.001, 0, 0), "X", 0.3)
        # 尖的那一端垂下來貼著砧板。
        self.carrot.rotation_euler = (0, -0.17, math.atan2(self.axis.y, self.axis.x))
        self.slices = [coin(None) for _ in range(3)]
        self.done = m.pivot(name="切好的")
        for i, (x, y) in enumerate(((0.335, -1.225), (0.3, -1.285), (0.245, -1.33))):
            one = coin(self.done)
            one.location, one.rotation_euler = (x, y, self.BOARD + 0.014 + 0.008 * i), (-0.1 * i, 0.12 * i, 0)
        self.spoon = m.pivot(name="木匙")
        oak = wood("#d9ab74", "#bd8a52", "z", 40)
        m.sleeve([Vector((0, 0, z)) for z in (0.05, 0.12, 0.3, 0.55, 0.86, 0.875, 0.884)], [0.02, 0.018, 0.018, 0.021, 0.024, 0.018, 0.004], oak, self.spoon, "匙柄")
        m.blob((0.052, 0.016, 0.075), oak, self.spoon, (0, 0, 0.03), p=2.1, n=32)
        # 攪湯時跟在木匙後面的一道湯紋。
        self.wake = m.pivot(name="湯紋")
        trail = [math.radians(-125 + 112 * i / 16) for i in range(17)]
        line = m.sleeve([Vector((0.17 * math.cos(a), 0.17 * math.sin(a), 0)) for a in trail], [0.002 + 0.016 * (i / 16) ** 0.8 for i in range(17)], m.paint("#f8d795", rough=0.25, coat=0.4), self.wake, "紋")
        line.scale = (1, 1, 0.3)
        self.props += [self.knife, self.carrot, *self.slices, self.done, self.spoon, self.wake]

    def bowl(self, x, y):
        """鍋子內側在這裡的高度（鍋底是 0）。"""
        return self.DEPTH * min(1.1, (x * x + y * y) / (self.RIM * 0.985) ** 2)

    def rest_on(self, one, spot, lie):
        """菜放在這裡會不會穿過鍋底：量每一個頂點，穿過多少就墊高多少（往外推、滑到鍋邊的時候也算）。"""
        spots, lift = [lie @ (part.matrix_local @ v.co) for part in one.children for v in part.data.vertices], 0.0
        for push in (0, 0.5, 1):
            at = self.lying(spot, push)
            lift = max(lift, max(self.bowl(at.x + v.x, at.y + v.y) + 0.008 - at.z - v.z for v in spots))
        return Vector((spot.x, spot.y, spot.z + lift))

    def pan(self):
        """炒鍋：自己的原點在鍋底中央，-y 是離開他的方向，跟他面向爐子時的身體座標一樣。"""
        self.wok = m.pivot(name="炒鍋")
        deep, wide = self.DEPTH, self.RIM
        wall = [(q, deep * (q / wide) ** 2) for q in (0.0, 0.06, 0.12, 0.17, 0.22, 0.26, 0.3, 0.335, wide)]
        lathe([(q, z - 0.014) for q, z in wall], m.paint("#2a2c31", rough=0.42, coat=0.2), self.wok, seg=96, name="外側")
        lathe([(q * 0.985, z) for q, z in wall], m.paint("#3b3e45", rough=0.36, coat=0.25), self.wok, seg=96, name="內側")
        m.tube([(wide * 0.996 * math.cos(TAU * k / 32), wide * 0.996 * math.sin(TAU * k / 32), deep - 0.006) for k in range(32)], 0.011, m.paint("#565a63", rough=0.35, metal=0.5), self.wok, closed=True, name="鍋緣")
        line = lambda far, high: self.REINS * far + Vector((0, 0, deep + high))
        m.sleeve([line(*p) for p in ((0.345, -0.03), (0.4, -0.012), (0.45, 0.0))], [0.03, 0.022, 0.02], m.paint("#8f939b", rough=0.35, metal=0.9), self.wok, "接頭")
        m.sleeve([line(*p) for p in ((0.435, -0.003), (0.45, 0.001), (0.52, 0.012), (0.6, 0.022), (0.67, 0.027), (0.695, 0.028), (0.704, 0.028))], [0.014, 0.027, 0.03, 0.031, 0.033, 0.026, 0.006], m.paint("#2a2c31", rough=0.5, coat=0.1), self.wok, "鍋柄")
        self.grip = line(0.59, 0.02)
        # 每塊菜：是什麼、在鍋裡的位置（x、y、疊多高）、怎麼躺；甩一次換到另一個位置，甩兩次就回到原位。
        plan = (
            (broccoli, (-0.13, 0.07, 0.115), (0.35, -0.3, 0)), (broccoli, (0.13, -0.08, 0.12), (0.5, 0.3, 1)), (broccoli, (0.02, 0.15, 0.1), (-0.3, 0.2, 2)),
            (mushroom, (0.0, 0.0, 0.14), (1.15, 0.2, 0.3)), (mushroom, (-0.12, -0.12, 0.09), (0.8, -0.3, -0.8)),
            (pepper, (0.13, 0.08, 0.1), (0.5, 0.2, 2.4)), (pepper, (-0.02, -0.16, 0.09), (0.7, 0.0, 0.2)), (pepper, (-0.21, -0.03, 0.09), (0.3, 0.6, 1.2)),
            (coin, (0.05, -0.17, 0.12), (0.6, 0.2, 0)), (coin, (0.21, 0.02, 0.06), (0.2, -0.6, 0)), (coin, (-0.06, 0.05, 0.17), (0.35, 0.25, 0)),
        )
        self.food = []
        for i, (make, spot, lie) in enumerate(plan):
            one = make(None)
            one.rotation_mode = "QUATERNION"
            turn, away = m.Euler(lie).to_quaternion(), Vector((-spot[0] * 0.65, spot[1] * 0.85 + 0.03, spot[2] + 0.04))
            if i == 1:
                # 這朵花椰菜落在離鏡頭最遠的那一側，剛好蓋住新加的紅蘿蔔片。
                away = Vector((-0.12, 0.03, 0.13))
            self.food.append((one, self.rest_on(one, Vector(spot), turn), self.rest_on(one, away, turn), turn, i))
        for one in self.slices:
            one.rotation_mode = "QUATERNION"
        self.props += [self.wok, *(one for one, *_ in self.food)]

    def dish(self):
        """做好的菜：只有完成的時候端出來。"""
        self.plate = m.pivot(None, (0, -1.13, self.BOARD), "盤子")
        lathe(curve([(0, 0.004), (0.13, 0.004), (0.15, 0.012), (0.22, 0.036), (0.27, 0.058), (0.268, 0.066), (0.215, 0.05), (0.15, 0.03), (0, 0.026)], 6), m.paint("#f7f5f1", rough=0.25, coat=0.4), self.plate, seg=96, name="盤")
        for make, at, lie in (
            (broccoli, (-0.09, 0.03, 0.13), (0.3, -0.4, 0)), (broccoli, (0.09, 0.05, 0.13), (0.2, 0.4, 1)), (broccoli, (0.0, -0.06, 0.14), (0.7, 0, 2)),
            (mushroom, (0.0, 0.07, 0.17), (0.9, 0, 0.2)), (mushroom, (0.12, -0.05, 0.09), (0.9, 0.4, 0.8)),
            (pepper, (-0.12, -0.07, 0.07), (0.3, 0, 0.6)), (pepper, (0.08, -0.12, 0.06), (0.2, 0.1, -0.5)), (pepper, (-0.02, 0.0, 0.2), (0.4, 0.2, 0.2)),
            (coin, (-0.05, -0.13, 0.07), (0.6, 0, 0)), (coin, (0.16, 0.02, 0.06), (0.1, 0.5, 0)), (coin, (-0.17, 0.01, 0.06), (0.1, -0.5, 0)),
        ):
            one = make(self.plate)
            one.location, one.rotation_euler = at, lie
        self.plate.scale = (1.12,) * 3
        self.props.append(self.plate)

    # ---------- 道具怎麼擺 ----------

    # 每一格鍋子的位置（往他那邊、往上、鍋口外緣往下傾幾弧度）：先往外推、再往回勾，菜就飛起來；接住時沉一下。
    TOSS = {
        17: (0, 0, 0), 18: (-0.06, 0.05, 0.24), 19: (0.02, 0.12, -0.2), 20: (0.03, 0.12, -0.12), 21.4: (0, 0.09, 0), 22.6: (0, 0.09, 0.02), 23.2: (0, 0.05, 0.05),
        24: (-0.06, 0.05, 0.24), 25: (0.02, 0.12, -0.2), 26: (0.03, 0.11, -0.12), 27.2: (0, 0.07, 0), 28: (0, 0.05, 0), 29: (0, 0, 0),
    }
    PULL = 80 * 0.05**2  # 重力（每格每格），整場只有這一個值，拋得久的就飛得高

    def wok_at(self, t):
        y, z, tilt = track(self.TOSS, t)
        turn = Matrix.Rotation(math.radians(-self.SIDE), 4, "Z")
        return Matrix.Translation(Vector((*self.hob[:2], self.SEAT))) @ turn @ Matrix.Translation((0, y, z)) @ Matrix.Rotation(tilt, 4, "X")

    def lying(self, spot, push=0.0):
        """菜在鍋裡的位置；鍋子往外推的時候會滑到外緣那一側。"""
        x, y = spot.x * (1 - 0.15 * push), spot.y - 0.1 * push
        return Vector((x, y, self.bowl(x, y) + spot.z))

    def fry(self, t):
        """鍋子和菜在第 t 格的樣子。"""
        wok = self.wok_at(t)
        self.wok.matrix_world = wok
        for one, home, away, lie, i in self.food:
            # 每塊菜晚一點點起飛、晚一點點落下，飛得有高有低。
            spots, late, long = (home, away, home), 0.3 * ((i * 5) % 7) / 6, ((i * 4) % 11) / 10
            flights = ((19 + late, 22.5 + late + 1.1 * long), (25 + late, 27.9 + late + 0.7 * long))
            up = next((k for k, (a, b) in enumerate(flights) if a < t < b), None)
            if up is None:
                k = sum(t >= b for _, b in flights)
                a = flights[k][0] if k < 2 else 99
                push = m.ease(r.clamp((t - a + 2) / 2)) if k < 2 else 0
                one.location = wok @ self.lying(spots[k], push)
                one.rotation_quaternion = wok.to_quaternion() @ lie
                continue
            a, b = flights[up]
            p, q, u = self.wok_at(a) @ self.lying(spots[up], 1), self.wok_at(b) @ self.lying(spots[up + 1]), (t - a) / (b - a)
            one.location = p.lerp(q, u) + Vector((0, 0, 0.5 * self.PULL * (t - a) * (b - t)))
            # 往他那邊翻一圈，落下時剛好回到原來的樣子。
            spin = Quaternion(self.around(-self.SIDE, (1, 0, 0)), -TAU * u)
            one.rotation_quaternion = spin @ self.wok_at(a if u < 0.5 else b).to_quaternion() @ lie

    def spoon_at(self, t, lean=None):
        """木匙：下端、朝哪裡、畫到第幾度、攪得多用力。平常斜靠在鍋緣（lean 是往哪一側靠），攪的時候扶正畫一圈，再靠回去。"""
        lean = lean or Vector((-0.78, -0.6, 0)).normalized()
        foot, top = self.stew + lean * 0.07 + Vector((0, 0, 0.975)), self.stew + lean * 0.44 + Vector((0, 0, 1.47))
        w = m.ease(r.clamp((t - 35) / 1.6)) * m.ease(r.clamp((43.2 - t) / 1.6))
        a = math.atan2(lean.y, lean.x) + TAU * m.ease(r.clamp((t - 35.2) / 7.8)) ** 0.95
        ring = Vector((math.cos(a), math.sin(a), 0))
        foot = foot.lerp(self.stew + ring * 0.16 + Vector((0, 0, 1.0)), w)
        top = top.lerp(self.stew + lean * 0.2 + ring * 0.09 + Vector((0, 0, 1.56)), w)
        return foot, (top - foot).normalized(), a, w

    def stir(self, t, lean=None):
        """擺好木匙和湯紋，回傳握的地方：靠近上端，手才不會遮住鍋口。"""
        foot, up, a, w = self.spoon_at(t, lean)
        # 匙面跟著往鏡頭，攪的時候不會自轉。
        self.spoon.rotation_mode = "QUATERNION"
        self.spoon.rotation_quaternion = up.to_track_quat("Z", "Y")
        self.spoon.location = foot
        self.wake.location, self.wake.rotation_euler = self.stew + Vector((0, 0, self.TOP + 0.209)), (0, 0, a)
        m.show(self.wake, w > 0.5 and 36 < t < 43)
        return foot + up * 0.62

    def knife_pose(self, high):
        """刀的位置和角度：high 是 None 時躺在砧板上；0 是切到底、1 是舉到最高。"""
        if high is None:
            return Vector((0.34, -1.03, self.BOARD + 0.026)), (Matrix.Rotation(math.radians(168), 3, "Z") @ Matrix.Rotation(0.03, 3, "Y") @ Matrix.Rotation(math.radians(90), 3, "X")).to_quaternion()
        # 刀面朝著鏡頭這邊切，才看得到是一把刀。
        ahead = Vector((-0.8, -0.6, 0))
        turn = Matrix.Rotation(math.atan2(ahead.y, ahead.x), 3, "Z") @ Matrix.Rotation(math.radians(5) * high, 3, "Y")
        return self.cut - ahead * 0.33 + Vector((0, 0, 0.097 + 0.25 * high)), turn.to_quaternion()

    # 每一刀三格：切到底、抬到一半（切下來的那片倒下）、舉高（紅蘿蔔往前送）。
    CUTS = (2, 5, 8)

    def chop(self, f):
        """正面這一段：拿刀、切三下、放下刀、把切好的抓在手裡。f 是 -1～12（-1 是上一輪最後一格）。回傳兩隻手的位置。"""
        # (從, 到, 走到哪)：None 是躺在砧板上。
        a, b, u = {0: (None, 1, 0.55), 9: (0.5, None, 0.3)}.get(f, (None, None, 0) if f < 0 or f > 9 else ((0, 0.5, 1)[(f - 2) % 3], 1, 0))
        (p, x), (q, y) = self.knife_pose(a), self.knife_pose(b)
        # 拿起和放下時往右邊讓開一點，刀尖才不會碰到左手。
        spot, turn = p.lerp(q, u) + Vector((0.13, 0.05, 0.08)) * math.sin(math.pi * u), x.slerp(y, u)
        self.knife.rotation_mode = "QUATERNION"
        self.knife.location, self.knife.rotation_quaternion = spot, turn
        # 刀舉高的時候才往前送；不切的時候往後收，切口前面空出來，手才抓得到切好的。
        fed = {0: -0.03, 1: 0.034, 4: 0.034, 7: 0.034, 9: -0.05}.get(f, 0.0 if 0 < f < 9 else -0.08)
        self.carrot.location = self.cut + self.axis * fed + Vector((0, 0, 0.064))
        low = self.BOARD + 0.18
        scoop = self.cut + self.axis * 0.12 + Vector((-0.03, 0, 0.187))
        for j, one in enumerate(self.slices):
            age = f - self.CUTS[j]
            m.show(one, 0 <= age and f <= 11)
            if age < 0:
                continue
            u = min(1.0, age / 2)
            at, flat = self.axis * (0.03 + (0.13 - 0.045 * j) * m.ease(u)), self.BOARD + 0.015 + 0.012 * j
            one.location = Vector((self.cut.x + at.x, self.cut.y + at.y, self.BOARD + 0.066 + (flat - self.BOARD - 0.066) * u * u))
            if f == 11:
                # 手蓋上去，三片攏在手底下。
                one.location = one.location.lerp(Vector((scoop.x, scoop.y, flat)), 0.6)
            one.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(self.axis.lerp(Vector((0, 0, 1)), u).normalized())
        hold = self.cut - self.axis * (0.235 - fed * (0.6 if fed > 0 else 1)) + Vector((0, 0, 0.155))
        left = {10: Vector((-0.15, -1.15, 1.31)), 11: scoop, 12: scoop + Vector((-0.1, 0.1, 0.2))}.get(f, hold)
        right = spot + Vector((0, 0, 0.055))
        right.z = max(right.z, low - 0.01)
        if f > 10:
            right += Vector((0.01, 0.02, 0.09 * (f - 10)))
        return left, right

    def pour(self, t):
        """抓來的紅蘿蔔片從左手底下掉進鍋裡，跟著第一次甩鍋落到花椰菜後面；等完全蓋住了才收掉。"""
        for j, one in enumerate(self.slices):
            m.show(one, 17 <= t <= 24)
            turn = Quaternion((1, 0.4, 0), 0.4 + j * 0.3)
            top = Vector((-0.23 + 0.06 * j, 0.17 - 0.05 * j, 0.24 + 0.012 * j))
            last, a, b = self.rest_on(one, Vector((-0.17 + 0.03 * j, 0.04 + 0.02 * j, 0.03 + 0.015 * j)), turn), 19.1 + 0.1 * j, 22.9 + 0.1 * j
            if t < 17.5:
                one.location = self.wok_at(17) @ Vector((-0.23 + 0.06 * j, 0.17 - 0.03 * j, 0.375 + 0.02 * j))
                one.rotation_quaternion = turn
            elif t < a:
                one.location = self.wok_at(t) @ self.lying(top, 0.6)
                one.rotation_quaternion = turn
            elif t < b:
                p, q, u = self.wok_at(a) @ self.lying(top, 1), self.wok_at(b) @ self.lying(last), (t - a) / (b - a)
                one.location = p.lerp(q, u) + Vector((0, 0, 0.5 * self.PULL * (t - a) * (b - t)))
                one.rotation_quaternion = Quaternion(self.around(-self.SIDE, (1, 0, 0)), -TAU * u) @ turn
            else:
                one.location = self.wok_at(t) @ self.lying(last, m.ease(r.clamp((t - 23) / 2)))
                one.rotation_quaternion = turn

    def tidy(self, is_done=False):
        """每樣東西都放回原位；做好的時候，菜在盤子裡，砧板清空。"""
        self.fry(0)
        self.stir(0)
        hands = self.chop(-1)
        m.show(self.plate, is_done)
        m.show([self.knife, self.carrot, self.done, *(one for one, *_ in self.food)], not is_done)
        m.show(self.slices, False)
        return hands

    # ---------- 動 ----------

    # 左手撒完紅蘿蔔片，先高高地讓出鍋口、再放下來扶著桌邊：爐子座標裡的位置，高度從地面算。
    CLEAR = {17: (-0.2, 0.15, 1.68), 18: (-0.29, 0.22, 1.68), 19: (-0.42, 0.35, 1.61), 20: (-0.47, 0.42, 1.4), 21: (-0.47, 0.43, 1.2), 22: (-0.47, 0.43, 1.12)}

    def busy(self, f):
        lap, yaw = len(self.YAW), self.YAW[f]
        self.tidy()
        if f >= 46 or f <= 14:
            hands = self.chop(max(-1, min(12, f - lap if f >= 46 else f)))
            if f in (13, 14):
                hands = [spot + Vector((0, 0, 0.12)) for spot in hands]
        elif f <= 31:
            self.fry(f)
            self.pour(f)
            right = self.wok_at(f) @ self.grip + Vector((0, 0, 0.035))
            if f in (16, 30, 31):
                right.z += 0.14
            x, y, z = self.CLEAR[max(17, min(22, f))]
            left = self.hob + self.around(-self.SIDE, (x, y, z + {15: 0.1, 16: 0.06}.get(f, 0)))
            hands = (left, right)
        else:
            grab = self.stir(f)
            if f in (32, 33, 34, 44, 45):
                # 匙柄比手高，手從他自己這一側靠過去，不從柄的上頭穿下來。
                grab = grab - self.stew.normalized() * 0.24 + Vector((0, 0, 0.1))
            # 另一隻手收在身體後面那一側，不跟攪湯的手疊成一團。
            hands = (grab, self.around(yaw, (0.6, -0.2, 1.0)))
        # 伸手蓋住切好的那一格，手肘抬高，前臂才不會壓到紅蘿蔔。
        self.turn(f, [self.around(-yaw, spot) for spot in hands], **({"elbows": ((-0.2, 0.08, 0.24), (0.2, 0.08, 0.04))} if f == 11 else {}))

    def wait(self, t):
        self.tidy()
        super().wait(t)

    def calm(self, t):
        self.tidy()
        super().calm(t)

    def nap(self, t):
        self.tidy()
        # 頭會往右前方垂下來，木匙改靠到鍋子的外側。
        self.stir(0, Vector((0.75, 0.66, 0)).normalized())
        super().nap(t)

    def cheer(self, t):
        """手從鍋子的後面往上舉，才不會穿過鍋子和湯鍋。"""
        self.tidy(True)
        up = math.sin(t * math.pi)
        self.bot.pose(head=(-0.16, r.wave(t) * 0.05, 0), eyes="happy", tall=0.94 + 0.03 * up, hands=[(k * 1.2, 0.1, 1.8 + 0.2 * up) for k in (-1, 1)], elbows=((-0.25, 0.25, 0.1), (0.25, 0.25, 0.1)))

    def background(self, path):
        """拍背景時道具整個拿走；只是不入鏡的話，紅蘿蔔的橘色還是會映在空的砧板上。"""
        self.play("calm", 0)
        self.ghost(True)
        m.show(self.props, False)
        r.shoot(path)
        self.ghost(False)

    # ---------- 即時畫的東西在哪裡 ----------

    def places(self):
        """flame：爐頭火圈的中心、右緣、靠鏡頭那一緣（火焰沿著這個橢圓畫，墊在鍋子和主角後面）；steam：湯鍋上方蒸氣的起點和終點；
        timer：計時器紅燈的中心、右緣、上緣；wok：鍋子平放時鍋口的中心。"""
        bpy.context.view_layer.update()
        ring, x, y = self.TOP + 0.045, *self.hob[:2]
        lamp = lambda a, b: self.dial.matrix_world @ (Vector(self.lamp) + Vector((a, b, 0.005)))
        spots = {
            "flame": [(x, y, ring), (x + 0.165, y, ring), (x, y - 0.165, ring)],
            "steam": [(*self.stew[:2], self.TOP + 0.34), (self.stew.x + 0.05, self.stew.y, self.TOP + 1.05)],
            "timer": [lamp(0, 0), lamp(0.034, 0), lamp(0, 0.034)],
            "wok": [(x, y, self.SEAT + self.DEPTH)],
        }
        return {name: [self.flat(p) for p in some] for name, some in spots.items()}


if __name__ == "__main__":
    Kitchen.main()
