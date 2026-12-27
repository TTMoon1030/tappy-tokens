"""前方和右側操作位置的儀表：按鍵盤、點火鈕、轉盤、錶、軌跡球、推桿、保險開關、雷達、導航球。

做法：每個面板都是貼著桌面彎的一片，上面的儀表用 kit.mount 站在面板上，所以會跟著桌面一起傾斜。
圓角都直接算進網格裡，不用修改器，同樣的零件才能共用網格。
錶和刻度的方向以他為準：儀表座標的 +y（離開他的方向）是「上」，從鏡頭看是倒的，這是對的。
"""
import math

import bpy
import kit
from kit import m
from mathutils import Euler, Matrix, Vector

# 面板表面離桌面多高；操控台自己的零件最多凸起 0.012，面板要蓋得過去。
FACE = 0.021
INK = "#ddd5c6"
# 沒亮的燈：同一片暖白燈罩，只剩一點點底光，看起來像煙燻玻璃。
OFF, REST = (kit.WARM, 0.16), 0.25

_first = {}


def _clone(one, parent):
    """連同底下的零件再放一份。位置直接抄 matrix_basis：剛做好的零件還沒更新過場景，matrix_local 會是舊的。"""
    twin = one.copy()
    bpy.context.scene.collection.objects.link(twin)
    twin.parent = parent
    for child in one.children:
        _clone(child, twin)
    return twin


def _stamp(key, make, parent, at=(0, 0, 0), turn=0.0, scale=1.0):
    """同樣的零件第一次才真的做，之後共用網格。"""
    if key in _first:
        base = _clone(_first[key], parent)
    else:
        base = _first[key] = m.pivot(parent, name=str(key[0]))
        make(base)
    base.location, base.rotation_euler, base.scale = at, (0, 0, turn), (scale,) * 3
    return base


# ---------- 材質 ----------


def ink(tone=INK):
    """印在面板上的刻度。"""
    return m.paint(tone, rough=0.55)


# 燈罩的三段顏色：正中間、中段、邊緣。邊緣要深、偏黃，才像燈泡在有色塑膠後面，也不會跟主角的珊瑚色混在一起。
GLOW = {
    kit.AMBER: ("#ffeab0", "#ffb22e", "#c46a08"),
    kit.WARM: ("#fffdf6", "#ffedcb", "#d29a50"),
    kit.MINT: ("#e0fff0", "#5fdcae", "#127a58"),
}


# 按鍵的窗片比燈罩平，後面是一整片導光板，亮度比較均勻。
PANE = {
    kit.AMBER: ("#ffc45c", "#ffa92c", "#c9710c"),
    kit.WARM: ("#fff3da", "#ffe4b6", "#cf9c58"),
    kit.MINT: ("#a6f2d2", "#58d6a8", "#1c8a63"),
}


def lens(tone=kit.AMBER, power=2.0, flat=False):
    """背光的燈罩：燈在正中間後面，所以中間亮、邊緣深，才不會像一塊色紙。flat 是按鍵用的平窗片。"""
    key = ("lens", tone, power, flat)
    if key in m._made:
        return m._made[key]
    mat = bpy.data.materials.new(f"燈罩-{tone}-{power}")
    mat.use_nodes = True
    nodes, links, skin = kit._nodes(mat)
    hot, mid, rim = (m.rgb(one) for one in (PANE if flat else GLOW)[tone])
    skin.inputs["Base Color"].default_value = tuple(c * 0.12 for c in mid[:3]) + (1,)
    skin.inputs["Roughness"].default_value = 0.42 if flat else 0.3
    skin.inputs["Coat Weight"].default_value, skin.inputs["Coat Roughness"].default_value = (0.3, 0.16) if flat else (0.7, 0.06)
    where, split = nodes.new("ShaderNodeTexCoord"), nodes.new("ShaderNodeSeparateXYZ")
    links.new(where.outputs["Generated"], split.inputs[0])
    far = []
    for axis in split.outputs[:2]:
        side = kit._math(nodes, links, "ABSOLUTE", kit._math(nodes, links, "MULTIPLY", kit._math(nodes, links, "SUBTRACT", axis, 0.5), 2.0))
        far.append(kit._math(nodes, links, "POWER", side, 2.4))
    away = kit._math(nodes, links, "POWER", kit._math(nodes, links, "ADD", *far), 1 / 2.4)
    ramp = nodes.new("ShaderNodeValToRGB")
    links.new(away, ramp.inputs[0])
    dots = ramp.color_ramp.elements
    ramp.color_ramp.interpolation = "EASE"
    dots[0].position, dots[0].color = 0.0, hot
    dots[1].position, dots[1].color = 1.0, tuple(c * 0.6 for c in rim[:3]) + (1,)
    dots.new(0.55).color = mid
    links.new(ramp.outputs[0], skin.inputs["Emission Color"])
    skin.inputs["Emission Strength"].default_value = power
    m._made[key] = mat
    return mat


def beacon():
    """點火鈕的燈罩：整個駕駛艙最亮的一點。鏡頭看到的亮度要留得住聚光紋，照到手和護圈的光另外再強一些。"""
    if "beacon" in m._made:
        return m._made["beacon"]
    mat = lens(kit.AMBER, 4.0).copy()
    nodes, links, skin = kit._nodes(mat)
    ramp = next(n for n in nodes if n.type == "VALTORGB")
    dots = ramp.color_ramp.elements
    # 越往外越暗也越橘。邊緣要是跟中心一樣亮，會被沖成粉橘，跟主角的珊瑚色混在一起。
    for dot, at, tone, much in zip(dots, (0.22, 0.5, 0.95), ("#fff2c8", "#ffb52e", "#ff8a0a"), (1.0, 0.5, 0.2)):
        dot.position, dot.color = at, tuple(c * much for c in m.rgb(tone)[:3]) + (1,)
    path, power = nodes.new("ShaderNodeLightPath"), nodes.new("ShaderNodeMix")
    power.inputs[2].default_value, power.inputs[3].default_value = 36.0, 4.0
    links.new(path.outputs["Is Camera Ray"], power.inputs[0])
    links.new(power.outputs[0], skin.inputs["Emission Strength"])
    m._made["beacon"] = mat
    return mat


def disc_steel():
    """大片的車削鋼盤：紋路淺一點，遠看才不會變成雜點；加工感交給真的刻進去的溝。"""
    return kit.brushed("#cfcdc9", 0.32, "spin", 0.04)


def guard_red():
    """保險蓋的紅：烤漆，不是亮面塑膠。"""
    return m.paint("#a8221a", rough=0.4, coat=0.25)


def bubble():
    """導航球的玻璃殼：越靠邊緣玻璃越厚，看穿過去就越深。"""
    if "bubble" in m._made:
        return m._made["bubble"]
    mat = bpy.data.materials.new("導航球玻璃")
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    nodes.clear()
    see, shine, edge, thick, ramp, both, out = (nodes.new(f"ShaderNode{one}") for one in ("BsdfTransparent", "BsdfGlossy", "Fresnel", "LayerWeight", "ValToRGB", "MixShader", "OutputMaterial"))
    edge.inputs["IOR"].default_value, thick.inputs["Blend"].default_value = 1.45, 0.5
    shine.inputs["Roughness"].default_value = 0.012
    dots = ramp.color_ramp.elements
    dots[0].position, dots[0].color = 0.35, (1, 1, 1, 1)
    dots[1].position, dots[1].color = 0.9, m.rgb("#1a6e60")
    links.new(thick.outputs["Facing"], ramp.inputs[0])
    links.new(ramp.outputs[0], see.inputs["Color"])
    links.new(edge.outputs[0], both.inputs[0])
    links.new(see.outputs[0], both.inputs[1])
    links.new(shine.outputs[0], both.inputs[2])
    links.new(both.outputs[0], out.inputs[0])
    m._made["bubble"] = mat
    return mat


def keycap():
    """鍵帽的外框：深色的硬塑膠，帶一點暖。"""
    return m.paint("#3a352f", rough=0.46, coat=0.12)


def plate_metal():
    """面板的深色金屬：比桌面暗兩階，帶一點暖。"""
    return kit.brushed("#77716a", 0.42, "round", 0.08)


def face_metal(how="y"):
    """面板上再疊一片的小面板：介於桌面和面板之間。"""
    return kit.brushed("#a29b92", 0.36, how, 0.08)


