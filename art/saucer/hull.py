# 飛碟的艙體：地板、轉盤、皮革艙壁、嵌著舷燈的底圈、上層外殼、圓頂的肋條和玻璃。
#
# 整艘船用 12 度一格的節奏：艙壁的立柱、底圈的接縫落在 12 的倍數，舷燈和皮墊落在兩根立柱中間。
# 圓頂的主肋條為了讓出兩側乾淨的窗景，落在格子正中間（114 度），所以那一格不放舷燈和皮墊，改成承重的托座和承重柱，
# 肋條的力量才看得出來是一路傳到地板的。
import math

import bmesh
import bpy
import kit
from kit import m

TAU = math.pi * 2
PITCH = 12
# 看得到艙壁內側的範圍；更前面的艙壁背對鏡頭，只留扶手和踢腳。
REAR = [a for a in range(-180, 180, PITCH) if abs(a) >= 60]
# 圓頂：玻璃的起點（再往前是切開給鏡頭看的）、主肋條、玻璃收邊的細框。
CUT, RIBS = 63, (-114, 114)
# 底圈的高度都從這裡推。
CROWN = kit.SILL + 0.07
SEAT = CROWN + 0.03
HIGH = 2.95
# 特別的兩段艙壁各佔兩格；放在主角的頭和兩側螢幕之間看得到的空隙。
HATCH, PIPES = 156, -156


# ---------- 材質 ----------


def shell(tone=0):
    """外殼的鈦板：相鄰的板子深淺差一點點，才看得出是一片一片拼的。"""
    return kit.brushed(("#bdb7ae", "#b0aaa2", "#c6c0b7")[tone % 3], (0.33, 0.37, 0.31)[tone % 3], "round")


def armor(tone=0):
    """底圈和外殼：比艙內深一階、暖一點，抵掉窗外的藍光，才不會照成一片藍白。"""
    return kit.brushed(("#85796c", "#7a6f63", "#8f8376")[tone % 3], (0.37, 0.40, 0.35)[tone % 3], "round", 0.08)


def girdle(tone=0):
    """舷燈那條斜面：比外殼再深一階，燈光灑在旁邊才看得出來。"""
    return kit.brushed(("#5d544a", "#554d44", "#645b50")[tone % 3], (0.36, 0.39, 0.34)[tone % 3], "round", 0.08, 0.86)


def track(tone=0):
    """頂圈：車床車出來的平環，朝天的一面會映到窗外的冷光，所以比外殼暖一點，抵掉藍色。"""
    return kit.brushed(("#75654f", "#6c5d49", "#7e6d56")[tone % 3], (0.40, 0.43, 0.38)[tone % 3], "round", 0.09)


def bright(how="z"):
    return kit.brushed("#d2cdc6", 0.2, how, 0.05)


def ringed():
    """夾玻璃的壓環：亮，但不能搶過旁邊的肋條。"""
    return kit.brushed("#74634c", 0.38, "round", 0.07)


def hide():
    return kit.leather("#574941")


def cord():
    return kit.leather("#8a6e55")


def grip():
    """扶手的皮革：跟操控台的靠手同一張皮。"""
    return m.paint("#3a2d2a", rough=0.46, coat=0.12, grain=0.16, scale=230)


def glow(name, tone, seen, cast):
    """自己會亮的燈罩：seen 是鏡頭直接看到的亮度，cast 是照在旁邊金屬上的亮度，兩個分開才不會糊成一片白。"""
    key = ("glow", name)
    if key in m._made:
        return m._made[key]
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes, links, skin = kit._nodes(mat)
    path, much = nodes.new("ShaderNodeLightPath"), nodes.new("ShaderNodeMix")
    skin.inputs["Emission Color"].default_value = tone
    skin.inputs["Base Color"].default_value = m.rgb("#3a2410")
    skin.inputs["Roughness"].default_value, skin.inputs["Coat Weight"].default_value = 0.2, 0.5
    much.inputs[2].default_value, much.inputs[3].default_value = cast, seen
    links.new(path.outputs["Is Camera Ray"], much.inputs[0])
    links.new(much.outputs[0], skin.inputs["Emission Strength"])
    m._made[key] = mat
    return mat


def lens():
    """舷燈的燈罩。網格的 far 是離中心多遠（0～1）：中間亮到接近白，只有最外面四分之一轉成琥珀色，才像一盞燈而不是一片塑膠。"""
    mat = glow("舷燈", m.rgb("#ffe6a6"), 1.0, 16.0)
    if mat.get("done"):
        return mat
    mat["done"] = True
    nodes, links, skin = kit._nodes(mat)

    def ramp(low, high, start, stop):
        one = nodes.new("ShaderNodeMapRange")
        one.interpolation_type = "SMOOTHSTEP"
        for name, value in (("From Min", low), ("From Max", high), ("To Min", start), ("To Max", stop)):
            one.inputs[name].default_value = value
        links.new(far.outputs["Fac"], one.inputs["Value"])
        return one.outputs[0]

    far, tint = nodes.new("ShaderNodeAttribute"), nodes.new("ShaderNodeMix")
    far.attribute_name, tint.data_type = "far", "RGBA"
    links.new(ramp(0.60, 1.0, 0, 1), tint.inputs["Factor"])
    # 插槽的名字重複，只能照型別找。
    pair = [one for one in tint.inputs if one.type == "RGBA"]
    pair[0].default_value, pair[1].default_value = m.rgb("#fff0c8"), m.rgb("#f7950f")
    links.new(next(one for one in tint.outputs if one.type == "RGBA"), skin.inputs["Emission Color"])
    much = next(n for n in nodes if n.type == "MIX" and n.data_type == "FLOAT")
    # 亮度差十倍，用指數降下來才平順。
    links.new(kit._math(nodes, links, "POWER", 10.0, ramp(0.38, 1.0, 0.954, -0.046)), much.inputs[3])
    return mat


def jewel(tone, u):
    """小燈：跟兩側儀表的燈罩同一個色系。共用的琥珀色亮起來偏粉，會跟主角的珊瑚色混在一起，這裡換成黃一點的。"""
    tone = {kit.AMBER: "#ffa61f", kit.MINT: "#3fdca0"}.get(tone, tone)
    return glow(f"小燈-{tone}-{u:.2f}", m.rgb(tone), 1.9 - 1.25 * u, 4.0)


def bulb(parent, at, r, z, high, tone):
    """小燈的燈罩：中間亮、邊緣暗一階的三圈。"""
    bow = [(r * k / 6, z + high * math.sqrt(1 - (k / 6) ** 2)) for k in range(6, -1, -1)]
    for k in range(3):
        kit.lathe(bow[k * 2 : k * 2 + 3], jewel(tone, 1 - (k + 0.5) / 3), parent, at, 28, name="小燈")


def pane():
    """圓頂的玻璃。只在朝內的那一面反光：從背面看的時候反射率會變成 1，整片變成不透明的灰帶，把星空切掉。
    正對著看的地方完全不反光、越斜才越亮，艙內的燈映在星空中間才不會像髒污。"""
    key = ("pane",)
    if key in m._made:
        return m._made[key]
    mat = kit.clear("#dfeaf2", 0.03, 0.012).copy()
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    edge, side = next(n for n in nodes if n.type == "FRESNEL"), nodes.new("ShaderNodeNewGeometry")
    into = edge.outputs[0].links[0].to_socket
    front = kit._math(nodes, links, "SUBTRACT", 1.0, side.outputs["Backfacing"])
    shy = kit._math(nodes, links, "MAXIMUM", kit._math(nodes, links, "SUBTRACT", edge.outputs[0], 0.045), 0.0)
    much = kit._math(nodes, links, "MULTIPLY", kit._math(nodes, links, "MULTIPLY", shy, front), 0.55)
    # 最斜的地方壓住，輪廓外圍才只剩一道淡淡的玻璃邊，不會變成實心的帶子。
    links.new(kit._math(nodes, links, "DIVIDE", much, kit._math(nodes, links, "ADD", 1.0, kit._math(nodes, links, "MULTIPLY", much, 4.2))), into)
    m._made[key] = mat
    return mat


def sheen(tone="#dcebff", power=0.9):
    """玻璃上的長條反光：畫上去的，只有鏡頭看得到，不照亮任何東西。濃淡存在網格的 fade 裡。"""
    key = ("sheen", tone, power)
    if key in m._made:
        return m._made[key]
    mat = bpy.data.materials.new("玻璃反光")
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    nodes.clear()
    see, shine, fade, path, both, out = (nodes.new(f"ShaderNode{n}") for n in ("BsdfTransparent", "Emission", "Attribute", "LightPath", "MixShader", "OutputMaterial"))
    fade.attribute_name = "fade"
    shine.inputs["Color"].default_value, shine.inputs["Strength"].default_value = m.rgb(tone), power
    links.new(kit._math(nodes, links, "MULTIPLY", fade.outputs["Fac"], path.outputs["Is Camera Ray"]), both.inputs[0])
    links.new(see.outputs[0], both.inputs[1])
    links.new(shine.outputs[0], both.inputs[2])
    links.new(both.outputs[0], out.inputs[0])
    m._made[key] = mat
    return mat


