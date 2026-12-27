# 操控台本體：C 形的桌面、儀表凹槽、皮革靠手、鋼外緣、燈帶、往內收的裙板和底座。
#
# 其他模組要知道的：桌面鈦殼就在 kit.top 的高度；BAYS 裡 -96 到 96 度的範圍是凹槽，底板低 SUNK；兩翼是平的，只有 TRAY（散熱孔）低 SUNK。
# 所有曲面都用同一招：一圈一圈輪廓（同樣點數）疊起來，倒角、溝槽、凹槽都是多疊幾圈，稜線才乾淨。
import math

import bpy
import kit
from kit import m
from mathutils import Matrix, Vector

# 桌面凹槽的可用範圍：（起角, 迄角, 內半徑, 外半徑），底板比 kit.top 低 SUNK。儀表面板坐在這裡面，邊框要往下伸到 -SUNK 以下才不會懸空。
SUNK = 0.008
BAYS = []
# 鈦殼離輪廓多遠開始：外側和圓頭留給鋼外緣，內側留給皮革靠手。
EDGE, BRINK = 0.1, 0.085
# 板子之間的縫有多寬、多深。
GAP, DEEP = 0.015, 0.02
# 兩端圓頭：外角、內角的圓角半徑。
NOSE, HEEL = 0.44, 0.26
# 鋼外緣的圓弧半徑、最外面凸出多少。
ROLL, PROUD = 0.082, 0.03
# 靠手從 -HOLD 到 HOLD 度，再過去是鋼圓頭。
HOLD = 107
# 車線縫在靠手剖面的第幾格（一圈 28 格）。
SEW = 4.4
FOOT = 0.17


# ---------- 疊圈 ----------


def metal(tone, rough, deep=0.09, bump=0.0, stretch=0.45):
    """拉絲金屬，紋路跟著零件走：用網格上的「紋路」座標（沿著、橫過，單位是實際長度），不用世界座標。
    kit.brushed 的一圈一圈在立起來的面上會散成一塊一塊，像敲過的鐵皮。stretch 是反光往橫的拉長多少。"""
    key = ("metal", tone, rough, deep, bump, stretch)
    if key in m._made:
        return m._made[key]
    mat = m._made[key] = bpy.data.materials.new(f"順紋-{tone}")
    mat.use_nodes = True
    nodes, links, skin = kit._nodes(mat)
    skin.inputs["Base Color"].default_value = m.rgb(tone)
    skin.inputs["Metallic"].default_value = 1.0
    skin.inputs["Anisotropic"].default_value, skin.inputs["Anisotropic Rotation"].default_value = stretch, 0.25
    where, split, join = nodes.new("ShaderNodeUVMap"), nodes.new("ShaderNodeSeparateXYZ"), nodes.new("ShaderNodeCombineXYZ")
    where.uv_map = "紋路"
    links.new(where.outputs[0], split.inputs[0])
    links.new(kit._math(nodes, links, "MULTIPLY", split.outputs[0], 3.0), join.inputs[0])
    links.new(kit._math(nodes, links, "MULTIPLY", split.outputs[1], 150.0), join.inputs[1])
    fine, wide, spot = nodes.new("ShaderNodeTexNoise"), nodes.new("ShaderNodeTexNoise"), nodes.new("ShaderNodeNewGeometry")
    links.new(join.outputs[0], fine.inputs["Vector"])
    links.new(spot.outputs["Position"], wide.inputs["Vector"])
    fine.inputs["Scale"].default_value, wide.inputs["Scale"].default_value = 1.0, 2.2
    both = kit._math(nodes, links, "ADD", kit._math(nodes, links, "MULTIPLY", fine.outputs[0], deep * 1.3), kit._math(nodes, links, "MULTIPLY", wide.outputs[0], deep * 0.6))
    links.new(kit._math(nodes, links, "ADD", rough - deep * 0.95, both), skin.inputs["Roughness"])
    line = nodes.new("ShaderNodeTangent")
    line.direction_type, line.uv_map = "UV_MAP", "紋路"
    links.new(line.outputs[0], skin.inputs["Tangent"])
    if bump:
        rise = nodes.new("ShaderNodeBump")
        rise.inputs["Strength"].default_value, rise.inputs["Distance"].default_value = bump, 0.004
        links.new(fine.outputs[0], rise.inputs["Height"])
        links.new(rise.outputs["Normal"], skin.inputs["Normal"])
    return mat


def hull_skin():
    """鈦殼：顏色跟 kit.titanium 一樣，紋路跟著板子走。"""
    return metal("#bdb7ae", 0.33, 0.09, 0.05)


def polish():
    """外緣、壓條、燈夾的亮鋼：不加凹凸，長長的反光才會乾淨。"""
    return metal("#cdc8c0", 0.24, 0.05, 0.0, 0.62)


