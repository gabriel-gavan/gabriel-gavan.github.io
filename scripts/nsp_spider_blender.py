"""Neon Spider Solitaire: the spider model for the table.

Source: "Low Poly Spider" by cptx032, OpenGameArt (CC BY 3.0): https://opengameart.org/content/low-poly-spider
(spider.obj, downloaded to games/Assets for Games/extracted/oga-spider/). The OBJ has no texture of its own: the body gets
a dark glossy material here. The ground plane in the file is dropped, the spider is centred on the origin with its feet at y = 0,
facing +z, and scaled to 1 unit across its legs.

Usage: "C:/Program Files/Blender Foundation/Blender 5.0/blender.exe" -b --python scripts/nsp_spider_blender.py
Writes games/Assets for Games/extracted/oga-spider/spider.glb (scripts/pack_models.py nsp bundles it)
"""
import os

import bpy
from mathutils import Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "games", "Assets for Games", "extracted", "oga-spider", "lowpoly_spider.obj")
OUT = os.path.join(ROOT, "games", "Assets for Games", "extracted", "oga-spider", "spider.glb")

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.wm.obj_import(filepath=SRC, forward_axis="NEGATIVE_Z", up_axis="Y")
objs = [o for o in bpy.context.scene.objects if o.type == "MESH"]
for o in objs:
    if o.name.startswith("Plane"):
        bpy.data.objects.remove(o, do_unlink=True)
objs = [o for o in bpy.context.scene.objects if o.type == "MESH"]
spider = objs[0]
spider.name = "spider"

mat = bpy.data.materials.new("spider")
mat.use_nodes = True
bsdf = mat.node_tree.nodes.get("Principled BSDF")
bsdf.inputs["Base Color"].default_value = (0.11, 0.07, 0.05, 1)
bsdf.inputs["Roughness"].default_value = 0.38
bsdf.inputs["Metallic"].default_value = 0.0
spider.data.materials.clear()
spider.data.materials.append(mat)

# bake the transform, then centre and scale
bpy.context.view_layer.objects.active = spider
spider.select_set(True)
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
pts = [spider.matrix_world @ v.co for v in spider.data.vertices]
lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
size = max(hi.x - lo.x, hi.y - lo.y)
s = 1.0 / size
for v in spider.data.vertices:
    v.co = Vector(((v.co.x - (lo.x + hi.x) / 2) * s, (v.co.y - (lo.y + hi.y) / 2) * s, (v.co.z - lo.z) * s))
print("spider size (x, y, z):", (hi - lo) * s, "verts", len(spider.data.vertices))
bpy.ops.object.shade_flat()

os.makedirs(os.path.dirname(OUT), exist_ok=True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", use_selection=True, export_apply=True, export_yup=True)
print("wrote", OUT)