# ---------- 造形 ----------


def bake(obj):
    """把倒角算成真的網格，之後複製幾十份才能共用，不會每份各算一次。"""
    if obj.modifiers or obj.type == "CURVE":
        held = obj.evaluated_get(bpy.context.evaluated_depsgraph_get())
        mesh = bpy.data.meshes.new_from_object(held, preserve_all_data_layers=True, depsgraph=bpy.context.evaluated_depsgraph_get())
        if obj.type == "CURVE":
            twin = m.link(bpy.data.objects.new(obj.name, mesh), obj.parent, obj.location)
            twin.rotation_euler = obj.rotation_euler
            bpy.data.objects.remove(obj)
            return twin
        obj.modifiers.clear()
        obj.data = mesh
    return obj


def screw(parent, at=(0, 0, 0), size=0.016, turn=0.0):
    """跟 kit.screw 同一個樣子、面數少一半：艙體有上千顆，每顆在畫面上只有五六個像素。"""
    head = kit.lathe([(1.0, -0.1), (1.0, 0.24), (0.84, 0.46), (0.52, 0.5), (0.5, 0.18), (0, 0.18)], kit.steel(), parent, at, 14, name="螺絲")
    head.scale, head.rotation_euler.z = (size,) * 3, turn
    return head


def slit(outline, high, mat, parent, at=(0, 0, 0), name="縫"):
    """小到只有幾個像素的片：直上直下、不倒角，幾百道加起來才不會佔掉太多面。"""
    n = len(outline)
    verts = [(x, y, z) for z in (0, high) for x, y in outline]
    return m.solid(verts, [tuple(range(n, 2 * n))] + [(k, (k + 1) % n, n + (k + 1) % n, n + k) for k in range(n)], mat, parent, at, name)


def around(one, angles):
    """在 0 度做好的零件，繞著船的中心放到每個角度。"""
    if one.type == "MESH":
        one = bake(one)
    first, *rest = angles
    base = one.matrix_basis.copy()
    for a in rest:
        twin = one.copy()
        bpy.context.scene.collection.objects.link(twin)
        twin.matrix_local = kit.Matrix.Rotation(math.radians(a), 4, "Z") @ base
    one.matrix_local = kit.Matrix.Rotation(math.radians(first), 4, "Z") @ base
    return one


