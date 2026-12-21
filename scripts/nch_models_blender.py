"""Neon Chess: the Poly Haven "Chess Set" (CC0, Riley Queen) as a small GLB for the web.

Run:  "C:/Program Files/Blender Foundation/Blender 5.0/blender.exe" -b "games/Assets for Games/extracted/polyhaven-chess/chess_set_4k.blend" --python scripts/nch_models_blender.py
Writes games/Neon Chess/models/chess-classic.glb with the board and one of each piece per colour
(nodes board, w_p, w_n, w_b, w_r, w_q, w_k, b_p, ...), each piece centred on its base, textures cut to 1K (board 2K).
"""
import bpy, os, mathutils
ROOT = os.path.abspath(os.path.join(os.path.dirname(bpy.data.filepath), "..", "..", "..", ".."))
OUT = os.path.join(ROOT, "games", "Neon Chess", "models", "chess-classic.glb")
os.makedirs(os.path.dirname(OUT), exist_ok=True)
KEEP = {"board": "board"}
for col in ("white", "black"):
    c = col[0]
    for kind, k in (("pawn", "p"), ("knight", "n"), ("bishop", "b"), ("rook", "r"), ("queen", "q"), ("king", "k")):
        name = f"piece_{kind}_{col}" + ("" if kind in ("queen", "king") else "_01")
        KEEP[name] = f"{c}_{k}"
for o in list(bpy.data.objects):
    if o.name not in KEEP:
        bpy.data.objects.remove(o, do_unlink=True)
for o in list(bpy.data.objects):
    o.name = KEEP[o.name]
    if o.name != "board":
        # origin to the centre of the base, then put the piece at the world origin
        bb = [o.matrix_world @ mathutils.Vector(v) for v in o.bound_box]
        cx = sum(v.x for v in bb) / 8; cy = sum(v.y for v in bb) / 8; z0 = min(v.z for v in bb)
        o.data.transform(mathutils.Matrix.Translation((-(cx - o.location.x), -(cy - o.location.y), -(z0 - o.location.z))))
        o.location = (0, 0, 0)
for img in bpy.data.images:
    if img.size[0] > 0:
        s = 2048 if "board" in img.name else 1024
        if img.size[0] > s:
            img.scale(s, s)
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=86,
                          export_apply=True, export_yup=True)
print("wrote", OUT, os.path.getsize(OUT))
