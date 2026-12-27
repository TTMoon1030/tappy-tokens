"""左側操作位置（節流閥）和兩側翅膀上的儀表螢幕。

節流閥的推桿會動，不在 build() 裡，另外由 throttle(root) 做出來，跟著主角一起拍。
"""
import math

import bmesh
import bpy
import kit
from kit import m
from mathutils import Matrix, Vector

TAU = math.pi * 2

# 推桿的轉軸（離中心多遠、多高）和臂長：角度 u 時握把中心在 grip(u)，動畫照這個放手。
STATION, PIVOT_FAR, PIVOT_HIGH, ARM, SWING = -68, 1.13, 0.62, 0.58, 0.35
# 握把一半的長度和粗細；兩隻手各握在離中間 GRASP 的地方。
GRIP_HALF, GRIP_THICK, GRASP = 0.50, 0.05, 0.24

# 面板鎖在桌面上，底板比桌面高這麼多，儀表就裝在這個高度。
SEAT, DECK = 0.008, 0.010
# 左側大面板裡再分成三塊薄板，板面在這個高度；板跟板之間露出來的深溝就是分組的線。
PLATE = 0.013
# 沒點亮的燈罩剩多少光。
DIM = 0.2
# 兩面螢幕：在幾度、離中心多遠、玻璃一半的寬和高。
WING, SCREEN_FAR, GLASS = 113.5, 1.985, (0.46, 0.3)


def grip(u):
    """推桿角度 u（負的是拉向他、正的是推出去）時，握把中心離中心多遠、多高。"""
    return PIVOT_FAR + ARM * math.sin(u), PIVOT_HIGH + ARM * math.cos(u)


# ---------- 這個檔案自己的造形工具 ----------

_stock = {}


def stock(name, maker, parent, at=(0, 0, 0), turn=0.0):
    """同樣的零件第二次開始共用網格。"""
    if name not in _stock:
        one = m.pivot(parent, at, name)
        one.rotation_euler.z = turn
        maker(one)
        bpy.context.view_layer.update()
        _stock[name] = one
        return one
    return kit.copies(_stock[name], parent, at, (0, 0, turn))


def rounded(corners, inset=0.0, steps=7, pitch=0.045):
    """圓角的凸多邊形往內縮 inset。corners 是逆時針的 (x, y, 圓角半徑)；點數跟 inset 無關，才能一圈一圈接成曲面。"""
    n, dots = len(corners), [Vector(c[:2]) for c in corners]
    fresh, normal = [], []
    for i in range(n):
        d = (dots[(i + 1) % n] - dots[i]).normalized()
        normal.append(Vector((-d.y, d.x)))
    ends = []
    for i in range(n):
        a, b = normal[i - 1], normal[i]
        half = (a + b).normalized()
        spread = half.dot(b)
        tip = dots[i] + half * (inset / spread)
        r = max(corners[i][2] - inset, 0.0015)
        hub = tip + half * (r / spread)
        start, turn = math.atan2(-a.y, -a.x), math.acos(max(-1, min(1, a.dot(b))))
        ends.append([hub + Vector((math.cos(start + turn * k / steps), math.sin(start + turn * k / steps))) * r for k in range(steps + 1)])
    for i in range(n):
        fresh += ends[i]
        a, b = ends[i][-1], ends[(i + 1) % n][0]
        cuts = max(1, round((dots[(i + 1) % n] - dots[i]).length / pitch))
        fresh += [a.lerp(b, k / cuts) for k in range(1, cuts)]
    return fresh


def rect(a, b, r):
    return [(-a, -b, r), (a, -b, r), (a, b, r), (-a, b, r)]


def skin(rings, mats, bands=None, fill=False, parent=None, at=(0, 0, 0), name="曲面", angle=32):
    """一圈一圈接成曲面；bands 是每一段用第幾種材質。fill 會把最後一圈往中間補滿（一圈圈縮小，彎的桌面才貼得住）。"""
    cols, rings = len(rings[0]), [[Vector(p) for p in ring] for ring in rings]
    bands = list(bands or [0] * (len(rings) - 1))
    faces = m.grid(len(rings), cols, True)
    which = [b for b in bands for _ in range(cols)]
    verts = [p for ring in rings for p in ring]
    if fill:
        faces.append(tuple(range(len(verts) - cols, len(verts))))
        which.append(bands[-1])
    return kit.crisp(m.solid(verts, faces, mats[0], parent, at, name, mats=mats, which=which), angle)


def block(corners, profile, mats, parent=None, at=(0, 0, 0), bands=None, fill=True, name="板", pitch=9.0, angle=32):
    """平面外形照 profile（往內縮多少, 高度）一圈圈往上長：斜邊、凹槽、凸起都一次做完。"""
    mats = mats if isinstance(mats, (list, tuple)) else [mats]
    return skin([[(p.x, p.y, z) for p in rounded(corners, inset, 7, pitch)] for inset, z in profile], mats, bands, fill, parent, at, name, angle)


def on_top(angle, far, lift=0.0):
    """桌面上的一點，沿著垂直桌面的方向浮起 lift。"""
    e = 0.003
    a = Vector((*kit.spot(angle, far - e)[:2], kit.top(angle, far - e)))
    b = Vector((*kit.spot(angle, far + e)[:2], kit.top(angle, far + e)))
    c = Vector((*kit.spot(angle - 0.2, far)[:2], kit.top(angle - 0.2, far)))
    d = Vector((*kit.spot(angle + 0.2, far)[:2], kit.top(angle + 0.2, far)))
    up = (d - c).cross(b - a).normalized()
    return Vector((*kit.spot(angle, far)[:2], kit.top(angle, far))) + (up if up.z > 0 else -up) * lift


def sheet(root, seams, pads, fars, r, profile, mats, bands, name="面板"):
    """順著桌面彎的扇形面板。桌面往兩側會翹起來，平的板子貼不住。seams 是兩邊的板縫在幾度，pads 是離板縫多遠（從頭到尾一樣寬）。"""
    far = sum(fars) / 2
    a, b = math.radians(seams[1] - seams[0]) * far / 2 - sum(pads) / 2, (fars[1] - fars[0]) / 2

    def lay(p, lift):
        reach = far + p.y
        low, high = seams[0] + math.degrees(math.asin(pads[0] / reach)), seams[1] - math.degrees(math.asin(pads[1] / reach))
        return on_top((low + high) / 2 - p.x / a * (high - low) / 2, reach, lift)

    corners = rect(a, b, r)
    rings = [[lay(p, lift) for p in rounded(corners, inset, 7, 0.03)] for inset, lift in profile]
    last, lift = rounded(corners, profile[-1][0], 7, 0.03), profile[-1][1]
    # 內部往中線一圈圈縮小補滿，最後收成一條線再焊起來，才不會有一條細縫。
    spine, bands = max(0.0, a - b), [*bands, *[bands[-1]] * 9]
    for k in range(1, 9):
        ring = []
        for p in last:
            hub = Vector((max(-spine, min(spine, p.x)), 0))
            ring.append(lay(hub.lerp(p, 1 - k / 8), lift))
        rings.append(ring)
    one = skin(rings, mats, bands[: len(rings) - 1], False, root, name=name)
    mesh = bmesh.new()
    mesh.from_mesh(one.data)
    bmesh.ops.remove_doubles(mesh, verts=mesh.verts, dist=2e-4)
    mesh.to_mesh(one.data)
    mesh.free()
    return kit.crisp(one)


