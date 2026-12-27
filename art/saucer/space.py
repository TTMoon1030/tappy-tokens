# 圓頂外面的星球：帶環的氣態巨行星、一顆小月亮，背景透明；星空本身在 hooks/space.ts。
# 用法：bash blend.sh space.py <輸出資料夾> [only=planet|moon] [scale=2]
#   scale 只是拿來看細節的放大倍率；正式輸出是 720x480 和 160x160。
#
# 雲帶不是雜訊貼圖：先排好一圈一圈方向相反的噴流和漩渦，再讓顏色順著流動被拉成絲，交界才會有真的捲雲。
# 環是真的圓環面，前後遮擋、行星落在環上的影子、環落在行星上的影子都由光線自己算。
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Euler, Vector

TAU = math.pi * 2
# 太陽在右上方、比行星靠近鏡頭一點；+x 是畫面右邊，+y 是遠離鏡頭，+z 是上面。
SUN = Vector((0.80, -0.46, 0.47)).normalized()
# 行星的自轉軸：往右倒（環的右邊翹起來），再朝鏡頭點頭，才看得到環的上面。
TILT = Euler((math.radians(17), math.radians(-15), 0), "XYZ")
RINGS = (1.28, 2.32)
# 影子裡的環剩多少光（線性）：換算後是很暗的藍灰，比旁邊的星空亮一點點。
SHADE = (0.050, 0.069, 0.140)
# 行星和月亮的夜面（線性）：接近全黑，但留一點點藍，才像沉在太空裡，不像剪下來的黑紙。
NIGHT = (0.018, 0.020, 0.027)


# ---------- 數值工具 ----------


def rgb(tone):
    """#rrggbb 換成線性的顏色。"""
    c = np.array([int(tone[i : i + 2], 16) / 255 for i in (1, 3, 5)])
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def ease(x, low, high):
    t = np.clip((x - low) / (high - low), 0, 1)
    return t * t * (3 - 2 * t)


