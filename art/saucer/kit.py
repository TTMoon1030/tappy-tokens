# 飛碟駕駛艙的共用工具：座標、操控台曲面、材質、基本零件。各模組（hull、console、front、side）都用這裡的東西，才拼得起來。
#
# 座標：踢踢站在原點，面向 -y（鏡頭那一側）。方向用角度說：0 度是正前方，負的在畫面左邊、正的在右邊，180 度是他背後。
# 他的手搆得到半徑 1.13 左右；一個單位大約是他的頭寬的一半。
import math
import os
import sys

import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import model as m  # noqa: E402

TAU = math.pi * 2

# ---------- 規格 ----------

# 操控台：內緣、外緣、桌面高、兩端到幾度。
INNER, OUTER, TOP, END = 0.8, 2.5, 0.92, 132
# 手：離中心多遠、手心的高度（手的半徑約 0.18，所以按鍵頂端大約在 0.98～1.0）。
REACH, TOUCH = 1.13, 1.115
# 兩側的操作位置在幾度；右前方大按鈕在幾度。
SIDE, IGNITE = 68, 33
# 桌面從這個半徑開始往外斜。
FOLD = 1.45
# 圓頂：半徑、底圈頂端高度。
DOME, SILL = 3.7, 0.86


def spot(angle, far, high=0.0):
    a = math.radians(angle)
    return Vector((far * math.sin(a), -far * math.cos(a), high))


def slope(angle):
    """桌面外側往外每走 1 升高多少：正前方微微朝鏡頭斜下去，兩側慢慢翹起來，像翅膀一樣面向他。"""
    return -0.14 + 0.99 * m.ease((abs(angle) - 40) / 62)


def top(angle, far):
    """桌面在這裡的高度。FOLD 附近是一小段圓弧，不是折角。"""
    s, d, soft = slope(angle), far - FOLD, 0.12
    rise = 0 if d < -soft else s * d if d > soft else s * (d + soft) ** 2 / (4 * soft)
    return TOP + rise


def mount(parent, angle, far, lift=0.0, name="座", turn=0.0):
    """貼著桌面的座標系：原點在桌面上，+x 是他的右手邊（從他看出去），+y 朝外（離開他），+z 垂直桌面往外。
    放在這裡面的零件自動跟著桌面傾斜。turn 是在桌面上再轉幾度。"""
    e = 0.004
    here = Vector((*spot(angle, far)[:2], top(angle, far)))
    out = Vector((*spot(angle, far + e)[:2], top(angle, far + e))) - Vector((*spot(angle, far - e)[:2], top(angle, far - e)))
    side = Vector((*spot(angle + e * 10, far)[:2], top(angle + e * 10, far))) - Vector((*spot(angle - e * 10, far)[:2], top(angle - e * 10, far)))
    # 從他的位置看出去，角度變大是往畫面右邊，也就是他的左手邊；所以 x 取反方向，才是右手座標系。
    y, z = out.normalized(), side.cross(out).normalized()
    z = z if z.z > 0 else -z
    x = y.cross(z).normalized()
    base = m.pivot(parent, name=name)
    base.matrix_local = Matrix.Translation(here + z * lift) @ Matrix((x, y, z)).transposed().to_4x4() @ Matrix.Rotation(math.radians(turn), 4, "Z")
    return base


# ---------- 材質 ----------


def _nodes(mat):
    nodes = mat.node_tree.nodes
    return nodes, mat.node_tree.links, next(n for n in nodes if n.type == "BSDF_PRINCIPLED")


def _math(nodes, links, how, *inputs):
    one = nodes.new("ShaderNodeMath")
    one.operation = how
    for i, value in enumerate(inputs):
        if isinstance(value, (int, float)):
            one.inputs[i].default_value = value
        else:
            links.new(value, one.inputs[i])
    return one.outputs[0]