def marks(parent, bars, mat, z=0.0, high=0.0012, name="刻度"):
    """很多小刻度做成同一個網格。bars 是 (x, y, 轉幾弧度, 長, 寬)，長的方向是轉過之後的 x。"""
    verts, faces = [], []
    for x, y, turn, long, wide in bars:
        c, s, base = math.cos(turn), math.sin(turn), len(verts)
        for h in (z, z + high):
            for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                u, v = u * long / 2, v * wide / 2
                verts.append((x + u * c - v * s, y + u * s + v * c, h))
        faces += [tuple(base + i for i in f) for f in ((4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7))]
    one = m.solid(verts, faces, mat, parent, name=name)
    one.data.polygons.foreach_set("use_smooth", [False] * len(faces))
    return one


def dial(r, start, end, count, long, wide):
    """沿著圓弧排的刻度，從 start 度到 end 度。"""
    out = []
    for i in range(count):
        a = math.radians(start + (end - start) * i / (count - 1))
        out.append(((r - long / 2) * math.cos(a), (r - long / 2) * math.sin(a), a, long, wide))
    return out


def band(parent, r0, r1, start, end, z, mat, name="弧帶"):
    """錶面上的一段色帶。"""
    n, verts = max(2, int(abs(end - start) / 4)), []
    for i in range(n + 1):
        a = math.radians(start + (end - start) * i / n)
        verts += [(r0 * math.cos(a), r0 * math.sin(a), z), (r1 * math.cos(a), r1 * math.sin(a), z)]
    return m.solid(verts, [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(n)], mat, parent, name=name)


def fluted(profile, count, deep, mat, parent=None, at=(0, 0, 0), fine=6, name="滾花"):
    """有直紋的車件：profile 是 (半徑, 高度, 紋路多深 0～1)。"""
    seg, verts = count * fine, []
    for r, z, bite in profile:
        for k in range(seg):
            wave = abs(math.sin(math.pi * k / fine)) ** 0.7
            reach = max(1e-4, r - deep * bite * (1 - wave))
            verts.append((reach * math.cos(TAU * k / seg), reach * math.sin(TAU * k / seg), z))
    return kit.crisp(m.solid(verts, m.grid(len(profile), seg, True), mat, parent, at, name), 40)


def jewel(tone, power=2.2):
    """燈罩：正對著看的地方最亮、邊緣暗一階，像燈泡在有厚度的罩子裡。"""
    # 共用的琥珀色亮起來會偏粉，跟主角的珊瑚色搶；燈罩用黃一點、深一點的。
    tone = {kit.AMBER: "#ffa61f", kit.WARM: "#ffd693", kit.MINT: "#3fdca0"}.get(tone, tone)
    key = ("jewel", tone, power)
    if key in m._made:
        return m._made[key]
    mat = bpy.data.materials.new(f"燈罩-{tone}")
    mat.use_nodes = True
    nodes, links, skin_ = kit._nodes(mat)
    # 沒點亮的燈罩看起來要暗下去，不能靠燈罩本身的顏色就很亮。
    skin_.inputs["Base Color"].default_value = tuple(c * (0.45 if power > DIM else 0.13) for c in m.rgb(tone)[:3]) + (1,)
    skin_.inputs["Roughness"].default_value, skin_.inputs["Coat Weight"].default_value = 0.22, 0.7
    where, far, ramp = nodes.new("ShaderNodeTexCoord"), nodes.new("ShaderNodeVectorMath"), nodes.new("ShaderNodeMapRange")
    shift = nodes.new("ShaderNodeVectorMath")
    shift.operation, far.operation = "SUBTRACT", "LENGTH"
    shift.inputs[1].default_value = (0.5, 0.5, 0.5)
    flat = nodes.new("ShaderNodeVectorMath")
    flat.operation = "MULTIPLY"
    flat.inputs[1].default_value = (1, 1, 0)
    links.new(where.outputs["Generated"], shift.inputs[0])
    links.new(shift.outputs[0], flat.inputs[0])
    links.new(flat.outputs[0], far.inputs[0])
    links.new(far.outputs["Value"], ramp.inputs["Value"])
    for name, value in (("From Min", 0.05), ("From Max", 0.62), ("To Min", 1.0), ("To Max", 0.0)):
        ramp.inputs[name].default_value = value
    tint = nodes.new("ShaderNodeMix")
    tint.data_type = "RGBA"
    pale = m.rgb(tone)
    tint.inputs["A"].default_value = pale
    tint.inputs["B"].default_value = tuple(c + (1 - c) * 0.22 for c in pale[:3]) + (1,)
    links.new(ramp.outputs[0], tint.inputs["Factor"])
    links.new(tint.outputs["Result"], skin_.inputs["Emission Color"])
    glow = kit._math(nodes, links, "ADD", power * 0.28, kit._math(nodes, links, "MULTIPLY", ramp.outputs[0], power * 0.42))
    links.new(glow, skin_.inputs["Emission Strength"])
    m._made[key] = mat
    return mat


def slate(how="round"):
    """面板底：跟正面的面板同一種槍灰，左右才接得起來。"""
    return kit.brushed("#77716a", 0.42, how, 0.08)


def cream():
    """錶面：米白，裡面有小燈，微微發光。"""
    return m.paint("#f1dfb6", rough=0.5, coat=0.15, glow=0.42)


def ink():
    return m.paint("#1d1a17", rough=0.55)


def etch():
    """填在刻痕裡的淺色漆。"""
    return m.paint("#d9d2c2", rough=0.5)


# ---------- 儀表零件：原點在底座中心，z 朝外 ----------