def cloud(seed, low, high, fall, n=112):
    """會循環的立體雜訊，波長在 low～high 之間（整個方塊是 1）；fall 越大越平滑。平均 0、標準差 1。"""
    rng = np.random.default_rng(seed)
    k = np.fft.fftfreq(n, 1 / n)
    size = np.sqrt(k[:, None, None] ** 2 + k[None, :, None] ** 2 + k[None, None, : n // 2 + 1] ** 2)
    keep = np.where((size >= low) & (size <= high), np.maximum(size, 1) ** -fall, 0)
    field = np.fft.irfftn(np.fft.rfftn(rng.standard_normal((n, n, n))) * keep, s=(n, n, n))
    return (field / field.std()).astype(np.float32)


def sample(field, p):
    """在 p（最後一維是 xyz，方塊邊長 1，循環）取立體雜訊的值。"""
    n = field.shape[0]
    q = (p % 1.0) * n
    base = np.floor(q).astype(np.int32)
    f = (q - base).astype(np.float32)
    f = f * f * (3 - 2 * f)
    (i, j, k), (a, b, c) = (base[..., 0] % n, base[..., 1] % n, base[..., 2] % n), (f[..., 0], f[..., 1], f[..., 2])
    i2, j2, k2 = (i + 1) % n, (j + 1) % n, (k + 1) % n
    near = (field[i, j, k] * (1 - a) + field[i2, j, k] * a) * (1 - b) + (field[i, j2, k] * (1 - a) + field[i2, j2, k] * a) * b
    away = (field[i, j, k2] * (1 - a) + field[i2, j, k2] * a) * (1 - b) + (field[i, j2, k2] * (1 - a) + field[i2, j2, k2] * a) * b
    return near * (1 - c) + away * c


def globe(high):
    """經緯網上每一點的方向；排法跟環境貼圖節點一樣，貼上去就對得起來。"""
    lat = (np.arange(high, dtype=np.float32) + 0.5) / high * math.pi - math.pi / 2
    lon = (0.5 - (np.arange(high * 2, dtype=np.float32) + 0.5) / (high * 2)) * TAU
    lat, lon = np.meshgrid(lat, lon, indexing="ij")
    return np.stack((np.cos(lat) * np.cos(lon), np.cos(lat) * np.sin(lon), np.sin(lat)), -1)


def toward(lon, lat):
    a, b = math.radians(lon), math.radians(lat)
    return np.array((math.cos(b) * math.cos(a), math.cos(b) * math.sin(a), math.sin(b)), dtype=np.float32)


# ---------- 雲帶 ----------

# 各緯度的底色，由南到北：奶油色的亮帶和鐵鏽色的暗帶交錯，兩極轉成帶綠的灰。
BANDS = [
    (-90, "#4f5c60"), (-72, "#6a7675"), (-62, "#98988c"), (-55, "#7b827b"), (-49, "#c3b299"), (-43, "#9a7a5e"),
    (-37, "#dcc7a6"), (-31, "#e9dcc2"), (-26, "#b98a63"), (-20, "#8f4f30"), (-14, "#a9633c"), (-9, "#dcb98d"),
    (-3, "#f0e4cb"), (3, "#ece0c8"), (7, "#cfa679"), (11, "#94502e"), (17, "#7d4229"), (21, "#b98255"),
    (26, "#e6d4b3"), (32, "#d5bd98"), (36, "#949a92"), (41, "#c9b698"), (47, "#a08468"), (53, "#8a928c"),
    (62, "#717f7f"), (74, "#596b71"), (90, "#465a63"),
]
# 橢圓的大風暴：經度、緯度、大小、強度、顏色；-90 度是正對鏡頭。
SPOTS = [
    (-72, -20.5, 0.120, 1.0, "#c0552d"), (-118, -34, 0.050, 0.7, "#f6efdd"), (-101, -35, 0.040, 0.6, "#f6efdd"),
    (-60, -40, 0.045, 0.6, "#f3ead6"), (-128, 17, 0.045, 0.6, "#5d2c1b"), (-46, 39, 0.050, 0.6, "#efe4cc"),
    (-97, 44, 0.040, 0.5, "#e8dcc3"), (30, 20, 0.06, 0.7, "#f3ead6"), (150, -22, 0.08, 0.8, "#a94a2a"),
]


def clouds(high=900, steps=44, seen=None):
    """回傳雲的顏色和高低：從每一點沿著風倒著走回去，看它原本在哪個緯度，就是哪個顏色。
    seen 是鏡頭的方向；背面拍不到，省下來不算。"""
    p = globe(high)
    lat = np.arcsin(np.clip(p[..., 2], -1, 1))
    # 渦流的流函數。交界的風切最強，渦流也集中在那裡；帶子中央比較平順。
    flatten = p * (0.42, 0.42, 0.95)
    middle = sample(cloud(3, 5, 12, 1.3), flatten + 0.21) * 0.68 + sample(cloud(4, 10, 30, 1.7), flatten * 1.2 + 0.57) * 0.32
    jets = np.sin(lat * 23 + 0.6 * np.sin(lat * 5 + 1.0)) * (0.55 + 0.45 * np.cos(lat * 1.4))
    shear = 0.22 + 0.78 * np.exp(-((jets / 0.45) ** 2))
    psi = middle * shear * 0.0052 * (0.8 + 0.5 * np.abs(np.sin(lat)))
    for lon, at, size, force, _ in SPOTS:
        gap = np.linalg.norm((p - toward(lon, at)) * (1, 1, 1.45), axis=-1) / size
        # 風暴裡面自己轉，蓋掉原本的小渦流。
        psi = psi * (1 - 0.85 * np.exp(-(gap**2))) + math.copysign(1, at) * force * size * 0.16 * np.exp(-(gap**2) * 0.8)
    # 風＝流函數的旋度，貼著球面走；再加上每一帶的噴流。
    dlat = np.gradient(psi, math.pi / high, axis=0)
    dlon = -(np.roll(psi, -1, 1) - np.roll(psi, 1, 1)) / (2 * math.pi / high)
    flat = np.maximum(np.cos(lat), 0.06)
    east = np.stack((-p[..., 1], p[..., 0], np.zeros_like(lat)), -1) / np.maximum(np.hypot(p[..., 0], p[..., 1]), 1e-4)[..., None]
    north = np.cross(p, east)
    wind = east * (-dlat + jets * 0.15)[..., None] + north * (dlon / flat)[..., None]
    wind = wind.astype(np.float32).reshape(-1, 3)
    here = np.ones(p.shape[0] * p.shape[1], bool) if seen is None else p.reshape(-1, 3) @ np.array(seen, dtype=np.float32) > -0.06
    q = p.reshape(-1, 3)[here]
    for _ in range(steps):
        row = np.clip((np.arcsin(np.clip(q[:, 2], -1, 1)) / math.pi + 0.5) * high - 0.5, 0, high - 1.001)
        col = ((0.5 - np.arctan2(q[:, 1], q[:, 0]) / TAU) * high * 2 - 0.5) % (high * 2)
        r0, c0 = row.astype(np.int32), col.astype(np.int32) % (high * 2)
        a, b, c1 = (row - r0)[:, None], (col - c0)[:, None], (c0 + 1) % (high * 2)
        r0, r1 = r0 * high * 2, (r0 + 1) * high * 2
        q -= ((wind[r0 + c0] * (1 - b) + wind[r0 + c1] * b) * (1 - a) + (wind[r1 + c0] * (1 - b) + wind[r1 + c1] * b) * a) * np.float32(2.3 / steps)
        q /= np.linalg.norm(q, axis=1, keepdims=True)
    back = p.reshape(-1, 3).copy()
    back[here] = q
    q = back.reshape(p.shape)
    # 原本就有的細紋：東西向拉得很長。
    long = q * (0.5, 0.5, 5.5)
    streak = sample(cloud(7, 2, 20, 0.9), long * 0.5 + 0.1)
    fine = sample(cloud(8, 8, 50, 0.7), long * 0.9 + 0.4)
    puff = sample(cloud(9, 6, 50, 1.2), q * 0.9 + 0.3)
    from_ = np.degrees(np.arcsin(np.clip(q[..., 2], -1, 1))) + streak * 1.5 + puff * 0.7
    stops = [one for one, _ in BANDS]
    tint = np.stack([np.interp(from_, stops, [rgb(tone)[i] for _, tone in BANDS]) for i in range(3)], -1)
    light = 1 + 0.10 * streak + 0.075 * fine + 0.05 * puff
    for lon, at, size, force, tone in SPOTS:
        gap = np.linalg.norm((q - toward(lon, at)) * (1, 1, 1.45), axis=-1) / size
        inside = np.exp(-(gap**4) * 0.9)[..., None] * min(1, force * 1.2)
        collar = np.exp(-(((gap - 1.35) / 0.28) ** 2))[..., None] * 0.55 * force
        tint = tint * (1 - collar) + rgb("#efe3ca") * collar
        tint = tint * (1 - inside) + rgb(tone) * inside
    tint = tint * np.clip(light, 0.5, 1.5)[..., None]
    # 捲得太細的地方會變成雜點，輕輕抹一下。
    for axis in (0, 1):
        tint = tint * 0.5 + (np.roll(tint, 1, axis) + np.roll(tint, -1, axis)) * 0.25
    height = tint @ np.array((0.3, 0.5, 0.2)) + 0.03 * fine
    return np.clip(tint, 0, 1), height


def ring_profile(n=4096):
    """環由內到外的顏色和密度：一圈一圈的細環、幾道空隙，外面收得比裡面乾淨。"""
    x = np.linspace(0, 1, n)
    rng = np.random.default_rng(21)

    def bumps(points, soft=1):
        rough = np.interp(x, np.linspace(0, 1, points), rng.random(points))
        return np.convolve(np.pad(rough, 40, "edge"), np.ones(soft) / soft, "same")[40:-40]

    # 內側半透明的紗環、最亮的主環、大空隙、比較灰的外環。
    body = np.interp(x, [0, 0.02, 0.20, 0.23, 0.30, 0.50, 0.645, 0.65, 0.69, 0.695, 0.80, 0.93, 0.935, 1], [0, 0.10, 0.30, 0.62, 0.86, 0.97, 0.93, 0.05, 0.05, 0.80, 0.72, 0.62, 0, 0])
    thick = body * (0.52 + 0.30 * bumps(46, 9) + 0.22 * bumps(170, 5) + 0.16 * bumps(620))
    for at, wide, deep in ((0.115, 0.007, 0.9), (0.232, 0.006, 0.85), (0.352, 0.004, 0.7), (0.43, 0.007, 0.75), (0.545, 0.004, 0.65), (0.60, 0.006, 0.8), (0.765, 0.004, 0.7), (0.845, 0.009, 0.97), (0.905, 0.004, 0.8)):
        thick = thick * (1 - deep * np.exp(-(((x - at) / wide) ** 4)))
    # 大空隙裡一條、最外面離得遠遠的一條細環。
    thick += 0.32 * np.exp(-(((x - 0.671) / 0.004) ** 2)) + 0.42 * np.exp(-(((x - 0.972) / 0.0045) ** 2))
    warm = np.clip(0.55 + 0.6 * (bumps(34, 5) - 0.5) + 0.35 * (bumps(150) - 0.5), 0, 1)[:, None]
    warm = warm * np.interp(x, [0, 0.25, 0.64, 0.7, 1], [0.35, 1, 1, 0.45, 0.35])[:, None]
    tone = rgb("#c4bcb0") * (1 - warm) + rgb("#ffe0ae") * warm
    tone = tone * (0.78 + 0.34 * bumps(240))[:, None]
    return np.concatenate((np.clip(tone, 0, 1), np.clip(thick, 0, 0.985)[:, None]), 1)


# ---------- 材質節點 ----------


class Wire:
    """讓節點可以直接用加減乘除來接。"""

    def __init__(self, tree, socket):
        self.tree, self.socket = tree, socket

    def do(self, how, *others, clamp=False):
        one = self.tree.nodes.new("ShaderNodeMath")
        one.operation, one.use_clamp = how, clamp
        for i, value in enumerate((self, *others)):
            if isinstance(value, Wire):
                self.tree.links.new(value.socket, one.inputs[i])
            else:
                one.inputs[i].default_value = value
        return Wire(self.tree, one.outputs[0])

    def __add__(self, other):
        return self.do("ADD", other)

    def __sub__(self, other):
        return self.do("SUBTRACT", other)

    def __mul__(self, other):
        return self.do("MULTIPLY", other)

    def __truediv__(self, other):
        return self.do("DIVIDE", other)

    def __pow__(self, other):
        return self.do("POWER", other)

    def ease(self, low, high):
        t = ((self - low) / (high - low)).do("ADD", 0.0, clamp=True)
        return t * t * (t * -2.0 + 3.0)


def shader(name):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.node_tree.nodes.clear()
    tree = mat.node_tree

    def node(kind, inputs=None, **props):
        one = tree.nodes.new(f"ShaderNode{kind}")
        for key, value in props.items():
            setattr(one, key, value)
        for key, value in (inputs or {}).items():
            if isinstance(value, Wire):
                tree.links.new(value.socket, one.inputs[key])
            elif isinstance(value, bpy.types.NodeSocket):
                tree.links.new(value, one.inputs[key])
            else:
                one.inputs[key].default_value = value
        return one

    def dot(a, b):
        one = node("VectorMath", operation="DOT_PRODUCT")
        for i, value in enumerate((a, b)):
            if isinstance(value, bpy.types.NodeSocket):
                tree.links.new(value, one.inputs[i])
            else:
                one.inputs[i].default_value = value
        return Wire(tree, one.outputs["Value"])

    return mat, node, dot


def picture(name, data):
    high, wide = data.shape[:2]
    image = bpy.data.images.new(name, wide, high, alpha=True, float_buffer=True)
    image.colorspace_settings.name = "Non-Color"
    image.alpha_mode = "CHANNEL_PACKED"
    if data.shape[2] == 3:
        data = np.concatenate((data, np.ones((high, wide, 1))), 2)
    image.pixels.foreach_set(data.astype(np.float32).ravel())
    image.update()
    return image


def thing(name, verts, faces, mat, tilt=None):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.shade_smooth()
    mesh.materials.append(mat)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    if tilt:
        obj.rotation_euler = tilt
    return obj


def ball(name, mat, size, high=128, tilt=None, shape=None):
    """經緯球；shape(方向) 回傳每一點離中心多遠，用來壓出坑洞。"""
    wide = high * 2
    lat = np.linspace(-math.pi / 2, math.pi / 2, high + 1)
    lat[0], lat[-1] = -math.pi / 2 + 1e-4, math.pi / 2 - 1e-4
    lon = np.arange(wide) / wide * TAU
    lat, lon = np.meshgrid(lat, lon, indexing="ij")
    spots = np.stack((np.cos(lat) * np.cos(lon), np.cos(lat) * np.sin(lon), np.sin(lat)), -1).reshape(-1, 3)
    far = size if shape is None else (shape(spots) * size)[:, None]
    a = (np.arange(high)[:, None] * wide + np.arange(wide)[None]).ravel()
    b = (np.arange(high)[:, None] * wide + (np.arange(wide)[None] + 1) % wide).ravel()
    return thing(name, (spots * far).tolist(), np.stack((a, b, b + wide, a + wide), 1).tolist(), mat, tilt)


# ---------- 行星 ----------


def planet_skin():
    tint, height = clouds(seen=TILT.to_matrix().transposed() @ Vector((0, -1, 0)))
    mat, node, dot = shader("雲帶")
    where, shape = node("TexCoord"), node("NewGeometry")
    paint = node("TexEnvironment", {"Vector": where.outputs["Object"]}, image=picture("雲帶", np.concatenate((tint, height[..., None]), 2)), interpolation="Cubic")
    bump = node("Bump", {"Height": paint.outputs["Alpha"] if "Alpha" in paint.outputs else paint.outputs["Color"], "Strength": 0.22, "Distance": 0.012})
    facing = dot(shape.outputs["Incoming"], shape.outputs["Normal"]).do("MAXIMUM", 0.0)
    # 大氣越靠邊越厚，邊緣自然暗一點、顏色也霧一點。
    limb = facing ** 0.42 * 0.66 + 0.34
    # 厚厚的大氣會把光散開，日夜交界是慢慢暗下去的，不像石頭那樣一刀切；所以明暗自己算，影子才交給光線。
    limb = limb * dot(bump.outputs[0], tuple(SUN)).ease(0.0, 0.92) ** 0.9
    haze = (facing * -1.0 + 1.0) ** 3.0 * 0.55
    veil = node("Mix", {"Factor": haze, "A": paint.outputs["Color"], "B": (*rgb("#c9cfcc"), 1)}, data_type="RGBA")
    dim = node("Mix", {"Factor": 1.0, "A": next(o for o in veil.outputs if o.type == "RGBA"), "B": (1, 1, 1, 1)}, data_type="RGBA", blend_type="MULTIPLY")
    gray = node("CombineColor", {"Red": limb, "Green": limb, "Blue": limb})
    mat.node_tree.links.new(gray.outputs[0], [i for i in dim.inputs if i.type == "RGBA"][1])
    skin = node("BsdfDiffuse", {"Color": next(o for o in dim.outputs if o.type == "RGBA"), "Normal": node("CombineXYZ", {i: SUN[i] for i in range(3)}).outputs[0]})
    night = node("Emission", {"Color": (*NIGHT, 1)})
    both = node("AddShader", {0: skin.outputs[0], 1: night.outputs[0]})
    node("OutputMaterial", {"Surface": both.outputs[0]})
    return mat


def air_skin(size):
    """行星邊緣那一圈薄薄的亮光：只有照得到太陽的那一側，越往外越淡。"""
    mat, node, dot = shader("大氣")
    shape = node("NewGeometry")
    cos = dot(shape.outputs["Incoming"], shape.outputs["Normal"]).do("ABSOLUTE")
    # 視線離行星中心多遠；1 就是剛好擦過行星的邊。
    pass_ = (cos * cos * -1.0 + 1.0).do("SQRT") * size
    outer = ((pass_ - 1.0) / -0.011).do("EXPONENT").do("MINIMUM", 1.0) * pass_.ease(size, size - 0.02)
    inner = pass_.do("MINIMUM", 1.0) ** 26.0
    lit = dot(shape.outputs["Normal"], tuple(SUN)).ease(-0.22, 0.75)
    front = Wire(mat.node_tree, shape.outputs["Backfacing"]) * -1.0 + 1.0
    tone = node("ValToRGB", {"Fac": lit})
    tone.color_ramp.elements[0].color, tone.color_ramp.elements[1].color = (*rgb("#3d6fae"), 1), (*rgb("#cfe9f7"), 1)
    glow = node("Emission", {"Color": tone.outputs[0], "Strength": 1.0})
    mix = node("MixShader", {0: outer * inner * lit * front * 0.75, 1: node("BsdfTransparent").outputs[0], 2: glow.outputs[0]})
    node("OutputMaterial", {"Surface": mix.outputs[0]})
    return mat


def ring_skin():
    mat, node, dot = shader("環")
    where = node("TexCoord")
    split = node("SeparateXYZ", {0: where.outputs["Object"]})
    x, y = (Wire(mat.node_tree, split.outputs[i]) for i in (0, 1))
    far = ((x * x + y * y).do("SQRT") - RINGS[0]) / (RINGS[1] - RINGS[0])
    at = node("CombineXYZ", {0: far, 1: 0.5})
    dust = node("TexImage", {"Vector": at.outputs[0]}, image=picture("環", ring_profile()[None]), extension="EXTEND")
    # 環是無數碎冰，不是一片板子：從哪個方向照都差不多亮，所以法線直接朝向太陽。
    up = node("CombineXYZ", {i: SUN[i] for i in range(3)})
    skin = node("BsdfDiffuse", {"Color": dust.outputs["Color"], "Normal": up.outputs[0]})
    # 行星的影子落在環上那一段，旁邊照亮的碎冰還是會散一點光過來；全黑的話比星空還暗，看起來像缺了一塊。
    shade = node("Mix", {"Factor": 1.0, "A": dust.outputs["Color"], "B": (*SHADE, 1)}, data_type="RGBA", blend_type="MULTIPLY")
    dim = node("Emission", {"Color": next(o for o in shade.outputs if o.type == "RGBA")})
    both = node("AddShader", {0: skin.outputs[0], 1: dim.outputs[0]})
    mix = node("MixShader", {0: dust.outputs["Alpha"], 1: node("BsdfTransparent").outputs[0], 2: both.outputs[0]})
    node("OutputMaterial", {"Surface": mix.outputs[0]})
    return mat


def planet():
    ball("行星", planet_skin(), 1.0, 160, TILT)
    shell = ball("大氣", air_skin(1.05), 1.05, 160)
    shell.visible_shadow = shell.visible_diffuse = False
    n = 720
    verts = [(r * math.cos(TAU * k / n), r * math.sin(TAU * k / n), 0) for r in RINGS for k in range(n)]
    # 環反射到行星上的光很弱，又會拍出雜點，不算。
    ring = thing("環", verts, [(k, (k + 1) % n, n + (k + 1) % n, n + k) for k in range(n)], ring_skin(), TILT)
    ring.visible_diffuse = False
    sunlight(4.7)
    lens(4.82)


# ---------- 月亮 ----------


def moon_shape():
    """坑洞由大到小撒下去：坑底比較平、邊緣隆起、噴出來的土往外變薄，大坑中間有小山。"""
    rng = np.random.default_rng(12)
    sizes = 0.026 * (1 - rng.random(620) * 0.992) ** (-1 / 1.75)
    sizes = np.sort(np.clip(sizes, 0, 0.42))[::-1]
    at = rng.standard_normal((620, 3))
    at /= np.linalg.norm(at, axis=1, keepdims=True)
    lumps, grain = cloud(31, 2, 12, 1.8), cloud(32, 8, 50, 1.4)

    def shape(spots):
        high = sample(lumps, spots * 0.4 + 0.5) * 0.004 + sample(grain, spots * 0.7 + 0.2) * 0.0014
        for middle, size in zip(at, sizes):
            near = np.nonzero(spots @ middle > math.cos(min(3.0, size * 2.6)))[0]
            gap = np.arccos(np.clip(spots[near] @ middle, -1, 1)) / size
            wobble = 1 + 0.07 * sample(lumps, spots[near] * 1.1 + middle)
            gap = gap * wobble
            deep = size * (0.13 if size < 0.12 else 0.07)
            bowl = np.where(gap < 1, -deep * (1 - ease(gap, 0.45, 1.0)), 0)
            rim = 0.42 * deep * np.where(gap < 1, ease(gap, 0.62, 1.0), np.exp(-(gap - 1) * 3.6))
            peak = 0.5 * deep * np.exp(-((gap / 0.17) ** 2)) if size > 0.10 else 0
            # 新的坑蓋掉底下舊的地形。
            high[near] = high[near] * (1 - 0.85 * np.exp(-((gap / 0.9) ** 4))) + bowl + rim + peak
        return 1 + high

    return shape


def moon_skin():
    p = globe(400)
    seas = ease(sample(cloud(41, 1, 9, 1.9), p * 0.42 + 0.35), 0.1, 1.1)
    mottle = sample(cloud(42, 6, 50, 1.1), p * 0.8 + 0.6)
    rays = np.zeros(p.shape[:2])
    rng = np.random.default_rng(5)
    for lon, at, size in ((-50, -34, 0.75), (-78, 34, 0.35)):
        middle = toward(lon, at)
        gap = np.arccos(np.clip(p @ middle, -1, 1)) / size
        side = np.cross(middle, (0, 0, 1.0))
        side /= np.linalg.norm(side)
        turn = np.arctan2(p @ np.cross(middle, side), p @ side)
        spokes = sum(np.exp(-((((turn - a + math.pi) % TAU - math.pi) / w) ** 2)) for a, w in zip(rng.random(9) * TAU, 0.04 + rng.random(9) * 0.09))
        rays += np.exp(-gap * 2.2) * np.clip(spokes, 0, 1) * (gap < 1.6) + np.exp(-((gap / 0.16) ** 2))
    tone = rgb("#b9b3ab") * (1 - seas[..., None] * 0.6) * (1 + 0.09 * mottle[..., None])
    tone = tone + (rgb("#efeae2") - tone) * np.clip(rays, 0, 1)[..., None] * 0.45
    mat, node, _ = shader("月面")
    where = node("TexCoord")
    paint = node("TexEnvironment", {"Vector": where.outputs["Object"]}, image=picture("月面", np.clip(tone, 0, 1)))
    skin = node("BsdfDiffuse", {"Color": paint.outputs["Color"], "Roughness": 1.0})
    both = node("AddShader", {0: skin.outputs[0], 1: node("Emission", {"Color": (*NIGHT, 1)}).outputs[0]})
    node("OutputMaterial", {"Surface": both.outputs[0]})
    return mat


def moon():
    ball("月亮", moon_skin(), 1.0, 420, Euler((0.2, 0.25, 0)), moon_shape())
    sunlight(5.2, 0.6)
    lens(2.12)


# ---------- 拍照 ----------


def sunlight(power, wide=2.0):
    lamp = bpy.data.lights.new("太陽", "SUN")
    lamp.energy, lamp.angle, lamp.color = power, math.radians(wide), (1, 0.955, 0.89)
    obj = bpy.data.objects.new("太陽", lamp)
    bpy.context.scene.collection.objects.link(obj)
    obj.rotation_euler = SUN.to_track_quat("Z", "Y").to_euler()


def lens(wide):
    """長鏡頭，畫面寬度剛好是 wide 個單位。"""
    data = bpy.data.cameras.new("鏡頭")
    data.type, data.ortho_scale = "ORTHO", wide
    obj = bpy.data.objects.new("鏡頭", data)
    bpy.context.scene.collection.objects.link(obj)
    obj.location, obj.rotation_euler = (0, -12, 0), (math.pi / 2, 0, 0)
    bpy.context.scene.camera = obj


def studio(wide, high, samples):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    for kind in ("OPTIX", "CUDA", "METAL"):
        try:
            prefs.compute_device_type = kind
            prefs.get_devices()
            s.cycles.device = "GPU"
            break
        except TypeError:
            continue
    for device in prefs.devices:
        device.use = device.type != "CPU"
    # 光很單純，直接多拍幾次就乾淨；降噪會把細環糊掉。
    s.cycles.samples, s.cycles.use_adaptive_sampling, s.cycles.use_denoising = samples, False, False
    s.cycles.max_bounces, s.cycles.transparent_max_bounces = 2, 16
    s.render.film_transparent = True
    s.render.resolution_x, s.render.resolution_y, s.render.resolution_percentage = wide, high, 100
    s.render.image_settings.file_format, s.render.image_settings.color_mode = "PNG", "RGBA"
    s.view_settings.view_transform, s.view_settings.look = "Khronos PBR Neutral", "None"
    # 暗面不是全黑：留一點點星光的藍。
    s.world = bpy.data.worlds.new("太空")
    s.world.use_nodes = True
    back = next(n for n in s.world.node_tree.nodes if n.type == "BACKGROUND")
    back.inputs[0].default_value, back.inputs[1].default_value = (0.35, 0.5, 0.9, 1), 0.028


def main():
    args = sys.argv[sys.argv.index("--") + 1 :]
    folder, options = os.path.abspath(args[0]), dict(one.split("=", 1) for one in args[1:])
    zoom = float(options.get("scale", 1))
    for name, build, wide, high in (("planet", planet, 720, 480), ("moon", moon, 160, 160)):
        if options.get("only", name) != name:
            continue
        studio(int(wide * zoom), int(high * zoom), int(options.get("samples", 384)))
        build()
        path = os.path.join(folder, f"{name}{'' if zoom == 1 else f'@{zoom:g}'}.png")
        bpy.context.scene.render.filepath = path
        bpy.ops.render.render(write_still=True)
        print("SAVED", path, "tris", sum(len(o.data.polygons) * 2 for o in bpy.data.objects if o.type == "MESH"))


if __name__ == "__main__":
    main()
