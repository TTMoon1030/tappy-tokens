# 駕駛艙的燈光和鏡頭。
import kit
from kit import m
from mathutils import Vector

import render as r

# 正式鏡位：從正前方的圓頂外面看進來，稍微俯視。再高就只看到一桶儀表，看不出是飛碟的輪廓。
EYE, AIM, WIDE = Vector((0, -8.0, 2.95)), Vector((0, 0, 1.38)), 8.1


def camera():
    return r.camera(EYE, AIM, 36 * (EYE - AIM).length / WIDE)


def build():
    """窗外的冷光從後上方進來，儀表的暖光從下面往上，正面一盞柔光打在主角身上。"""
    import bpy

    world = bpy.context.scene.world or bpy.data.worlds.new("太空")
    bpy.context.scene.world = world
    world.use_nodes = True
    back = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
    back.inputs[0].default_value, back.inputs[1].default_value = (0.55, 0.62, 0.8, 1), 0.42
    lamps = [
        # 頭頂一大片柔光，金屬才有東西可以反射。
        m.light("頂棚柔光", (0, -1.0, 7.5), 9, 364, (1, 0.95, 0.9), (0, 0, 0.9)),
        m.light("主光", (-3.2, -7.5, 5.5), 4, 210, (1, 0.92, 0.86)),
        m.light("右暖光", (5.5, -5.0, 3.0), 3, 160, (1, 0.78, 0.58)),
        # 太強會把鈦金屬照成藍色的鍍鉻。
        m.light("窗外冷光左", (-6.0, 4.5, 4.2), 6, 215, (0.62, 0.78, 1)),
        m.light("窗外冷光右", (6.0, 4.5, 4.2), 6, 215, (0.62, 0.78, 1)),
    ]
    for lamp in lamps:
        lamp.visible_camera = False
    return lamps