def brushed(tone="#b8b2aa", rough=0.3, how="round", deep=0.09, metal=1.0):
    """拉絲金屬：順著紋路有細細的粗糙度變化，再加一點大片的不均勻，看起來是真的加工過。
    how：round 是繞著世界中心一圈一圈（桌面、底圈），x／y／z 是沿著物體自己那個方向，spin 是繞著物體自己的 z 軸（旋鈕、圓蓋）。"""
    key = ("brushed", tone, rough, how, deep, metal)
    if key in m._made:
        return m._made[key]
    mat = bpy.data.materials.new(f"拉絲-{tone}-{how}")
    mat.use_nodes = True
    nodes, links, skin = _nodes(mat)
    skin.inputs["Base Color"].default_value = m.rgb(tone)
    skin.inputs["Metallic"].default_value = metal
    skin.inputs["Coat Weight"].default_value = 0.06
    where = nodes.new("ShaderNodeTexCoord")
    source = nodes.new("ShaderNodeNewGeometry").outputs["Position"] if how == "round" else where.outputs["Object"]
    split = nodes.new("ShaderNodeSeparateXYZ")
    links.new(source, split.inputs[0])
    x, y, z = split.outputs
    join = nodes.new("ShaderNodeCombineXYZ")
    if how in ("round", "spin"):
        far = _math(nodes, links, "SQRT", _math(nodes, links, "ADD", _math(nodes, links, "MULTIPLY", x, x), _math(nodes, links, "MULTIPLY", y, y)))
        turn = _math(nodes, links, "ARCTAN2", y, x)
        k = 1 if how == "round" else 5
        parts = (_math(nodes, links, "MULTIPLY", far, 150.0 * k), _math(nodes, links, "MULTIPLY", turn, 3.0), _math(nodes, links, "MULTIPLY", z, 150.0 * k))
    else:
        parts = [_math(nodes, links, "MULTIPLY", one, 3.0 if name == how else 260.0) for name, one in zip("xyz", (x, y, z))]
    for i, part in enumerate(parts):
        links.new(part, join.inputs[i])
    fine, wide = nodes.new("ShaderNodeTexNoise"), nodes.new("ShaderNodeTexNoise")
    links.new(join.outputs[0], fine.inputs["Vector"])
    links.new(source, wide.inputs["Vector"])
    fine.inputs["Scale"].default_value, wide.inputs["Scale"].default_value = 1.0, 2.6
    value = _math(nodes, links, "ADD", rough - deep, _math(nodes, links, "ADD", _math(nodes, links, "MULTIPLY", fine.outputs[0], deep * 1.3), _math(nodes, links, "MULTIPLY", wide.outputs[0], deep * 0.7)))
    links.new(value, skin.inputs["Roughness"])
    bump = nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value, bump.inputs["Distance"].default_value = 0.05, 0.004
    links.new(fine.outputs[0], bump.inputs["Height"])
    links.new(bump.outputs["Normal"], skin.inputs["Normal"])
    m._made[key] = mat
    return mat


def titanium(how="round"):
    """主要的外殼：溫暖的鈦灰。"""
    return brushed("#bdb7ae", 0.33, how)


def steel(how="spin"):
    """旋鈕、螺絲、肋條：比較亮的鋼。"""
    return brushed("#d6d6d8", 0.22, how)


def gunmetal(how="round"):
    """面板的深色金屬。"""
    return brushed("#5b5c62", 0.4, how, 0.08)


def dark():
    """消光黑：縫隙、槽、底座。"""
    return m.paint("#121317", rough=0.62)


def rubber():
    return m.paint("#1b1c20", rough=0.72, grain=0.1, scale=160)


def leather(tone="#34333a"):
    """皮革：有細細的顆粒。"""
    return m.paint(tone, rough=0.55, coat=0.08, grain=0.35, scale=90)


def enamel(tone="#e9e4da"):
    """白色烤漆，錶面和少數蓋板用。"""
    return m.paint(tone, rough=0.32, coat=0.4)


AMBER, MINT, WARM = "#ffa14a", "#5fe3b0", "#ffe2b8"


def lamp(tone=AMBER, power=3.0):
    """亮著的燈罩：自己會發光，也會照亮旁邊。"""
    return m.paint(tone, rough=0.25, coat=0.6, glow=power)


def clear(tone="#ffffff", rough=0.02, body=0.05):
    """薄玻璃：看得到後面，只留反光。body 是玻璃本身有多不透明。"""
    key = ("clear", tone, rough, body)
    if key in m._made:
        return m._made[key]
    mat = bpy.data.materials.new("玻璃")
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    nodes.clear()
    see, shine, haze, edge, one, two, out = (nodes.new(f"ShaderNode{n}") for n in ("BsdfTransparent", "BsdfGlossy", "BsdfDiffuse", "Fresnel", "MixShader", "MixShader", "OutputMaterial"))
    edge.inputs["IOR"].default_value = 1.45
    shine.inputs["Roughness"].default_value = rough
    haze.inputs["Color"].default_value = m.rgb(tone)
    one.inputs[0].default_value = body
    links.new(see.outputs[0], one.inputs[1])
    links.new(haze.outputs[0], one.inputs[2])
    links.new(edge.outputs[0], two.inputs[0])
    links.new(one.outputs[0], two.inputs[1])
    links.new(shine.outputs[0], two.inputs[2])
    links.new(two.outputs[0], out.inputs[0])
    m._made[key] = mat
    return mat


def screen(tone=MINT, power=1.2):
    """螢幕：鏡頭直接看到的地方挖空，內容由 hooks/scenery.ts 墊在後面，前面的東西自然會擋住它；對房間來說它是一盞燈。"""
    key = ("screen", tone, power)
    if key in m._made:
        return m._made[key]
    mat = bpy.data.materials.new(f"螢幕-{tone}")
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    nodes.clear()
    path, glow, hole, both, out = (nodes.new(f"ShaderNode{one}") for one in ("LightPath", "Emission", "Holdout", "MixShader", "OutputMaterial"))
    glow.inputs["Color"].default_value, glow.inputs["Strength"].default_value = m.rgb(tone), power
    links.new(path.outputs["Is Camera Ray"], both.inputs[0])
    links.new(glow.outputs[0], both.inputs[1])
    links.new(hole.outputs[0], both.inputs[2])
    links.new(both.outputs[0], out.inputs[0])
    m._made[key] = mat
    return mat