def sweep(section, a0, a1, mat, parent, round_=0.006, step=1.0, sharp=32, name="弧板"):
    """把 (半徑, 高度) 的封閉截面沿著船的圓周掃過去；掃一整圈就不封口。"""
    whole = a1 - a0 >= 359.9
    count = max(2, round((a1 - a0) / step))
    stops = [a0 + (a1 - a0) * i / count for i in range(count if whole else count + 1)]
    bm = bmesh.new()
    rings = [[bm.verts.new(kit.spot(a, r, z)) for r, z in section] for a in stops]
    size = len(section)
    for i in range(count):
        one, two = rings[i], rings[(i + 1) % len(rings)]
        for k in range(size):
            j = (k + 1) % size
            bm.faces.new((one[k], one[j], two[j], two[k]))
    if not whole:
        bm.faces.new(rings[0])
        bm.faces.new(rings[-1][::-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        f.smooth = True
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(mat)
    obj = kit.crisp(m.link(bpy.data.objects.new(name, mesh), parent), sharp)
    if round_:
        kit.chamfer(obj, round_, 2, sharp)
    return obj


def leaf(top, thick):
    """只給表面的輪廓（由內到外），往下長一層厚度，變成可以掃的截面。"""
    return list(top) + [(r, z - thick) for r, z in reversed(top)]


def split(section, mat, parent, start=0, stop=360, pitch=24, gap=0.012, far=3.4, **more):
    """一圈板子，中間留真的縫；mat 是函式時，每一片可以有自己的深淺。"""
    half = math.degrees(gap / far) / 2
    made = []
    for i in range(round((stop - start) / pitch)):
        a = start + i * pitch
        made.append(sweep(section, a + half, a + pitch - half, mat(i) if callable(mat) else mat, parent, **more))
    return made


def face(parent, r, z, lean, name="面"):
    """0 度方向、貼在艙壁或底圈表面的座標系：+z 是表面法線，+y 沿著表面往上。lean 是法線抬高幾度：0 朝船中心、90 朝天、超過 90 朝外。"""
    e = math.radians(lean)
    base = m.pivot(parent, name=name)
    axes = kit.Matrix(((-1, 0, 0), (0, -math.sin(e), math.cos(e)), (0, math.cos(e), math.sin(e)))).transposed()
    base.matrix_local = kit.Matrix.Translation((0, -r, z)) @ axes.to_4x4()
    return base


def on(root, angle, r, z, lean, name="面"):
    """同上，直接轉到指定的角度。"""
    base = face(root, r, z, lean, name)
    base.matrix_local = kit.Matrix.Rotation(math.radians(angle), 4, "Z") @ base.matrix_basis
    return base


def flatten(base):
    """把一組零件併成一個物件、保留各自的材質，複製幾十份才不會有幾千個物件。"""
    bpy.context.view_layer.update()
    parts = [bake(o) for o in list(base.children_recursive) if o.type in ("MESH", "CURVE")]
    bpy.context.view_layer.update()
    into = base.matrix_world.inverted()
    verts, faces, which, sharp, mats = [], [], [], [], []
    for o in parts:
        move, start = into @ o.matrix_world, len(verts)
        slots = []
        for mat in o.data.materials:
            if mat not in mats:
                mats.append(mat)
            slots.append(mats.index(mat))
        verts += [move @ v.co for v in o.data.vertices]
        for f in o.data.polygons:
            faces.append([start + i for i in f.vertices])
            which.append(slots[f.material_index])
    for o in list(base.children_recursive):
        bpy.data.objects.remove(o)
    return kit.crisp(m.solid(verts, faces, None, base, mats=mats, which=which, name=base.name), 40)


def rings(base, angles):
    """一組零件（face 做的）併起來以後放到每個角度。"""
    one = flatten(base)
    one.parent = base.parent
    one.matrix_local = base.matrix_basis.copy()
    bpy.data.objects.remove(base)
    return around(one, angles)


# ---------- 地板 ----------


def floor(root):
    kit.lathe([(0, -0.12), (3.3, -0.12), (3.3, -0.05), (0, -0.05)], kit.dark(), root, seg=128, name="地板底")
    # 內圈的板子大半在操控台底下，只做他背後看得到的那一段；最外圈的走道兩側也看得到。
    split([(0.70, -0.04), (1.30, -0.04), (1.30, 0.010), (0.70, 0.010)], lambda i: shell(i + 1), root, 0, 360, 30, far=1.0, round_=0.005, step=3)
    split([(1.47, -0.04), (2.16, -0.04), (2.16, 0.010), (1.47, 0.010)], lambda i: kit.gunmetal() if i % 2 else shell(1), root, 120, 240, 12, far=1.8, round_=0.005, step=2)
    split([(2.19, -0.04), (2.52, -0.04), (2.52, 0.010), (2.19, 0.010)], kit.gunmetal(), root, 36, 324, 24, far=2.3, round_=0.005, step=2)
    split([(2.55, -0.04), (3.02, -0.04), (3.02, 0.010), (2.55, 0.010)], lambda i: shell(i + 2), root, 36, 324, 12, far=2.8, round_=0.005, step=2)
    # 凹下去的一圈軌道：轉盤的電纜從這裡走，兩側是鋼邊。
    for r in (1.315, 1.445):
        sweep([(r - 0.011, -0.05), (r + 0.011, -0.05), (r + 0.011, 0.014), (r - 0.011, 0.014)], 90, 270, bright("spin"), root, 0.004, 2, name="軌道邊")
    sweep([(1.33, -0.05), (1.43, -0.05), (1.43, -0.024), (1.33, -0.024)], 90, 270, kit.dark(), root, 0, 3, name="軌道底")
    slat = m.pivot(root, name="軌道格")
    slit([(-0.012, -0.05), (0.012, -0.05), (0.012, 0.05), (-0.012, 0.05)], 0.010, kit.gunmetal(), slat, (0, -1.38, -0.017), "格條")
    rings(slat, range(120, 241, 4))
    # 螺絲：每片板子的四個角。
    corner = m.pivot(root, name="地板螺絲")
    for r, off in ((1.53, 4.6), (2.10, 5.0), (2.60, 5.2), (2.97, 5.35)):
        for k in (-1, 1):
            screw(corner, (*kit.spot(k * off, r)[:2], 0.0095), 0.013, k * off)
    rings(corner, range(126, 240, 12))
    outer = m.pivot(root, name="走道螺絲")
    for r, off in ((2.60, 5.2), (2.97, 5.35)):
        for k in (-1, 1):
            screw(outer, (*kit.spot(k * off, r)[:2], 0.0095), 0.013)
    rings(outer, [a for a in range(42, 324, 12) if a < 120 or a > 240])
    # 止滑的菱形凸紋，只鋪在深色的板子上，亮的板子留白。
    verts, faces = [], []
    for i in range(1, 10, 2):
        for row in range(11):
            r = 1.56 + row * 0.05
            n = int(r * math.radians(9.2) / 0.066)
            for k in range(-n, n + 1):
                a = 120 + 12 * i + 6 + math.degrees(k * 0.033 / r)
                if (k + row) % 2 or abs(math.radians(a - 126 - 12 * i) * r) > math.radians(4.4) * r:
                    continue
                c, turn, s = kit.spot(a, r, 0.009), math.radians(a + (45 if row % 2 else -45)), len(verts)
                along, across = kit.Vector((math.cos(turn), math.sin(turn), 0)), kit.Vector((-math.sin(turn), math.cos(turn), 0))
                verts += [c - along * 0.021, c - across * 0.0065, c + along * 0.021, c + across * 0.0065]
                verts += [p + (c - p) * 0.35 + kit.Vector((0, 0, 0.006)) for p in verts[s : s + 4]]
                faces += [(s + 4, s + 5, s + 6, s + 7)] + [(s + q, s + (q + 1) % 4, s + 4 + (q + 1) % 4, s + 4 + q) for q in range(4)]
    m.solid(verts, faces, kit.gunmetal(), root, name="止滑紋")
    # 兩側走道的橡膠止滑墊，一片地板一塊，表面有順著走的溝。
    ribbed = [(2.665, 0.006), (2.865, 0.006), (2.865, 0.015)]
    for k in range(9):
        r = 2.861 - k * 0.0215
        ribbed += [(r, 0.021), (r - 0.013, 0.021), (r - 0.0165, 0.016), (r - 0.0205, 0.016)]
    mat = sweep(ribbed + [(2.665, 0.015)], -4.7, 4.7, kit.rubber(), root, 0, 1.2, name="止滑墊")
    around(mat, [a for a in range(42, 324, 12) if a < 126 or a > 234])
    # 走道邊的地燈，跟立柱同一個節奏。
    dot = m.pivot(root, (0, -2.785, 0.008), "地燈")
    kit.lathe([(0.040, 0), (0.040, 0.006), (0.034, 0.011), (0.027, 0.011), (0.025, 0.003)], bright("spin"), dot, seg=32)
    kit.lathe([(0.0255, 0.002), (0.020, 0.008), (0, 0.010)], kit.lamp(kit.WARM, 4), dot, seg=24)
    rings(dot, range(132, 229, 24))


def swivel(ship):
    """他腳下的轉盤：滾花的邊、橡膠止滑面，一圈螺絲鎖在軸承上。
    嵌在地板裡、幾乎齊平：他的腳底在高度 0，轉盤高出來的話腳會陷進去，所以整組壓扁再沉下去。"""
    root = m.pivot(ship, (0, 0, -0.0369), "轉盤")
    root.scale.z = 0.37
    kit.lathe([(0, -0.03), (0.655, -0.03), (0.655, 0.016), (0.64, 0.022), (0.625, 0.022), (0, 0.022)], kit.gunmetal(), root, seg=128, name="軸承座")
    teeth = 180
    verts, profile = [], [(0.598, 0.024, 0), (0.606, 0.030, 1), (0.606, 0.066, 1), (0.598, 0.072, 0)]
    for r, z, deep in profile:
        for k in range(teeth * 4):
            r_ = r - (0.009 * deep if k % 4 in (2, 3) else 0)
            verts.append((r_ * math.cos(TAU * k / teeth / 4), r_ * math.sin(TAU * k / teeth / 4), z))
    kit.crisp(m.solid(verts, m.grid(4, teeth * 4, True), kit.steel("round"), root, name="滾花邊"), 25)
    kit.lathe([(0.59, 0.024), (0.60, 0.071), (0.594, 0.082), (0.582, 0.088), (0.545, 0.088), (0.538, 0.080)], bright("round"), root, seg=128, name="轉盤鋼圈")
    grooves = [(0.54, 0.080)]
    for i in range(9):
        r = 0.532 - i * 0.05
        grooves += [(r, 0.092), (r - 0.036, 0.092), (r - 0.040, 0.084), (r - 0.046, 0.084)]
    kit.lathe(grooves + [(0, 0.084)], kit.rubber(), root, seg=96, name="橡膠面")
    bolt = m.pivot(root, name="轉盤螺絲")
    screw(bolt, (0, -0.563, 0.087), 0.011)
    rings(bolt, range(0, 360, 20))
    base = m.pivot(root, name="軸承螺絲")
    screw(base, (0, -0.640, 0.020), 0.011)
    rings(base, range(0, 360, 15))


# ---------- 艙壁 ----------

WALL = 3.10


def cushion(root, a, z0, z1, deep, mat, flutes=3, pinch=True, name="皮墊"):
    """一片鼓起來的皮墊，彎成艙壁的弧度；中間的縫線往內收，釦子的地方再陷進去一點。"""
    cols, rows, high = (42, 18, (z1 - z0) / 2) if flutes > 1 else (26, 12, (z1 - z0) / 2)
    mid, verts = (z0 + z1) / 2, []
    for j in range(rows + 1):
        # 邊緣的格子密一點，圓角才會圓。
        v = math.sin(math.pi / 2 * (2 * j / rows - 1))
        for i in range(cols + 1):
            u = math.sin(math.pi / 2 * (2 * i / cols - 1)) * 0.6 + (2 * i / cols - 1) * 0.4
            edge = max(0, 1 - abs(u) ** 9) ** 0.42 * max(0, 1 - abs(v) ** (5 if pinch else 3)) ** 0.45
            t = (u + 1) / 2 * flutes
            t = abs(2 * (t - math.floor(min(t, flutes - 1e-6))) - 1)
            puff = 0.52 + 0.48 * max(0, 1 - t**3.2) ** 0.55 if flutes > 1 else 1
            if pinch:
                for k in range(1, flutes):
                    d2 = ((u - (2 * k / flutes - 1)) * a) ** 2 + ((v - 0.12) * high) ** 2
                    puff *= 1 - 0.42 * math.exp(-d2 / 0.0011)
            x, r = u * a, WALL - 0.004 - deep * edge * puff
            verts.append(kit.spot(math.degrees(x / WALL), r, mid + v * high))
    faces = [f[::-1] for f in m.grid(rows + 1, cols + 1, False)]
    return m.solid(verts, faces, mat, root, name=name)


def piping(root, a, z0, z1, r=0.0095, out=0.012):
    """墊子外圍的滾邊。"""
    b, mid = (z1 - z0) / 2, (z0 + z1) / 2
    path = [kit.spot(math.degrees(x / WALL), WALL - out, mid + y) for x, y in kit.round_rect(a, b, 0.03, 5)]
    line = m.tube(path + path[:1], r, cord(), root, name="滾邊")
    return line


def bay(root):
    """兩根立柱之間的一格：下面三道直條的靠墊、上面一條橫的頭枕，滾邊收口。在 0 度做好再複製。"""
    base = m.pivot(root, name="皮墊格")
    half = WALL * math.radians(PITCH / 2) - 0.045
    cushion(base, half - 0.012, 0.142, 0.468, 0.085, hide())
    cushion(base, half - 0.012, 0.488, 0.590, 0.062, hide(), 1, False, "頭枕")
    piping(base, half - 0.003, 0.134, 0.476)
    piping(base, half - 0.003, 0.482, 0.597, 0.008)
    for k in (-1, 1):
        x = k * (half - 0.012) / 3
        spot = kit.Matrix.Rotation(x / WALL, 4, "Z") @ face(base, WALL - 0.036, 0.305 + 0.12 * 0.163, 0).matrix_basis
        seat = m.pivot(base)
        seat.matrix_local = spot
        kit.lathe([(0.0175, -0.02), (0.0175, 0.002), (0.0145, 0.007), (0.0135, 0.004), (0.010, 0.008), (0, 0.010)], kit.steel(), seat, seg=24)
    return base


def pillar(root):
    """鈦合金立柱：從地板的踢腳一路頂到上緣的扶手，中間一道凹槽。"""
    base = m.pivot(root, name="立柱")
    spine = [(-0.036, 0.0), (-0.036, 0.055), (-0.028, 0.066), (-0.011, 0.066), (-0.007, 0.056), (0.007, 0.056), (0.011, 0.066), (0.028, 0.066), (0.036, 0.055), (0.036, 0.0)]
    verts = []
    for z in (0.10, 0.625):
        verts += [(x, -(WALL + 0.01) + y, z) for x, y in spine]
    n = len(spine)
    body = m.solid(verts, [(k, k + 1, n + k + 1, n + k) for k in range(n - 1)] + [tuple(range(n))[::-1], tuple(range(n, 2 * n))], kit.titanium("z"), base, name="柱身")
    kit.chamfer(kit.crisp(body), 0.004, 2)
    for z, h in ((0.150, 0.030), (0.575, 0.026)):
        kit.box((0.046, 0.040, h), bright("x"), base, (0, -WALL + 0.030, z), 0.008, "柱箍")
        for k in (-1, 1):
            seat = face(base, WALL - 0.0695, z, 0)
            screw(seat, (k * 0.028, 0, 0), 0.0105)
    return base


def wall(root):
    sweep([(WALL, 0.0), (WALL + 0.1, 0.0), (WALL + 0.1, 0.66), (WALL, 0.66)], 36, 324, kit.dark(), root, 0, 2, name="艙壁底板")
    # 踢腳：深色金屬，上緣一條亮邊。
    kick = [(2.985, 0.0), (3.13, 0.0), (3.13, 0.115), (3.02, 0.115), (3.0, 0.10)]
    split(kick, kit.gunmetal(), root, 36, 324, 24, far=3, round_=0.004, step=1.5)
    sweep([(2.978, 0.092), (3.02, 0.092), (3.03, 0.126), (3.012, 0.126), (2.99, 0.117)], 36, 324, bright("round"), root, 0.003, 1.5, name="踢腳亮邊")
    nail = m.pivot(root, name="踢腳螺絲")
    for k in (-9, -3, 3, 9):
        seat = on(nail, k, 2.989, 0.05, 7)
        screw(seat, size=0.012)
    rings(nail, range(48, 324, 24))
    # 扶手的底座，底下藏一條暖光洗在皮墊上（鏡頭看不到燈，只看得到光）。
    sweep([(2.998, 0.607), (3.125, 0.607), (3.125, 0.636), (3.006, 0.636), (2.998, 0.628)], 24, 336, kit.gunmetal(), root, 0.003, 1.5, name="扶手底座")
    sweep([(3.035, 0.600), (3.058, 0.600), (3.058, 0.608), (3.035, 0.608)], 72, 288, kit.lamp(kit.WARM, 9), root, 0, 2, name="藏燈")
    rail(root)
    post = pillar(root)
    rings(post, [a for a in REAR if a not in (HATCH, PIPES)])
    pads = bay(root)
    rings(pads, [a + 6 for a in REAR if abs(a + 6) >= 66 and a + 6 not in RIBS and min(abs(a + 6 - HATCH), abs(a + 6 - PIPES)) > 7])
    post = bearer(root)
    rings(post, RIBS)


def bearer(root):
    """肋條正下方的承重柱：一塊鈦板，中間兩道加強筋，從扶手底座一路壓到踢腳。"""
    base = m.pivot(root, name="承重柱")
    half = PITCH / 2 - 0.80
    sweep([(WALL - 0.020, 0.133), (WALL + 0.01, 0.133), (WALL + 0.01, 0.607), (WALL - 0.020, 0.607)], -half, half, shell(1), base, 0.005, 0.8, name="承重板")
    for k in (-1, 1):
        kit.box((0.022, 0.030, 0.232), kit.titanium("z"), base, (k * 0.075, -(WALL - 0.035), 0.370), 0.007, "加強筋")
        for z in (0.165, 0.300, 0.440, 0.575):
            screw(face(base, WALL - 0.0205, z, 0), (k * 0.235, 0, 0), 0.0125, k + z)
    for z in (0.150, 0.590):
        kit.box((0.130, 0.040, 0.017), bright("x"), base, (0, -(WALL - 0.035), z), 0.006, "橫箍")
    # 減重孔：深色的凹洞加一圈鋼邊。
    for z in (0.270, 0.370, 0.470):
        spot = face(base, WALL - 0.0195, z, 0)
        kit.lathe([(0.034, -0.002), (0.034, 0.004), (0.030, 0.006), (0.027, 0.004), (0.026, 0.001), (0, 0.001)], kit.gunmetal("spin"), spot, seg=32, name="減重孔")
        kit.lathe([(0.0255, 0.0014), (0, 0.0014)], kit.dark(), spot, seg=24)
    return base


def rail(root):
    """扶手：包皮的一圈，上緣一道交叉縫線，每 24 度用鋼環箍住接頭。跟頂圈分工：這條是手扶的，那條是車床車的。"""
    middle, tall, wide, thick, ring = 3.056, 0.662, 0.0635, 0.049, 26
    seam = math.radians(108)

    def skin(a, t, more=0.0):
        """a 是角度、t 是繞著截面轉到哪裡（0 朝外、90 度朝上）。"""
        x = (wide + more) * math.copysign(abs(math.cos(t)) ** 0.88, math.cos(t))
        z = (thick + more) * math.copysign(abs(math.sin(t)) ** 0.88, math.sin(t))
        return kit.spot(a, middle + x, tall + z)

    def dent(a, t):
        """皮革哪裡凹下去：縫線的溝、每 8 度一道收皺、兩端塞進鋼環。"""
        groove = -0.0045 * math.exp(-(((t - seam) * 0.06) / 0.0048) ** 2)
        tuck = min(abs(a - 8), abs(a - 16))
        end = min(a, 24 - a)
        return groove - 0.0036 * math.exp(-((tuck / 0.16) ** 2)) - 0.005 * max(0.0, 1 - end / 1.1) ** 2

    base = m.pivot(root, name="皮扶手")
    # 收皺和兩端的格子密一點，其他地方省下來。
    stops = sorted({round(24 * i / 28, 3) for i in range(29)} | {round(c + d, 3) for c in (8, 16) for d in (-0.45, -0.28, -0.14, 0, 0.14, 0.28, 0.45)} | {0.3, 0.9, 23.1, 23.7})
    turns = [TAU * k / ring for k in range(ring)] + [seam + d for d in (-0.13, -0.075, 0, 0.075, 0.13)]
    turns = sorted(turns)
    verts = [skin(a, t, dent(a, t)) for a in stops for t in turns]
    kit.crisp(m.solid(verts, m.grid(len(stops), len(turns), True), grip(), base, name="皮革"), 60)
    # 縫線：一針一針斜著跨過接縫，兩排湊成人字。
    verts, faces, sides = [], [], 6
    for i in range(27):
        for sign in (-1, 1):
            a, t = 1.15 + (24 - 2.3) * (i + 0.5) / 27, seam + sign * 0.150
            here, up = skin(a, t, -0.0002), (skin(a, t, 0.01) - skin(a, t)).normalized()
            ahead = (skin(a + 0.2, t) - skin(a - 0.2, t)).normalized()
            along = (ahead * 0.78 - up.cross(ahead) * sign * 0.66).normalized()
            across, start = up.cross(along), len(verts)
            for s in (-1, -0.72, 0, 0.72, 1):
                fat = 0.0046 * math.sqrt(max(0.05, 1 - s**4))
                verts += [here + along * s * 0.0165 + (across * math.cos(TAU * k / sides) + up * math.sin(TAU * k / sides)) * fat for k in range(sides)]
            faces += [tuple(start + q for q in f) for f in m.grid(5, sides, True)] + [tuple(start + k for k in range(sides))[::-1], tuple(start + 24 + k for k in range(sides))]
    m.solid(verts, faces, m.paint("#a58a66", rough=0.7), base, name="縫線")
    rings(base, range(24, 336, 24))
    # 鋼環：兩側翻邊、中間平，頂上一顆緊定螺絲。
    hoop = m.pivot(root, name="扶手鋼環")
    rows = [(-0.62, -0.006), (-0.62, 0.0045), (-0.54, 0.0085), (-0.40, 0.0085), (-0.34, 0.0055), (0.34, 0.0055), (0.40, 0.0085), (0.54, 0.0085), (0.62, 0.0045), (0.62, -0.006)]
    verts = [skin(a, TAU * k / 36, more) for a, more in rows for k in range(36)]
    kit.crisp(m.solid(verts, m.grid(len(rows), 36, True), bright("round"), hoop, name="鋼環"), 30)
    screw(face(hoop, middle, tall + thick + 0.005, 90), size=0.0095)
    rings(hoop, range(24, 337, 24))


def hatch(root):
    """右後方的圓形艙門：法蘭、一圈螺栓、微凸的門板、轉盤把手、鉸鏈和一盞狀態燈。"""
    base = on(root, HATCH, WALL - 0.012, 0.365, 0, "艙門")
    wide = PITCH - 0.86
    for a0, a1 in ((-wide, -4.75), (-4.55, 4.55), (4.75, wide)):
        sweep([(WALL - 0.018, 0.133), (WALL + 0.01, 0.133), (WALL + 0.01, 0.598), (WALL - 0.018, 0.598)], HATCH + a0, HATCH + a1, shell(1), root, 0.005, 0.8, name="艙門底板")
    for k in (-10.6, -5.3, -4.0, 4.0, 5.3, 10.6):
        for z in (0.162, 0.569):
            screw(on(root, HATCH + k, WALL - 0.0185, z, 0), size=0.0125, turn=k + z)
    # 左邊直的扶手，進出艙門用。
    grip = on(root, HATCH + 7.9, WALL - 0.018, 0.365, 0, "把手")
    for y in (-0.125, 0.125):
        kit.lathe([(0.026, 0), (0.026, 0.006), (0.022, 0.010), (0.013, 0.012), (0.012, 0.040)], kit.steel(), grip, (0, y, 0), 32)
    m.tube([(0, -0.125, 0.030), (0, -0.121, 0.043), (0, -0.112, 0.050), (0, 0.112, 0.050), (0, 0.121, 0.043), (0, 0.125, 0.030)], 0.0125, bright("y"), grip, name="把手桿")
    m.tube([(0, -0.085, 0.050), (0, 0.085, 0.050)], 0.0160, kit.rubber(), grip, name="把手膠套")
    # 右邊的開門控制盒：兩盞燈、一顆按鈕、一排散熱縫。
    cab = on(root, HATCH - 7.9, WALL - 0.018, 0.365, 0, "開門控制盒")
    kit.box((0.088, 0.150, 0.014), kit.gunmetal("x"), cab, (0, 0, 0.012), 0.008)
    kit.plate(kit.round_rect(0.074, 0.136, 0.012), 0.006, shell(1), cab, (0, 0, 0.025), 0.002)
    for x in (-1, 1):
        for y in (-1, 1):
            screw(cab, (x * 0.062, y * 0.124, 0.0305), 0.0085, x + y)
    kit.lathe([(0.040, 0), (0.040, 0.010), (0.034, 0.014), (0.029, 0.014), (0.028, 0.006)], bright("spin"), cab, (0, 0.020, 0.030), 40)
    kit.lathe([(0.027, 0.002), (0.027, 0.017)], jewel(kit.AMBER, 0.9), cab, (0, 0.020, 0.030), 40)
    bulb(cab, (0, 0.020, 0.030), 0.027, 0.017, 0.008, kit.AMBER)
    for x, tone in ((-0.032, kit.MINT), (0.032, kit.AMBER)):
        kit.lathe([(0.016, 0), (0.016, 0.008), (0.012, 0.010), (0.011, 0.004)], kit.steel(), cab, (x, 0.096, 0.030), 24)
        bulb(cab, (x, 0.096, 0.030), 0.0112, 0.003, 0.010, tone)
    for k in range(5):
        kit.plate(kit.round_rect(0.040, 0.0045, 0.004, 4), 0.003, kit.dark(), cab, (0, -0.052 - 0.015 * k, 0.0295), 0.0006)
    kit.lathe([(0.176, -0.01), (0.222, -0.01), (0.222, 0.026), (0.214, 0.036), (0.190, 0.036), (0.184, 0.030), (0.184, 0.012)], kit.titanium("spin"), base, seg=96, name="法蘭")
    kit.lathe([(0.185, 0.004), (0.185, 0.020), (0.176, 0.024), (0.172, 0.010)], kit.rubber(), base, seg=96, name="密封膠圈")
    kit.lathe([(0.0, 0.0), (0.172, 0.0), (0.172, 0.026), (0.163, 0.036), (0.138, 0.040), (0.134, 0.032), (0.126, 0.032), (0.122, 0.043), (0.085, 0.052), (0.0, 0.056)], kit.brushed("#b0aaa2", 0.32, "spin"), base, seg=96, name="門板")
    for k in range(16):
        a = TAU * (k + 0.5) / 16
        screw(base, (0.203 * math.cos(a), 0.203 * math.sin(a), 0.035), 0.0095, a)
    # 轉盤把手：三根輻條接在中央的轂上。
    hub = m.pivot(base, (0, 0, 0.054))
    kit.lathe([(0, 0), (0.036, 0), (0.036, 0.010), (0.024, 0.018), (0.022, 0.044), (0.016, 0.052), (0, 0.054)], kit.steel(), hub, seg=48, name="轂")
    ring = [(0.092 * math.cos(TAU * k / 48), 0.092 * math.sin(TAU * k / 48), 0.036) for k in range(48)]
    m.tube(ring, 0.0115, kit.rubber(), hub, closed=True, name="手輪")
    for k in range(3):
        a = TAU * k / 3 + math.pi / 2
        m.tube([(0.018 * math.cos(a), 0.018 * math.sin(a), 0.032), (0.092 * math.cos(a), 0.092 * math.sin(a), 0.036)], 0.008, kit.steel("round"), hub, name="輻條")
    # 鉸鏈在外側，兩組：葉片、三節套筒、插銷。
    for y in (-0.085, 0.085):
        kit.plate(kit.round_rect(0.052, 0.026, 0.008), 0.010, bright("x"), base, (0.196, y, 0.036), 0.003, "鉸鏈葉片")
        for x in (0.172, 0.222):
            screw(base, (x - 0.012, y, 0.0455), 0.008)
        for k, long in ((-1, 0.0105), (0, 0.012), (1, 0.0105)):
            pin = m.pivot(base, (0.246, y + k * 0.0235, 0.034))
            pin.rotation_euler.x = math.pi / 2
            kit.lathe([(0, -long), (0.013, -long), (0.013, long), (0, long)], kit.steel(), pin, seg=20, round_=0.002, name="鉸鏈套筒")
    # 門閂在另一側。
    kit.box((0.034, 0.020, 0.010), bright("x"), base, (-0.196, 0, 0.042), 0.005, "門閂")
    kit.box((0.012, 0.028, 0.016), kit.gunmetal("x"), base, (-0.226, 0, 0.012), 0.004, "閂座")


def pipes(root):
    """左後方的管線間：艙壁挖空兩格，一排粗細不同的直管、轉閥、壓力錶和接線盒，全部用管夾鎖在橫桿上。"""
    wide = PITCH - 0.86
    # 開口的框：上下兩條、左右兩條。
    for z0, z1 in ((0.133, 0.166), (0.566, 0.598)):
        sweep([(WALL - 0.088, z0), (WALL + 0.01, z0), (WALL + 0.01, z1), (WALL - 0.088, z1)], PIPES - wide, PIPES + wide, shell(1), root, 0.005, 0.8, name="開口框")
        for k in (-9.5, -4.75, 0, 4.75, 9.5):
            screw(on(root, PIPES + k, WALL - 0.0885, (z0 + z1) / 2, 0), size=0.0105, turn=k)
    for k in (-1, 1):
        sweep([(WALL - 0.088, 0.16), (WALL + 0.01, 0.16), (WALL + 0.01, 0.57), (WALL - 0.088, 0.57)], PIPES + k * (wide - 0.45) - 0.45, PIPES + k * (wide - 0.45) + 0.45, shell(1), root, 0.005, 0.8, name="開口框")
    for z in (0.245, 0.478):
        sweep([(WALL - 0.022, z - 0.016), (WALL + 0.01, z - 0.016), (WALL + 0.01, z + 0.016), (WALL - 0.022, z + 0.016)], PIPES - wide, PIPES + wide, kit.gunmetal(), root, 0.004, 0.8, name="橫桿")

    def seat(x, y=0.0):
        return on(root, PIPES - math.degrees(x / WALL), WALL - 0.012, 0.365 + y, 0, "管座")

    chrome, brass = kit.brushed("#c9c7c4", 0.27, "y"), kit.brushed("#a98962", 0.3, "y", 0.07)
    looks = ((-0.515, 0.024, chrome), (-0.445, 0.024, chrome), (-0.355, 0.036, kit.titanium("y")), (-0.262, 0.017, brass), (-0.212, 0.017, brass), (-0.120, 0.030, chrome), (0.330, 0.017, brass), (0.385, 0.017, brass), (0.465, 0.036, chrome))
    for x, r, mat in looks:
        base = seat(x)
        m.tube([(0, -0.224, 0.026), (0, 0.224, 0.026)], r, mat, base, name="管")
        for y in (-0.120, 0.113):
            kit.box((r + 0.014, 0.0115, 0.017), kit.gunmetal("x"), base, (0, y, 0.012), 0.004, "管夾")
            m.tube([(-(r + 0.0035) * math.cos(t), y, 0.026 + (r + 0.0035) * math.sin(t)) for t in (math.pi * k / 16 for k in range(17))], 0.0055, bright("x"), base, name="管箍")
        for y in (-0.176, 0.176):
            nut = m.pivot(base, (0, y, 0.026))
            nut.rotation_euler.x = math.pi / 2
            kit.lathe([(0, -0.015), (r + 0.010, -0.015), (r + 0.010, 0.015), (0, 0.015)], bright("spin"), nut, seg=6, round_=0.003, name="接頭")
    # 兩根銅管中間的轉閥。
    valve = m.pivot(seat(-0.237, -0.004), (0, 0, -0.018))
    kit.box((0.052, 0.026, 0.024), bright("x"), valve, (0, 0, 0.044), 0.008, "閥體")
    kit.lathe([(0.020, 0.066), (0.018, 0.074), (0.010, 0.077), (0.010, 0.100), (0.016, 0.102), (0, 0.104)], kit.steel(), valve, seg=32, name="閥桿")
    m.tube([(0.046 * math.cos(TAU * k / 40), 0.046 * math.sin(TAU * k / 40), 0.096) for k in range(40)], 0.0085, kit.enamel("#d9b25a"), valve, closed=True, name="閥輪")
    for k in range(4):
        a = TAU * k / 4 + 0.5
        m.tube([(0, 0, 0.096), (0.046 * math.cos(a), 0.046 * math.sin(a), 0.096)], 0.0055, kit.steel("round"), valve, name="閥輻")
    # 中間的錶板：兩只壓力錶、三盞燈。
    board = seat(0.105)
    kit.box((0.170, 0.150, 0.010), kit.gunmetal("x"), board, (0, 0, 0.020), 0.007, "錶板")
    for x in (-1, 1):
        for y in (-1, 1):
            screw(board, (x * 0.152, y * 0.132, 0.0295), 0.0100, x + y)
    for x, turn in ((-0.076, 0.75), (0.076, 2.0)):
        dial = m.pivot(board, (x, 0.040, 0.028))
        kit.lathe([(0.066, 0), (0.068, 0.018), (0.062, 0.026), (0.055, 0.026), (0.053, 0.016)], bright("spin"), dial, seg=56, name="錶框")
        kit.lathe([(0, 0.012), (0.055, 0.012), (0.055, 0.015), (0, 0.015)], m.paint("#ffe9cc", rough=0.4, glow=0.55), dial, seg=48, name="錶面")
        for k in range(11):
            a = math.radians(220 - k * 26)
            long = 0.0075 if k % 5 == 0 else 0.0045
            tick = kit.box((long, 0.0016, 0.0008), kit.dark(), dial, ((0.050 - long) * math.cos(a), (0.050 - long) * math.sin(a), 0.0155), 0.0004)
            tick.rotation_euler.z = a
        hand = kit.box((0.021, 0.0024, 0.0012), kit.dark(), dial, (0.014 * math.cos(turn), 0.014 * math.sin(turn), 0.0190), 0.001)
        hand.rotation_euler.z = turn
        kit.lathe([(0.0, 0.015), (0.0075, 0.015), (0.006, 0.0225), (0, 0.0235)], kit.steel(), dial, seg=20)
    for x, tone in ((-0.062, kit.MINT), (0, kit.AMBER), (0.062, kit.AMBER)):
        kit.lathe([(0.022, 0), (0.022, 0.008), (0.017, 0.012), (0.0145, 0.005)], kit.steel(), board, (x, -0.075, 0.029), 28)
        bulb(board, (x, -0.075, 0.029), 0.015, 0.004, 0.012, tone)


# ---------- 底圈 ----------

# 舷燈那一條斜面的上下緣。
BAND = ((3.215, 0.700), (3.365, CROWN - 0.030))


def louver(base, wide, tall, count):
    """百葉窗：外框、黑色凹槽、一片片斜的葉片。"""
    kit.plate(kit.round_rect(wide, tall, 0.022), 0.012, bright("x"), base, (0, 0, -0.002), 0.004, "百葉框", [kit.round_rect(wide - 0.018, tall - 0.018, 0.012)])
    kit.box((wide - 0.012, tall - 0.012, 0.002), kit.dark(), base, (0, 0, 0.001), 0.001, "百葉底")
    for i in range(count):
        y = (tall - 0.030) * (2 * i / (count - 1) - 1)
        slat = kit.box((wide - 0.016, 0.0105, 0.0022), kit.titanium("x"), base, (0, y, 0.0055), 0.0015, "葉片")
        slat.rotation_euler.x = 0.55
    return base


def sill(root):
    (r0, z0), (r1, z1) = BAND
    lean = math.degrees(math.atan2(r1 - r0, z1 - z0))
    slant = math.hypot(r1 - r0, z1 - z0)
    n = (-math.cos(math.radians(lean)), math.sin(math.radians(lean)))
    # 斜面的本體：先一條深色底，再一片片鈦板。前面 48 度以內背對鏡頭又會擋到操控台，不需要細節但外形照樣一圈。
    back = [(r0 + 0.012, z0 - 0.06), (r1 + 0.30, z0 - 0.06), (r1 + 0.30, z1 - 0.02), (r1 + 0.012, z1)]
    sweep(back, -180, 180, kit.dark(), root, 0, 2, name="底圈內襯")
    # 扶手和斜面之間的深溝。
    sweep([(3.09, 0.62), (3.25, 0.62), (3.25, 0.690), (3.206, 0.690), (3.200, 0.668), (3.09, 0.668)], -180, 180, kit.dark(), root, 0, 2, name="溝")
    # 溝底是除霧出風口：對著圓頂的玻璃吹，每 3 度一道縫。
    split([(3.128, 0.660), (3.197, 0.660), (3.197, 0.677), (3.128, 0.677)], girdle(1), root, 24, 336, 24, gap=0.010, far=3.16, round_=0, step=1.5)
    vent = m.pivot(root, name="出風口")
    for k in (-4.5, -1.5, 1.5, 4.5):
        slit(kit.round_rect(0.010, 0.022, 0.0095, 4), 0.002, kit.dark(), on(vent, k, 3.1625, 0.6755, 90), name="風口")
    rings(vent, range(30, 331, 12))
    board = [(r0, z0), (r0 + n[0] * 0.012, z0 + n[1] * 0.012 + 0.006), (r1 + n[0] * 0.012, z1 + n[1] * 0.012 - 0.004), (r1 + 0.006, z1), (r1 + 0.05, z1 - 0.03), (r0 + 0.05, z0 - 0.03)]
    split(board, girdle, root, 0, 360, 24, gap=0.010, far=3.3, round_=0.004, step=1.0)
    # 舷燈：凹下去的座、兩階的鋼框、鼓起來的燈罩。
    mid = (r0 + r1) / 2 + n[0] * 0.012, (z0 + z1) / 2 + n[1] * 0.012
    port = face(root, *mid, lean, "舷燈")
    # 燈罩要比鋼框高出一截，光才灑得到旁邊的金屬上。
    kit.lathe([(0.092, -0.01), (0.092, 0.010), (0.087, 0.016), (0.078, 0.016), (0.074, 0.011), (0.071, 0.011), (0.069, 0.019), (0.064, 0.022), (0.059, 0.020), (0.057, 0.006)], kit.steel(), port, seg=64, name="燈框")
    for k in range(4):
        a = TAU * (k + 0.5) / 4
        screw(port, (0.0825 * math.cos(a), 0.0825 * math.sin(a), 0.0155), 0.0065, a)
    lit = [a + 6 for a in range(-180, 180, PITCH) if abs(a + 6) >= 54 and a + 6 not in RIBS]
    rings(port, lit)
    steps, seg = 9, 40
    bow = [math.sin(math.pi / 2 * (1 - k / steps)) for k in range(steps)]
    verts = [(0.0585 * u * math.cos(TAU * k / seg), 0.0585 * u * math.sin(TAU * k / seg), 0.010 + 0.034 * math.sqrt(1 - u * u)) for u in bow for k in range(seg)] + [(0, 0, 0.044)]
    tip = steps * seg
    faces = m.grid(steps, seg, True) + [(tip - seg + k, tip - seg + (k + 1) % seg, tip) for k in range(seg)]
    cover = m.solid(verts, faces, lens(), root, name="燈罩")
    cover.data.attributes.new("far", "FLOAT", "POINT").data.foreach_set("value", [u for u in bow for _ in range(seg)] + [0.0])
    seat = face(root, *mid, lean)
    cover.matrix_local = seat.matrix_basis
    bpy.data.objects.remove(seat)
    around(cover, lit)
    # 肋條底下的托座：底板、兩片三角筋、中間一顆大螺栓，把肋條的力量接到艙壁的承重柱。
    hold = face(root, *mid, lean, "托座")
    kit.plate(kit.round_rect(0.128, 0.112, 0.022), 0.014, armor(1), hold, (0, 0, -0.003), 0.004, "托座底板")
    for k in (-1, 1):
        fin = m.solid([(x, y, z) for x in (-0.011, 0.011) for y, z in ((-0.096, 0.008), (0.112, 0.008), (0.112, 0.060), (0.080, 0.060), (-0.096, 0.018))], [(0, 1, 2, 3, 4), (9, 8, 7, 6, 5)] + [(i, i + 5, (i + 1) % 5 + 5, (i + 1) % 5) for i in range(5)], armor(0), hold, (k * 0.058, 0, 0), "三角筋")
        kit.chamfer(kit.crisp(fin), 0.004, 2)
        for y in (-0.088, 0.088):
            screw(hold, (k * 0.104, y, 0.0105), 0.0125, k + y)
    kit.lathe([(0.030, 0.010), (0.030, 0.014), (0, 0.014)], kit.steel(), hold, (0, -0.01, 0), 32, name="墊片")
    kit.lathe([(0, 0.014), (0.021, 0.014), (0.021, 0.028), (0.018, 0.032), (0, 0.032)], kit.steel(), hold, (0, -0.01, 0), 6, name="六角螺栓")
    rings(hold, RIBS)
    # 接縫兩側的螺絲，每 24 度一組；沒有接縫的地方是兩道刻線。
    pair = m.pivot(root, name="斜面螺絲")
    for k in (-1, 1):
        for q in (0.16, 0.84):
            seat = on(pair, k * 0.75, r0 + (r1 - r0) * q + n[0] * 0.0118, z0 + (z1 - z0) * q + n[1] * 0.0118, lean)
            screw(seat, size=0.0125)
    rings(pair, [a for a in range(-168, 180, 24) if abs(a) > 47])
    slot = face(root, *mid, lean, "通風縫")
    for k in range(5):
        slit(kit.round_rect(0.006, 0.046, 0.0055, 3), 0.004, kit.dark(), slot, ((k - 2) * 0.026, 0, -0.0015))
    rings(slot, [a for a in range(-180, 180, 24) if abs(a) > 47 and a % 24 == 12])
    # 頂圈：車出來的平環，兩側倒角，中間一道深色凹槽；槽裡每 3 度一格，是繞著駕駛一圈的方位刻度。
    high, near, far_, slot_ = CROWN + 0.02, 3.359, 3.611, 0.025
    middle = (near + far_) / 2
    top = [(near - 0.002, z1 - 0.006), (near, high - 0.014), (near + 0.0045, high - 0.0045), (near + 0.014, high), (middle - slot_, high), (middle - slot_ + 0.001, high - 0.008)]
    top += [(2 * middle - r, z) for r, z in top[-1:0:-1]] + [(far_, CROWN - 0.024)]
    split(leaf(top, 0.03), lambda i: track(i + 1), root, 12, 372, 24, gap=0.010, far=3.5, round_=0, step=1.0)
    sweep([(middle - slot_ - 0.004, high - 0.02), (middle + slot_ + 0.004, high - 0.02), (middle + slot_ + 0.004, high - 0.0075), (middle - slot_ - 0.004, high - 0.0075)], -180, 180, kit.dark(), root, 0, 1.0, name="方位槽")
    scale = m.pivot(root, name="方位刻度")
    for k in range(-2, 2):
        long, wide = (0.019, 0.0042) if k == 0 else (0.010, 0.0026)
        seat = face(scale, middle + 0.019 - long, high - 0.0078, 90)
        seat.matrix_local = kit.Matrix.Rotation(math.radians(3 * k), 4, "Z") @ seat.matrix_basis
        slit([(-wide, -long), (wide, -long), (wide, long), (-wide, long)], 0.003, bright("y"), seat, name="刻度")
    rings(scale, range(-180, 180, 12))
    lid = m.pivot(root, name="頂圈螺絲")
    for k in (-11.0, 11.0):
        for r in (near + 0.050, far_ - 0.050):
            screw(on(lid, k, r, high - 0.001, 90), size=0.0135, turn=k)
    screw(on(lid, 0, far_ - 0.050, high - 0.001, 90), size=0.0135)
    rings(lid, range(-180, 180, 24))
    collar(root)


def collar(root):
    """玻璃的座：膠條夾住玻璃，外面一圈鋼製壓環，每 6 度一顆螺栓。"""
    sweep([(3.60, CROWN - 0.05), (3.80, CROWN - 0.05), (3.80, CROWN - 0.004), (3.60, CROWN - 0.004)], -180, 180, kit.dark(), root, 0, 2, name="座底")
    sweep([(3.622, CROWN - 0.02), (3.678, CROWN - 0.02), (3.678, SEAT + 0.004), (3.666, SEAT + 0.012), (3.634, SEAT + 0.008), (3.622, SEAT - 0.006)], -180, 180, ringed(), root, 0.004, 1.5, name="內壓環")
    sweep([(3.678, CROWN - 0.02), (3.722, CROWN - 0.02), (3.722, SEAT + 0.012), (3.714, SEAT + 0.026), (3.686, SEAT + 0.026), (3.678, SEAT + 0.012)], -180, 180, kit.rubber(), root, 0, 1.5, name="膠條")
    sweep([(3.722, CROWN - 0.02), (3.79, CROWN - 0.02), (3.79, SEAT - 0.004), (3.776, SEAT + 0.008), (3.734, SEAT + 0.012), (3.722, SEAT + 0.004)], -180, 180, ringed(), root, 0.004, 1.5, name="外壓環")
    bolt = m.pivot(root, name="壓環螺栓")
    screw(bolt, (0, -3.756, SEAT + 0.008), 0.0135)
    screw(bolt, (0, -3.650, SEAT + 0.008), 0.0105)
    rings(bolt, [a for a in range(-180, 180, 6) if a not in RIBS])


def slope(r):
    """上層外殼的高度：靠近圓頂平緩，越往外掉得越快。"""
    t = max(0.0, r - 3.83)
    return CROWN - 0.035 - 0.13 * t - 0.17 * t * t


def lean_at(r):
    return 90 + math.degrees(math.atan2(slope(r - 0.01) - slope(r + 0.01), 0.02))


def upper(root):
    """圓頂外面的上層外殼：三圈大板子，縫隙交錯，越往外越陡。"""
    kit.lathe([(3.3, 0.3), (5.6, -0.5), (5.55, slope(5.55) - 0.05), (5.0, slope(5.0) - 0.03), (4.5, slope(4.5) - 0.03), (4.1, slope(4.1) - 0.03), (3.76, slope(3.8) - 0.03)], kit.dark(), root, seg=180, name="外殼底")
    # 壓環外面先往下一階，陰影把圓頂和外殼分開。
    sweep([(3.79, CROWN - 0.06), (3.835, CROWN - 0.06), (3.835, slope(3.835) - 0.004), (3.79, slope(3.8) - 0.01)], -180, 180, kit.gunmetal(), root, 0, 1.5, name="階")
    for i, (r0, r1, pitch, start) in enumerate(((3.845, 4.27, 24, 12), (4.284, 4.80, 24, 0), (4.814, 5.5, 24, 12))):
        line = [(r0 + (r1 - r0) * k / 8, slope(r0 + (r1 - r0) * k / 8)) for k in range(9)]
        # 正前方看不到，省下來。
        split(leaf(line, 0.02), lambda k, i=i: armor(k * 2 + i), root, 36 + start, 324 + start, pitch, gap=0.014, far=(r0 + r1) / 2, round_=0.006, step=1.5)
    rivet = m.pivot(root, name="外殼螺絲")
    for r, row in ((3.90, (-10.7, -3.6, 3.6, 10.7)), (4.215, (-10.8, -3.6, 3.6, 10.8)), (4.34, (-11.0 + 12, -6 + 12, 12 + 6, 11.0 + 12)), (4.74, (-11.1 + 12, 6, 18, 11.1 + 12)), (4.87, (-11.1, -4, 4, 11.1))):
        for k in row:
            seat = on(rivet, k, r, slope(r), lean_at(r))
            screw(seat, size=0.0155)
    rings(rivet, [a for a in range(-168, 192, 24) if abs(a) > 40])
    # 檢修蓋和散熱百葉，左右對稱，放在側邊畫面看得到的地方。
    for a in (-108, 108):
        base = on(root, a, 4.06, slope(4.06) + 0.001, lean_at(4.06), "散熱百葉")
        louver(base, 0.20, 0.085, 7)
    for a in (-84, 84, -132, 132):
        base = on(root, a, 4.06, slope(4.06), lean_at(4.06), "檢修蓋")
        kit.lathe([(0.105, -0.004), (0.105, 0.006), (0.099, 0.010), (0.090, 0.010), (0.087, 0.004), (0.083, 0.004), (0.080, 0.010), (0, 0.013)], kit.brushed("#a8a29a", 0.32, "spin"), base, seg=64, name="圓蓋")
        kit.box((0.034, 0.006, 0.0015), kit.dark(), base, (0, 0, 0.0128), 0.001, "開蓋槽")
        for k in range(8):
            t = TAU * k / 8
            screw(base, (0.0945 * math.cos(t), 0.0945 * math.sin(t), 0.0095), 0.0075, t)


# ---------- 圓頂 ----------


def dome(angle, t, r=kit.DOME):
    """圓頂上的點：t 從 0（底圈）到 90（頂點），比半球稍微扁一點。"""
    u = math.radians(t)
    return kit.spot(angle, r * math.cos(u), SEAT + HIGH * math.sin(u) * r / kit.DOME)


def rod(points, radius, mat, parent, across=None, n=28, name="肋"):
    """沿著一個平面內的曲線掃一根桿子；截面的方向固定，不會扭轉。"""
    verts = []
    for i, p in enumerate(points):
        ahead = (points[min(i + 1, len(points) - 1)] - points[max(i - 1, 0)]).normalized()
        out = ahead.cross(across).normalized()
        verts += [p + across * (math.cos(TAU * k / n) * radius) + out * (math.sin(TAU * k / n) * radius) for k in range(n)]
    faces = m.grid(len(points), n, True) + [tuple(range(n))[::-1], tuple(range(len(verts) - n, len(verts)))]
    obj = kit.crisp(m.solid(verts, faces, mat, parent, name=name), 40)
    return obj


def rib(root, angle):
    """主肋條：底圈上一個螺栓固定的鑄座、錐形套筒、夾環，桿子順著圓頂的弧度往上。"""
    side = kit.spot(angle + 90, 1).normalized()
    polish = kit.brushed("#cfcac3", 0.2, "round", 0.05)
    path = [dome(angle, t) for t in (88 * i / 72 for i in range(73))]
    rod(path, 0.056, polish, root, side)
    # 內側一條細的嵌條，桿子才有前後之分。
    rod([dome(angle, t, kit.DOME - 0.054) for t in (4 + 83 * i / 60 for i in range(61))], 0.012, kit.gunmetal(), root, side, 12, "嵌條")
    base = on(root, angle, 3.70, SEAT + 0.012, 90, "肋條座")
    kit.plate(kit.round_rect(0.150, 0.112, 0.045, 10), 0.030, kit.titanium("x"), base, (0, 0, -0.006), 0.008, "座板")
    for x in (-1, 1):
        for y in (-1, 1):
            spot = (x * 0.112, y * 0.074, 0.0235)
            kit.lathe([(0.0, 0), (0.024, 0), (0.024, 0.004), (0, 0.004)], kit.steel(), base, spot, 24, name="墊片")
            kit.lathe([(0, 0), (0.0165, 0), (0.0165, 0.013), (0.014, 0.016), (0, 0.016)], kit.steel(), base, (spot[0], spot[1], 0.0275), 6, name="六角螺栓")
    kit.lathe([(0.100, 0.022), (0.100, 0.034), (0.088, 0.046), (0.080, 0.075), (0.077, 0.150), (0.0785, 0.156), (0.086, 0.158), (0.090, 0.164), (0.090, 0.206), (0.086, 0.212), (0.074, 0.213), (0.072, 0.222), (0.062, 0.226), (0.050, 0.218), (0, 0.218)], bright("spin"), base, seg=64, name="套筒")
    for z in (0.176, 0.194):
        kit.lathe([(0.0885, z - 0.003), (0.0915, z - 0.002), (0.0915, z + 0.002), (0.0885, z + 0.003)], kit.gunmetal(), base, seg=64, name="夾環刻線")
    lug = m.pivot(base, (0, -0.094, 0.185))
    kit.box((0.026, 0.012, 0.018), bright("x"), lug, (0, 0, 0), 0.004, "夾耳")
    bolt = m.pivot(lug, (0, -0.011, 0))
    bolt.rotation_euler.x = math.pi / 2
    screw(bolt, size=0.012)


def frame(root, angle):
    """玻璃切口的收邊：一條細框，把玻璃的邊夾住，底下一個小座。"""
    side = kit.spot(angle + 90, 1).normalized()
    path = [dome(angle, t) for t in (88 * i / 72 for i in range(73))]
    rod(path, 0.026, kit.brushed("#cfcac3", 0.2, "round", 0.05), root, side, 20, "收邊框")
    base = on(root, angle, 3.70, SEAT + 0.010, 90, "收邊座")
    kit.plate(kit.round_rect(0.075, 0.075, 0.025, 8), 0.022, kit.titanium("x"), base, (0, 0, -0.006), 0.006)
    kit.lathe([(0.046, 0.014), (0.044, 0.028), (0.036, 0.036), (0.035, 0.085), (0.031, 0.090), (0.025, 0.090)], bright("spin"), base, seg=40)
    for x in (-1, 1):
        for y in (-1, 1):
            screw(base, (x * 0.055, y * 0.055, 0.0155), 0.0105)


# 玻璃上的反光條：(底端幾度, 頂端幾度, 多寬, 從多低, 到多高, 最濃多少)。
# 從正前方看，圓頂的輪廓落在 63 度左右，80 度以內的東西全擠在收邊框後面，所以反光條要再往後、而且越高越往後，才會是一道跟著框走的弧。
GLINTS = (
    (-82.5, -97, 3.6, 3, 47, 0.50), (-88.5, -101.5, 0.8, 9, 40, 0.30),
    (83, 96, 3.2, 8, 50, 0.44), (89, 100, 0.8, 15, 42, 0.30),
)


def glint(root, a0, a1, wide, t0, t1, much):
    """一條細長的反光，貼在玻璃內側：中間寬、兩頭尖，靠外的一側邊緣清楚、往內慢慢淡掉，像窗外的光擦過玻璃。"""
    cols, rows, verts, fade = 16, 60, [], []
    away = 1 if a0 > 0 else -1
    for j in range(rows + 1):
        v = j / rows
        thin = math.sin(math.pi * v) ** 0.7
        for i in range(cols + 1):
            u = i / cols
            verts.append(dome(a0 + (a1 - a0) * v + away * wide * u * thin, t0 + (t1 - t0) * v, kit.DOME - 0.01))
            fade.append(much * m.ease(u / 0.16) * (1 - u) ** 1.4 * math.sin(math.pi * v) ** 0.9)
    one = m.solid(verts, m.grid(rows + 1, cols + 1, False), sheen(), root, name="反光條")
    one.data.attributes.new("fade", "FLOAT", "POINT").data.foreach_set("value", fade)
    one.visible_shadow = one.visible_diffuse = one.visible_glossy = False
    return one


def glass(root):
    """玻璃只有單層、法線朝內：鏡頭看到的都是內側，這樣正面看幾乎透明，越斜反光越強。"""
    cols, rows, verts = 160, 44, []
    for j in range(rows + 1):
        for i in range(cols + 1):
            verts.append(dome(CUT + (360 - 2 * CUT) * i / cols, 86 * j / rows))
    faces = [f[::-1] for f in m.grid(rows + 1, cols + 1, False)]
    sheet = m.solid(verts, faces, pane(), root, name="圓頂玻璃")
    sheet.visible_shadow = False
    for spot in GLINTS:
        glint(root, *spot)


def crown(root):
    """肋條在頂端收進一個小環。在正式畫面外，但燈光和其他鏡位看得到。"""
    high = dome(0, 86).z
    kit.lathe([(0.20, high - 0.02), (0.30, high - 0.03), (0.32, high), (0.30, high + 0.03), (0.20, high + 0.04), (0.17, high + 0.01), (0.20, high - 0.02)], bright("round"), root, seg=64, name="頂環")


def build(root):
    floor(root)
    swivel(root)
    wall(root)
    hatch(root)
    pipes(root)
    sill(root)
    upper(root)
    glass(root)
    for a in RIBS:
        rib(root, a)
    for a in (-CUT, CUT):
        frame(root, a)
    crown(root)