def gauge(parent, r=0.15, hand=50, look=0):
    """類比錶：法蘭、斜面錶圈、內凹的錶面、指針、鼓起的玻璃。"""
    seg = 128
    kit.lathe([(0, -0.03), (r * 1.2, -0.03), (r * 1.2, 0.008), (r * 1.175, 0.013), (r * 1.1, 0.013)], kit.gunmetal("spin"), parent, seg=seg, name="錶座")
    kit.lathe(
        [(r * 1.1, 0.004), (r * 1.1, 0.03), (r * 1.085, 0.037), (r * 1.045, 0.047), (r * 1.02, 0.049), (r * 1.0, 0.047), (r * 0.985, 0.042), (r * 0.965, 0.036)],
        kit.steel(), parent, seg=seg, name="錶圈",
    )
    kit.lathe([(r * 0.968, 0.037), (r * 0.95, 0.034), (r * 0.94, 0.014), (r * 0.9, 0.014)], kit.dark(), parent, seg=seg, name="錶圈內緣")
    kit.lathe([(r * 0.945, 0.0145), (r * 0.94, 0.0165), (0, 0.0165)], cream(), parent, seg=seg, name="錶面")
    z = 0.0168
    start, end = (225, -45) if look != 1 else (210, -30)
    big, small = (9, 41) if look != 1 else (7, 31)
    marks(parent, dial(r * 0.86, start, end, small, r * 0.075, r * 0.018), ink(), z)
    marks(parent, dial(r * 0.86, start, end, big, r * 0.15, r * 0.042), ink(), z)
    band(parent, r * 0.875, r * 0.888, start, end, z + 0.0006, ink())
    sweep = end - start
    band(parent, r * 0.62, r * 0.665, start + sweep * 0.12, start + sweep * 0.62, z + 0.0004, m.paint("#3f8f78", rough=0.5))
    band(parent, r * 0.62, r * 0.665, start + sweep * 0.64, end - sweep * 0.06, z + 0.0004, m.paint("#c9802a", rough=0.5))
    marks(parent, [(0, -r * 0.42, 0, r * 0.3, r * 0.022), (0, -r * 0.5, 0, r * 0.18, r * 0.022)], ink(), z)
    if look == 1:
        # 雙指針的小錶面，跟主錶不同，才不像複製貼上。
        band(parent, r * 0.2, r * 0.212, 0, 360, z + 0.0004, ink())
    needle = m.pivot(parent, (0, 0, 0.0225), "指針")
    needle.rotation_euler.z = math.radians(hand)
    kit.plate([(-r * 0.24, -r * 0.045), (0, -r * 0.034), (r * 0.8, -r * 0.007), (r * 0.8, r * 0.007), (0, r * 0.034), (-r * 0.24, r * 0.045)], 0.0035, ink(), needle, round_=0.0008, name="針")
    kit.lathe([(r * 0.1, -0.006), (r * 0.1, 0.006), (r * 0.08, 0.0095), (0, 0.0105)], kit.steel(), needle, seg=40, name="針帽")
    dome = [(r * 0.955 * math.cos(a), 0.035 + r * 0.11 * math.sin(a)) for a in (math.pi / 2 * i / 10 for i in range(11))]
    glass = kit.lathe(dome, kit.clear(body=0.0), parent, seg=seg, name="錶玻璃")
    glass.visible_shadow = False
    for k in range(4):
        a = TAU * (k + 0.5) / 4
        # 螺絲放在法蘭外緣的小耳朵上。
        ear = (r * 1.2 * math.cos(a), r * 1.2 * math.sin(a), 0)
        kit.lathe([(0, -0.03), (0.024, -0.03), (0.024, 0.008), (0.021, 0.012), (0, 0.012)], kit.gunmetal("spin"), parent, ear, seg=28, name="耳")
        kit.screw(parent, (ear[0], ear[1], 0.012), 0.0125, a)


def knob(parent, r=0.062, high=0.075, count=30):
    """滾花旋鈕：墊圈、裙邊、直紋、內凹的車紋頂面、一條指示線。"""
    kit.lathe([(0, -0.02), (r * 1.42, -0.02), (r * 1.42, 0.005), (r * 1.36, 0.009), (r * 1.2, 0.009)], kit.dark(), parent, seg=64, name="墊圈")
    kit.lathe([(r * 1.24, 0.006), (r * 1.24, 0.014), (r * 1.19, 0.02), (r * 1.03, 0.023), (r * 0.98, 0.023)], kit.steel(), parent, seg=96, name="裙邊")
    fluted([(r, 0.02, 0), (r, 0.025, 1), (r * 0.97, high * 0.86, 1), (r * 0.955, high * 0.93, 0)], count, r * 0.085, kit.steel(), parent, name="直紋")
    kit.lathe([(r * 0.955, high * 0.93), (r * 0.93, high * 0.975), (r * 0.88, high), (r * 0.8, high), (r * 0.76, high * 0.965), (0, high * 0.955)], kit.steel(), parent, seg=96, name="頂面")
    kit.box((r * 0.2, r * 0.035, 0.0025), ink(), parent, (r * 0.56, 0, high * 0.965), 0.001, "指示線")


def scale(parent, r, start=225, end=-45, count=11, long=1.0):
    """旋鈕外圈的刻度，頭尾和中間比較長。"""
    marks(parent, dial(r, start, end, count, 0.014 * long, 0.0045), etch(), 0.0)
    marks(parent, dial(r + 0.008 * long, start, end, 3, 0.024 * long, 0.006), etch(), 0.0)


def key(parent, a, b, tone, power=2.0):
    """方形燈鍵：黑色座框、一圈鋼邊、鼓起的燈罩。"""
    block(rect(a + 0.016, b + 0.016, 0.018), [(0, -0.02), (0, 0.007), (0.003, 0.010), (0.010, 0.010), (0.013, 0.005)], kit.dark(), parent, name="鍵框")
    block(rect(a + 0.005, b + 0.005, 0.013), [(0, 0.004), (0, 0.014), (0.0025, 0.0165), (0.006, 0.0165), (0.0075, 0.012)], kit.brushed("#a9a6a2", 0.3, "x"), parent, name="鋼邊", fill=False)
    block(rect(a, b, 0.011), [(0, 0.008), (0, 0.022), (0.002, 0.026), (0.006, 0.0285), (0.013, 0.0300), (0.022, 0.0305)], jewel(tone, power), parent, name="燈罩")


def button(parent, r, tone, power=2.2):
    """圓形燈鈕：鋼圈、黑縫、鼓起的燈罩。"""
    kit.lathe([(0, -0.02), (r * 1.55, -0.02), (r * 1.55, 0.006), (r * 1.48, 0.011), (r * 1.3, 0.013), (r * 1.27, 0.024), (r * 1.2, 0.029), (r * 1.1, 0.029), (r * 1.05, 0.024), (r * 1.05, 0.01)], kit.steel(), parent, seg=72, name="鋼圈")
    kit.lathe([(r * 1.06, 0.0095), (0, 0.0095)], kit.dark(), parent, seg=48, name="縫")
    kit.lathe([(r, 0.008), (r, 0.03), (r * 0.965, 0.036), (r * 0.86, 0.041), (r * 0.6, 0.0455), (r * 0.3, 0.0475), (0, 0.048)], jewel(tone, power), parent, seg=64, name="燈罩")