# ---------- 造形 ----------


def crisp(obj, angle=32):
    """平滑，但超過這個角度的稜線保持銳利。"""
    obj.data.set_sharp_from_angle(angle=math.radians(angle))
    return obj


def chamfer(obj, wide=0.006, steps=3, angle=32):
    """稜線倒一點圓角，才會有一條亮邊；真的東西沒有完全銳利的邊。"""
    edge = obj.modifiers.new("倒角", "BEVEL")
    edge.width, edge.segments, edge.limit_method, edge.angle_limit, edge.harden_normals = wide, steps, "ANGLE", math.radians(angle), True
    return obj


def box(size, mat, parent=None, at=(0, 0, 0), round_=0.008, name="板"):
    """圓角方塊；size 是一半的長寬高。"""
    return m.slab(size, mat, parent, at, round_, name)


def lathe(profile, mat, parent=None, at=(0, 0, 0), seg=64, round_=0.0, name="車件"):
    """車床件：(半徑, 高度) 由下往上，繞 z 軸轉一圈。頭尾半徑用 0 就會封口。"""
    verts = [(max(1e-4, r) * math.cos(TAU * k / seg), max(1e-4, r) * math.sin(TAU * k / seg), z) for r, z in profile for k in range(seg)]
    one = crisp(m.solid(verts, m.grid(len(profile), seg, True), mat, parent, at, name))
    return chamfer(one, round_) if round_ else one


def plate(outline, high, mat, parent=None, at=(0, 0, 0), round_=0.004, name="片", holes=()):
    """平面外形往上長 high：outline 是 (x, y) 的列表，逆時針；holes 是挖掉的洞，同樣的格式。"""
    curve = bpy.data.curves.new(name, "CURVE")
    curve.dimensions, curve.fill_mode, curve.extrude, curve.bevel_depth, curve.bevel_resolution = "2D", "BOTH", max(0.0001, high / 2 - round_), round_, 2
    for path in (outline, *holes):
        line = curve.splines.new("POLY")
        line.points.add(len(path) - 1)
        for dot, (x, y) in zip(line.points, path):
            dot.co = (x, y, 0, 1)
        line.use_cyclic_u = True
    curve.materials.append(mat)
    return m.link(bpy.data.objects.new(name, curve), parent, Vector(at) + Vector((0, 0, high / 2)))


def round_rect(a, b, r, steps=6):
    """圓角長方形的外形；a、b 是一半的寬和高。"""
    spots = []
    for cx, cy, start in ((a - r, b - r, 0), (r - a, b - r, 90), (r - a, r - b, 180), (a - r, r - b, 270)):
        spots += [(cx + r * math.cos(math.radians(start + 90 * i / steps)), cy + r * math.sin(math.radians(start + 90 * i / steps))) for i in range(steps + 1)]
    return spots


def copy(one, parent, at=(0, 0, 0), turn=(0, 0, 0), scale=1.0):
    """同樣的零件再放一個：共用網格，不多佔記憶體。只複製這一個物件，要整組請用 copies。"""
    twin = one.copy()
    bpy.context.scene.collection.objects.link(twin)
    twin.parent = parent
    twin.matrix_parent_inverse.identity()
    twin.location, twin.rotation_euler, twin.scale = at, turn, (scale,) * 3
    return twin


def copies(one, parent, at=(0, 0, 0), turn=(0, 0, 0), scale=1.0):
    """整組零件（連同底下的）再放一份，共用網格。"""
    twin = copy(one, parent, at, turn, scale)
    for child in one.children:
        kid = copies(child, twin)
        kid.matrix_local = child.matrix_local.copy()
    return twin


_screw = {}


def screw(parent, at=(0, 0, 0), size=0.016, turn=0.0):
    """內六角螺絲：圓頭、中間一個六角孔。"""
    scene = bpy.context.scene.as_pointer()
    if _screw.get("scene") != scene or "one" not in _screw:
        head = lathe([(0, 0), (1.0, 0), (1.0, 0.28), (0.86, 0.46), (0.5, 0.5), (0.5, 0.18), (0, 0.18)], steel(), None, seg=24, name="螺絲")
        head.hide_render = head.hide_viewport = True
        _screw.update(scene=scene, one=head)
    twin = copy(_screw["one"], parent, at, (0, 0, turn), size)
    twin.hide_render = twin.hide_viewport = False
    return twin


SCREENS = {}


def keep(name, parent, a, b, z=0.0):
    """記下一面螢幕的四個角（左上、右上、左下、右下，從他那一側看）；a、b 是一半的寬和高，在 parent 的座標裡，y 朝外就是上緣。"""
    bpy.context.view_layer.update()
    SCREENS[name] = [parent.matrix_world @ Vector(v) for v in ((-a, b, z), (a, b, z), (-a, -b, z), (a, -b, z))]


def fresh():
    """重建場景時要先呼叫，快取的零件才不會指到上一個場景。"""
    m.fresh()
    _screw.clear()
    SCREENS.clear()
