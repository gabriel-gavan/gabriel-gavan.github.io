"""Neon Chess: the Poly Haven "Round Wooden Table 01" (CC0) as one GLB (1K textures).
"C:/Program Files/Blender Foundation/Blender 5.0/blender.exe" -b --factory-startup --python scripts/nch_table_blender.py"""
import bpy, os
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
SRC = os.path.join(ROOT, "games", "Assets for Games", "extracted", "polyhaven-chess-rooms", "table", "table.gltf")
OUT = os.path.join(ROOT, "games", "Neon Chess", "models", "table.glb")
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
for o in bpy.data.objects:
    if o.type == "MESH":
        bb = [o.matrix_world @ __import__("mathutils").Vector(c) for c in o.bound_box]
        print("MESH", o.name, [round(min(v[i] for v in bb), 3) for i in range(3)], [round(max(v[i] for v in bb), 3) for i in range(3)])
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=85)
print("wrote", OUT, os.path.getsize(OUT))