def hexagon(r):
    return [(r * math.cos(TAU * k / 6), r * math.sin(TAU * k / 6)) for k in range(6)]


def bat(parent, lean=0.32, long=0.105, at=(0, 0, 0)):
    """球棒形的撥桿：六角螺帽、螺紋套筒、往外變粗的桿子。"""
    kit.lathe([(0, -0.01), (0.043, -0.01), (0.043, 0.003), (0.040, 0.006), (0, 0.006)], kit.steel(), parent, at, 48, name="墊圈")
    kit.plate(hexagon(0.034), 0.016, kit.steel(), parent, Vector(at) + Vector((0, 0, 0.005)), 0.002, "六角螺帽")
    kit.lathe([(0.021, 0.02)] + [(0.021 - 0.0018 * (i % 2), 0.022 + i * 0.003) for i in range(6)] + [(0.017, 0.041), (0.011, 0.041), (0.010, 0.032), (0, 0.032)], kit.steel(), parent, at, 40, name="套筒")
    hinge = m.pivot(parent, Vector(at) + Vector((0, 0, 0.034)), "撥桿")
    hinge.rotation_euler.x = lean
    kit.lathe([(0, 0), (0.0095, 0), (0.0105, long * 0.5), (0.0155, long * 0.86), (0.0155, long * 0.93), (0.012, long * 0.985), (0, long)], kit.steel(), hinge, seg=36, name="桿")


def guarded(parent):
    """有保險蓋的開關：蓋子掀開立著，底下的撥桿才撥得到。紅色留給正面那兩顆，這顆是深色金屬加一條琥珀線。"""
    block(rect(0.085, 0.125, 0.018), [(0, -0.03), (0, 0.010), (0.004, 0.014)], kit.gunmetal("y"), parent, name="底座")
    for x in (-0.066, 0.066):
        for y in (-0.104, 0.104):
            kit.screw(parent, (x, y, 0.014), 0.0115, x * 9 + y * 5)
    bat(parent, 0.3, 0.095, (0, -0.045, 0.012))
    # 兩片轉軸耳朵和中間的銷。
    for x in (-0.057, 0.057):
        ear = kit.plate([(-0.026, 0.0), (0.026, 0.0), *[(0.021 * math.cos(math.pi * k / 12), 0.034 + 0.021 * math.sin(math.pi * k / 12)) for k in range(13)]], 0.008, kit.steel("x"), parent, (x - 0.004, 0.062, 0.012), 0.0015, "轉軸耳")
        ear.rotation_euler = (math.pi / 2, 0, math.pi / 2)
        ear.location = (x, 0.062, 0.012)
    pin = kit.lathe([(0, -0.07), (0.0095, -0.07), (0.0115, -0.068), (0.0115, 0.068), (0.0095, 0.07), (0, 0.07)], kit.steel(), parent, (0, 0.062, 0.046), 28, name="銷")
    pin.rotation_euler.y = math.pi / 2
    lid = m.pivot(parent, (0, 0.062, 0.046), "保險蓋")
    lid.rotation_euler.x = math.radians(-52)
    # 蓋子是倒 U 形：上蓋、兩片側板、前唇。蓋著的時候往他的方向伸，掀開時整片立起來。
    cover = m.paint("#3a3b40", rough=0.38, metal=0.6, coat=0.3)
    for x in (-0.043, 0.043):
        side = kit.plate([(0.018, -0.02), (0.012, 0.022), (-0.150, 0.034), (-0.166, 0.024), (-0.166, -0.004), (-0.140, -0.020), (-0.06, -0.012)], 0.008, cover, lid, round_=0.002, name="蓋側")
        side.rotation_euler = (math.pi / 2, 0, math.pi / 2)
        side.location = (x, 0, 0)
    roof = kit.box((0.047, 0.088, 0.0045), cover, lid, (0, -0.075, 0.0299), 0.004, "蓋面")
    roof.rotation_euler.x = -0.073
    kit.box((0.047, 0.0045, 0.02), cover, lid, (0, -0.164, 0.016), 0.004, "蓋唇")
    for i in range(4):
        rib = kit.box((0.034, 0.0032, 0.003), cover, lid, (0, -0.088 - i * 0.013, 0.0356 + i * 0.00095), 0.0025, "止滑條")
        rib.rotation_euler.x = -0.073
    stripe = kit.box((0.0474, 0.006, 0.0008), m.paint("#e8a02c", rough=0.4), lid, (0, -0.150, 0.0405), 0.0004, "警示線")
    stripe.rotation_euler.x = -0.073


def trim(parent):
    """配平輪：輪子一半埋在面板裡，露出來的地方有滾花，旁邊一條刻度。"""
    a, b = 0.050, 0.130
    block(
        rect(a + 0.034, b + 0.034, 0.026),
        [(0, -0.03), (0, 0.020), (0.005, 0.026), (0.026, 0.026), (0.030, 0.022), (0.032, 0.002)],
        [kit.titanium("y"), kit.dark()], parent, bands=[0, 0, 0, 0, 1], name="輪框",
    )
    for x in (-1, 1):
        for y in (-1, 1):
            kit.screw(parent, (x * (a + 0.0165), y * (b + 0.0165), 0.026), 0.0105, x + y)
    wheel = m.pivot(parent, (0, 0, -0.060), "輪")
    wheel.rotation_euler = (0.13, 0, 0)
    turn = m.pivot(wheel, name="輪軸")
    turn.rotation_euler.y = math.pi / 2
    r, w = 0.148, 0.038
    fluted([(r * 0.93, -w, 0), (r * 0.975, -w, 0.0), (r, -w * 0.82, 1), (r, w * 0.82, 1), (r * 0.975, w, 0), (r * 0.93, w, 0)], 60, 0.0065, kit.brushed("#33343a", 0.42, "spin", 0.08), turn, name="輪緣")
    for s in (-1, 1):
        kit.lathe([(r * 0.935, s * w), (r * 0.91, s * (w - 0.004)), (r * 0.86, s * (w - 0.009)), (r * 0.6, s * (w - 0.009))][:: s], kit.steel(), turn, seg=120, name="輪面")
    # 輪緣上一道白線，看得出轉到哪裡。
    line = kit.box((w * 0.84, 0.0045, 0.002), etch(), wheel, (0, 0, r - 0.0005), 0.001, "標線")
    line.location = (0, 0, r + 0.0002)


# ---------- 節流閥 ----------