def shell(verts, faces, mats, which, root, name, out, grain=None):
    """建網格；out 是第一個面應該朝的方向，反了就整個翻過來。grain 是每個點的拉絲座標（沿著、橫過）。"""
    a, b, c = (Vector(verts[i]) for i in faces[len(faces) // 2][:3])
    if (b - a).cross(c - a).dot(out(verts[faces[len(faces) // 2][0]])) < 0:
        faces = [f[::-1] for f in faces]
    one = m.solid(verts, faces, mats[0], root, name=name, mats=mats, which=which)
    if grain:
        one.data.uv_layers.new(name="紋路").data.foreach_set("uv", [k for f in faces for v in f for k in grain[v]])
    return kit.crisp(one, 34)


def coons(loop, u, v):
    """一圈輪廓中間補成格子：四條邊各自的點對點連起來。回傳 (v+1) 排、每排 u+1 點。"""
    low, right = loop[: u + 1], loop[u : u + v + 1]
    high, left = loop[u + v : 2 * u + v + 1][::-1], (loop[2 * u + v :] + loop[:1])[::-1]

    def share(line):
        far = [0.0]
        for p, q in zip(line, line[1:]):
            far.append(far[-1] + math.dist(p, q))
        return [one / far[-1] for one in far]

    us, vs = share(high), share(left)
    rows = []
    for j, b in enumerate(vs):
        row = []
        for i, a in enumerate(us):
            row.append(tuple(
                (1 - b) * low[i][k] + b * high[i][k] + (1 - a) * left[j][k] + a * right[j][k]
                - (1 - a) * (1 - b) * low[0][k] - a * (1 - b) * low[u][k] - (1 - a) * b * high[0][k] - a * b * high[u][k]
                for k in (0, 1)
            ))
        rows.append(row)
    return rows


def stack(loops, u, v, put, mats, root, name, out, relief=None, comb=None):
    """loops 是 (輪廓, 高度, 材質編號) 由外往內；最後一圈補滿。put 把平面座標和高度變成立體位置。relief[j] 是第 j 排另外加多高。
    comb 把平面座標換成拉絲座標；不給就是繞著中心一圈一圈。"""
    n = 2 * (u + v)
    comb = comb or around
    verts, faces, which, grain = [], [], [], []
    for loop, high, _ in loops:
        verts += [put(p, high) for p in loop]
        grain += [comb(p, high) for p in loop]
    for r in range(len(loops) - 1):
        for c in range(n):
            d = (c + 1) % n
            faces.append((r * n + c, r * n + d, (r + 1) * n + d, (r + 1) * n + c))
            which.append(loops[r + 1][2])
    if u and v:
        last, high, kind = loops[-1]
        base = len(verts)
        for j, row in enumerate(coons(last, u, v)):
            # 刻線到兩端前先收淺，才不會在板邊開一個洞。
            verts += [put(p, high + (relief[j] if relief and HALF < i < u - HALF else 0)) for i, p in enumerate(row)]
            grain += [comb(p, high) for p in row]
        for j in range(v):
            for i in range(u):
                a = base + j * (u + 1) + i
                faces.append((a, a + 1, a + u + 2, a + u + 1))
                which.append(kind)
    return shell(verts, faces, mats, which, root, name, out, grain)


def around(p, high):
    return (math.atan2(p[0], -p[1]) * 1.8, math.hypot(p[0], p[1]) * 1.2 + high)


def lift(p, high):
    """平面上的點放到桌面上，再順著桌面的法線抬高。"""
    x, y = p[0], p[1]
    e = 0.003

    def z(x, y):
        return kit.top(math.degrees(math.atan2(x, -y)), math.hypot(x, y))

    here = z(x, y)
    if not high:
        return (x, y, here)
    up = Vector((-(z(x + e, y) - here) / e, -(z(x, y + e) - here) / e, 1)).normalized()
    return (x + up.x * high, y + up.y * high, here + up.z * high)


# ---------- 桌面 ----------

HALF = 5


def sector(a0, a1, r0, r1, pads, radii, d, na, far):
    """扇形板子往內縮 d 的輪廓，四個角是真的圓角。pads：四邊（起角、迄角、內、外）先讓出多少；radii：四個角（起內、迄內、迄外、起外）。
    far 是兩條直邊上的點離中心多遠；給數字就平均分。"""
    e0, e1, low, high = pads[0] + d, pads[1] + d, r0 + pads[2] + d, r1 - pads[3] - d
    c0, c1 = math.radians(a0), math.radians(a1)
    turn = []
    for k, r in enumerate(radii):
        first, inner = k in (0, 3), k in (0, 1)
        e, sign, base = (e0, 1, c0) if first else (e1, -1, c1)
        reach = low + r if inner else high - r
        a = base + sign * math.asin((e + r) / reach)
        middle = (reach * math.sin(a), -reach * math.cos(a))
        # 圓角兩頭的方向：一頭對著直邊，一頭對著圓邊。
        side = base - sign * math.pi / 2
        ring = a + math.pi if inner else a
        side += round((ring - side) / kit.TAU) * kit.TAU
        begin, end = (side, ring) if k in (0, 2) else (ring, side)
        turn.append([(middle[0] + r * math.sin(begin + (end - begin) * i / (2 * HALF)), middle[1] - r * math.cos(begin + (end - begin) * i / (2 * HALF))) for i in range(2 * HALF + 1)])

    def ring_line(p, q, r):
        a, b = math.atan2(p[0], -p[1]), math.atan2(q[0], -q[1])
        mid = (c0 + c1) / 2
        a, b = (one + round((mid - one) / kit.TAU) * kit.TAU for one in (a, b))
        return [(r * math.sin(a + (b - a) * i / na), -r * math.cos(a + (b - a) * i / na)) for i in range(1, na)]

    def ray(p, q, spots):
        if isinstance(spots, int):
            return [(p[0] + (q[0] - p[0]) * i / spots, p[1] + (q[1] - p[1]) * i / spots) for i in range(1, spots)]
        lo, hi = math.hypot(*p), math.hypot(*q)
        return [(p[0] + (q[0] - p[0]) * (r - lo) / (hi - lo), p[1] + (q[1] - p[1]) * (r - lo) / (hi - lo)) for r in (spots if hi > lo else spots[::-1])]

    one, two, three, four = turn
    return one[HALF:] + ring_line(one[-1], two[0], low) + two + ray(two[-1], three[0], far) + three + ring_line(three[-1], four[0], high) + four + ray(four[-1], one[0], far) + one[:HALF]


# 板子的邊：從縫底往上、倒角、再一圈支撐讓平面維持平整。
RIM = [(0, -DEEP, 0), (0, -0.0055, 0), (0.0018, -0.0018, 0), (0.0055, 0, 0), (0.013, 0, 0)]


def plain(root, a0, a1, r0, r1, pads, radii, lines=(), rows=18):
    """一塊鈦板；lines 是刻在上面的同心圓細線（離中心多遠）。"""
    na = max(8, int(math.radians(a1 - a0) * r1 / 0.034))
    far, dips = [], []
    for r in lines:
        far += [r - 0.007, r - 0.0035, r + 0.0035, r + 0.007]
        dips += [0, -0.006, -0.006, 0]
    # 直邊上的點不能超出最裡面那圈的圓角，不然網格會摺到。
    grid = [r0 + 0.075 + (r1 - r0 - 0.15) * i / rows for i in range(rows + 1)]
    both = sorted([(r, 0) for r in grid if all(abs(r - one) > 0.012 for one in lines)] + list(zip(far, dips)))
    far, dips = [one[0] for one in both], [one[1] for one in both]
    if rows < 10:
        far, dips = rows, [0] * (rows - 1)
    loops = [(sector(a0, a1, r0, r1, pads, [max(0.004, one - d) for one in radii], d, na, far), h, k) for d, h, k in RIM + ([(0.02, 0, 0)] if rows < 10 else [(0.022, 0, 0), (0.05, 0, 0)])]
    nv = len(dips) + 1
    relief = [0] * (HALF + 1) + dips + [0] * (HALF + 1)
    return stack(loops, na + 2 * HALF, nv + 2 * HALF, lift, [hull_skin()], root, "鈦板", lambda _: Vector((0, 0, 1)), relief)


def bay(root, a0, a1, r0, r1, pads, radii, margin=0.075, soft=0.055, corners=None):
    """儀表凹槽：一條縫、倒角的亮框，再斜下去到深色底板。"""
    na = max(8, int(math.radians(a1 - a0) * r1 / 0.034))
    nv = max(10, int((r1 - r0) / 0.035))
    corners = corners or [soft] * 4
    b = margin
    # 縫、一條寬的亮框、緩緩的斜面、底板：就這幾階，外圈才不會變成一堆平行線。
    steps = [
        (0, -DEEP, 0, None), (0, -0.0035, 0, None), (0.0015, 0.001, 0, None), (0.0055, 0.0042, 0, None), (0.010, 0.0048, 0, None), (b - 0.016, 0.0048, 0, 1), (b - 0.011, 0.0042, 0, 1),
        (b + 0.0075, -0.0065, 0, 1), (b + 0.0095, -SUNK, 1, 1), (b + 0.016, -SUNK, 1, 1), (b + 0.044, -SUNK, 1, 1), (b + 0.075, -SUNK, 1, 1),
    ]
    loops = [(sector(a0, a1, r0, r1, pads, [max(0.004, (c - (d - b)) if inside else (one - d)) for one, c in zip(radii, corners)], d, na, nv), h, k) for d, h, k, inside in steps]
    BAYS.append((a0 + math.degrees((b + pads[0]) / r0), a1 - math.degrees((b + pads[1]) / r0), r0 + b + pads[2], r1 - b - pads[3]))
    mats = [polish(), well()]
    return stack(loops, na + 2 * HALF, nv + 2 * HALF, lift, mats, root, "儀表凹槽", lambda _: Vector((0, 0, 1)))


def well():
    """凹槽底：比面板再暗一階的暖灰，面板才浮得出來。"""
    return kit.brushed("#56524e", 0.44, "round", 0.07)


def studs(root, angle, far, turn=0.0, is_joint=False):
    """桌面上的一顆螺絲：平常是暗的，退到後面；只有兩塊板子接起來的地方用亮的。"""
    base = kit.mount(root, angle, far, name="螺絲座")
    size = 0.0115
    if "ring" not in _once:
        _once["ring"] = kit.lathe([(0.0, 0), (1.3, 0), (1.3, 0.05), (1.2, 0.1), (0.0, 0.1)], kit.dark(), base, seg=28, name="墊片")
        _once["ring"].scale = (size,) * 3
    else:
        kit.copy(_once["ring"], base, scale=size)
    if is_joint:
        kit.screw(base, (0, 0, size * 0.08), size, turn)
    elif "stud" not in _once:
        _once["stud"] = kit.lathe([(0, 0), (1.0, 0), (1.0, 0.28), (0.86, 0.46), (0.5, 0.5), (0.5, 0.18), (0, 0.18)], kit.brushed("#8d8982", 0.34, "spin"), base, (0, 0, size * 0.08), seg=24, name="暗螺絲")
        _once["stud"].scale, _once["stud"].rotation_euler = (size,) * 3, (0, 0, turn)
    else:
        kit.copy(_once["stud"], base, (0, 0, size * 0.08), (0, 0, turn), size)


_once = {}


# 桌面怎麼分：內圈（手邊的面板）、一條鎖螺絲的窄環、外圈（儀表）、最外一條窄環。縫的角度對著儀表面板之間的空隙。
INSIDE, HOOP, FIELD, BAND = kit.INNER + BRINK, 1.385, 1.46, 2.335
LEFT, RIGHT, WING = -46.3, 44.5, 96
# 翼板的接縫在哪個半徑（螢幕座的腳前緣大約在 1.59）；散熱孔的淺槽：（起角, 迄角, 內半徑, 外半徑）。
JOINT, TRAY = 1.604, (101.4, 123.0, 1.424, 1.566)


def surface(root):
    """鈦殼：每塊板子都是分開的，中間是真的縫；最下面一層深色底，縫裡才不會透光。"""
    g, high, end = GAP / 2, kit.OUTER - EDGE, kit.END
    small = [0.028] * 4
    for a0, a1 in ((-WING, LEFT), (LEFT, RIGHT), (RIGHT, WING)):
        plain(root, a0, a1, INSIDE, HOOP, (g, g, 0, g), small)
    # 左邊外圈整片都是面板，只留素板；前面到右邊是一整個凹槽。
    plain(root, -WING, LEFT, FIELD, BAND, (g, g, g, g), small)
    bay(root, LEFT, WING, FIELD, BAND, (g, g, g, g), small, 0.043, 0.05)
    tight = [0.012] * 4
    for cuts, r0, r1, pads, step in (
        ((-WING, -71, LEFT, -15, 15, RIGHT, 71, WING), HOOP, FIELD, (g, g, g, g), 12.0),
        ((-WING, -62, -30, 0, 30, 62, WING), BAND, high, (g, g, g, 0), 10.0),
    ):
        middle = (r0 + pads[2] + r1 - pads[3]) / 2
        for a0, a1 in zip(cuts, cuts[1:]):
            plain(root, a0, a1, r0, r1, pads, tight, rows=6)
            tuck = math.degrees(0.036 / middle)
            k = max(2, round((a1 - a0) / step))
            for i in range(k + 1):
                a = a0 + tuck + (a1 - a0 - 2 * tuck) * i / k
                studs(root, a, middle, a * 0.7, i in (0, k))
    wings(root)
    # 縫底：中間一段扇形，兩翼各一片，外形跟翼板一樣，圓頭才不會戳出鋼外緣。
    count, rows = 150, 24
    verts = []
    for j in range(rows + 1):
        r = INSIDE - 0.03 + (high - INSIDE + 0.055) * j / rows
        verts += [lift(kit.spot(-WING - 1 + (2 * WING + 2) * i / count, r), -DEEP) for i in range(count + 1)]
    shell(verts, m.grid(rows + 1, count + 1, False), [kit.dark()], None, root, "縫底", lambda _: Vector((0, 0, 1)))


def wings(root):
    """兩翼：兩塊素的鈦板，接縫藏在螢幕座的腳下。靠近他那塊挖一格淺槽，散熱孔坐在裡面。這裡不放亮框，螢幕座才有一片安靜的底。"""
    g, high, end = GAP / 2, kit.OUTER - EDGE, kit.END
    out, inn, less = NOSE - EDGE, HEEL - BRINK, 0.03
    up = lambda _: Vector((0, 0, 1))
    for sign in (1, -1):

        def edge(d, r0, r1, pads, radii, na, nv, a0=WING, a1=end):
            """左邊是右邊的鏡射：角度、兩邊、四個角都對調。"""
            radii = [max(0.004, one - d) for one in radii]
            if sign > 0:
                return sector(a0, a1, r0, r1, pads, radii, d, na, nv)
            return sector(-a1, -a0, r0, r1, (pads[1], pads[0], *pads[2:]), [radii[1], radii[0], radii[3], radii[2]], d, na, nv)

        # 靠近他的那塊：從外形慢慢過渡到淺槽的外形，中間就是平整的桌面。
        na, nv, pads, radii = 36, 14, (g, EDGE, 0, g), [less, inn, less, less]
        loops = [(edge(d, INSIDE, JOINT, pads, radii, na, nv), h, k) for d, h, k in RIM + [(0.03, 0, 0)]]
        tray = lambda d: edge(d, *TRAY[2:], (0, 0, 0, 0), [0.03] * 4, na, nv, *TRAY[:2])
        first, last = loops[-1][0], tray(-0.008)
        for i in range(1, 17):
            u = i / 16
            loops.append(([(p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u) for p, q in zip(first, last)], 0, 0))
        loops += [(tray(d), h, k) for d, h, k in ((0, 0, 0), (0.002, -0.0012, 0), (0.0065, -SUNK + 0.001, 0), (0.0085, -SUNK, 1), (0.014, -SUNK, 1))]
        stack(loops, na + 2 * HALF, nv + 2 * HALF, lift, [hull_skin(), well()], root, "翼板", up)
        # 螢幕座下面那塊。
        nv, pads, radii = 24, (g, EDGE, g, 0), [less, less, out, less]
        loops = [(edge(d, JOINT, high, pads, radii, na, nv), h, k) for d, h, k in RIM + [(0.022, 0, 0), (0.05, 0, 0)]]
        stack(loops, na + 2 * HALF, nv + 2 * HALF, lift, [hull_skin()], root, "翼板", up)
        # 縫底比板子大一圈，伸到鋼外緣底下，斜斜看也不會透光。
        full = edge(-0.034, INSIDE, high, (-0.03, EDGE, 0, 0), [less, inn, out, less], na, 40)
        stack([(full, -DEEP + 0.0005, 0)], na + 2 * HALF, 40 + 2 * HALF, lift, [kit.dark()], root, "縫底", up)
        # 螺絲沿著翼板的邊走一圈。
        far, before = 0.0, None
        for p in edge(0.034, INSIDE, high, (g, EDGE, 0, 0), [less, inn, out, less], 60, 60):
            far += math.dist(p, before) if before else 1
            before = p
            if far >= 0.3 and abs(math.hypot(*p) - JOINT) > 0.05:
                far = 0.0
                studs(root, math.degrees(math.atan2(p[0], -p[1])), math.hypot(*p), p[0] * 9)


# ---------- 輪廓：外緣、裙板都沿著它走 ----------


def outline():
    """操控台從上面看的外輪廓。s 是沿著外圈的長度，正前方是 0，往右為正；每一段回傳 (s, 位置, 朝外的方向)，只做右半邊，左邊鏡射。"""
    end = math.radians(kit.END)
    far, near = kit.OUTER, kit.INNER
    big, small = math.asin(NOSE / (far - NOSE)), math.asin(HEEL / (near + HEEL))
    line = []
    stop = end - big
    for i in range(int(math.degrees(stop) / 1.0) + 1):
        line.append(("arc", stop * i / int(math.degrees(stop) / 1.0)))
    spots = [((far * math.sin(a), -far * math.cos(a)), a) for _, a in line]
    c = ((far - NOSE) * math.sin(stop), -(far - NOSE) * math.cos(stop))
    for i in range(1, 57):
        a = stop + (end + math.pi / 2 - stop) * i / 56
        spots.append(((c[0] + NOSE * math.sin(a), c[1] - NOSE * math.cos(a)), a))
    begin, last = math.sqrt((far - NOSE) ** 2 - NOSE**2), math.sqrt((near + HEEL) ** 2 - HEEL**2)
    for i in range(1, 52):
        r = begin + (last - begin) * i / 52
        spots.append(((r * math.sin(end), -r * math.cos(end)), end + math.pi / 2))
    c = ((near + HEEL) * math.sin(end - small), -(near + HEEL) * math.cos(end - small))
    for i in range(49):
        a = end + math.pi / 2 + (math.pi / 2 - small) * i / 48
        spots.append(((c[0] + HEEL * math.sin(a), c[1] - HEEL * math.cos(a)), a))
    count = 80
    for i in range(1, count + 1):
        a = (end - small) * (1 - i / count)
        spots.append(((near * math.sin(a), -near * math.cos(a)), a + math.pi))
    road, s = [], 0.0
    for i, (p, a) in enumerate(spots):
        s += math.dist(p, spots[i - 1][0]) if i else 0
        road.append((s, p, a))
    return road


ROAD = outline()
# 外圈圓弧上角度換成長度；圓頭直邊的終點、靠手那一端的長度。
WAY = kit.OUTER * math.pi / 180
FLAT = next(s for s, p, a in ROAD if a >= math.radians(kit.END) + math.pi / 2 + 0.01)
HELD = next(s for s, p, a in ROAD if a > math.pi * 1.2 and math.degrees(math.atan2(p[0], -p[1])) <= HOLD)


def along(s):
    """走到 s 的位置和朝外的方向（左邊是右邊的鏡射）。"""
    sign, far = (-1, -s) if s < 0 else (1, s)
    low, high = 0, len(ROAD) - 1
    while high - low > 1:
        mid = (low + high) // 2
        low, high = (mid, high) if ROAD[mid][0] <= far else (low, mid)
    one, two = ROAD[low], ROAD[high]
    u = min(1.0, max(0.0, (far - one[0]) / (two[0] - one[0])))
    a = one[2] + (two[2] - one[2]) * u
    # 圓弧段照圓弧內插，不走弦，裙板才不會一節一節。
    p = [one[1][k] + (two[1][k] - one[1][k]) * u for k in (0, 1)]
    if far < 110 * WAY:
        p = [kit.OUTER * math.sin(a), -kit.OUTER * math.cos(a)]
    return Vector((sign * p[0], p[1])), Vector((sign * math.sin(a), -math.cos(a)))


def height(p):
    return kit.top(math.degrees(math.atan2(p[0], -p[1])), math.hypot(p[0], p[1]))


def brow(p, n):
    """鋼外緣：桌面往外的斜度、圓弧半徑、圓弧的起點（往外多遠）、圓弧結束開始垂直往下的高度。"""
    e = 0.004
    q = p - n * 0.03
    tilt = math.atan((height(q + n * e) - height(q - n * e)) / (2 * e))
    # 越往兩翼斜得越陡，圓弧要轉得越多；半徑跟著收小，前面那段平的才留得住。
    roll = min(ROLL, (PROUD + EDGE - GAP - 0.036) / (1 + math.sin(tilt)))
    begin = PROUD - roll * (1 + math.sin(tilt))
    high = height(p + n * begin) + 0.007 * math.cos(tilt)
    return tilt, roll, begin, high - roll * math.cos(tilt)


# 外緣往下的剖面：（往外, 從垂直處往下, 材質）。材質 0 亮鋼、1 深色、2 燈、3 鈦。
SKIP = [
    (PROUD, 0.010, 0), (PROUD - 0.0025, 0.0145, 0), (PROUD - 0.006, 0.016, 0), (0.010, 0.017, 1), (0.004, 0.019, 1), (0.004, 0.030, 1), (0.046, 0.0985, 1), (0.058, 0.0985, 1), (0.0635, 0.0975, 0),
    *[(0.0635 + 0.0185 * math.sin(math.pi * u) ** 0.9, 0.0975 + 0.044 * (1 - math.cos(math.pi * u)) / 2, 0) for u in (one / 12 for one in range(1, 13))],
    (0.046, 0.1425, 0), (0.044, 0.1445, 1), (-0.028, 0.149, 1), (-0.032, 0.172, 1),
]
# 燈管的剖面：往外鼓、朝斜上方，從上面看下去才看得到整條光。
TUBE = [(0.005 + 0.043 * u + 0.015 * math.sin(math.pi * u), 0.0215 + 0.075 * u) for u in (one / 14 for one in range(15))]
DROP = SKIP[-1][1]


def rim(root):
    """鋼外緣：貼著桌面的一圈，翻過圓弧，全部素面不刻線，是整個操控台最大最安靜的一塊，下面是一整圈凹進去的暖光燈帶，再一條圓唇壓住。"""
    side = [one[0] for one in ROAD if one[0] <= HELD]
    # 鋼圈是一段一段接起來的，接縫是真的凹下去；角度對著下面的燈夾。
    joints = [a * WAY for a in (0, 38, 76, 104.5)]
    cut = 0.0032
    side = sorted([s for s in side if all(abs(s - j) > 0.012 for j in joints)] + [j + d for j in joints for d in (-cut * 1.9, -cut, cut, cut * 1.9) if j or d > 0])
    path = [-s for s in side[::-1] if s > 0] + side
    rows = []
    for s in path:
        sink = 0.007 if any(abs(abs(s) - j) < cut * 1.2 for j in joints) else 0.0
        p, n = along(s)
        tilt, roll, begin, base = brow(p, n)
        start = GAP - EDGE + (EDGE - BRINK) * m.ease((abs(s) - FLAT) / 0.3 + 1)
        flat = [(start, -DEEP, 1), (start, -0.004, 0), (start + 0.002, 0.002, 0), (start + 0.0065, 0.0065, 0), (start + 0.009, 0.007, 0)]
        flat += [(start + 0.018, 0.007, 0), (start + 0.028, 0.007, 0)]
        row = []
        for x, h, k in flat:
            h -= sink
            # 兩翼的圓弧比較早開始，平的那段跟著收短，才不會疊過頭。
            x = min(x, begin - 0.001 + (x - start) * 0.01)
            q = p + n * x
            row.append((q.x - n.x * math.sin(tilt) * h, q.y - n.y * math.sin(tilt) * h, height(q) + math.cos(tilt) * h, k))
        c, high = PROUD - roll, base
        for i in range(17):
            a = (math.pi / 2 + tilt) * (1 - i / 16)
            q = p + n * (c + roll * math.cos(a))
            row.append((q.x - n.x * math.cos(a) * sink, q.y - n.y * math.cos(a) * sink, high + (roll - sink) * math.sin(a), 0))
        # 繞進坑裡以後，燈槽和圓唇慢慢縮回來，收到皮革牆後面。
        tuck = m.ease((abs(s) - FLAT) / 0.24)
        for i, (x, z, k) in enumerate(SKIP):
            if i > 2:
                x += (min(x, -0.03) - x) * tuck
            q = p + n * (x - (0 if k else sink))
            row.append((q.x, q.y, base - z, k))
        rows.append(row)
    wide = len(rows[0])
    verts = [one[:3] for row in rows for one in row]
    faces, which = m.grid(len(rows), wide, False), []
    for j in range(len(rows) - 1):
        which += [int(rows[j][i][3] and rows[j][i + 1][3]) for i in range(wide - 1)]
    # 拉絲順著外緣走：橫過的距離用剖面的長度，立起來的地方紋路一樣細。
    grain = []
    for s, row in zip(path, rows):
        far = 0.0
        for i, one in enumerate(row):
            far += math.dist(one[:3], row[i - 1][:3]) if i else 0
            grain.append((s, far))
    shell(verts, faces, [polish(), kit.dark()], which, root, "鋼外緣", lambda v: Vector((v[0], v[1], 0.4)), grain)
    glow(root)


def shine():
    """燈管的乳白燈罩：中間亮、上下兩邊偏琥珀色，才像一條有體積的燈，不是一條色帶。"""
    if "shine" in m._made:
        return m._made["shine"]
    mat = m._made["shine"] = bpy.data.materials.new("燈帶")
    mat.use_nodes = True
    nodes, links, skin = kit._nodes(mat)
    where, ramp = nodes.new("ShaderNodeAttribute"), nodes.new("ShaderNodeValToRGB")
    where.attribute_name = "across"
    links.new(where.outputs["Fac"], ramp.inputs[0])
    dots = ramp.color_ramp.elements
    ramp.color_ramp.interpolation = "EASE"
    dots[0].position, dots[0].color = 0.0, (0.70, 0.22, 0.010, 1)
    dots[1].position, dots[1].color = 1.0, (1.0, 0.86, 0.50, 1)
    dots.new(0.5).color = (1.0, 0.47, 0.055, 1)
    links.new(ramp.outputs[0], skin.inputs["Emission Color"])
    # 鏡頭看到的不能太亮，不然整條糊成白的；照到旁邊金屬和地板的要夠亮，才像一盞燈。
    path, core, both = nodes.new("ShaderNodeLightPath"), nodes.new("ShaderNodeMapRange"), nodes.new("ShaderNodeMix")
    core.interpolation_type = "SMOOTHSTEP"
    for name, value in (("From Min", 0.38), ("From Max", 0.95), ("To Min", 0.95), ("To Max", 4.4)):
        core.inputs[name].default_value = value
    links.new(where.outputs["Fac"], core.inputs["Value"])
    links.new(path.outputs["Is Camera Ray"], both.inputs[0])
    both.inputs[2].default_value = 9.0
    links.new(core.outputs[0], both.inputs[3])
    links.new(both.outputs[0], skin.inputs["Emission Strength"])
    skin.inputs["Base Color"].default_value = m.rgb("#6b4a22")
    skin.inputs["Roughness"].default_value, skin.inputs["Coat Weight"].default_value = 0.35, 0.3
    return mat


def glow(root):
    """燈帶本體，加上每隔一段的鋼夾：燈管要有東西夾住，也給長長的一條光一點節奏。"""
    stop = FLAT - 0.03
    path = [-stop + 2 * stop * i / 860 for i in range(861)]
    verts, across = [], []
    for s in path:
        p, n = along(s)
        base = brow(p, n)[3]
        for i, (x, z) in enumerate(TUBE):
            q = p + n * x
            verts.append((q.x, q.y, base - z))
            across.append(math.sin(math.pi * i / (len(TUBE) - 1)))
    wide = len(TUBE)
    faces = m.grid(len(path), wide, False) + [tuple(range(wide)), tuple(range(len(verts) - wide, len(verts)))[::-1]]
    one = shell(verts, faces, [shine()], None, root, "燈帶", lambda v: Vector((v[0], v[1], 0.4)))
    one.data.attributes.new("across", "FLOAT", "POINT").data.foreach_set("value", across)
    gap = 9.5 * WAY
    # 最後兩個套在燈管的兩頭，蓋住切口。
    for middle in (*(k * gap for k in range(-12, 13)), 0.005 - stop, stop - 0.005):
        # 夾片中間一條凸起的筋，兩邊各退一階。
        verts, grain, rows = [], [], [(-0.009, -0.003), (-0.009, 0.0028), (-0.0078, 0.0040), (-0.0040, 0.0040), (-0.0030, 0.0068), (-0.0018, 0.0076), (0.0018, 0.0076), (0.0030, 0.0068), (0.0040, 0.0040), (0.0078, 0.0040), (0.009, 0.0028), (0.009, -0.003)]
        for d, high in rows:
            p, n = along(middle + d)
            base = brow(p, n)[3]
            for i, (x, z) in enumerate(TUBE):
                # 夾片順著燈管的弧度，往外墊高一點。
                t = math.radians(35 + 40 * (1 - i / (wide - 1)))
                q = p + n * (x + high * math.cos(math.pi / 2 - math.pi / 2 * (i / (wide - 1)) * 0.6))
                verts.append((q.x, q.y, base - z + high * math.sin(t) * 0.7))
                grain.append((z, d + high))
        shell(verts, m.grid(len(rows), wide, False), [polish()], None, root, "燈夾", lambda v: Vector((v[0], v[1], 0.4)), grain)


# ---------- 裙板 ----------


def weight(s):
    """往內收多少：外圈收滿，繞過圓頭以後慢慢不收，裡面那圈要貼著皮革牆。"""
    far = abs(s)
    return 1 - 0.9 * m.ease((far - 112 * WAY) / (FLAT - 112 * WAY))


_deck = {}


def deck(s):
    """裙板在這裡的上緣高度。"""
    key = round(s, 5)
    if key not in _deck:
        _deck[key] = brow(*along(s))[3] - DROP
    return _deck[key]


STEP = 0.6


def skirt(s, t, high=0.0):
    """裙板曲面：t 從上緣 0 到底座 1；中間退一階。"""

    def place(s, t):
        p, n = along(s)
        x = -0.03 - (0.2 * t + 0.1 * t * t) * weight(s) - 0.035 * weight(s) * m.ease((t - STEP + 0.012) / 0.024)
        q = p + n * x
        return Vector((q.x, q.y, deck(s) + (FOOT - deck(s)) * t))

    here = place(s, t)
    if not high:
        return here
    side = along(s)[1]
    q = place(s, t + 0.004) - place(s, t - 0.004) if abs(t - STEP) > 0.03 else place(s, STEP + 0.034) - place(s, STEP + 0.03)
    # 法線：朝外、垂直於往下的方向。
    fall = q.normalized()
    out = Vector((side.x, side.y, 0))
    out = (out - fall * out.dot(fall)).normalized()
    return here + out * high


def patch(s0, s1, t0, t1, d, r, ns, nt):
    """裙板上圓角長方形往內縮 d 的輪廓；高低不一樣的地方照實際高度換算，邊寬才會一致。"""

    def down(s, edge):
        tall = deck(s) - FOOT
        return t0 + edge / tall if edge >= 0 else t1 + edge / tall

    def bend(cs, sign, edge, first):
        out = []
        for i in range(2 * HALF + 1):
            a = math.pi / 2 * i / (2 * HALF)
            a = a if first else math.pi / 2 - a
            s = cs - sign * r * math.cos(a)
            e = d + r - r * math.sin(a)
            out.append((s, down(s, e if edge else -e)))
        return out

    one, two = bend(s0 + d + r, 1, True, True), bend(s1 - d - r, -1, True, False)
    three, four = bend(s1 - d - r, -1, False, True), bend(s0 + d + r, 1, False, False)

    def level(p, q, edge, n):
        out = []
        for i in range(1, n):
            s = p[0] + (q[0] - p[0]) * i / n
            out.append((s, down(s, edge)))
        return out

    def drop(p, q, n):
        return [(p[0] + (q[0] - p[0]) * i / n, p[1] + (q[1] - p[1]) * i / n) for i in range(1, n)]

    return one[HALF:] + level(one[-1], two[0], d, ns) + two + drop(two[-1], three[0], nt) + three + level(three[-1], four[0], -d, ns) + four + drop(four[-1], one[0], nt) + one[:HALF]


def outward(v):
    a = math.atan2(v[0], -v[1])
    return Vector((math.sin(a), -math.cos(a), 0)) * (1 if math.hypot(v[0], v[1]) > 1.2 else -1)


def cover(root, s0, s1, t0, t1, steps, r, mats, name):
    ns, nt = max(6, int((s1 - s0) / 0.026)), 8
    loops = [(patch(s0, s1, t0, t1, d, max(0.003, r - d), ns, nt), h, k) for d, h, k in steps]
    return stack(loops, ns + 2 * HALF, nt + 2 * HALF, lambda p, h: skirt(p[0], p[1], h), mats, root, name, outward, comb=lambda p, h: (p[0], p[1] * 0.6 - h))


def seat(root, s, t, high=0.0):
    """裙板上的座標系：+z 朝外、+y 朝上。"""
    here = skirt(s, t, high)
    z = (skirt(s, t, 0.05) - skirt(s, t)).normalized()
    y = (Vector((0, 0, 1)) - z * z.z).normalized()
    base = m.pivot(root, name="座")
    base.matrix_local = Matrix.Translation(here) @ Matrix((y.cross(z), y, z)).transposed().to_4x4()
    return base


def latch(root, s, t, high, turn=0.0):
    """四分之一圈快拆扣：杯座、圓頭、一字槽。"""
    base = seat(root, s, t, high)
    if "latch" in _once:
        kit.copies(_once["latch"], base, turn=(0, 0, turn))
        return
    one = kit.lathe([(0, 0), (0.027, 0), (0.027, 0.003), (0.0245, 0.0055), (0.021, 0.0055), (0.0195, 0.002), (0.017, 0.002), (0.0165, 0.007), (0.0135, 0.0095), (0, 0.0105)], kit.steel(), base, seg=40, name="快拆扣")
    m.slab((0.012, 0.0028, 0.002), kit.dark(), one, (0, 0, 0.0098), 0.0008, "一字槽")
    one.rotation_euler = (0, 0, turn)
    _once["latch"] = one


def rivet(root, s, t, high=0.0):
    base = seat(root, s, t, high)
    kit.screw(base, size=0.014, turn=s * 3)


# 裙板的板邊：從縫底往上、倒角。
LIP = [(0, -0.018, 0), (0, -0.005, 0), (0.002, -0.0015, 0), (0.006, 0, 0), (0.014, 0, 0)]


def vent(root, s0, s1, t0, t1):
    """百葉窗：框往裡斜，裡面全黑，一片一片斜的葉片，上緣壓在上一片後面。"""
    b = 0.045
    cover(root, s0, s1, t0, t1, LIP + [(b - 0.012, 0, 0), (b - 0.006, 0, 0), (b - 0.003, 0.004, 1), (b + 0.001, 0.005, 1), (b + 0.005, 0.004, 1), (b + 0.011, -0.012, 1), (b + 0.012, -0.05, 2), (b + 0.03, -0.055, 2)], 0.03, [hull_skin(), polish(), kit.dark()], "百葉窗")
    a, z = s0 + b + 0.008, s1 - b - 0.008
    tall = deck((a + z) / 2) - FOOT
    top, low = t0 + (b + 0.012) / tall, t1 - (b + 0.012) / tall
    # 前面比較矮、兩側比較高，葉片數量照高度算，間距看起來才一樣。
    count = max(3, round((low - top) * tall / 0.036))
    pitch = (low - top) / count
    n = max(6, int((z - a) / 0.045))
    # 葉片剖面：（往下幾格, 深淺）。
    blade = [(0.02, -0.034), (0.10, -0.030), (0.86, 0.0), (0.93, 0.0015), (0.97, -0.001), (0.95, -0.006), (0.86, -0.0085), (0.08, -0.040)]
    for k in range(count):
        verts = []
        for i in range(n + 1):
            s = a + (z - a) * i / n
            here = deck(s) - FOOT
            first, last = t0 + (b + 0.012) / here, t1 - (b + 0.012) / here
            step = (last - first) / count
            verts += [skirt(s, first + step * (k + u), h) for u, h in blade]
        wide = len(blade)
        faces = [(i * wide + j, i * wide + (j + 1) % wide, (i + 1) * wide + (j + 1) % wide, (i + 1) * wide + j) for i in range(n) for j in range(wide)]
        faces += [tuple(range(wide))[::-1], tuple(range(n * wide, n * wide + wide))]
        shell(verts, faces, [hull_skin()], None, root, "葉片", outward, [(a + (z - a) * i / n, h * 0.6) for i in range(n + 1) for h, _ in blade])


def hatch(root, s0, s1, t0, t1):
    """檢修蓋：鈦板上再嵌一塊可以拆的蓋子，四角是快拆扣。"""
    b = 0.05
    cover(root, s0, s1, t0, t1, LIP + [(b - 0.008, 0, 0), (b, 0, 0), (b + 0.002, -0.009, 1), (b + 0.009, -0.009, 1), (b + 0.011, 0.001, 2), (b + 0.015, 0.005, 2), (b + 0.024, 0.005, 2)], 0.03, [hull_skin(), kit.dark(), metal("#7d776f", 0.36, 0.08, 0.05)], "檢修蓋")
    for s in (s0 + b + 0.048, s1 - b - 0.048):
        tall = deck(s) - FOOT
        # 正前方的裙板矮，上下各一顆會疊在一起，改成中間一顆。
        for t in (t0 + (b + 0.048) / tall, t1 - (b + 0.048) / tall) if (t1 - t0) * tall > 0.32 else ((t0 + t1) / 2,):
            latch(root, s, t, 0.005, 0.5 + s)


def body(root):
    """裙板：上排百葉窗和檢修蓋交錯，下排長板，中間一條鋼條壓住接縫；最底下是底座。"""
    g = GAP / 2
    last = ROAD[-1][0]
    side = [one[0] for one in ROAD]
    path = [-s for s in side[-2:0:-1]] + side
    rows = 16
    verts = [tuple(skirt(s, t, -0.016)) for t in (j / rows for j in range(rows + 1)) for s in path]
    shell(verts, m.grid(rows + 1, len(path), True), [kit.dark()], None, root, "裙板底", outward)
    top = [0, 10, 22, 34, 46, 58.5, 71, 83.5, 96, 112]
    kinds = [None, hatch, vent, hatch, vent, hatch, vent, hatch, vent]
    for sign in (1, -1):
        for a0, a1, kind in zip(top, top[1:], kinds):
            if kind is None:
                continue
            s0, s1 = sorted((sign * a0 * WAY, sign * a1 * WAY))
            kind(root, s0 + g, s1 - g, 0.02, STEP - 0.03)
    vent(root, -10 * WAY + g, 10 * WAY - g, 0.02, STEP - 0.03)
    # 圓頭那一段沒有儀表要維修，做整塊的板子。
    low = [0, 22, 46, 71, 96, 112]
    nose = (112 * WAY, FLAT - 0.25, last - 118 * math.pi / 180 * kit.INNER)
    for sign in (1, -1):
        for a0, a1 in zip(nose, nose[1:]):
            s0, s1 = sorted((sign * a0, sign * a1))
            for t0, t1 in ((0.02, STEP - 0.03), (STEP + 0.03, 0.985)):
                cover(root, s0 + g, s1 - g, t0, t1, LIP + [(0.05, 0, 0)], 0.03, [hull_skin()], "圓頭板")
        for a0, a1 in zip(low, low[1:]):
            if a0 == 0 and sign < 0:
                continue
            s0, s1 = sorted((sign * a0 * WAY, sign * a1 * WAY))
            s0 = -a1 * WAY if a0 == 0 else s0
            cover(root, s0 + g, s1 - g, STEP + 0.03, 0.985, LIP + [(0.03, 0, 0), (0.036, -0.005, 1), (0.041, -0.005, 1), (0.046, 0, 0), (0.06, 0, 0)], 0.03, [hull_skin(), kit.dark()], "下裙板")
            for s in (s0 + 0.09, (s0 + s1) / 2, s1 - 0.09):
                tall = deck(s) - FOOT
                for t in (STEP + 0.03 + 0.085 / tall, 0.985 - 0.085 / tall) if 0.36 * tall > 0.3 else ((STEP + 1.015) / 2,):
                    rivet(root, s, t)
    sweep(root, path, [(STEP, -0.012), (STEP, 0.004), (STEP, 0.010), (STEP, 0.010), (STEP, 0.004), (STEP, -0.012)], [0.016, 0.014, 0.007, -0.007, -0.014, -0.016], polish(), "壓條")
    plinth(root, path)


def sweep(root, path, spots, rise, mat, name):
    """沿著裙板一圈的壓條：spots 是 (t, 往外)，rise 是再往上多少。"""
    verts = []
    for (t, high), up in zip(spots, rise):
        for s in path:
            q = skirt(s, STEP - 0.03, high + 0.004)
            low = skirt(s, STEP + 0.03, high + 0.004)
            mid = (q + low) / 2
            verts.append((mid.x, mid.y, mid.z + up))
    shell(verts, m.grid(len(spots), len(path), True), [mat], None, root, name, outward, [(s, up) for up in rise for s in path])


def plinth(root, path):
    """底座：一圈鋼環，下面往內縮的橡膠踢腳。"""
    profile = [(0.0, 0.012, 1), (0.012, 0.012, 0), (0.030, 0.006, 0), (0.036, -0.002, 0), (0.036, -0.028, 0), (0.031, -0.035, 0), (-0.03, -0.037, 1), (-0.045, -0.045, 1), (-0.045, -FOOT, 1)]
    verts, which = [], []
    for x, z, _ in profile:
        for s in path:
            q = skirt(s, 1.0)
            n = along(s)[1] * (0.4 + 0.6 * weight(s))
            verts.append((q.x + n.x * x, q.y + n.y * x, FOOT + z))
    for (_, _, k), (_, _, j) in zip(profile, profile[1:]):
        which += [1 if k and j or (j and not k) else 0] * len(path)
    shell(verts, m.grid(len(profile), len(path), True), [polish(), kit.rubber()], which, root, "底座", outward, [(s, x + z) for x, z, _ in profile for s in path])


# ---------- 皮革 ----------


def hide():
    """深咖啡色皮革：紋路很細、有一點油光。"""
    return m.paint("#3a2d2a", rough=0.46, coat=0.12, grain=0.16, scale=230)


def pads(root):
    """靠手：一節一節的皮革軟墊，節和節之間往下收，兩排車線。下面的坑壁也是一格一格鼓起來的皮革。"""
    span = 14.27
    count = round(2 * HOLD / span)
    each = 2 * HOLD / count
    fine = 18
    # 車線那一排往下壓一條淺溝，線才會陷進皮革裡。
    turns = [0, 1, 2, 3, SEW - 0.6, SEW - 0.3, SEW, SEW + 0.3, SEW + 0.6, *range(6, 28)]
    ring = len(turns)
    verts = []
    middle, tall, wide, thick = 0.8135, 0.901, 0.0575, 0.052

    def pinch(a):
        u = abs(((a + HOLD) / each) % 1 - 0.5) * 2
        return 1 - 0.17 * max(0.0, (u - 0.8) / 0.2) ** 2.2

    def skin(a, k, more=0.0):
        t, f = kit.TAU * k / 28, pinch(a)
        more -= 0.0032 * max(0.0, 1 - abs(k - SEW) / 0.55)
        c, s = math.cos(t), math.sin(t)
        # 上面比較平，手靠得住。
        x = (wide * f + more) * math.copysign(abs(c) ** 0.86, c)
        z = (thick * f + more) * math.copysign(abs(s) ** 0.8, s)
        return kit.spot(a, middle + x, tall + z)

    angles = []
    for i in range(count):
        angles += [-HOLD + each * (i + (1 - math.cos(math.pi * j / fine)) / 2) for j in range(fine)]
    angles.append(HOLD)
    for a in angles:
        verts += [tuple(skin(a, k)) for k in turns]
    shell(verts, m.grid(len(angles), ring, True), [hide()], None, root, "皮革靠手", lambda v: Vector((0, 0, v[2] - tall)) + Vector((v[0], v[1], 0)).normalized() * (math.hypot(v[0], v[1]) - middle))
    # 車線：每一節靠外側一排，節縫兩邊各一排。
    thread = m.paint("#8d6f45", rough=0.75)
    stitch = None
    for i in range(count):
        for j in range(4):
            a = -HOLD + each * (i + 0.17 + 0.22 * j)
            base = m.pivot(root, name="針腳")
            p, q = skin(a, SEW, 0.0004), skin(a + 0.1, SEW, 0.0004)
            up = (p - kit.spot(a, middle, tall)).normalized()
            x = (q - p).normalized()
            base.matrix_local = Matrix.Translation(p) @ Matrix((x, up.cross(x), up)).transposed().to_4x4()
            if stitch is None:
                stitch = m.blob((0.0088, 0.0022, 0.0020), thread, base, p=4.5, n=20, name="車線")
            else:
                kit.copy(stitch, base)
    # 兩端的鋼套環，靠手才不是憑空斷掉。
    for sign in (1, -1):
        verts = []
        rows = [(-0.2, -0.004), (-0.2, 0.004), (0.15, 0.0065), (1.6, 0.0065), (1.9, 0.004), (1.9, -0.0515)]
        for da, more in rows:
            for k in range(28):
                t = kit.TAU * k / 28
                c, s = math.cos(t), math.sin(t)
                verts.append(tuple(kit.spot(sign * (HOLD - 1.5 + da), middle + (wide + more) * math.copysign(abs(c) ** 0.86, c), tall + (thick + more) * math.copysign(abs(s) ** 0.8, s))))
        shell(verts, m.grid(len(rows), 28, True), [kit.steel("y")], None, root, "套環", lambda v: Vector((0, 0, v[2] - tall)) + Vector((v[0], v[1], 0)).normalized() * (math.hypot(v[0], v[1]) - middle))
    # 坑壁。
    cells, fine, rows = 20, 12, 26
    stop, low, high = 117.0, 0.13, 0.868
    each = 2 * stop / cells
    verts = []
    for j in range(rows + 1):
        v = (1 - math.cos(math.pi * j / rows)) / 2
        for i in range(cells * fine + 1):
            a = -stop + 2 * stop * i / (cells * fine)
            u = abs(((a + stop) / each) % 1 - 0.5) * 2
            puff = (1 - u**3.2) ** 0.55 * (1 - abs(2 * v - 1) ** 9) ** 0.5
            # 四邊往後折到底板裡，才不會看到一張薄皮的邊。
            back = 0.045 if j in (0, rows) or i in (0, cells * fine) else 0
            verts.append(tuple(kit.spot(a, 0.797 - 0.044 * puff + back, low + (high - low) * v)))
    shell(verts, m.grid(rows + 1, cells * fine + 1, False), [hide()], None, root, "坑壁軟墊", outward)


def build(root):
    _once.clear()
    _deck.clear()
    BAYS.clear()
    # 兩翼沒有凹槽，但螢幕座能放的範圍還是記在這裡。
    BAYS.extend(((103, 119, 0.985, 2.30), (-119, -103, 0.985, 2.30)))
    surface(root)
    rim(root)
    body(root)
    pads(root)
