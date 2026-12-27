# 看模組長怎樣。用法（一律透過 blend.sh，才不會同時開太多個 Blender）：
#   bash blend.sh peek.py <輸出.png> parts=hull,console,front,side view=main size=1200 samples=48 [pal=0] [clay=1]
# view：main 是正式鏡位；其他寫 角度,半徑,高度,距離,鏡頭抬高，例如 view=0,1.8,0.95,2.2,1.4 看正前方操控面的特寫。
import importlib
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import kit
from kit import m
from mathutils import Vector

import render as r

args = sys.argv[sys.argv.index("--") + 1 :]
out, options = os.path.abspath(args[0]), dict(one.split("=", 1) for one in args[1:])
view, size = options.get("view", "main"), int(options.get("size", 1200))
kit.fresh()
wide = view == "main"
r.setup(size, int(size / 2.4) if wide else int(size * 0.66), int(options.get("samples", 48)))
import light

light.build()
root = m.pivot(name="飛碟")
for name in [one for one in options.get("parts", "hull,console,front,side").split(",") if one]:
    if os.path.exists(os.path.join(os.path.dirname(os.path.abspath(__file__)), f"{name}.py")):
        one = importlib.import_module(name)
        one.build(root)
        if hasattr(one, "throttle"):
            # 推桿會動，跟著主角一起拍；這裡擺在中間位置。
            one.throttle(root)
if options.get("pal", "1") == "1":
    r.frantic(m.Pal(0.03), int(options.get("frame", 2)))
if options.get("clay") == "1":
    bpy.context.view_layer.material_override = m.paint("#b9b4ae", rough=0.6)
if wide:
    light.camera()
else:
    angle, far, high, away, up = (float(one) for one in view.split(","))
    aim = kit.spot(angle, far, high)
    r.camera(aim + Vector((0, -away, up)), aim, 50)
r.shoot(out)
print("SAVED", out, "tris", sum(len(o.data.loop_triangles) or len(o.data.polygons) * 2 for o in bpy.data.objects if o.type == "MESH"))