def _arch(r, span, n=24, low=None):
    """以轉軸為圓心的一段弧，(前後, 高)；low 是底邊的高度。"""
    dots = [(r * math.sin(span * (1 - 2 * k / n)), r * math.cos(span * (1 - 2 * k / n))) for k in range(n + 1)]
    return dots if low is None else [*dots, (-r * math.sin(span), low), (r * math.sin(span), low)]


def _strip(low, high, span, mid=0.0, n=30):
    """一段有厚度的圓弧，(前後, 高)：從半徑 low 到 high，以角度 mid 為中心。"""
    spots = [mid + span * (1 - 2 * k / n) for k in range(n + 1)]
    return [(high * math.sin(a), high * math.cos(a)) for a in spots] + [(low * math.sin(a), low * math.cos(a)) for a in spots[::-1]]


def _slab_x(outline, x0, x1, mat, parent, round_=0.003, name="側板"):
    """外形畫在前後－上下那個平面，沿左右方向長出厚度。"""
    one = kit.plate(outline, x1 - x0, mat, parent, round_=round_, name=name)
    one.matrix_local = Matrix.Translation(((x0 + x1) / 2, 0, 0)) @ Matrix(((0, 0, 1), (1, 0, 0), (0, 1, 0))).to_4x4()
    return one


def quadrant(root):
    """節流閥的座：拱形外殼跟推桿同一個圓心，推桿轉到哪裡，露出來的高度都一樣。"""
    base = kit.mount(root, STATION, PIVOT_FAR, name="節流閥")
    axis = PIVOT_HIGH - kit.TOP
    sheet(root, (-96, -46), (0.032, 0.022), (0.896, 1.370), 0.045, [(0, -0.02), (0, 0.013), (0.005, 0.018), (0.014, 0.018), (0.020, DECK)], [kit.titanium(), slate()], [0, 0, 0, 0, 1], "節流閥面板")
    for a, f in ((-90.4, 0.944), (-51.0, 0.944), (-92.4, 1.326), (-49.4, 1.326)):
        kit.screw(kit.mount(root, a, f, DECK, "螺絲座"), (0, 0, 0), 0.0145, a)
    arch = m.pivot(base, (0, 0, axis), "拱座")
    floor = DECK - 0.003 - axis
    outer = 0.380
    span = 0.590
    # 推到底（SWING）時剛好輕輕碰到擋塊。
    slot = 0.492
    # 圓角會讓外形再胖 0.004，刻度和螺絲要貼在真正的表面上。
    crown = outer + 0.004
    shell, black, shine = kit.brushed("#aaa49b", 0.3, "spin"), m.paint("#050506", rough=0.95), m.paint("#e2e0dc", rough=0.14, metal=1.0)
    # 兩道槽把拱面分成三條肋：肋身和槽底全黑，上面蓋一片亮的弧形鋼板，縮到很小也看得出兩道槽。
    kit.box((0.114, 0.19, 0.003), black, arch, (0, 0, floor + 0.004), 0.001, "槽底")
    ribs = ((-0.118, -0.0765), (-0.0335, 0.0335), (0.0765, 0.118))
    for x0, x1 in ribs:
        _slab_x(_arch(outer - 0.012, slot, low=floor), x0 + 0.002, x1 - 0.002, black, arch, 0.002, "肋身")
        _slab_x(_strip(outer - 0.014, outer, slot), x0, x1, shell, arch, 0.004, "肋")
    for s in (-1, 1):
        a0, a1 = slot + 0.006, span
        dots = [(s * outer * math.sin(a0 + (a1 - a0) * k / 10), outer * math.cos(a0 + (a1 - a0) * k / 10)) for k in range(11)]
        shape = [*dots, (s * outer * math.sin(a1), floor), (s * outer * math.sin(a0), floor)]
        _slab_x(shape if s < 0 else shape[::-1], -0.118, 0.118, shell, arch, 0.004, "端塊")
        cap = m.pivot(arch, (0, 0, 0), "端塊螺絲")
        cap.rotation_euler.x = -s * (slot + 0.053)
        for x in (-0.085, 0, 0.085):
            kit.screw(cap, (x, 0, crown), 0.0115, x * 20)
        # 槽的兩頭有橡膠擋塊，推桿到底不會撞到金屬。
        stop = m.pivot(arch, name="擋塊")
        stop.rotation_euler.x = -s * (slot - 0.012)
        for x in (-0.055, 0.055):
            kit.box((0.0195, 0.006, 0.02), kit.rubber(), stop, (x, 0, outer - 0.026), 0.003, "擋塊")
        # 每道槽的邊框：一圈拋光的細條，比肋高一點點，接住光。
        for x in (-0.055, 0.055):
            _slab_x(_strip(outer - 0.006, crown + 0.0012, slot + 0.012), x + s * 0.0232 - 0.0027, x + s * 0.0232 + 0.0027, shine, arch, 0.0012, "槽邊")
            kit.box((0.0258, 0.0027, 0.006), shine, stop, (x, s * 0.0085, crown - 0.0048), 0.0012, "槽邊")
    # 側板：比拱面高一圈，像兩片夾板把肋夾住。
    for s in (-1, 1):
        cheek = _arch(outer + 0.006, span + 0.012, 40, floor)
        x0, x1 = sorted((s * 0.121, s * 0.147))
        _slab_x(cheek, x0, x1, kit.titanium("y"), arch, 0.005, "側板")
        inner = _arch(outer - 0.017, span - 0.05, 40, floor + 0.012)
        x0, x1 = sorted((s * 0.140, s * 0.1525))
        _slab_x(inner, x0, x1, kit.gunmetal("y"), arch, 0.003, "側板凸面")
        for a in (-0.32, -0.16, 0, 0.16, 0.32):
            seat = m.pivot(arch, (s * 0.1522, 0.341 * math.sin(a), 0.341 * math.cos(a) + 0.005), "側板螺栓")
            seat.rotation_euler = (a, s * math.pi / 2, 0)
            kit.lathe([(0, 0), (0.0165, 0), (0.0165, 0.0016), (0.0150, 0.0030), (0, 0.0030)], kit.brushed("#8f8b85", 0.36, "spin"), seat, seg=32, name="墊圈")
            kit.screw(seat, (0, 0, 0.0030), 0.0108, a)
        # 側板底下的角鋼，用螺栓鎖在底板上。
        block(rect(0.021, 0.185, 0.008), [(0, 0.008), (0, 0.020), (0.003, 0.023)], kit.steel("y"), base, (s * 0.172, 0, 0), name="角鋼")
        for y in (-0.165, -0.055, 0.055, 0.165):
            kit.screw(base, (s * 0.174, y, 0.023), 0.0125, y * 11)
    # 中間那條肋刻主刻度，兩邊的肋刻短線；停車位和全速各一格琥珀色。
    for i in range(13):
        a = -0.36 + 0.06 * i
        tick = m.pivot(arch, name="刻度")
        tick.rotation_euler.x = -a
        long, wide = (0.026, 0.0040) if i % 3 == 0 else (0.016, 0.0024)
        tone = m.paint("#ff9d1c", rough=0.4, glow=1.2) if i in (0, 12) else ink()
        kit.box((long, wide, 0.001), tone, tick, (0, 0, crown), 0.0006, "主刻度")
        for s in (-1, 1):
            kit.box((0.013 if i % 3 == 0 else 0.008, wide * 0.85, 0.001), ink(), tick, (s * (0.0985 if i % 3 == 0 else 0.0935), 0, crown), 0.0006, "短刻度")
    # 肩部：手會蓋住的地方留空，只在靠外側放兩顆小燈和一排防滑條。
    for s in (-1, 1):
        block(rect(0.033, 0.150, 0.010), [(0, 0.008), (0, 0.017), (0.003, 0.020), (0.007, 0.020), (0.010, 0.015)], [kit.steel("y"), kit.dark()], base, (s * 0.237, -0.035, 0), bands=[0, 0, 0, 1], name="止滑框")
        for i in range(17):
            kit.box((0.0205, 0.0046, 0.0035), kit.rubber(), base, (s * 0.237, -0.035 - 0.128 + i * 0.016, 0.0180), 0.0022, "止滑條")
        stock(f"小燈{s}", lambda p, s=s: button(p, 0.017, kit.AMBER if s < 0 else kit.MINT, 2.0), base, (s * 0.237, 0.168, DECK))


