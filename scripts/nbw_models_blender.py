"""Neon Bowling: the Sketchfab bowling pin and bowling ball (both CC-BY 4.0) brought to real sizes for the game.

- "Bowling Pin" by Piterus13: lighter (the game draws 50 pins), 0.381 m tall, base centred at the origin,
  materials pin_white and pin_stripe.
- "Bowling Ball" by MSerdar Tekin (teriologia): 0.216 m across, centred at the origin, the finger holes get their own
  material (ball_hole) and the ball gets spherical UVs for the shop's swirl textures.

Run:  "C:/Program Files/Blender Foundation/Blender 5.0/blender.exe" -b --factory-startup --python scripts/nbw_models_blender.py
Writes games/Assets for Games/extracted/nbw-models/pin.glb and ball.glb (packed by scripts/pack_models.py nbw).
"""
import bpy, bmesh, os, math, mathutils

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
EX = os.path.join(ROOT, "games", "Assets for Games", "extracted")
OUT = os.path.join(EX, "nbw-models")
os.makedirs(OUT, exist_ok=True)
PIN_H, BALL_D = 0.381, 0.216


def load(path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=path)
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    bpy.ops.object.select_all(action="DESELECT")
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    if len(meshes) > 1:
        bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    for o in list(bpy.data.objects):
        if o != ob:
            bpy.data.objects.remove(o, do_unlink=True)
    return ob


def bounds(ob):
    pts = [v.co for v in ob.data.vertices]
    return [min(p[a] for p in pts) for a in range(3)], [max(p[a] for p in pts) for a in range(3)]


def export(ob, name):
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True)
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, name), export_format="GLB", use_selection=True, export_yup=True)


def tris(ob):
    return sum(len(p.vertices) - 2 for p in ob.data.polygons)


# ---------- the pin ----------
pin = load(os.path.join(EX, "sf-bowling_pin", "scene.gltf"))
print("pin tris before", tris(pin))
dec = pin.modifiers.new("dec", "DECIMATE")
dec.ratio = 0.22
bpy.ops.object.modifier_apply(modifier="dec")
bpy.ops.object.shade_smooth()
lo, hi = bounds(pin)  # Blender is Z-up: the pin stands along Z
s = PIN_H / (hi[2] - lo[2])
pin.data.transform(mathutils.Matrix.Translation((-(lo[0] + hi[0]) / 2, -(lo[1] + hi[1]) / 2, -lo[2])))
pin.data.transform(mathutils.Matrix.Scale(s, 4))
for m in pin.data.materials:
    red = m.node_tree and any(n.type == "BSDF_PRINCIPLED" and n.inputs["Base Color"].default_value[1] < 0.2 for n in m.node_tree.nodes)
    m.name = "pin_stripe" if red else "pin_white"
pin.name = "pin"
print("pin tris after", tris(pin))
export(pin, "pin.glb")

# ---------- the ball ----------
ball = load(os.path.join(EX, "sf-bowling_ball", "scene.gltf"))
print("ball tris", tris(ball))
lo, hi = bounds(ball)
c = mathutils.Vector([(lo[a] + hi[a]) / 2 for a in range(3)])
s = BALL_D / max(hi[a] - lo[a] for a in range(3))
ball.data.transform(mathutils.Matrix.Translation(-c))
ball.data.transform(mathutils.Matrix.Scale(s, 4))
R = BALL_D / 2
shell = ball.data.materials[0]
shell.name = "ball_shell"
hole = bpy.data.materials.new("ball_hole")
hole.use_nodes = True
hole.node_tree.nodes.get("Principled BSDF").inputs["Base Color"].default_value = (0.01, 0.01, 0.012, 1)
ball.data.materials.append(hole)
bm = bmesh.new()
bm.from_mesh(ball.data)
uv = bm.loops.layers.uv.verify()
holes = 0
for f in bm.faces:
    if f.calc_center_median().length < R * 0.965:  # inside a finger hole
        f.material_index = 1
        holes += 1
    for l in f.loops:
        p = l.vert.co.normalized()
        l[uv].uv = (0.5 + math.atan2(p.y, p.x) / (2 * math.pi), 0.5 + math.asin(max(-1, min(1, p.z))) / math.pi)
bm.to_mesh(ball.data)
bm.free()
print("ball hole faces", holes)
ball.name = "ball"
export(ball, "ball.glb")
print("done")