def face_paint():
    """錶面：奶油色，燈藏在邊框裡，所以外圈比中間亮一點。"""
    key = ("錶面",)
    if key in m._made:
        return m._made[key]
    mat = m.paint("#f0dcb4", rough=0.55, glow=0.3, coat=0.01)
    nodes, links, skin = kit._nodes(mat)
    where, away, ramp = nodes.new("ShaderNodeTexCoord"), nodes.new("ShaderNodeTexGradient"), nodes.new("ShaderNodeValToRGB")
    place = nodes.new("ShaderNodeMapping")
    away.gradient_type = "SPHERICAL"
    place.vector_type, place.inputs["Location"].default_value, place.inputs["Scale"].default_value = "POINT", (-1, -1, 0), (2, 2, 0)
    links.new(where.outputs["Generated"], place.inputs[0])
    links.new(place.outputs[0], away.inputs[0])
    links.new(away.outputs[0], ramp.inputs[0])
    dots = ramp.color_ramp.elements
    dots[0].color, dots[1].color = m.rgb("#ffe3ae"), m.rgb("#c79a5c")
    dots[1].position = 0.75
    links.new(ramp.outputs[0], skin.inputs["Emission Color"])
    m._made[key] = mat
    return mat


def plasma(r):
    """導航球裡面的光：真的有體積的一團發光雲氣，中間濃，過了三分之二就幾乎全暗，所以看得穿、有深度。"""
    mat = bpy.data.materials.new("導航球的光")
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    nodes.clear()
    where, long, cloud, ramp, glow, murk, both, out = (nodes.new(f"ShaderNode{one}") for one in ("TexCoord", "VectorMath", "TexNoise", "ValToRGB", "Emission", "VolumeAbsorption", "AddShader", "OutputMaterial"))
    long.operation = "LENGTH"
    links.new(where.outputs["Object"], long.inputs[0])
    links.new(where.outputs["Object"], cloud.inputs["Vector"])
    cloud.inputs["Scale"].default_value, cloud.inputs["Detail"].default_value, cloud.inputs["Distortion"].default_value = 11.0, 5.0, 2.2
    away = kit._math(nodes, links, "DIVIDE", long.outputs["Value"], r)
    links.new(away, ramp.inputs[0])
    dots = ramp.color_ramp.elements
    dots[0].position, dots[0].color = 0.05, m.rgb("#dcfff0")
    dots[1].position, dots[1].color = 0.72, m.rgb("#06382c")
    dots.new(0.3).color, dots.new(0.5).color = m.rgb("#6ee6c4"), m.rgb("#1f9480")
    thin = kit._math(nodes, links, "POWER", kit._math(nodes, links, "MAXIMUM", kit._math(nodes, links, "SUBTRACT", 1.0, away), 0.0), 1.9)
    wisp = kit._math(nodes, links, "POWER", kit._math(nodes, links, "MULTIPLY", cloud.outputs[0], 1.75), 4.0)
    links.new(ramp.outputs[0], glow.inputs["Color"])
    links.new(kit._math(nodes, links, "ADD", kit._math(nodes, links, "MULTIPLY", thin, kit._math(nodes, links, "ADD", 4.6, kit._math(nodes, links, "MULTIPLY", wisp, 26.0))), 0.4), glow.inputs["Strength"])
    murk.inputs["Color"].default_value, murk.inputs["Density"].default_value = m.rgb("#5fc4b4"), 3.6
    links.new(glow.outputs[0], both.inputs[0])
    links.new(murk.outputs[0], both.inputs[1])
    links.new(both.outputs[0], out.inputs["Volume"])
    return mat


# ---------- 造形 ----------


def soften(line, b=0.004, n=4):
    """把折線的每個轉角換成小圓弧。圓弧兩旁各多補一點，平的面才會真的平，亮邊只留在稜線上。
    點可以寫成 (x, y, 這個角的圓角)。"""
    spots = [Vector(p[:2]) for p in line]
    made = [spots[0]]
    for i in range(1, len(spots) - 1):
        here, back, ahead = spots[i], spots[i - 1] - spots[i], spots[i + 1] - spots[i]
        size = line[i][2] if len(line[i]) > 2 else b
        if back.length < 1e-6 or ahead.length < 1e-6 or size <= 0 or back.angle(ahead) > math.radians(168):
            made.append(here)
            continue
        cut = min(size / math.tan(back.angle(ahead) / 2), 0.46 * back.length, 0.46 * ahead.length)
        one, two = here + back.normalized() * cut, here + ahead.normalized() * cut
        if back.length > cut * 3.2:
            made.append(here + back.normalized() * cut * 1.3)
        made += [one * (1 - t) ** 2 + here * 2 * t * (1 - t) + two * t * t for t in (k / n for k in range(n + 1))]
        if ahead.length > cut * 3.2:
            made.append(here + ahead.normalized() * cut * 1.3)
    made.append(spots[-1])
    return [tuple(p) for p in made]


def turned(profile, mat, parent=None, at=(0, 0, 0), seg=64, b=0.004, name="車件"):
    return kit.lathe(soften(profile, b), mat, parent, at, seg, name=name)


def groove(r, z, wide=0.003, deep=0.0015):
    """車刀刻的一圈細溝，接在 turned 的輪廓裡（由外往內）。"""
    return [(r + wide / 2, z, 0), (r + wide * 0.28, z - deep, 0), (r - wide * 0.28, z - deep, 0), (r - wide / 2, z, 0)]


def outline(a, b, r, nu=1, nv=1, steps=5):
    """圓角長方形，逆時針；直線的部分切成幾段，彎到桌面上時才會貼合。"""
    r = max(1e-4, min(r, a - 1e-5, b - 1e-5))
    corners = [(a - r, b - r, 0), (r - a, b - r, 90), (r - a, r - b, 180), (a - r, r - b, 270)]
    arcs = [[(x + r * math.cos(math.radians(s + 90 * i / steps)), y + r * math.sin(math.radians(s + 90 * i / steps))) for i in range(steps + 1)] for x, y, s in corners]
    spots = []
    for i, one in enumerate(arcs):
        (x0, y0), (x1, y1), n = one[-1], arcs[(i + 1) % 4][0], nv if i % 2 else nu
        spots += one + [(x0 + (x1 - x0) * k / n, y0 + (y1 - y0) * k / n) for k in range(1, n)]
    return spots


def shell(size, profile, mat, parent=None, at=(0, 0, 0), r=0.02, bend=None, nu=1, nv=1, fill=None, dome=0.0, steps=5, name="殼"):
    """圓角長方形的殼：profile 是 (往內縮多少, 高度)，從外側底部往上、再往內。
    fill：None 是只有框；flat 往中線封起來（貼著桌面彎的面板用）；dome 往中心封起來，可以微微鼓起。"""
    a, b = size
    rings = [[(x, y, h) for x, y in outline(a - d, b - d, r - d, nu, nv, steps)] for d, h in profile]
    if fill == "flat":
        rings += [[(x, y * s, h) for x, y, h in rings[-1]] for s in (0.8, 0.6, 0.4, 0.2, 0.0)]
    elif fill == "dome":
        rings += [[(x * s, y * s, h + dome * (1 - s ** 2.2)) for x, y, h in rings[-1]] for s in (0.93, 0.8, 0.6, 0.35, 0.12, 0.002)]
    verts = [bend(*p) if bend else p for one in rings for p in one]
    return kit.crisp(m.solid(verts, m.grid(len(rings), len(rings[0]), True), mat, parent, at, name))


def bent(angle, far):
    """把平的座標貼到桌面上：u 沿著圓弧（跟 kit.mount 的 +x 同方向）、v 往外、h 垂直桌面。"""
    held = {}

    def place(u, v, h):
        key = (round(u, 5), round(v, 5))
        if key not in held:
            a, q, e = angle - math.degrees(u / far), far + v, 0.01
            here = Vector((*kit.spot(a, q)[:2], kit.top(a, q)))
            out = Vector((*kit.spot(a, q + e)[:2], kit.top(a, q + e))) - Vector((*kit.spot(a, q - e)[:2], kit.top(a, q - e)))
            side = Vector((*kit.spot(a - 0.3, q)[:2], kit.top(a - 0.3, q))) - Vector((*kit.spot(a + 0.3, q)[:2], kit.top(a + 0.3, q)))
            held[key] = here, side.cross(out).normalized()
        here, up = held[key]
        return here + up * h

    return place


def sector(root, a0, a1, r0, r1, profile, mat, r=0.02, fill=None, dome=0.0, name="扇形"):
    """沿著圓弧的一塊：從 a0 度到 a1 度、半徑 r0 到 r1。"""
    far = (r0 + r1) / 2
    a, b = math.radians(a1 - a0) / 2 * far, (r1 - r0) / 2
    return shell((a, b), profile, mat, root, r=r, bend=bent((a0 + a1) / 2, far), nu=max(2, int((a1 - a0) / 1.5)), nv=max(2, int((r1 - r0) / 0.06)), fill=fill, dome=dome, name=name)


def knurl(r, low, high, mat, parent, teeth=48, deep=0.004, b=0.005, inner=0.0, name="滾花"):
    """滾花的圓柱：一圈細齒，上緣倒角，頂面收到 inner。"""
    rows = [(0, low), (0, high - b), (b * 0.35, high - b * 0.35), (b, high)]
    shape = [(0.0, 0.0), (0.22, 1.0), (0.5, 1.0), (0.72, 0.0)]
    verts = []
    for cut, z in rows + [(None, high)]:
        for k in range(teeth):
            for at, tall in shape:
                a = m.TAU * (k + at) / teeth
                q = max(1e-4, inner) if cut is None else r - cut - deep * (1 - tall)
                verts.append((q * math.cos(a), q * math.sin(a), z))
    return kit.crisp(m.solid(verts, m.grid(5, teeth * 4, True), mat, parent, name=name), 24)