def throttle(root):
    """會動的推桿：回傳轉軸物件，rotation_euler.x 是 0 時直立，推到底是 SWING。"""
    # 座標系轉半圈，x 軸朝他的左手邊，正的角度才會是往外推。
    seat = kit.mount(root, STATION, PIVOT_FAR, name="推桿座", turn=180)
    axle = m.pivot(seat, (0, 0, PIVOT_HIGH - kit.TOP), "推桿")
    # 臂面正對鏡頭，全拋光只會照出一片黑；拉絲鋼才接得住主光。
    polish = kit.brushed("#dedbd6", 0.34, "y", 0.07)
    for s in (-1, 1):
        # 臂是一片帶腰身的厚鋼板，上端一個圓環抱住握把。
        shape = [(-0.034, 0.285), (0.034, 0.285), (0.032, 0.44), (0.030, ARM - 0.030), (-0.030, ARM - 0.030), (-0.032, 0.44)]
        _slab_x(shape, s * 0.055 - 0.0115, s * 0.055 + 0.0115, polish, axle, 0.0035, "臂")
        ring = kit.lathe([(0.046, -0.0195), (0.061, -0.0195), (0.066, -0.0145), (0.066, 0.0145), (0.061, 0.0195), (0.046, 0.0195)], kit.steel(), axle, seg=80, name="抱環")
        ring.matrix_local = Matrix.Translation((s * 0.055, 0, ARM)) @ Matrix.Rotation(math.pi / 2, 4, "Y")
        # 抱環靠他那一面的鎖緊螺絲。
        bolt = kit.screw(axle, (s * 0.055, 0.0655, ARM), 0.0115, 0.3)
        bolt.rotation_euler.x = -math.pi / 2
    # 兩片臂之間的橫拉桿和外側的六角螺栓，臂才不會各走各的。
    tie = m.pivot(axle, (0, 0, 0.452), "橫拉桿")
    tie.rotation_euler.y = math.pi / 2
    kit.lathe([(0.0125, -0.0445), (0.0125, 0.0445)], kit.gunmetal("spin"), tie, seg=40, name="拉桿")
    for s in (-1, 1):
        nut = kit.plate(hexagon(0.0175), 0.0085, kit.steel(), tie, (0, 0, 0.0660 if s > 0 else -0.0745), 0.0015, "螺栓頭")
        nut.rotation_euler.z = 0.3
    bar = m.pivot(axle, (0, 0, ARM), "握把")
    bar.rotation_euler.y = math.pi / 2
    r, half = GRIP_THICK, GRIP_HALF
    kit.lathe([(r * 0.86, -0.037), (r * 0.86, -0.006), (r * 0.82, -0.004), (r * 0.82, 0.004), (r * 0.86, 0.006), (r * 0.86, 0.037)], kit.steel(), bar, seg=80, name="中軸")
    for s in (-1, 1):
        # 橡膠套：一圈圈淺溝，兩頭收一點。
        spots, x, end = [(r * 0.80, 0.0745), (r * 0.93, 0.0745), (r * 0.99, 0.079)], 0.092, half - 0.098
        while x < end - 0.02:
            spots += [(r, x), (r, x + 0.0095), (r * 0.945, x + 0.0115), (r * 0.945, x + 0.0140)]
            x += 0.0160
        spots += [(r, x), (r, end - 0.004), (r * 0.95, end)]
        rows = [(a, s * b) for a, b in spots]
        kit.lathe(rows if s > 0 else rows[::-1], kit.rubber(), bar, seg=72, name="橡膠套")
        # 端蓋內側一圈琥珀色的燈環，手握著的時候也看得到握把有多長。
        rows = [(r * 0.86, end - 0.001), (r * 0.98, end + 0.002), (r * 0.98, end + 0.005), (r * 1.05, end + 0.0055), (r * 1.05, end + 0.0175), (r * 0.98, end + 0.018), (r * 0.98, end + 0.024)]
        rows = [(a, s * b) for a, b in rows]
        kit.lathe(rows if s > 0 else rows[::-1], kit.dark(), bar, seg=72, name="燈環座")
        rows = [(r * 1.045, s * (end + 0.0062)), (r * 1.075, s * (end + 0.0085)), (r * 1.075, s * (end + 0.0145)), (r * 1.045, s * (end + 0.0168))]
        kit.lathe(rows if s > 0 else rows[::-1], m.paint("#ffa61f", rough=0.3, coat=0.5, glow=2.2), bar, seg=72, name="燈環")
        # 滾花端蓋。
        e0 = half - 0.074
        rows = [(r * 0.9, e0, 0), (r * 1.06, e0 + 0.001, 0), (r * 1.10, e0 + 0.005, 0), (r * 1.10, e0 + 0.013, 0), (r * 1.06, e0 + 0.016, 0), (r * 1.06, e0 + 0.020, 0), (r * 1.11, e0 + 0.023, 1), (r * 1.11, e0 + 0.052, 1), (r * 1.06, e0 + 0.055, 0), (r * 1.06, e0 + 0.059, 0), (r * 1.09, e0 + 0.062, 0), (r * 1.09, half - 0.005, 0), (r * 1.0, half, 0), (r * 0.72, half, 0), (r * 0.66, half - 0.006, 0), (0, half - 0.006, 0)]
        rows = [(a, s * b, c) for a, b, c in rows]
        fluted(rows if s > 0 else rows[::-1], 44, 0.0045, kit.steel(), bar, name="端蓋")
        cap = kit.screw(bar, (0, 0, s * (half - 0.006)), 0.02, 0.2)
        cap.rotation_euler.x = 0 if s > 0 else math.pi
    return axle


