"""Neon Chess: the OpenGameArt "Low Poly Chess Set v2" (CC-BY 4.0, justinaray / gubbins) brought to the same size as the
classic set: squares of 0.0577 m, pieces as tall as the classic ones, base centred at the origin, ivory and ebony materials.

Run:  "C:/Program Files/Blender Foundation/Blender 5.0/blender.exe" -b --factory-startup --python scripts/nch_lowpoly_blender.py
Writes games/Neon Chess/models/chess-lowpoly.glb (nodes board, w_p ... b_k).
"""
import bpy, os, mathutils
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
SRC = os.path.join(ROOT, "games", "Assets for Games", "extracted", "lowpoly-chess-v2", "3D Low Poly Chess Set v2", "gltf")
OUT = os.path.join(ROOT, "games", "Neon Chess", "models", "chess-lowpoly.glb")
SQ = 0.0577
HEIGHT = {"p": 0.054, "n": 0.075, "b": 0.086, "r": 0.061, "q": 0.091, "k": 0.095}
FILES = {"p": "Pawn", "n": "Knight", "b": "Bishop", "r": "Rook", "q": "Queen", "k": "King"}

bpy.ops.wm.read_factory_settings(use_empty=True)

def load(name):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(SRC, name + ".glb"))
    objs = [o for o in bpy.data.objects if o not in before]
    meshes = [o for o in objs if o.type == "MESH"]
    bpy.ops.object.select_all(action="DESELECT")
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    if len(meshes) > 1:
        bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    for o in objs:
        if o.name in bpy.data.objects and o != ob:
            bpy.data.objects.remove(o, do_unlink=True)
    return ob

def bbox(ob, polys=None):
    vs = ob.data.vertices
    if polys is not None:
        idx = {i for p in polys for i in p.vertices}
        pts = [ob.matrix_world @ vs[i].co for i in idx]
    else:
        pts = [ob.matrix_world @ v.co for v in vs]
    return [min(p[a] for p in pts) for a in range(3)], [max(p[a] for p in pts) for a in range(3)]

def fit(ob, scale, lo, hi):
    cx, cy = (lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2
    ob.data.transform(mathutils.Matrix.Translation((-cx, -cy, -lo[2])))
    ob.data.transform(mathutils.Matrix.Scale(scale, 4))
    ob.location = (0, 0, 0)

def mat(name, rgb, rough):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*rgb, 1)
    bsdf.inputs["Roughness"].default_value = rough
    return m

# the board: its squares (not the wooden frame) become 8 x SQ wide
board = load("ChessBoard")
sq_polys = [p for p in board.data.polygons if "Squares" in board.data.materials[p.material_index].name]
lo, hi = bbox(board, sq_polys)
s = 8 * SQ / max(hi[0] - lo[0], hi[1] - lo[1])
top = hi[2]
fit(board, s, [lo[0], lo[1], 0], [hi[0], hi[1], 0])
board.data.transform(mathutils.Matrix.Translation((0, 0, -top * s)))  # squares at z = 0
board.name = "board"

ivory = mat("lp_white", (0.86, 0.82, 0.74), 0.38)
ebony = mat("lp_black", (0.035, 0.032, 0.035), 0.3)
for k, f in FILES.items():
    ob = load(f)
    lo, hi = bbox(ob)
    fit(ob, HEIGHT[k] / (hi[2] - lo[2]), lo, hi)
    ob.data.materials.clear(); ob.data.materials.append(ivory)
    ob.name = "w_" + k
    b = ob.copy(); b.data = ob.data.copy(); bpy.context.collection.objects.link(b)
    b.data.materials.clear(); b.data.materials.append(ebony)
    b.name = "b_" + k

bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", export_apply=True, export_yup=True)
print("wrote", OUT, os.path.getsize(OUT))