def bars(spots, mat, parent, z=0.0, high=0.0012, name="刻度"):
    """一次做很多條小刻度：(中心 x, 中心 y, 半寬, 半長, 順時針轉幾度)。"""
    verts, faces = [], []
    for x, y, w, h, turn in spots:
        c, s, n = math.cos(math.radians(turn)), math.sin(math.radians(turn)), len(verts)
        verts += [(x + i * w * c + j * h * s, y - i * w * s + j * h * c, z + q) for q in (0, high) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        faces += [tuple(n + k for k in f) for f in ((4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7))]
    one = m.solid(verts, faces, mat, parent, name=name)
    one.data.polygons.foreach_set("use_smooth", [False] * len(faces))
    return one


def dial(parent, r0, r1, start, end, n, mat, z, wide=0.0022, every=5, short=0.5):
    """圓形刻度：角度從正上方順時針算。每 every 條一條長的。"""
    spots = []
    for i in range(n):
        a = start + (end - start) * i / (n - 1)
        inner = r0 if i % every == 0 else r1 - (r1 - r0) * short
        mid, half = (inner + r1) / 2, (r1 - inner) / 2
        spots.append((mid * math.sin(math.radians(a)), mid * math.cos(math.radians(a)), wide if i % every == 0 else wide * 0.62, half, a))
    return bars(spots, mat, parent, z)


def band(parent, r0, r1, start, end, mat, z, name="弧"):
    """平平的一段圓弧色帶。"""
    n = max(4, int(abs(end - start) / 5))
    verts = [(r * math.sin(math.radians(a)), r * math.cos(math.radians(a)), z) for r in (r1, r0) for a in (start + (end - start) * i / n for i in range(n + 1))]
    return m.solid(verts, [f[::-1] if end < start else f for f in m.grid(2, n + 1, False)][::1], mat, parent, name=name)


def pipe(points, radii, mat, parent=None, at=(0, 0, 0), n=12, name="管"):
    """細管子，兩端封口；圈數比 kit 的少，才放得下很多條。"""
    verts, a = [], None
    points = [Vector(p) for p in points]
    radii = radii if isinstance(radii, (list, tuple)) else [radii] * len(points)
    for i, (p, r) in enumerate(zip(points, radii)):
        ahead = (points[min(i + 1, len(points) - 1)] - points[max(i - 1, 0)]).normalized()
        a = ahead.orthogonal() if a is None else a - ahead * a.dot(ahead)
        a.normalize()
        b = ahead.cross(a).normalized()
        verts += [p + (a * math.cos(m.TAU * k / n) + b * math.sin(m.TAU * k / n)) * r for k in range(n)]
    faces = m.grid(len(points), n, True) + [tuple(range(n))[::-1], tuple(range(len(verts) - n, len(verts)))]
    return kit.crisp(m.solid(verts, faces, mat, parent, at, name))


def torus(r, thick, mat, parent=None, at=(0, 0, 0), seg=96, n=14, name="圈"):
    verts = [((r + thick * math.cos(m.TAU * k / n)) * math.cos(m.TAU * i / seg), (r + thick * math.cos(m.TAU * k / n)) * math.sin(m.TAU * i / seg), thick * math.sin(m.TAU * k / n)) for k in range(n + 1) for i in range(seg)]
    return m.solid(verts, m.grid(n + 1, seg, True), mat, parent, at, name)


def sideways(points, wide, mat, parent, at=(0, 0, 0), round_=0.003, name="側板"):
    """把 (y, z) 的側面輪廓往 x 方向拉出寬度，中心對齊 x=0。"""
    one = kit.plate(points, wide * 2, mat, parent, round_=round_, name=name)
    # 輪廓的 x、y 變成物體的 y、z，厚度變成 x。
    one.matrix_local = Matrix.Translation(Vector(at) - Vector((wide, 0, 0))) @ Matrix(((0, 0, 1), (1, 0, 0), (0, 1, 0))).to_4x4() @ Matrix.Translation((0, 0, wide))
    return one


# ---------- 小零件 ----------


def led(parent, at, tone=kit.AMBER, r=0.011, power=2.4):
    def make(f):
        turned([(r * 1.7, 0), (r * 1.7, 0.005), (r * 1.3, 0.008), (r * 1.05, 0.006), (r * 1.05, 0)], kit.steel(), f, seg=24, b=0.0015, name="燈座")
        turned([(r * 1.05, 0.002), (r * 1.02, 0.006), (r * 0.8, 0.0105), (r * 0.42, 0.0128), (0, 0.0135)], lens(tone, power), f, seg=20, b=0.002, name="小燈")

    return _stamp(("小燈", tone, r, power), make, parent, at)


def button(parent, at, tone=kit.WARM, r=0.034, power=2.5):
    """圓形的燈鈕：兩段式的鋼圈、一圈黑縫、微微鼓起的燈罩。"""

    def make(f):
        turned([(r * 1.52, 0), (r * 1.52, 0.008), (r * 1.36, 0.013), (r * 1.34, 0.022), (r * 1.14, 0.024), (r * 1.1, 0.004)], kit.steel(), f, seg=48, b=0.0025, name="鈕圈")
        turned([(r * 1.12, 0.005), (0, 0.005)], kit.dark(), f, seg=32, name="縫")
        turned([(r, 0.004), (r, 0.027, 0.006), (r * 0.6, 0.0315), (r * 0.25, 0.0335), (0, 0.034)], lens(tone, power), f, seg=40, name="燈罩")

    return _stamp(("燈鈕", tone, r, power), make, parent, at)


def toggle(parent, at, up=True, scale=1.0, marks=True):
    """撥動開關：墊片、六角螺帽、螺紋套筒、球頭和撥桿。"""

    def make(f):
        turned([(0.038, 0), (0.038, 0.004), (0.02, 0.0045)], kit.steel(), f, seg=40, b=0.0015, name="墊片")
        kit.lathe(soften([(0.0265, 0.004), (0.031, 0.007), (0.031, 0.0165), (0.0265, 0.0195), (0.018, 0.0195)], 0.0012), kit.steel(), f, seg=6, name="螺帽")
        thread = [(0.0185, 0.019)] + [(0.0185 - 0.0022 * (i % 2), 0.02 + 0.0021 * i) for i in range(9)] + [(0.0165, 0.04), (0.012, 0.0405), (0.012, 0.03)]
        kit.lathe(thread, kit.steel(), f, seg=28, name="螺紋")
        turned([(0.0125, 0.028), (0.0135, 0.036), (0.011, 0.045), (0.006, 0.049), (0, 0.05)], kit.dark(), f, seg=24, name="球座")
        arm = m.pivot(f, (0, 0, 0.036), "撥桿")
        turned([(0.0075, 0), (0.0072, 0.025, 0.02), (0.0125, 0.082, 0.02), (0.0135, 0.098, 0.01), (0.0085, 0.109, 0.006), (0, 0.111)], kit.steel(), arm, seg=24, name="桿")
        arm.rotation_euler = Euler((math.radians(-21 if up else 21), 0, 0))

    one = _stamp(("撥動開關", up), make, parent, at, 0, scale)
    if marks:
        def print_(f):
            band(f, 0.0062, 0.0088, 0, 360, ink(), 0.0006)
            bars([(0, -0.116, 0.0016, 0.008, 0)], ink(), f, 0, 0.0008)
        _stamp(("開關記號",), print_, parent, (at[0], at[1] + 0.058 * scale, at[2]), 0, scale)
    return one


def knob(parent, at, r=0.075, high=0.085, turn=0.0, ticks=11, marks=True):
    """滾花旋鈕：黑色裙邊、直紋鋼身、車出來的頂蓋、一條白色指標。"""
    if marks:
        def scale(f):
            dial(f, r * 1.3, r * 1.52, -135, 135, ticks, ink(), 0, 0.0026, (ticks - 1) // 2)
            band(f, r * 1.25, r * 1.27, -135, 135, ink(), 0.0008)
        _stamp(("旋鈕刻度", r, ticks), scale, parent, at)

    def make(f):
        turned([(r * 1.17, 0), (r * 1.17, high * 0.1), (r * 1.06, high * 0.24), (0, high * 0.24)], m.paint("#24252a", rough=0.42, metal=0.6, coat=0.2), f, seg=64, b=0.003, name="裙邊")
        knurl(r, high * 0.22, high * 0.93, kit.steel(), f, 44, r * 0.05, r * 0.09, r * 0.84, "滾花")
        turned([(r * 0.855, high * 0.9), (r * 0.855, high * 0.935), (r * 0.8, high * 0.9), (r * 0.79, high * 0.9), (r * 0.77, high * 0.985), (r * 0.735, high), (r * 0.7, high * 0.985), (r * 0.69, high * 0.95)], kit.steel(), f, seg=64, b=0.0022, name="頂蓋")
        # 頂蓋中間嵌一片深色的，白色指標才看得清楚。
        turned([(r * 0.7, high * 0.957), (r * 0.35, high * 0.95), (0, high * 0.947)], kit.brushed("#4d4b4c", 0.34, "spin", 0.07), f, seg=64, b=0, name="嵌片")
        bars([(0, r * 0.4, r * 0.036, r * 0.27, 0)], m.paint("#fff6e6", rough=0.4, glow=0.6), f, high * 0.94, high * 0.035, "指標")

    return _stamp(("旋鈕", r, high), make, parent, at, -math.radians(turn))


# 錶面上的色帶是印的，不發光；琥珀色壓深，在奶油底上才不會變成粉橘。
ZONE = {kit.AMBER: "#c86a0a", kit.MINT: "#2c9a72"}


def gauge(parent, at, r=0.17, value=0.6, small=None, arcs=((150, 118, kit.MINT), (-60, -128, kit.AMBER))):
    """指針錶：鋼框、斜面內圈、奶油色錶面、玻璃。small 是小錶盤的指針位置。"""
    f = m.pivot(parent, at, "指針錶")
    cream = face_paint()
    black = m.paint("#191511", rough=0.5)
    turned([(r * 1.09, -0.01), (r * 1.09, 0.008), (r * 1.0, 0.012)], kit.gunmetal("spin"), f, seg=96, b=0.003, name="錶座")
    turned([(r * 1.03, 0.004), (r * 1.03, 0.03), (r * 0.985, 0.046), (r * 0.9, 0.05), (r * 0.855, 0.04), (r * 0.845, 0.034)], disc_steel(), f, seg=128, b=0.005, name="錶框")
    turned([(r * 0.85, 0.04), (r * 0.79, 0.013), (r * 0.785, 0.01)], m.paint("#2a2622", rough=0.5, metal=0.4), f, seg=96, b=0.001, name="內圈")
    q = r * 0.79
    turned([(q, 0.011), (0, 0.011)], cream, f, seg=64, b=0, name="錶面")
    dial(f, q * 0.76, q * 0.93, -130, 130, 41, black, 0.011, 0.0021 * r / 0.17, 5, 0.5)
    band(f, q * 0.945, q * 0.96, -130, 130, black, 0.0114)
    for start, end, tone in arcs:
        band(f, q * 0.66, q * 0.71, min(start, end), max(start, end), m.paint(ZONE[tone], rough=0.55), 0.0114)
    if small is not None:
        # 小錶盤放在正下方（靠近他那一側），那裡沒有刻度。
        s = m.pivot(f, (0, -q * 0.47, 0.0112), "小錶盤")
        turned([(q * 0.27, 0), (q * 0.27, 0.0012), (q * 0.245, 0.0012), (q * 0.245, 0.0003), (0, 0.0003)], black, s, seg=48, b=0, name="小錶圈")
        turned([(q * 0.243, 0.0006), (0, 0.0006)], m.paint("#e9cf9f", rough=0.5, glow=0.35), s, seg=40, b=0, name="小錶面")
        dial(s, q * 0.17, q * 0.225, 0, 330, 12, black, 0.0006, 0.0014, 3, 0.55)
        bars([(math.sin(math.radians(small)) * q * 0.07, math.cos(math.radians(small)) * q * 0.07, 0.0016, q * 0.12, small)], black, s, 0.0022)
    hand = m.pivot(f, (0, 0, 0.018), "指針")
    kit.plate([(-0.011 * r / 0.17, -q * 0.2), (0.011 * r / 0.17, -q * 0.2), (0.0062 * r / 0.17, 0), (0.0015, q * 0.86), (-0.0015, q * 0.86), (-0.0062 * r / 0.17, 0)], 0.0032, black, hand, round_=0.0008, name="針")
    hand.rotation_euler = (0, 0, -math.radians(-130 + 260 * value))
    turned([(r * 0.085, 0.01), (r * 0.085, 0.024), (r * 0.06, 0.029), (0, 0.03)], kit.steel(), f, seg=32, b=0.002, name="軸心")
    turned([(r * 0.86, 0.038), (r * 0.6, 0.044), (r * 0.3, 0.047), (0, 0.048)], kit.clear("#fff4e0", 0.03, 0.02), f, seg=64, b=0, name="錶玻璃")
    return f


# 掀到這麼開，鏡頭才看得到蓋子後面的撥桿；只開到 100 度的話，從鏡頭看就跟蓋著的一樣。
OPEN = 125


def guard(parent, at, opened=False):
    """保險開關：平常蓋著，掀開紅蓋才撥得到裡面的開關。轉軸在離他遠的那一側，蓋子往外掀，不會擋在他和開關中間。"""
    f = m.pivot(parent, at, "保險開關")
    f.rotation_euler.z = math.pi

    def seat(b):
        shell((0.074, 0.108), soften([(0, -0.012), (0, 0.011), (0.03, 0.011)], 0.004), kit.gunmetal("y"), b, r=0.016, fill="dome", name="底板")
        for x in (-1, 1):
            for y in (-0.092, 0.092):
                kit.screw(b, (x * 0.058, y, 0.011), 0.0095, x + y * 9)
            ear = [(-0.1, 0.006), (-0.054, 0.006), (-0.054, 0.026)] + [(-0.077 + 0.0165 * math.cos(math.radians(t)), 0.034 + 0.0165 * math.sin(math.radians(t))) for t in range(0, 181, 15)] + [(-0.1, 0.026)]
            sideways(ear, 0.0035, kit.steel("x"), b, (x * 0.0595, 0, 0), 0.0012, "軸耳")
        pin = turned([(0, -0.071), (0.0085, -0.071), (0.0085, -0.065), (0.0052, -0.065), (0.0052, 0.065), (0.0085, 0.065), (0.0085, 0.071), (0, 0.071)], kit.steel(), b, (0, -0.077, 0.034), 20, 0.0012, "軸")
        pin.rotation_euler = (0, math.pi / 2, 0)
        coil = [(-0.022 + 0.044 * t / 72, -0.077 + 0.0092 * math.cos(m.TAU * t / 12), 0.034 + 0.0092 * math.sin(m.TAU * t / 12)) for t in range(73)]
        pipe(coil, 0.0021, kit.steel("x"), b, n=6, name="彈簧")

    _stamp(("保險座",), seat, f)

    def lid(b):
        red, t, soft = guard_red(), 0.0034, 0.0028
        # 座標以轉軸為原點，蓋子往外伸。
        path = [(-0.014, -0.004), (-0.014, 0.012), (0.004, 0.036), (0.03, 0.052), (0.128, 0.052), (0.156, 0.044), (0.166, 0.024), (0.166, -0.004)]
        path = soften(path, 0.02, 5)
        inner = []
        for i, p in enumerate(path):
            ahead = (Vector(path[min(i + 1, len(path) - 1)]) - Vector(path[max(i - 1, 0)])).normalized()
            inner.append((p[0] + ahead.y * t, p[1] - ahead.x * t))
        sideways([*path, *reversed(inner)][::-1], 0.0485, red, b, round_=soft, name="蓋頂")
        for x in (-1, 1):
            sideways([*path][::-1], 0.0031, red, b, (x * 0.0474, 0, 0), soft, "蓋側")
        # 指尖勾著掀開的地方。
        for i in range(3):
            shell((0.03, 0.0032), soften([(0, -0.002), (0, 0.0035), (0.003, 0.0035)], 0.0016), red, b, (0, 0.102 + 0.0118 * i, 0.0545), 0.003, fill="dome", steps=3, name="止滑")
        # 手指最常勾的那條稜線，漆磨掉了，露出底下的鋼；斷斷續續，中間磨得多、兩頭少。
        for x0, x1 in ((-0.036, -0.019), (-0.016, 0.021), (0.025, 0.037)):
            x = [x0 + (x1 - x0) * i / 12 for i in range(13)]
            pipe([(p, 0.1513, 0.04635) for p in x], [0.0004 + 0.0021 * math.sin(math.pi * i / 12) ** 0.5 * (0.86 + 0.14 * math.sin(p * 900)) for i, p in enumerate(x)], m.paint("#9b948c", rough=0.45, metal=1.0), b, n=8, name="磨掉的漆")
        # 蓋面的記號：淺框裡一條橫桿，不是文字。
        shell((0.03, 0.0165), soften([(0, -0.002), (0, 0.0022), (0.0025, 0.0022), (0.0032, 0.0004)], 0.0007), red, b, (0, 0.066, 0.0547), 0.006, name="記號框")
        shell((0.0275, 0.014), [(0, 0.0002), (0.0002, 0.0006)], m.paint("#3a0d0b", rough=0.6), b, (0, 0.066, 0.0547), 0.004, fill="dome", name="記號底")
        bars([(0, 0, 0.0165, 0.0036, 0)], ink("#eadfc9"), b, 0.0554, 0.0009, "記號").location = (0, 0.066, 0)

    # 掀開時站得比垂直再往外一點，才不會自己掉回來，鏡頭也看得到裡面的撥桿。
    hinge = _stamp(("保險蓋",), lid, f, (0, -0.077, 0.034))
    hinge.rotation_euler = (math.radians(OPEN) if opened else 0, 0, 0)
    if opened:
        toggle(f, (0, 0.03, 0.011), True, 0.92, False).rotation_euler.z = math.pi
    return f


# ---------- 面板 ----------


def panel(root, a0, a1, r0, r1, r=0.035):
    """一塊面板：倒角的金屬邊框、裡面深色的面，四角鎖螺絲。"""
    sector(root, a0, a1, r0, r1, soften([(0, -0.02), (0, 0.031), (0.015, 0.031), (0.018, 0.018)], 0.0045), kit.titanium(), r, name="面板框")
    sector(root, a0, a1, r0, r1, [(0.016, FACE - 0.004), (0.0165, FACE)], plate_metal(), r, "flat", name="面板")
    for a, s in ((a0, 1), (a1, -1)):
        for far, t in ((r0, 1), (r1, -1)):
            q = far + t * 0.043
            kit.screw(kit.mount(root, a + s * math.degrees(0.043 / q), q, FACE, "螺絲座"), (0, 0, 0), 0.0125, a * 3 + far * 7)


def panels(root, cuts, r0, r1, r=0.035):
    """一整排面板：cuts 是每塊的起迄角。底下先墊一片深色的，面板之間、面板跟桌面之間才是真的凹縫。"""
    edge = math.degrees(0.009 / ((r0 + r1) / 2))
    sector(root, cuts[0][0] - edge, cuts[-1][1] + edge, r0 - 0.009, r1 + 0.009, [(0, -0.03), (0, 0.0128), (0.004, 0.0132)], kit.dark(), r + 0.009, "flat", name="面板縫")
    for a0, a1 in cuts:
        panel(root, a0, a1, r0, r1, r)


def riser(root, angle, far, r0, r1):
    """大底座下面的墊座：外緣貼著彎的面板，內緣是平的，圓底座放上去才四邊都有靠。回傳平面離桌面多高。"""
    frame = kit.mount(root, angle, far, 0, "墊座").matrix_basis
    rim = []
    for k in range(128):
        # 先在底座的平面上畫正圓，再落到面板上，圈才會跟底座同心。
        turn = Vector((math.cos(m.TAU * k / 128), math.sin(m.TAU * k / 128), 0))
        p = frame @ (turn * r1)
        rim.append((turn, frame.inverted() @ bent(math.degrees(math.atan2(p.x, -p.y)), math.hypot(p.x, p.y))(0, 0, FACE)))
    flat = max(p.z for _, p in rim) + 0.004
    rows = [[p - Vector((0, 0, 0.006)) for _, p in rim], [p + Vector((0, 0, 0.0045)) for _, p in rim], [p - turn * 0.003 + Vector((0, 0, 0.0065)) for turn, p in rim]]
    rows += [[turn * (r0 + 0.004) + Vector((0, 0, max(flat - 0.002, 0))) for turn, _ in rim], [turn * r0 + Vector((0, 0, flat)) for turn, _ in rim], [turn * (r0 - 0.03) + Vector((0, 0, flat)) for turn, _ in rim]]
    kit.crisp(m.solid([frame @ p for row in rows for p in row], m.grid(len(rows), 128, True), kit.gunmetal("round"), root, name="墊座"), 50)
    return flat


def rule(root, a0, a1, far, wide=0.0024):
    """印在面板上的細弧線，把同一組的東西圈在一起。"""
    sector(root, a0, a1, far - wide, far + wide, [(0, FACE - 0.002), (0.0002, FACE + 0.0007)], ink(), wide, "flat", name="分組線")


def on(root, angle, far, name="儀表座", lift=FACE):
    return kit.mount(root, angle, far, lift, name)


def beside(angle, far, side, out=0.0):
    """在某個位置旁邊：side 是往畫面右邊多遠、out 是往外多遠；回傳角度和半徑。"""
    return angle + math.degrees(side / (far + out)), far + out


def legend(parent, kind, mat):
    """鍵帽上的記號：點、槓、弧這類小圖形，不是文字。"""

    def make(f):
        if kind == 0:
            bars([(0, 0, 0.0145, 0.0024, 0)], mat, f, 0, 0.0008)
        elif kind == 1:
            band(f, 0.0095, 0.0135, 0, 360, mat, 0.0006)
        elif kind == 2:
            bars([(-0.0065, 0, 0.0024, 0.0115, 0), (0.0065, 0, 0.0024, 0.0115, 0)], mat, f, 0, 0.0008)
        elif kind == 3:
            bars([(-0.0062, 0, 0.0092, 0.0022, -45), (0.0062, 0, 0.0092, 0.0022, 45)], mat, f, 0, 0.0008)
        elif kind == 4:
            band(f, 0.0105, 0.0145, -110, 110, mat, 0.0006)
            bars([(0, 0.001, 0.0024, 0.0062, 0)], mat, f, 0, 0.0008)
        else:
            for x in (-0.01, 0, 0.01):
                bars([(x, 0, 0.0026, 0.0026, 45)], mat, f, 0, 0.0008)

    return _stamp(("鍵帽記號", kind, mat.name), make, parent)


def keypad(root, center, wide, r0, r1, cols, rows, lit, signs):
    """弧形按鍵盤：框和按鍵都順著桌面的圓弧。同一排的按鍵共用網格，繞著他轉到定位。
    signs 是每顆的記號；lit 是亮著的那幾顆（第幾顆：顏色和亮度）；其他的都沒亮，像煙燻玻璃，手才不會淹沒在一片燈裡。"""
    a0, a1 = center - wide / 2, center + wide / 2
    rim = 0.02
    sector(root, a0, a1, r0, r1, [(-0.007, 0.01), (-0.007, FACE + 0.002), (0.01, FACE + 0.002)], kit.dark(), 0.026, name="鍵盤縫")
    sector(root, a0, a1, r0, r1, soften([(0, 0.01), (0, 0.044, 0.008), (rim - 0.002, 0.0475), (rim, 0.03)], 0.004), kit.titanium(), 0.026, name="鍵盤框")
    sector(root, a0, a1, r0, r1, [(rim - 0.001, 0.03), (rim, 0.032)], kit.dark(), 0.026, "flat", name="鍵盤底")
    inner0, inner1 = r0 + rim + 0.004, r1 - rim - 0.004
    side = math.degrees((rim + 0.004) / ((r0 + r1) / 2))
    step, deep, gap = (wide - 2 * side) / cols, (inner1 - inner0) / rows, 0.0055
    for j in range(rows):
        low, high = inner0 + j * deep + gap, inner0 + (j + 1) * deep - gap
        half = step / 2 - math.degrees(gap / ((low + high) / 2))
        shape = {}
        for i in range(cols):
            tone, power = lit.get(j * cols + i, OFF)
            turn = math.radians(center - wide / 2 + side + step * (i + 0.5))
            sign = legend(root, signs[j * cols + i], ink("#2a2016") if (tone, power) != OFF else ink("#a59a86"))
            # 記號朝著他，平貼在窗片最高的地方。
            sign.location, sign.rotation_euler = kit.spot(0, 0, kit.TOP + 0.0596) + Matrix.Rotation(turn, 3, "Z") @ Vector((0, -(low + high) / 2, 0)), (0, 0, turn + math.pi)
            if (tone, power) in shape:
                for one in shape[tone, power]:
                    kit.copy(one, root, turn=(0, 0, turn))
                continue
            # 深色的鍵帽包住一片會透光的窗，邊緣留一圈暗的，才像背光按鍵，不像軟糖。
            body = sector(root, -half, half, low, high, soften([(0, 0.032), (0.0012, 0.05, 0.004), (0.0045, 0.0572, 0.003), (0.0085, 0.058, 0.001), (0.0098, 0.0562, 0)], 0.003), keycap(), 0.013, name="鍵帽")
            pane = sector(root, -half + math.degrees(0.0092 / low), half - math.degrees(0.0092 / low), low + 0.0092, high - 0.0092, [(0, 0.054), (0, 0.0572), (0.0014, 0.0584)], lens(tone, power, True), 0.0065, "dome", 0.0016, "窗片")
            shape[tone, power] = body, pane
            for one in shape[tone, power]:
                one.rotation_euler = (0, 0, turn)


def lightbar(root, angle, r0, r1, tones, half=0.02):
    """兩組控制器中間的狀態燈：一條細長的鋼座，上面一排小燈。"""
    far, a = (r0 + r1) / 2, math.degrees(half / ((r0 + r1) / 2))
    sector(root, angle - a, angle + a, r0, r1, soften([(0, 0.01), (0, FACE + 0.012), (0.02, FACE + 0.012)], 0.004), kit.titanium(), half * 0.99, "flat", name="狀態燈座")
    for i, (tone, power) in enumerate(tones):
        led(on(root, angle, r0 + (r1 - r0) * (i + 0.7) / (len(tones) + 0.4), "狀態燈", FACE + 0.012), (0, 0, 0), tone, 0.0085, power)


def ladder(root, r0, r1, step=1.42, count=14, lit=5):
    """功率條：從正中間往兩邊亮，越外面越快用完。"""
    wide = step * (count + 0.35)
    sector(root, -wide, wide, r0, r1, soften([(0, 0.01), (0, FACE + 0.011), (0.01, FACE + 0.012), (0.0115, FACE + 0.003)], 0.003), kit.titanium(), 0.018, name="功率條框")
    sector(root, -wide, wide, r0, r1, [(0.011, FACE + 0.002), (0.0112, FACE + 0.003)], kit.dark(), 0.018, "flat", name="功率條底")
    shape = {}
    for k in range(count):
        tone, power = (kit.MINT, 1.0) if k < 3 else (kit.WARM, 1.3) if k < 7 else (kit.AMBER, 1.3)
        tone, power = (tone, power) if k < lit else OFF
        for s in (-1, 1):
            turn = math.radians(s * step * (k + 0.5))
            if (tone, power) in shape:
                kit.copy(shape[tone, power], root, turn=(0, 0, turn))
                continue
            one = sector(root, -step * 0.36, step * 0.36, r0 + 0.0165, r1 - 0.0165, soften([(0, FACE), (0, FACE + 0.0095), (0.004, FACE + 0.0105)], 0.003), lens(tone, power), 0.004, "dome", 0.0008, "功率格")
            one.rotation_euler = (0, 0, turn)
            shape[tone, power] = one


# ---------- 大零件 ----------


def ignite(root):
    """點火鈕：右手按的大圓燈。護圈比燈罩高一點點，手掌按得下去，袖子掃到不會誤觸。"""
    f = on(root, kit.IGNITE, 1.17, "點火鈕")
    # 壓扁一成，頂端才不會高過手按到底的位置。
    f.scale = (1, 1, 0.9)
    metal = disc_steel()
    turned([(0.179, -0.01), (0.179, 0.008), (0.172, 0.0125), (0.15, 0.0125)], kit.gunmetal("spin"), f, seg=128, b=0.003, name="底盤")
    dial(f, 0.169, 0.1755, 0, 354, 60, ink(), 0.0112, 0.0014, 5, 0.55)
    turned([(0.1655, 0.008), (0.1655, 0.021), (0.1625, 0.0245), *groove(0.1595, 0.0255), (0.1555, 0.027), (0.1555, 0.02)], metal, f, seg=128, b=0.002, name="第一階")
    turned([(0.156, 0.02), (0.156, 0.0292), (0.151, 0.0292), (0.151, 0.02)], lens(kit.WARM, 3.0), f, seg=128, b=0.001, name="光圈")
    knurl(0.151, 0.02, 0.041, kit.steel(), f, 96, 0.0035, 0.003, 0.13, "滾花圈")
    turned([(0.1345, 0.036), (0.1345, 0.0455), (0.128, 0.0475), (0.1245, 0.044), (0.122, 0.022)], metal, f, seg=128, b=0.0025, name="第二階")
    turned([(0.123, 0.024), (0, 0.024)], kit.dark(), f, seg=64, name="縫")
    # 燈罩一圈一圈的聚光紋，跟燈塔的透鏡一樣。
    ridge = [(0.1185, 0.022), (0.1185, 0.043, 0.005)]
    for k in range(7):
        r = 0.1105 - k * 0.0121
        ridge += [(r, 0.0472 + 0.0009 * k, 0.002), (r - 0.0101, 0.0502 + 0.0009 * k, 0.002)]
    ridge += [(0.023, 0.0535, 0.003), (0.012, 0.0565, 0.01), (0, 0.057)]
    turned(ridge, beacon(), f, seg=96, name="點火燈罩")
    torus(0.1425, 0.006, kit.steel(), f, (0, 0, 0.0545), 128, name="護圈")
    for k in range(6):
        a = m.TAU * (k + 0.5) / 6
        turned([(0.0062, 0.03), (0.0062, 0.047), (0.0045, 0.05), (0.0045, 0.055)], kit.steel(), f, (0.1425 * math.cos(a), 0.1425 * math.sin(a), 0), 16, 0.001, "護圈柱")
    return f


def selector(root, angle, far):
    """左邊的模式選擇鈕：長條握把，指到哪一格，外圈那一格的燈就亮。"""
    f = on(root, angle, far, "模式選擇鈕")
    turned([(0.172, -0.01), (0.172, 0.008), (0.158, 0.0125), (0.112, 0.0125), (0.106, 0.008)], kit.gunmetal("spin"), f, seg=128, b=0.003, name="底盤")
    here = 3
    for i in range(9):
        a = -120 + 30 * i
        x, y = 0.135 * math.sin(math.radians(a)), 0.135 * math.cos(math.radians(a))
        led(f, (x, y, 0.0125), kit.WARM if i == here else kit.AMBER, 0.0095, 3.0 if i == here else 0.35)
    turned([(0.106, 0.004), (0.106, 0.018), (0.099, 0.025), *groove(0.083, 0.0256), *groove(0.074, 0.0259), (0.06, 0.0265), (0, 0.027)], disc_steel(), f, seg=128, b=0.003, name="轉盤")
    dial(f, 0.088, 0.096, 0, 350, 36, kit.dark(), 0.0252, 0.0014, 3, 0.6)
    grip = m.pivot(f, (0, 0, 0.02), "握把")
    grip.rotation_euler = (0, 0, -math.radians(-120 + 30 * here))
    knurl(0.05, 0.0, 0.02, kit.steel(), grip, 40, 0.0028, 0.004, 0.0, "握把座")
    shell((0.0205, 0.083), soften([(0, 0.004), (0.0015, 0.044, 0.007), (0.007, 0.05, 0.005), (0.012, 0.0505)], 0.005), m.paint("#1d1e23", rough=0.38, coat=0.35), grip, r=0.0195, fill="dome", dome=0.0015, name="握把")
    bars([(0, 0.052, 0.0028, 0.022, 0)], m.paint("#fff6e6", rough=0.4, glow=0.6), grip, 0.0505, 0.0022, "指標")
    return f


def jog(root, angle, far):
    """慢動轉盤：手指放進凹窩裡帶著轉。"""
    f = on(root, angle, far, "慢動轉盤")
    turned([(0.186, -0.01), (0.186, 0.008), (0.172, 0.0125), (0.15, 0.0125)], kit.gunmetal("spin"), f, seg=128, b=0.003, name="底盤")
    dial(f, 0.1665, 0.178, 0, 357, 120, ink(), 0.0098, 0.0014, 10, 0.5)
    disk = m.pivot(f, name="轉盤")
    knurl(0.16, 0.013, 0.0395, kit.steel(), disk, 110, 0.0032, 0.004, 0.146, "轉盤邊")
    # 盤面：外圈平、中間淺淺凹下去，再加一個放手指的凹窩。
    dimple, cup = (0.0, 0.094), 0.034
    # 兩圈車刀刻的細溝，凹窩那一圈不刻，手指才滑順。
    cuts = (0.05, 0.043)
    rings = [0.1475, 0.146, 0.142, 0.138, 0.1345, 0.131] + [0.131 - 0.004 * i for i in range(1, 30)] + [0.008, 0.001]
    rings = sorted({round(q, 5) for q in rings if all(abs(q - c) > 0.002 for c in cuts)} | {c + e for c in cuts for e in (-0.0015, -0.0008, 0.0008, 0.0015)}, reverse=True)
    seg = 128
    verts = []
    for q in rings:
        for k in range(seg):
            x, y = q * math.cos(m.TAU * k / seg), q * math.sin(m.TAU * k / seg)
            z = 0.0415 - 0.0035 * m.ease((0.139 - q) / 0.008) if q < 0.146 else 0.0415 - 0.003 * m.ease((q - 0.146) / 0.0015)
            z -= 0.0015 if any(abs(q - c) < 0.001 for c in cuts) else 0
            near = math.hypot(x - dimple[0], y - dimple[1]) / cup
            verts.append((x, y, z - (0.013 * (1 - near * near) if near < 1 else 0)))
    kit.crisp(m.solid(verts, m.grid(len(rings), seg, True), disc_steel(), disk, name="盤面"), 40)
    dial(disk, 0.1345, 0.1425, 0, 350, 36, kit.dark(), 0.0408, 0.0016, 9, 0.62)
    band(disk, 0.1455, 0.147, 0, 360, kit.dark(), 0.0412)
    turned([(cup + 0.0045, 0.0375), (cup + 0.0035, 0.0402), (cup, 0.0402), (cup - 0.001, 0.0375)], kit.steel(), disk, (*dimple, 0), 48, 0.0015, "凹窩邊")
    turned([(0.03, 0.036), (0.03, 0.0425), (0.024, 0.0455), (0, 0.046)], kit.gunmetal("spin"), disk, seg=48, b=0.002, name="軸蓋")
    for k in range(3):
        a = m.TAU * k / 3 + 0.5
        kit.screw(disk, (0.0165 * math.cos(a), 0.0165 * math.sin(a), 0.0452), 0.0045, a)
    disk.rotation_euler = (0, 0, math.radians(-48))
    led(f, (0, 0.2055, -0.0005), kit.MINT, 0.0085)
    return f


def trackball(root, angle, far):
    f = on(root, angle, far, "軌跡球")
    r = 0.128
    shell((0.183, 0.183), soften([(0, -0.02), (0, 0.012), (0.04, 0.012)], 0.004), face_metal("x"), f, r=0.045, fill="dome", name="底板")
    for x in (-1, 1):
        for y in (-1, 1):
            kit.screw(f, (x * 0.152, y * 0.152, 0.012), 0.0125, x * 2 + y)
    f.scale = (1.1,) * 3
    turned([(r + 0.048, 0.01), (r + 0.048, 0.02), (r + 0.04, 0.028), (r + 0.036, 0.03)], kit.gunmetal("spin"), f, seg=128, b=0.003, name="外環")
    knurl(r + 0.037, 0.02, 0.037, kit.steel(), f, 100, 0.003, 0.003, r + 0.028, "滾花環")
    turned([(r + 0.0295, 0.03), (r + 0.0295, 0.044), (r + 0.024, 0.049), (r + 0.01, 0.047), (r + 0.004, 0.038), (r + 0.004, 0.01)], disc_steel(), f, seg=128, b=0.0035, name="內環")
    turned([(r + 0.006, 0.02), (r * 0.4, 0.013), (0, 0.013)], kit.dark(), f, seg=64, name="凹槽")
    m.blob((r,) * 3, m.paint("#bdb8b1", rough=0.29, metal=1.0, coat=0.15), f, (0, 0, 0.026), p=2, n=80, name="球")
    return f


def faders(root, angle, far):
    """三支推桿：面板挖出長槽，底下看得到導軌。"""
    f = on(root, angle, far, "推桿組")
    a, b, pitch, long = 0.19, 0.235, 0.112, 0.168
    shell((a, b), soften([(0, -0.02), (0, 0.026), (0.008, 0.0295), (0.0115, 0.022)], 0.003), kit.steel("y"), f, r=0.03, name="外框")
    slots = [[(x + p, q + 0.0) for p, q in reversed(kit.round_rect(0.0105, long, 0.0104, 5))] for x in (-pitch, 0, pitch)]
    kit.plate(outline(a - 0.0105, b - 0.0105, 0.02), 0.01, face_metal("y"), f, (0, 0, 0.014), 0.001, "推桿面板", slots)
    shell((a - 0.012, b - 0.012), [(0, 0.001), (0.001, 0.002)], kit.dark(), f, r=0.018, fill="dome", name="槽底")
    for i, (x, y, tone) in enumerate(((-pitch, 0.06, kit.AMBER), (0, -0.045, kit.MINT), (pitch, 0.018, kit.AMBER))):
        for s in (-1, 1):
            pipe([(x + s * 0.0055, -long, 0.0085), (x + s * 0.0055, long, 0.0085)], 0.0022, kit.steel("y"), f, n=8, name="導軌")
        bars([(x + s * (0.026 if k % 5 else 0.0295), -0.14 + 0.014 * k, 0.0045 if k % 5 else 0.008, 0.0011 if k % 5 else 0.0016, 0) for s in (-1, 1) for k in range(21)], m.paint("#2b2a2c", rough=0.6), f, 0.0238, 0.0008)
        cap(f, (x, y, 0.024))
        led(f, (x, long + 0.03, 0.024), tone, 0.0095)
    for x in (-1, 1):
        for y in (-1, 1):
            kit.screw(f, (x * (a - 0.028), y * (b - 0.028), 0.024), 0.0105, x + y * 2)
    return f


def cap(parent, at):
    """推桿帽：中間凹下去放手指，兩側有止滑紋。"""

    def make(f):
        shape = [(-0.031, 0.004), (0.031, 0.004), (0.0275, 0.022), (0.023, 0.039), (0.0165, 0.04), (0.009, 0.033), (0, 0.0305), (-0.009, 0.033), (-0.0165, 0.04), (-0.023, 0.039), (-0.0275, 0.022)]
        sideways(shape, 0.0335, kit.steel("x"), f, round_=0.002, name="推桿帽")
        bars([(0, 0, 0.0325, 0.0018, 0)], m.paint("#fff6e6", rough=0.4, glow=0.5), f, 0.0302, 0.0016, "中線")
        for s in (-1, 1):
            for k in range(3):
                pipe([(-0.031, s * (0.0288 - 0.0013 * k), 0.013 + 0.0065 * k), (0.031, s * (0.0288 - 0.0013 * k), 0.013 + 0.0065 * k)], 0.0016, kit.dark(), f, n=6, name="止滑紋")
        kit.box((0.0055, 0.012, 0.012), kit.dark(), f, (0, 0, -0.006), 0.002, "桿身")

    return _stamp(("推桿帽",), make, parent, at)


def scope(root, angle, far):
    """小雷達：畫面沉在很深的斜面框底下，內容由程式墊在後面。"""
    f = on(root, angle, far, "雷達")
    r, deep = 0.168, 0.012
    turned([(0.232, -0.02), (0.232, 0.01), (0.222, 0.016), (0.2, 0.016)], kit.gunmetal("spin"), f, seg=128, b=0.003, name="底盤")
    for k in range(8):
        a = m.TAU * (k + 0.5) / 8
        kit.screw(f, (0.2165 * math.cos(a), 0.2165 * math.sin(a), 0.0155), 0.0085, a)
    turned([(0.206, 0.01), (0.206, 0.042), (0.199, 0.058), (0.19, 0.061), (0.184, 0.056)], disc_steel(), f, seg=128, b=0.005, name="外框")
    turned([(0.185, 0.058), (0.1815, 0.052), (r + 0.002, deep + 0.002), (r - 0.002, deep)], m.paint("#1c1d22", rough=0.45, metal=0.5), f, seg=128, b=0.002, name="斜面")
    # 斜面上的方位刻度。
    spots = []
    for k in range(36):
        a = m.TAU * k / 36
        long = 0.011 if k % 3 == 0 else 0.006
        spots.append((a, long))
    for long in (0.011, 0.006):
        tilt = m.pivot(f, name="方位刻度")
        verts, faces = [], []
        slope = Vector((0.1815 - r - 0.002, 0.052 - deep - 0.002)).normalized()
        for a, size in spots:
            if size != long:
                continue
            n = len(verts)
            for q in (0.011, 0.011 + size * 1.6):
                rr, z = r + 0.002 + slope.x * q - 0.0006, deep + 0.002 + slope.y * q + 0.0004
                for w in (-0.0014, 0.0014):
                    verts.append((rr * math.cos(a) - w * math.sin(a), rr * math.sin(a) + w * math.cos(a), z))
            faces.append((n, n + 1, n + 3, n + 2)[::-1])
        m.solid(verts, faces, m.paint(INK, rough=0.5, glow=0.25), tilt, name="刻度")
    turned([(r, deep + 0.0005), (0, deep + 0.0005)], kit.screen(kit.MINT), f, seg=96, b=0, name="雷達畫面")
    turned([(0.183, 0.05), (0.12, 0.055), (0.06, 0.0572), (0, 0.058)], kit.clear("#eafff6", 0.03, 0.0), f, seg=96, b=0, name="雷達玻璃")
    kit.keep("scope", f, r, r, deep + 0.0005)
    return f


def orb(root, angle, far):
    """導航球：玻璃球裡一團光，三支爪子托著一圈支架。"""
    f = on(root, angle, far, "導航球", riser(root, angle, far, 0.292, 0.316))
    r, high = 0.17, 0.184
    turned([(0.284, -0.004), (0.284, 0.01), (0.276, 0.018), (0.262, 0.02)], kit.gunmetal("spin"), f, seg=128, b=0.004, name="底盤")
    dial(f, 0.265, 0.275, 0, 354, 60, ink(), 0.0185, 0.0018, 5, 0.55)
    turned([(0.257, 0.01), (0.257, 0.028), (0.24, 0.046, 0.02), (0.205, 0.062, 0.02), (0.186, 0.066), (0.178, 0.06), (0.172, 0.03)], kit.titanium("spin"), f, seg=128, b=0.004, name="座")
    knurl(0.262, 0.018, 0.034, kit.steel(), f, 120, 0.003, 0.003, 0.235, "滾花圈")
    turned([(0.176, 0.052), (0.168, 0.052), (0.166, 0.03)], lens(kit.MINT, 1.6), f, seg=96, b=0.0015, name="底光圈")
    turned([(0.17, 0.04), (0.1, 0.01), (0, 0.005)], kit.dark(), f, seg=64, name="杯底")
    # 支架圈在赤道下方一點，球是坐在圈裡的。
    low = -0.045
    ring = math.sqrt(r * r - low * low)
    turned([(ring + 0.004, high + low - 0.008), (ring + 0.017, high + low - 0.009), (ring + 0.021, high + low - 0.002), (ring + 0.019, high + low + 0.008), (ring + 0.005, high + low + 0.009), (ring + 0.0015, high + low)], kit.steel(), f, seg=128, b=0.003, name="支架圈")
    for k in range(4):
        a = m.TAU * (k + 0.5) / 4
        arm = m.pivot(f, name="支架")
        arm.rotation_euler = (0, 0, a)
        path = [(0.222, 0, 0.03), (0.224, 0, 0.055), (0.226, 0, 0.078), (0.2225, 0, 0.1), (0.212, 0, 0.123), (ring + 0.016, 0, high + low)]
        one = pipe(path, [0.016, 0.0125, 0.0105, 0.0095, 0.009, 0.009], kit.steel("z"), arm, n=20, name="爪")
        one.scale = (1, 1.5, 1)
        turned([(0.03, 0.03), (0.03, 0.052, 0.006), (0.022, 0.06), (0, 0.06)], kit.gunmetal("spin"), arm, (0.222, 0, 0.0), 32, 0.003, "爪座")
        kit.screw(arm, (ring + 0.012, 0, high + low + 0.008), 0.0085, a)
    ball = m.pivot(f, (0, 0, high), "球")
    m.blob((r,) * 3, bubble(), ball, p=2, n=96, name="球殼")
    m.blob((r * 0.95,) * 3, plasma(r * 0.95), ball, p=2, n=64, name="雲氣")
    m.blob((0.018,) * 3, m.paint("#f2fff9", rough=1, glow=7.0), ball, p=2, n=32, name="核心")
    for tilt, size in (((0.5, 0.35, 0), 0.118), ((-0.75, 0.5, 0.4), 0.138)):
        orbit = m.pivot(ball, name="軌道")
        orbit.rotation_euler = tilt
        torus(size, 0.0019, m.paint("#bff5e4", rough=1, glow=0.95), orbit, seg=72, n=8, name="軌道線")
        m.blob((0.0105,) * 3, m.paint("#fff2d8", rough=1, glow=3.0), orbit, (size * 0.6, size * 0.8, 0), p=2, n=16, name="星")
    return f


# ---------- 組裝 ----------

W, A, G = (kit.WARM, 2.6), (kit.AMBER, 2.4), (kit.MINT, 1.6)
# 內圈、外圈面板的半徑：內圈放在操控台的素板上，外圈坐在凹槽裡，中間那條鎖螺絲的窄環留給操控台。
NEAR, FAR = (0.9, 1.368), (1.525, 2.27)


def build(root):
    _first.clear()
    # 內圈：兩隻手真正會按的東西。
    panels(root, [(-44, 43.8)], *NEAR, 0.05)
    signs = [5, 1, 0, 4, 2, 5, 3, 1, 0, 4, 2, 3]
    keypad(root, -12.6, 20.4, 0.927, 1.257, 4, 3, {1: W, 3: W, 6: A, 8: G}, signs)
    keypad(root, 12.6, 20.4, 0.927, 1.257, 4, 3, {1: W, 3: W, 6: A, 8: G}, signs[::-1])
    lightbar(root, 0, 0.94, 1.245, [G, (kit.AMBER, REST), (kit.WARM, REST), (kit.AMBER, REST), W])
    ladder(root, 1.277, 1.342)
    ignite(root)
    selector(root, -33, 1.115)
    for angle, tone, power in ((-25.4, *G), (25.2, *A)):
        led(on(root, angle, 1.318), (0, 0, 0), tone, 0.0095, power)

    # 外圈：由左到右是錶、保險開關、軌跡球、推桿、雷達和旋鈕、小錶、導航球、旋鈕。
    panels(root, [(-44, -22.2), (-21.7, -7.35), (-6.85, 6.85), (7.35, 21.7), (22.2, 44.2), (44.7, 58.7), (59.2, 82.4), (82.9, 93.8)], *FAR)
    a = -33.1
    # 這一排的主角是左邊的大錶，三顆燈沿著它的外圈排；其他面板都比它安靜。
    gauge(on(root, *beside(a, 2.016, -0.03)), (0, 0, 0), 0.21, 0.62, 40)
    gauge(on(root, *beside(a, 1.675, -0.158)), (0, 0, 0), 0.114, 0.34, None, ((60, 128, kit.AMBER),))
    knob(on(root, *beside(a, 1.678, 0.15)), (0, 0, 0), 0.066, 0.085, -35)
    for turn, tone, power in ((-25, kit.WARM, REST), (0, *A), (25, kit.MINT, REST)):
        t = math.radians(turn)
        button(on(root, *beside(a, 2.016 + 0.302 * math.sin(t), -0.03 + 0.302 * math.cos(t))), (0, 0, 0), tone, 0.032, power)

    a = -14.5
    for side, opened in ((-0.105, False), (0.105, True)):
        guard(on(root, *beside(a, 1.72, side)), (0, 0, 0), opened)
    rule(root, a - 5.2, a + 5.2, 1.875)
    for side, up in ((-0.145, True), (0, False), (0.145, True)):
        toggle(on(root, *beside(a, 2.085, side)), (0, 0, 0), up)

    button(on(root, 0, 1.632), (0, 0, 0), kit.WARM, 0.036, 2.6)
    rule(root, -5.1, 5.1, 1.712)
    trackball(root, 0, 1.98)

    a = 14.5
    for side, tone, power in ((-0.112, *G), (0, kit.AMBER, REST), (0.112, kit.WARM, REST)):
        button(on(root, *beside(a, 1.625, side)), (0, 0, 0), tone, 0.032, power)
    faders(root, a, 1.94)

    a = 29.6
    scope(root, a, 1.985)
    knob(on(root, a, 1.643), (0, 0, 0), 0.05, 0.062, 25)
    for side, up in ((-0.135, True), (0.135, False)):
        toggle(on(root, *beside(a, 1.635, side)), (0, 0, 0), up, 0.88)
    for far, turn in ((1.66, -60), (1.895, 20), (2.13, 85)):
        knob(on(root, 39.6, far), (0, 0, 0), 0.07, 0.09, turn)

    # 右側操作位置。
    panels(root, [(45.4, 93.8)], *NEAR, 0.05)
    side = math.degrees(math.atan2(0.24, kit.REACH))
    keypad(root, kit.SIDE - side, 18.0, 0.93, 1.262, 3, 3, {0: W, 4: A, 8: G}, [0, 4, 2, 3, 1, 5, 2, 0, 3])
    lightbar(root, kit.SIDE - 0.5, 0.96, 1.25, [(kit.WARM, REST), G, (kit.AMBER, REST), (kit.WARM, REST)])
    jog(root, kit.SIDE + side, 1.108)
    for k in range(4):
        button(on(root, kit.SIDE - side - 6.6 + 4.4 * k, 1.31), (0, 0, 0), kit.AMBER if k == 1 else kit.WARM, 0.0165, 2.4 if k == 1 else REST)

    a = 51.7
    gauge(on(root, a, 2.085), (0, 0, 0), 0.132, 0.45, None, ((60, 128, kit.MINT),))
    for x, tone, power in ((-0.085, *A), (0.085, kit.WARM, REST)):
        button(on(root, *beside(a, 1.862, x)), (0, 0, 0), tone, 0.031, power)
    for x, up in ((-0.09, True), (0.09, False)):
        toggle(on(root, *beside(a, 1.67, x)), (0, 0, 0), up, 0.95)

    orb(root, 70.8, 1.93)
    for angle, turn in ((62.2, -30), (79.4, 60)):
        knob(on(root, angle, 2.185), (0, 0, 0), 0.043, 0.055, turn)
    for angle, tone in ((62.5, kit.AMBER), (79.1, kit.MINT)):
        button(on(root, angle, 1.63), (0, 0, 0), tone, 0.026)

    a = 88.35
    gauge(on(root, a, 2.105), (0, 0, 0), 0.112, 0.7, None, ((-60, -128, kit.AMBER),))
    knob(on(root, a, 1.87), (0, 0, 0), 0.06, 0.078, -40)
    for x, tone in ((-0.065, kit.MINT), (0.065, kit.AMBER)):
        button(on(root, *beside(a, 1.655, x)), (0, 0, 0), tone, 0.029)