# ---------- 左側面板 ----------

RIM = [(0, -0.03), (0, 0.013), (0.005, 0.018), (0.016, 0.018), (0.022, SEAT)]


def panel(root, seams, pads, fars, r=0.045, screws=(), floor=None):
    """鎖在桌面上的面板：細鈦邊框、深色的底。"""
    sheet(root, seams, pads, fars, r, RIM, [kit.titanium(), floor or slate()], [0, 0, 0, 0, 1])
    for a, f in screws:
        kit.screw(kit.mount(root, a, f, PLATE if floor else SEAT, "螺絲座"), (0, 0, 0), 0.0145, a * 0.7 + f)


def station(root):
    """主錶最大，旁邊的一階一階小下去；外圈看、內圈動手。"""
    line, split, gap, brim = 1.868, -69.2, 0.0045, 0.0275
    panel(root, (-96, -46.3), (0.030, 0.030), (1.490, 2.306), 0.055, [(-93.0, 1.545), (-49.6, 1.545), (-48.8, 2.262), (-73.2, 1.545), (-49.1, line + 0.04)], kit.dark())
    # 框裡面三塊薄板，中間留真的溝，分組不靠貼線。
    for seams, pads, fars in (
        ((-96, -46.3), (0.030 + brim, 0.030 + brim), (1.490 + brim, line - gap)),
        ((-96, split), (0.030 + brim, gap), (line + gap, 2.306 - brim)),
        ((split, -46.3), (gap, 0.030 + brim), (line + gap, 2.306 - brim)),
    ):
        sheet(root, seams, pads, fars, 0.030, [(0, SEAT - 0.004), (0, PLATE - 0.0025), (0.0007, PLATE - 0.0007), (0.0025, PLATE)], [kit.titanium(), slate()], [0, 0, 1], "薄板")
    outer, inner = 2.080, 1.690

    def at(angle, far, turn=0.0):
        return kit.mount(root, angle, far, PLATE, "座", turn)

    # 外圈：主錶、副錶、保險開關、一排燈、兩支撥桿。
    gauge(at(-87.9, outer), 0.166, 62, 0)
    gauge(at(-75.9, outer), 0.112, 138, 1)
    guarded(at(-64.0, outer))
    for i, tone in enumerate((kit.AMBER, kit.WARM, kit.MINT)):
        stock(f"圓燈{tone}", lambda p, t=tone: button(p, 0.029, t), at(-57.0, outer - 0.112 + i * 0.112))
    bat(at(-52.1, outer - 0.066), 0.3)
    bat(at(-52.1, outer + 0.072), -0.3)
    # 內圈：配平輪、兩顆旋鈕、六顆燈鍵。
    trim(at(-87.4, inner))
    marks(at(-83.0, inner), [(0, -0.112 + 0.028 * i, 0, 0.034 if i % 4 == 0 else 0.018, 0.0045) for i in range(9)], etch())
    for a, turn in ((-77.2, 0.6), (-67.6, 2.3)):
        seat = at(a, inner)
        scale(seat, 0.118)
        stock("旋鈕", lambda p: knob(p), seat, turn=turn)
    # 只亮兩顆，其他的燈罩看得到顏色但沒點亮，亮著的才有意思。
    for i in range(6):
        tone, power = ((kit.WARM, DIM), (kit.WARM, DIM), (kit.MINT, 2.0), (kit.AMBER, 2.0), (kit.WARM, DIM), (kit.AMBER, DIM))[i]
        stock(f"燈鍵{tone}{power}", lambda p, t=tone, w=power: key(p, 0.040, 0.033, t, w), at(-59.6 + 4.15 * (i % 3), inner + 0.056 - 0.112 * (i // 3)))


# ---------- 翅膀上的螢幕 ----------


def ground(frame, x, y):
    """在 frame 座標裡，(x, y) 正下方的桌面在多高。"""
    z = 0.0
    for _ in range(6):
        p = frame @ Vector((x, y, z))
        z -= (p.z - kit.top(math.degrees(math.atan2(p.x, -p.y)), math.hypot(p.x, p.y))) * 0.75
    return z


# 螢幕殼的外形：下緣（靠近他）收窄，才塞得進扇形的翅膀。
SHELL = [(-0.40, -0.485, 0.10), (0.40, -0.485, 0.10), (0.530, -0.31, 0.16), (0.535, 0.403, 0.10), (-0.535, 0.403, 0.10), (-0.530, -0.31, 0.16)]


def display(root, side, name):
    """一面螢幕。side：1 是畫面右邊、-1 是左邊；整個殼像楔子，把螢幕往鏡頭和他之間多抬一點。"""
    base = kit.mount(root, side * WING, SCREEN_FAR, name=f"螢幕-{name}")
    # 剛建好的座標要先更新，讀回來才是對的。
    bpy.context.view_layer.update()
    world = base.matrix_local.copy()
    # 畫面右邊那面，+x 朝鏡頭；左邊那面相反。
    tilt = Matrix.Translation((0, 0, 0.325)) @ Matrix.Rotation(side * math.radians(19), 4, "Y") @ Matrix.Rotation(math.radians(16), 4, "X")
    face = m.pivot(base, name="斜面")
    face.matrix_local = tilt

    def foot(p, lift):
        return Vector((p.x, p.y, ground(world, p.x, p.y) + lift))

    def edge(inset, z):
        return [tilt @ Vector((p.x, p.y, z)) for p in rounded(SHELL, inset, 9, 0.05)]

    top = edge(0, -0.030)

    def tuck(p):
        """底部要塞進翼板：翼板往尾端越來越窄，所以那一側收得多、越靠近他收越多；另一側只讓出螺絲的位置。前緣不收，翼板的接縫藏在腳下。"""
        if p.x * side > 0:
            return Vector((p.x * 0.965, p.y, 0))
        return Vector((p.x * (0.826 + 0.25 * max(-0.5, min(0.4, p.y))), p.y, 0))

    base_line = lambda out: [tuck(p) for p in (tilt @ Vector((q.x, q.y, 0)) for q in rounded(SHELL, -out, 9, 0.05))]
    # 底座凸緣：貼著桌面，鎖一圈螺栓。
    skin([[foot(p, z) for p in base_line(o)] for o, z in ((0.026, -0.03), (0.026, 0.018), (0.022, 0.022), (0.002, 0.022))], [kit.gunmetal()], None, False, base, name="凸緣")
    line, gone = base_line(0.0135), 0.1
    for i, p in enumerate(line):
        gone += (p - line[i - 1]).length if i else 0
        if gone > 0.17:
            gone = 0.0
            kit.screw(base, foot(p, 0.022), 0.0085, i)
    # 殼身：底下一圈暗縫，往上微微收進去。
    walls, bands = [[foot(p, 0.018) for p in base_line(0.004)], [foot(p, 0.030) for p in base_line(0.004)], [foot(p, 0.030) for p in base_line(0.018)], [foot(p, 0.036) for p in base_line(0.021)]], [1, 1, 0]
    low = walls[-1]
    for u in (0.12, 0.3, 0.6, 1.0):
        pinch = 0.012 * math.sin(math.pi * u)
        ring = []
        for a, b, c in zip(low, top, base_line(0)):
            p = a.lerp(b, u)
            inward = Vector((-p.x, -p.y, 0)).normalized() * pinch
            ring.append(p + inward)
        walls.append(ring)
        bands.append(0)
    for inset, z in ((0, -0.010), (0.003, -0.003), (0.010, 0.0), (0.020, 0.0), (0.024, -0.006)):
        walls.append(edge(inset, z))
        bands.append(0)
    walls.append(edge(0.030, -0.006))
    bands.append(2)
    skin(walls, [kit.titanium(), kit.dark(), slate("x")], bands, True, base, name="螢幕殼")

    a, b = GLASS
    # 錶框：外緣倒角、頂面、往玻璃斜下去，最裡面一圈黑色陰影唇。四面斜坡朝四個方向，拉絲會變成斑點，所以用素面金屬，只把內緣那條稜線拋亮。
    block(
        rect(a + 0.051, b + 0.051, 0.092),
        [(0, -0.012), (0, 0.022), (0.005, 0.030), (0.012, 0.033), (0.031, 0.033), (0.0345, 0.0315), (0.046, 0.016)],
        [m.paint("#9b9893", rough=0.3, metal=1.0), m.paint("#e2e0dc", rough=0.12, metal=1.0)], face, bands=[0, 0, 0, 0, 1, 0], name="錶框", fill=False,
    )
    block(rect(a + 0.006, b + 0.006, 0.050), [(0, 0.017), (0.001, 0.010), (0.005, 0.003), (0.012, 0.003)], m.paint("#08090b", rough=0.9), face, name="陰影唇", fill=False)
    block(rect(a, b, 0.046), [(0, 0.0035), (0.001, 0.0036)], kit.screen(power=0.3), face, name="螢幕")
    kit.keep(name, face, a, b, 0.0036)
    for x in (-1, 1):
        for y in (-1, 1):
            kit.screw(face, (x * (a + 0.0085), y * (b + 0.0085), 0.0328), 0.0095, x + 2 * y)

    # 遮光罩：立在外側那條直邊後面，兩端順著收低、沉進殼裡，用兩片腳鎖住。
    tip, back, rows = a - 0.035, b + 0.0505, [[] for _ in range(6)]
    for k in range(61):
        x = tip * (1 - 2 * k / 60)
        u = (tip - abs(x)) / tip
        high, sink = 0.004 + 0.105 * m.ease(min(1.0, u / 0.42)), 0.012 * (1 - min(1.0, u * tip / 0.05))
        for i, (o, z) in enumerate(((0.011, -0.008), (0.011, high - 0.005), (0.008, high), (0.005, high), (0.002, high - 0.005), (0.002, -0.008))):
            rows[i].append(Vector((x, back + o - 0.030 * (max(0, z) / 0.115) ** 2, z - sink)))
    n = len(rows[0])
    verts, faces = [v for row in rows for v in row], []
    for i in range(6):
        j = (i + 1) % 6
        faces += [(i * n + k, i * n + k + 1, j * n + k + 1, j * n + k) for k in range(n - 1)]
    faces += [tuple(i * n for i in range(6)), tuple(i * n + n - 1 for i in range(5, -1, -1))]
    visor = m.paint("#26272c", rough=0.5, coat=0.1)
    hood = kit.crisp(m.solid(verts, faces, visor, face, name="遮光罩"), 40)
    hood.data.flip_normals()
    for x in (-0.28, 0, 0.28):
        kit.box((0.034, 0.0095, 0.0022), visor, face, (x, back + 0.0195, -0.0042), 0.0018, "罩腳")
        for d in (-0.02, 0.02):
            kit.screw(face, (x + d, back + 0.0205, -0.0022), 0.0072, x + d)

    # 下緣一排燈鍵。
    for i, (tone, power) in enumerate(((kit.WARM, DIM), (kit.AMBER, 1.8), (kit.WARM, DIM), (kit.MINT, 1.8), (kit.AMBER, DIM))[:: side]):
        stock(f"長燈鍵{tone}{power}", lambda p, t=tone, w=power: key(p, 0.050, 0.024, t, w), face, (-0.29 + 0.145 * i, -0.415, -0.006))


def slots(root, side):
    """散熱孔：螢幕前面那道彎坡上的一排長孔，鋼邊、裡面全黑。"""
    count, mid = 13, side * 112.2
    for i in range(count):
        a = mid + 1.45 * (i - (count - 1) / 2)
        sheet(root, (a - 0.45, a + 0.45), (0, 0), (1.440, 1.550), 0.0112, [(0, -0.012), (0, -0.004), (0.0015, -0.002), (0.0035, -0.002), (0.0045, -0.0072)], [kit.steel("x"), m.paint("#030304", rough=0.95)], [0, 0, 0, 1], "散熱孔")


def shelf(root, side):
    """螢幕前面、靠近他的小面板：一顆小錶，下面左右各一顆旋鈕。"""
    pads = (0.120, 0.200)
    seams = (96, 132) if side > 0 else (-132, -96)
    pads = pads if side > 0 else pads[::-1]
    mid = side * 112.2
    panel(root, seams, pads, (0.998, 1.402), 0.06, [(mid + s * 8.6, 1.352) for s in (-1, 1)] + [(mid, 1.035)])
    gauge(kit.mount(root, mid, 1.262, SEAT, "座"), 0.083, 100 if side > 0 else 40, 1)
    for s in (-1, 1):
        seat = kit.mount(root, mid + s * 5.2, 1.100, SEAT, "座")
        scale(seat, 0.0625, count=9, long=0.45)
        stock("小旋鈕", lambda p: knob(p, 0.037, 0.058, 24), seat, turn=1.1 + s * 0.8)
    slots(root, side)


def build(root):
    _stock.clear()
    quadrant(root)
    station(root)
    for side, name in ((-1, "left"), (1, "right")):
        display(root, side, name)
        shelf(root, side)
