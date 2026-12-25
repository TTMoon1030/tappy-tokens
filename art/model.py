# 珊瑚小子的 Blender 模型：一塊會發光的珊瑚色瓷器，頭頂粉白、腳底橘紅。
# 頭、身體、手、腳是同一塊曲面，沒有接縫；臉上只有兩顆發光的眼睛，沒有框、沒有嘴，頭上沒有東西。
# 由 render.py 載入；也可以在 Blender 的 Scripting 分頁打開執行，就會把模型建出來。
import math
import os

import bpy
from mathutils import Euler, Vector

TAU = math.pi * 2

# ---------- 材質 ----------


def rgb(hexa):
    parts = [int(hexa[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in parts) + (1,)


_made = {}


def paint(hexa, rough=0.4, coat=0.0, soft=0.0, metal=0.0, glow=0.0, alpha=1.0, grain=0.0, scale=120.0):
    """真實材質。grain 是表面細紋的深淺。"""
    key = (hexa, rough, coat, soft, metal, glow, alpha, grain, scale)
    if key in _made:
        return _made[key]
    mat = bpy.data.materials.new(f"{hexa}-{len(_made)}")
    mat.use_nodes = True
    node = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    values = {
        "Base Color": rgb(hexa), "Roughness": rough, "Coat Weight": coat, "Coat Roughness": 0.04,
        "Subsurface Weight": soft, "Subsurface Scale": 0.08, "Metallic": metal, "IOR": 1.47, "Alpha": alpha,
        "Emission Color": rgb(hexa), "Emission Strength": glow,
    }
    for name, value in values.items():
        if name in node.inputs:
            node.inputs[name].default_value = value
    if grain:
        nodes, links = mat.node_tree.nodes, mat.node_tree.links
        where, noise, bump = nodes.new("ShaderNodeTexCoord"), nodes.new("ShaderNodeTexNoise"), nodes.new("ShaderNodeBump")
        noise.inputs["Scale"].default_value = scale
        bump.inputs["Strength"].default_value = grain
        bump.inputs["Distance"].default_value = 0.01
        links.new(where.outputs["Object"], noise.inputs["Vector"])
        links.new(noise.outputs[0], bump.inputs["Height"])
        links.new(bump.outputs["Normal"], node.inputs["Normal"])
    _made[key] = mat
    return mat


PEARL, GRAPHITE, AMBER = "#f1f2f4", "#2b2e35", "#ff6a3d"


def pearl():
    """珍珠白陶瓷。"""
    return paint(PEARL, rough=0.3, coat=0.5, soft=0.08)


def graphite():
    """噴砂的深灰，像西裝料子一樣不反光。"""
    return paint(GRAPHITE, rough=0.5, coat=0.08, metal=0.25, grain=0.12, scale=220)


def glass():
    return paint("#07080b", rough=0.05, coat=1)


def steel():
    return paint("#c9ccd2", rough=0.24, metal=1)


def light_up(hexa=AMBER, power=2.2):
    """發光的零件。太亮顏色會被洗白，所以有顏色的光壓低一點。"""
    return paint(hexa, rough=0.4, glow=power * (0.42 if hexa == AMBER else 0.6))


# ---------- 造形工具 ----------


def link(obj, parent=None, at=(0, 0, 0)):
    bpy.context.scene.collection.objects.link(obj)
    obj.location = at
    if parent:
        obj.parent = parent
    return obj


def pivot(parent=None, at=(0, 0, 0), name="pivot"):
    return link(bpy.data.objects.new(name, None), parent, at)


def solid(verts, faces, mat, parent=None, at=(0, 0, 0), name="part", mats=None, which=None):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    for one in mats or [mat]:
        mesh.materials.append(one)
    mesh.polygons.foreach_set("use_smooth", [True] * len(faces))
    if which:
        mesh.polygons.foreach_set("material_index", which)
    mesh.update()
    return link(bpy.data.objects.new(name, mesh), parent, at)


def grid(rows, cols, wrap):
    faces = []
    for r in range(rows - 1):
        for c in range(cols if wrap else cols - 1):
            d = (c + 1) % cols
            faces.append((r * cols + c, r * cols + d, (r + 1) * cols + d, (r + 1) * cols + c))
    return faces


def blob(size, mat, parent=None, at=(0, 0, 0), p=2.5, bend=None, n=56, name="blob"):
    """圓潤的方塊：p 是 2 時是橢球，越大越方。bend 可以再捏一下形狀。"""
    a, b, c = size
    rows, cols = n // 2 + 1, n
    verts = []
    for r in range(rows):
        lat = math.pi * r / (rows - 1)
        for k in range(cols):
            lon = TAU * k / cols
            d = (math.sin(lat) * math.cos(lon), math.sin(lat) * math.sin(lon), math.cos(lat))
            reach = sum(abs(v / s) ** p for v, s in zip(d, size)) ** (-1 / p)
            v = [q * reach for q in d]
            verts.append(bend(v) if bend else v)
    faces = [f[::-1] for f in grid(rows, cols, True)]
    return solid(verts, faces, mat, parent, at, name)


def tube(points, radius, mat, parent=None, at=(0, 0, 0), closed=False, name="tube"):
    curve = bpy.data.curves.new(name, "CURVE")
    curve.dimensions = "3D"
    curve.bevel_depth = radius
    curve.bevel_resolution = 6
    curve.resolution_u = 10
    curve.use_fill_caps = True
    line = curve.splines.new("NURBS" if closed else "POLY")
    line.points.add(len(points) - 1)
    for spot, (x, y, z) in zip(line.points, points):
        spot.co = (x, y, z, 1)
    line.use_cyclic_u = closed
    if closed:
        line.order_u = 4
    line.use_smooth = True
    curve.materials.append(mat)
    obj = link(bpy.data.objects.new(name, curve), parent, at)
    if not closed:
        for end in (points[0], points[-1]):
            blob((radius,) * 3, mat, obj, end, p=2, n=20)
    return obj


def disc(radius, depth, mat, parent=None, at=(0, 0, 0), axis="Y", round_=0.35, name="disc"):
    """圓角的圓餅，輪子、耳機、硬幣都用它。"""
    profile = []
    edge = min(radius, depth) * round_
    for i in range(9):
        a = math.pi / 2 * i / 8
        profile.append((radius - edge + edge * math.sin(a), depth / 2 - edge + edge * math.cos(a)))
    rings = [(0.0001, depth / 2)] + profile + [(r, -h) for r, h in reversed(profile)] + [(0.0001, -depth / 2)]
    verts = []
    for r, h in rings:
        for k in range(48):
            x, y = r * math.cos(TAU * k / 48), r * math.sin(TAU * k / 48)
            verts.append({"Z": (x, y, h), "Y": (x, -h, y), "X": (h, x, y)}[axis])
    return solid(verts, grid(len(rings), 48, True), mat, parent, at, name)


def words(text, size, mat, parent, at, turn, depth=0.012):
    font = bpy.data.curves.new(text, "FONT")
    font.body = text
    font.size = size
    font.align_x = "CENTER"
    font.align_y = "CENTER"
    font.extrude = depth
    font.bevel_depth = 0.004
    try:
        heavy = ("C:/Windows/Fonts/ariblk.ttf", "/System/Library/Fonts/Supplemental/Arial Black.ttf")
        font.font = bpy.data.fonts.load(next(one for one in heavy if os.path.exists(one)), check_existing=True)
    except (RuntimeError, StopIteration):
        pass  # 沒有這個字型就用 Blender 內建的
    font.materials.append(mat)
    obj = link(bpy.data.objects.new(text, font), parent, at)
    obj.rotation_euler = turn
    return obj


def show(objs, is_shown):
    for obj in objs if isinstance(objs, (list, tuple)) else [objs]:
        obj.hide_render = obj.hide_viewport = not is_shown
        for child in obj.children_recursive:
            child.hide_render = child.hide_viewport = not is_shown


def patch(surface, center, rx, rz, mat, parent, lift=0.03, dome=0.0, p=2.0, sink=0.04, n=40, name="patch"):
    """貼在曲面上的一片：眼睛、臉、螢幕。邊緣往下收，看起來是嵌進去的。"""
    cx, cz = center
    verts = []
    rings = [0.001, 0.2, 0.4, 0.6, 0.75, 0.86, 0.93, 0.97, 0.99, 1.0]
    origin = surface(cx, cz, 0)
    for r in rings:
        for k in range(n):
            c, s = math.cos(TAU * k / n), math.sin(TAU * k / n)
            reach = (abs(c) ** p + abs(s) ** p) ** (-1 / p) * r
            high = lift + dome * (1 - r * r) - (sink * ((r - 0.93) / 0.07) ** 2 if r > 0.93 else 0)
            verts.append(surface(cx + rx * reach * c, cz + rz * reach * s, high) - origin)
    faces = [f[::-1] for f in grid(len(rings), n, True)]
    return solid(verts, faces, mat, parent, origin, name)


def stroke(surface, points, radius, mat, parent, lift=0.05, name="stroke"):
    origin = surface(*points[len(points) // 2], 0)
    return tube([surface(x, z, lift) - origin for x, z in points], radius, mat, parent, origin, name=name)


def arc(cx, cz, rx, rz, start, end, n=15):
    return [(cx + rx * math.cos(a), cz + rz * math.sin(a)) for a in (start + (end - start) * i / (n - 1) for i in range(n))]


def sleeve(points, radii, mat, parent=None, name="手臂"):
    """一條會彎的圓潤手臂：沿著曲線掃出來，兩端收圓。"""
    verts, ring = [], 28
    a = None
    for i, (p, r) in enumerate(zip(points, radii)):
        ahead = (points[min(i + 1, len(points) - 1)] - points[max(i - 1, 0)]).normalized()
        # 截面的方向從上一圈接過來；每圈各算各的話，手臂朝正前方時會突然翻面，把手臂扭斷。
        a = ahead.orthogonal() if a is None else a - ahead * a.dot(ahead)
        a.normalize()
        b = ahead.cross(a).normalized()
        for k in range(ring):
            verts.append(p + (a * math.cos(TAU * k / ring) + b * math.sin(TAU * k / ring)) * r)
    faces = grid(len(points), ring, True) + [tuple(range(ring))[::-1], tuple(range(len(verts) - ring, len(verts)))]
    return solid(verts, faces, mat, parent, name=name)


# ---------- 珊瑚小子 ----------

# 由下往上的半徑：身體、脖子、頭是一條線畫到底。
PROFILE = [(0.1, 0.36), (0.16, 0.45), (0.27, 0.535), (0.45, 0.59), (0.67, 0.605), (0.9, 0.56), (1.1, 0.5), (1.25, 0.485), (1.38, 0.57), (1.5, 0.715), (1.65, 0.86), (1.85, 0.968), (2.07, 1.01)]
CROWN, DEEP = 0.93, 0.92
# 眼睛的位置：離中間多遠、多高。
EYES = (0.36, 2.0)


def girth(z):
    """這個高度的半徑。"""
    low, high = PROFILE[0], PROFILE[-1]
    if z >= high[0]:
        return high[1] * math.sqrt(max(0.0, 1 - ((z - high[0]) / CROWN) ** 2))
    if z <= low[0]:
        return low[1]
    i = next(k for k in range(len(PROFILE) - 1) if PROFILE[k + 1][0] >= z)
    p = [PROFILE[max(0, i - 1)], PROFILE[i], PROFILE[i + 1], PROFILE[min(len(PROFILE) - 1, i + 2)]]
    u, (a, b, c, d) = (z - p[1][0]) / (p[2][0] - p[1][0]), (q[1] for q in p)
    return 0.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (3 * b - a - 3 * c + d) * u**3)


def ease(u):
    u = min(1.0, max(0.0, u))
    return u * u * (3 - 2 * u)


def coral(name="珊瑚"):
    """瓷器：顏色跟著高度走，腳底橘紅、頭頂粉白。"""
    mat = paint("#ff9a78", rough=0.42, coat=0.22, soft=0.35)
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    if any(n.type == "VALTORGB" for n in nodes):
        return mat
    skin = next(n for n in nodes if n.type == "BSDF_PRINCIPLED")
    where, split, span, ramp = nodes.new("ShaderNodeTexCoord"), nodes.new("ShaderNodeSeparateXYZ"), nodes.new("ShaderNodeMapRange"), nodes.new("ShaderNodeValToRGB")
    span.inputs["From Max"].default_value = 3.0
    links.new(where.outputs["Object"], split.inputs[0])
    links.new(split.outputs["Z"], span.inputs["Value"])
    links.new(span.outputs[0], ramp.inputs[0])
    links.new(ramp.outputs[0], skin.inputs["Base Color"])
    links.new(ramp.outputs[0], skin.inputs["Emission Color"])
    skin.inputs["Emission Strength"].default_value = 0.3
    skin.inputs["Sheen Weight"].default_value = 0.35
    stops = [(0.03, "#ff4a1a"), (0.16, "#ff5c2c"), (0.29, "#ff8a60"), (0.42, "#ffa983"), (0.6, "#ffb497"), (0.78, "#ffd0bf"), (0.97, "#ffeee9")]
    dots = ramp.color_ramp.elements
    dots[0].position, dots[0].color = stops[0][0], rgb(stops[0][1])
    dots[1].position, dots[1].color = stops[-1][0], rgb(stops[-1][1])
    for at, hexa in stops[1:-1]:
        dots.new(at).color = rgb(hexa)
    return mat


def halo(tone="#fff3dc"):
    """眼睛周圍的光暈：越往外越透明。"""
    mat = paint(tone, rough=1, glow=1.15)
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    if any(n.type == "ATTRIBUTE" for n in nodes):
        return mat
    seen = nodes.new("ShaderNodeAttribute")
    seen.attribute_name = "亮度"
    links.new(seen.outputs["Fac"], next(n for n in nodes if n.type == "BSDF_PRINCIPLED").inputs["Alpha"])
    return mat


class Pal:
    """每一格都重新捏一次：先擺好頭、手、腳，再融成同一塊。"""

    def __init__(self, voxel=0.018):
        self.root, self.voxel, self.parts = pivot(name="珊瑚小子"), voxel, []
        self.pose()

    def bend(self, v):
        """頭繞著脖子轉、身體跟著傾：越往上動得越多，脖子才不會折到。"""
        v = Vector(v)
        turn = ease((v.z - 1.1) / 0.55)
        if turn:
            base = Vector((0, 0, 1.25))
            v = Euler([a * turn for a in self.head]).to_matrix() @ (v - base) + base
        tilt = v.z / 3
        return Vector((v.x + self.lean[0] * tilt**1.4, v.y + self.lean[1] * tilt**1.4, v.z * self.tall))

    def face(self, x, z, lift=0.0):
        def flat(x, z):
            r = girth(z)
            return Vector((x, -DEEP * math.sqrt(max(1e-6, r * r - x * x)), z))

        e, here = 0.004, flat(x, z)
        out = (flat(x + e, z) - flat(x - e, z)).cross(flat(x, z + e) - flat(x, z - e)).normalized()
        return self.bend(here + (out if out.y < 0 else -out) * lift)

    def _arm(self, side, end, elbow):
        k = (-1, 1)[side]
        start, end = self.bend((k * 0.385, 0, 1.13)), Vector(end)
        mid = (start + end) / 2 + Vector(elbow or (k * 0.1, 0.05, 0.03))
        path = [start * (1 - u) ** 2 + mid * 2 * u * (1 - u) + end * u * u for u in (i / 20 for i in range(21))]
        far = (end - start).length
        # 水滴形的手臂：肩膀細、手圓；伸得越長就越細。
        thin = min(1.0, 0.62 / max(0.4, far)) ** 0.35
        fat = [(0.085 + 0.095 * ease(i / 20)) * thin for i in range(21)]
        ahead = (path[-1] - path[-2]).normalized()
        for a in (0.3, 0.6, 0.85, 1.1, 1.35, 1.55):
            path.append(end + ahead * fat[20] * math.sin(a))
            fat.append(max(0.004, fat[20] * math.cos(a)))
        return path, fat

    def pose(self, head=(0, 0, 0), lean=(0, 0), hands=None, elbows=(None, None), eyes="open", look=(0, 0), lid=1.0, turn=0.0, tall=1.0, feet=(0, 0), tone="#fffaf0"):
        for part in self.parts:
            for one in [*part.children_recursive, part]:
                bpy.data.objects.remove(one)
        self.parts, self.head, self.lean, self.tall = [], head, lean, tall
        rest = ((-0.72, -0.05, 0.64), (0.72, -0.05, 0.64))
        self.hands = [Vector(h) if h else Vector(rest[i]) for i, h in enumerate(hands or rest)]
        verts, faces = [], []

        def add(points, polys):
            base = len(verts)
            verts.extend(points)
            faces.extend(tuple(i + base for i in p) for p in polys)

        n, m = 90, 96
        rows = [0.1 + (2.07 + CROWN - 0.1 - 0.0005) * (0.5 - 0.5 * math.cos(math.pi * i / (n - 1))) for i in range(n)]
        add([self.bend((girth(z) * math.cos(TAU * k / m), DEEP * girth(z) * math.sin(TAU * k / m), z)) for z in rows for k in range(m)], grid(n, m, True) + [tuple(range(m))[::-1], tuple(range((n - 1) * m, n * m))])
        for i, k in enumerate((-1, 1)):
            foot = blob((0.19, 0.26, 0.17), coral(), None, (0, 0, 0), p=2.4, n=40)
            add([v.co + Vector((k * 0.32, -0.09, 0.165 + feet[i])) for v in foot.data.vertices], [tuple(p.vertices) for p in foot.data.polygons])
            bpy.data.objects.remove(foot)
            path, fat = self._arm(i, self.hands[i], elbows[i])
            arm = sleeve(path, fat, coral())
            arm.parent = self.root
            self.parts.append(arm)
        skin = solid(verts, faces, coral(), self.root, name="身體")
        one = skin.modifiers.new("融合", "REMESH")
        one.mode, one.voxel_size, one.use_smooth_shade = "VOXEL", self.voxel, True
        flat = skin.modifiers.new("磨平", "SMOOTH")
        flat.factor, flat.iterations = 0.5, 45
        self.parts.append(skin)
        # 兩側的合模線，瓷器才有的細節
        for k in (-1, 1):
            line = [self.face(k * girth(z) * (0.965 - 0.2 * ease((2.35 - z) / 1.1)), z, 0.0) for z in (2.35 - 1.12 * i / 24 for i in range(25))]
            self.parts.append(tube(line, 0.005, paint("#e39c82", rough=0.6), self.root, name="合模線"))
        self._eyes(eyes, look, lid, turn, tone)
        bpy.context.view_layer.update()

    def _eyes(self, kind, look, lid, turn, tone):
        beam = paint(tone, rough=0.4, glow=2.6 if tone == "#fffaf0" else 1.4)
        for k in (-1, 1):
            x, z = k * EYES[0] + look[0], EYES[1] + look[1]
            if kind in ("open", "big"):
                w, h = (0.084, 0.205) if kind == "open" else (0.105, 0.235)
                h = max(0.028, h * lid)
                rings, n = 14, 48
                spots = [self.face(x + (w * 0.8 + 0.13 * q / (rings - 1)) * math.cos(TAU * i / n), z + (h * 0.88 + 0.13 * q / (rings - 1)) * math.sin(TAU * i / n), 0.01) for q in range(rings) for i in range(n)]
                glow = solid(spots, [f[::-1] for f in grid(rings, n, True)], halo(), self.root, name="光暈")
                fade = glow.data.attributes.new("亮度", "FLOAT", "POINT")
                fade.data.foreach_set("value", [0.62 * (1 - q / (rings - 1)) ** 2.2 for q in range(rings) for _ in range(n)])
                glow.visible_shadow = False
                self.parts.append(glow)
                self.parts.append(patch(self.face, (x, z), w, h, beam, self.root, lift=0.026, sink=0.012, n=48, name="眼睛"))
                continue
            line = {
                "happy": lambda: arc(x, z - 0.09, 0.135, 0.17, math.pi * 0.96, math.pi * 0.04),
                "shut": lambda: arc(x, z + 0.02, 0.13, 0.08, math.pi * 1.05, math.pi * 1.95),
                "squint": lambda: [(x + k * 0.1, z + 0.12), (x - k * 0.08, z), (x + k * 0.1, z - 0.12)],
                "ring": lambda: arc(x, z, 0.135, 0.15, math.pi / 2 - turn * TAU, math.pi / 2 - turn * TAU - math.pi * 1.45, 33),
            }[kind]()
            self.parts.append(stroke(self.face, line, 0.036, beam, self.root, 0.012, "眼睛"))


# ---------- 裝置：都放在桌上，螢幕上的內容由 hooks/scenery.ts 即時畫 ----------


def slab(size, mat, parent=None, at=(0, 0, 0), round_=0.03, name="板"):
    """圓角的板子：size 是一半的長寬高。"""
    a, b, c = size
    corners = [(x * a, y * b, z * c) for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)]
    one = solid(corners, [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)], mat, parent, at, name)
    edge = one.modifiers.new("圓角", "BEVEL")
    edge.width, edge.segments, edge.harden_normals = min(round_, min(size) * 0.98), 5, True
    return one


def screen_off():
    return paint("#15171c", rough=0.22, coat=0.4)


def keys(parent, wide, deep, at, rows=4, cols=11, tint=0):
    """一整片按鍵：白色為主，幾顆珊瑚色。"""
    for mat, is_hot in ((paint("#fbfaf9", rough=0.5), False), (paint("#ff6a3d", rough=0.5), True)):
        verts, faces = [], []
        for r in range(rows):
            for c in range(cols):
                if ((r * 5 + c * 3 + tint) % 13 == 0) != is_hot:
                    continue
                x, y = (c - (cols - 1) / 2) * 2 * wide / cols, ((rows - 1) / 2 - r) * 2 * deep / rows
                a, b, n = wide / cols * 0.8, deep / rows * 0.78, len(verts)
                verts += [(x + i * a * q, y + j * b * q, z) for z, q in ((0, 1), (0.03, 0.86)) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
                faces += [tuple(n + k for k in f) for f in ((4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7))]
        if verts:
            one = solid(verts, faces, mat, parent, at, "按鍵")
            one.data.polygons.foreach_set("use_smooth", [False] * len(faces))


class Desk:
    """環繞他的弧形桌。每台裝置都放在「正對他」的方向，他轉身面對哪一台，就是在用哪一台。

    方向用角度說：0 度是鏡頭這一側，負的在畫面左邊、正的在右邊，180 度是他背後。
    """

    TOP = 0.92
    # 鍵盤離他多遠；手放在 TOUCH 的高度，就是剛好碰到按鍵。
    REACH, TOUCH = 1.13, 1.115
    INNER, OUTER = 0.8, 1.74
    # 兩台筆電在左右幾度。
    SIDE = 68

    def __init__(self, is_wide=True):
        self.root, self.screens = pivot(name="工作台"), {}
        white, dark, metal = paint("#f4f1ee", rough=0.45, coat=0.15), paint("#3a3d45", rough=0.45, coat=0.2), steel()
        coral_, soft = paint("#ff8a63", rough=0.42, coat=0.2), paint("#e6e0dc", rough=0.6)
        self.arc(self.INNER, self.OUTER, 122, self.TOP - 0.09, self.TOP, white, "桌面")
        self.arc(self.OUTER - 0.12, self.OUTER - 0.07, 112, 0.0, self.TOP - 0.08, soft, "前擋板")
        self.keyboard(0, dark)
        self.laptop("left", -self.SIDE, metal, 5)
        self.laptop("right", self.SIDE, coral_, 2)
        self.tablet("tablet", -34, dark, 0.27, 0.2)
        self.tablet("phone", 33, dark, 0.13, 0.22)
        if not is_wide:
            # 擋板上的小看板：顯示用量
            slab((0.5, 0.03, 0.26), dark, self.root, (0, -self.OUTER + 0.03, 0.46), 0.028, "看板")
            slab((0.45, 0.01, 0.21), screen_off(), self.root, (0, -self.OUTER - 0.004, 0.46), 0.009)
            self.screens["board"] = [Vector((x, -self.OUTER - 0.02, z)) for x, z in ((-0.37, 0.62), (0.37, 0.62), (-0.37, 0.3))]
            return
        self.monitor("wide_left", -133, 2.75, 1.27, 1.06, 0.57, dark)
        self.monitor("wide_right", 133, 2.75, 1.27, 1.06, 0.57, dark)
        self.rack((-3.06, 0.7))
        self.plant((3.12, 0.8))
        cup = IcedAmericano()
        cup.fill(0.7)
        cup.cup.parent, cup.cup.location, cup.cup.scale = self.root, (*self.spot(103, 1.3), self.TOP), (0.18,) * 3
        book = pivot(self.root, (*self.spot(-103, 1.3), self.TOP), "筆記本")
        book.rotation_euler = (0, 0, math.radians(-14))
        slab((0.17, 0.23, 0.024), paint("#ff6a3d", rough=0.7), book, (0, 0, 0.024), 0.01)
        slab((0.16, 0.22, 0.02), white, book, (0.005, 0.005, 0.068), 0.008)

    @staticmethod
    def spot(angle, far):
        a = math.radians(angle)
        return far * math.sin(a), -far * math.cos(a)

    def seat(self, angle, far, high, name):
        """裝置的底座：自己的 +y 指向外面，螢幕朝 -y，也就是朝著他。"""
        base = pivot(self.root, (*self.spot(angle, far), high), name)
        base.rotation_euler = (0, 0, math.radians(180 + angle))
        return base

    def arc(self, near, far, half, low, high, mat, name):
        """一段弧形的板子：剖面是圓角長方形，兩端收成半圓。"""
        mid, wide, tall = (near + far) / 2, (far - near) / 2, (high - low) / 2
        cap = math.degrees(wide / mid)  # 圓頭佔幾度
        body = half - cap
        # (角度, 寬度比例)：中間一整段，頭尾各補一個半圓
        round_ = [(math.sin(t * math.pi / 40), math.cos(t * math.pi / 40)) for t in range(20)]
        path = [(-body - cap * a, b) for a, b in reversed(round_)] + [(body * (2 * i / 60 - 1), 1.0) for i in range(1, 60)] + [(body + cap * a, b) for a, b in round_]
        ring, verts = 28, []
        for angle, share in path:
            for k in range(ring):
                c, d = math.cos(TAU * k / ring), math.sin(TAU * k / ring)
                q = (abs(c) ** 7 + abs(d) ** 7) ** (-1 / 7)
                verts.append((*self.spot(angle, mid + wide * max(0.03, share) * q * c), low + tall + tall * q * d))
        faces = grid(len(path), ring, True) + [tuple(range(ring))[::-1], tuple(range(len(verts) - ring, len(verts)))]
        return solid(verts, faces, mat, self.root, name=name)

    def keep(self, name, one, x, z, y):
        """記下螢幕的左上、右上、左下角（從他那一側看）。"""
        bpy.context.view_layer.update()
        self.screens[name] = [one.matrix_world @ Vector(v) for v in ((-x, y, z), (x, y, z), (-x, y, -z))]

    def keyboard(self, angle, mat):
        base = self.seat(angle, self.REACH, self.TOP, "鍵盤")
        slab((0.52, 0.22, 0.025), mat, base, (0, 0, 0.025), 0.02)
        keys(base, 0.48, 0.19, (0, 0, 0.05), 4, 11, 0)

    def laptop(self, name, angle, mat, tint):
        base = self.seat(angle, self.REACH + 0.07, self.TOP, name)
        slab((0.54, 0.35, 0.022), mat, base, (0, 0, 0.022), 0.02)
        keys(base, 0.47, 0.18, (0, 0.06, 0.044), 4, 10, tint)
        slab((0.15, 0.08, 0.003), paint("#dcdde1", rough=0.4), base, (0, -0.24, 0.045), 0.002)
        lid = pivot(base, (0, 0.34, 0.04), "上蓋")
        lid.rotation_euler = (-0.3, 0, 0)
        slab((0.54, 0.02, 0.36), mat, lid, (0, 0, 0.36), 0.018)
        disc(0.055, 0.008, light_up("#fff1e6", 2.2), lid, (0, 0.021, 0.38), "Y", 0.3, "標誌")
        glass_ = slab((0.5, 0.006, 0.32), screen_off(), lid, (0, -0.019, 0.365), 0.005)
        self.keep(name, glass_, 0.48, 0.3, -0.007)

    def tablet(self, name, angle, mat, wide=0.34, tall=0.24):
        """斜躺在小腳架上，朝著他的臉。"""
        base = self.seat(angle, self.REACH + 0.14, self.TOP, name)
        slab((wide * 0.6, 0.02, 0.05), steel(), base, (0, tall * 0.72, 0.05), 0.015)
        body = pivot(base, (0, -tall * 0.8, 0.02))
        body.rotation_euler = (math.radians(-79), 0, 0)
        slab((wide, 0.018, tall), mat, body, (0, 0, tall), 0.016)
        glass_ = slab((wide - 0.02, 0.004, tall - 0.02), screen_off(), body, (0, -0.017, tall), 0.0035)
        self.keep(name, glass_, wide - 0.03, tall - 0.03, -0.005)

    def monitor(self, name, angle, far, high, wide, tall, mat):
        """落地架撐著的大螢幕，站在地上。"""
        base = self.seat(angle, far, 0, name)
        disc(0.4, 0.05, steel(), base, (0, 0.12, 0.025), "Z", 0.4)
        tube([(0, 0.12, 0.04), (0, 0.12, high * 0.5), (0, 0.12, high)], 0.05, steel(), base)
        slab((0.16, 0.05, 0.1), dark_metal(), base, (0, 0.07, high), 0.02)
        head = pivot(base, (0, 0, high))
        head.rotation_euler = (-0.06, 0, 0)
        slab((wide, 0.04, tall), mat, head, (0, 0, 0), 0.035)
        glass_ = slab((wide - 0.05, 0.006, tall - 0.05), screen_off(), head, (0, -0.038, 0), 0.005)
        self.keep(name, glass_, wide - 0.07, tall - 0.07, -0.007)


    def rack(self, at):
        """主機櫃：一直在閃燈。"""
        base = pivot(self.root, (*at, 0), "主機櫃")
        base.rotation_euler = (0, 0, math.radians(24))
        slab((0.42, 0.36, 0.86), paint("#2f323a", rough=0.45, coat=0.2), base, (0, 0, 0.9), 0.05)
        for i in range(6):
            slab((0.35, 0.012, 0.1), paint("#1b1d23", rough=0.4), base, (0, -0.362, 1.55 - i * 0.24), 0.01)
        self.keep("rack", slab((0.34, 0.002, 0.72), paint("#1b1d23", rough=0.4, alpha=0), base, (0, -0.375, 0.95), 0.001), 0.33, 0.7, 0)

    def plant(self, at):
        base = pivot(self.root, (*at, 0), "植物")
        blob((0.3, 0.3, 0.3), paint("#f4f1ee", rough=0.6), base, (0, 0, 0.3), p=2.8)
        disc(0.25, 0.04, paint("#4a3a33", rough=0.9), base, (0, 0, 0.58), "Z", 0.3)
        leaf = paint("#7fa58c", rough=0.6, coat=0.15)
        for i in range(9):
            turn, lean, tall = i * 2.4, 0.22 + 0.07 * (i % 4), 0.62 + 0.13 * (i % 3)
            one = pivot(base, (0.05 * math.cos(turn), 0.05 * math.sin(turn), 0.55))
            one.rotation_euler = (lean, 0, turn)
            blob((0.15, 0.025, tall / 2), leaf, one, (0, 0, tall / 2), p=2, n=32)


def dark_metal():
    return paint("#2b2e35", rough=0.4, metal=0.5)


# ---------- 大冰美 ----------


class IcedAmericano:
    HEIGHT = 2.5

    def __init__(self):
        self.cup = pivot(name="大冰美")
        verts, rings = [], [(0.0001, 0.0), (0.6, 0.0), (0.68, 0.03), (0.7, 0.1), (0.94, self.HEIGHT)]
        for r, z in rings:
            for k in range(64):
                verts.append((r * math.cos(TAU * k / 64), r * math.sin(TAU * k / 64), z))
        solid(verts, grid(len(rings), 64, True), paint("#f3fbff", rough=0.03, coat=0.4, alpha=0.08), self.cup, name="杯子")
        tube([(0.95 * math.cos(TAU * k / 24), 0.95 * math.sin(TAU * k / 24), self.HEIGHT) for k in range(24)], 0.04, paint("#ffffff", rough=0.2, alpha=0.8), self.cup, closed=True)
        disc(0.95, 0.07, paint("#ffffff", rough=0.12, alpha=0.4), self.cup, (0, 0, self.HEIGHT + 0.05), "Z", 0.5)
        tube([(0.12, 0, 0.25), (0.22, 0, 1.6), (0.36, 0, 3.4)], 0.06, paint("#1c1d22", rough=0.4), self.cup, name="吸管")

        def band(low, high, lift, mat, name):
            wall = [(0.7 + 0.24 * (low + (high - low) * r / 6 - 0.1) / (self.HEIGHT - 0.1) + lift, low + (high - low) * r / 6) for r in range(7)]
            solid([(q * math.cos(TAU * k / 72), q * math.sin(TAU * k / 72), z) for q, z in wall for k in range(72)], grid(7, 72, True), mat, self.cup, name=name)

        band(0.72, 1.62, 0.022, paint("#f3f3f1", rough=0.75, grain=0.15), "杯套")
        band(0.86, 0.905, 0.026, paint(AMBER, rough=0.4), "細線")
        self.coffee = None
        self.ice = [blob((0.2, 0.2, 0.2), paint("#eefaff", rough=0.04, coat=1, alpha=0.42), self.cup, p=6, n=32) for _ in range(7)]
    def fill(self, part):
        """倒到幾分滿，冰塊跟著浮起來。"""
        if self.coffee:
            bpy.data.objects.remove(self.coffee)
            self.coffee = None
        top = 0.1 + part * 2.12
        show(self.ice, part > 0.04)
        if part > 0.01:
            rings = [(0.0001, 0.05), (0.66, 0.05)] + [(0.675 + 0.24 * (0.05 + (top - 0.05) * i / 6) / self.HEIGHT, 0.05 + (top - 0.05) * i / 6) for i in range(1, 7)] + [(0.0001, top)]
            verts = [(r * math.cos(TAU * k / 56), r * math.sin(TAU * k / 56), z) for r, z in rings for k in range(56)]
            self.coffee = solid(verts, grid(len(rings), 56, True), paint("#4a2110", rough=0.12, coat=0.6), self.cup, name="咖啡")
        spots = ((-0.4, -0.35, 0.3), (0.12, -0.5, 1.1), (0.5, -0.1, 2.0), (-0.1, 0.3, 0.7), (0.4, 0.4, 1.6), (-0.5, 0.15, 2.6), (-0.15, -0.1, 0.2))
        for i, (one, (x, y, turn)) in enumerate(zip(self.ice, spots)):
            k = 0.72 + 0.28 * part
            one.location = (x * k, y * k, top + (0.05 if i < 4 else 0.0) + 0.03 * math.sin(i * 2.1))
            one.rotation_euler = (0.35 * math.sin(i * 1.7), 0.3 * math.cos(i * 2.3), turn)


def light(name, at, size, power, color, aim=(0, 0, 1.4)):
    lamp = bpy.data.lights.new(name, "AREA")
    lamp.shape = "DISK"
    lamp.size, lamp.energy, lamp.color = size, power, color
    obj = link(bpy.data.objects.new(name, lamp), None, at)
    obj.rotation_euler = (Vector(aim) - Vector(at)).to_track_quat("-Z", "Y").to_euler()
    return obj


def studio():
    """四面都是柔光，瓷器才不會有髒髒的陰影。"""
    world = bpy.data.worlds.new("棚") if not bpy.context.scene.world else bpy.context.scene.world
    bpy.context.scene.world = world
    world.use_nodes = True
    back = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
    back.inputs[0].default_value = (1.0, 0.96, 0.94, 1)
    back.inputs[1].default_value = 0.85
    return [
        light("主光", (-3.2, -6.5, 8.0), 7.5, 620, (1, 0.98, 0.96)),
        light("補光", (6.5, -5, 3.5), 6, 260, (1, 0.95, 0.93)),
        light("輪廓光", (3.8, 5.5, 5.5), 4, 520, (1, 0.97, 0.95)),
    ]


def ground():
    """只接影子的地板：影子會留在透明底上。"""
    floor = solid([(-9, -9, 0), (9, -9, 0), (9, 9, 0), (-9, 9, 0)], [(0, 1, 2, 3)], paint("#3a3d44", rough=0.9), name="地板")
    floor.is_shadow_catcher = True
    return floor


def fresh():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    _made.clear()


if __name__ == "__main__" and not bpy.app.background:
    Pal()
    studio()
