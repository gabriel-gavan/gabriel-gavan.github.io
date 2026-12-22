"""Neon Bowling: the "Bowling Club" by tiunov.se (Sketchfab, CC-BY 4.0) turned into the game's hall.

- The whole club is scaled by 0.814, which makes its lanes 1.066 m wide (a real lane).
- The lane we bowl on is the one with the open pinsetter (centre z = -26.125 in the model); it ends up at x = 0, the
  foul line at z = 0 and the lanes running towards -z (three.js axes).
- The long middle part of the lanes is shortened so that the head pin stands 16 m from the foul line (the game's
  lane length). The pinsetter end, the approach, the ball stands, the lounge and the wall logos keep their shape.
- The club's own 10 pins are removed (the game has physics pins); the cups and the ceiling lights are made lighter.

Run:  "C:/Program Files/Blender Foundation/Blender 5.0/blender.exe" -b --factory-startup --python scripts/nbw_club_blender.py
Writes games/Assets for Games/extracted/nbw-models/club.glb (packed by scripts/pack_models.py nbw).
"""
import bpy, os, mathutils

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
EX = os.path.join(ROOT, "games", "Assets for Games", "extracted")
SRC = os.path.join(EX, "sf-bowling_club", "scene.gltf")
OUT = os.path.join(EX, "nbw-models")
os.makedirs(OUT, exist_ok=True)

S = 1.066 / 1.31        # the club's lanes are 1.31 wide
ZC = -26.125            # centre of the lane with the open pinsetter (glTF z)
XB = 20.89              # the foul line (glTF x): where the lanes end on the approach side
XA = -4.5               # from here on (towards the pins) the club keeps its shape
X_HEAD = -5.35          # where the head pin stands (glTF x)
HEAD = 16.0             # foul line to head pin in the game
# the lanes run along -x in the model; in Blender (Z up) the club ends up with the pins towards +Y
YA = (XB - XA) * S                       # the lane part, before shortening
K = (HEAD - (XA - X_HEAD) * S) / YA      # how much it is shortened
DECAL = ("Line002", "Line003")           # the neon logos on the side walls: moved, not squashed
DROP = ("Bowling_pin",)
LIGHTER = {"Teapot": 0.06, "Cylinder003": 0.14, "Line00": 0.22, "Object0": 0.4, "Bowling_ball": 0.45, "BOWLING BALL STAND": 0.45}

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)

# bake every mesh into world space, without parents
meshes = [o for o in bpy.data.objects if o.type == "MESH"]
for o in meshes:
    mw = o.matrix_world.copy()
    o.parent = None
    o.matrix_world = mw
for o in list(bpy.data.objects):
    if o.type != "MESH":
        bpy.data.objects.remove(o, do_unlink=True)

# glTF (x, y, z) is Blender (x, -z, y). Turn the club so that the lanes run along +Y (game -z), scale it, and put the foul
# line of our lane at the origin:  X = (y + ZC) * S,  Y = -(x - XB) * S,  Z = z * S   (Blender coordinates, x = glTF x)
M = mathutils.Matrix(((0, S, 0, ZC * S), (-S, 0, 0, XB * S), (0, 0, S, 0), (0, 0, 0, 1)))
bpy.ops.object.select_all(action="DESELECT")
for o in list(bpy.data.objects):
    if o.name.startswith(DROP):
        bpy.data.objects.remove(o, do_unlink=True)
        continue
    o.matrix_world = M @ o.matrix_world
    o.select_set(True)
bpy.context.view_layer.objects.active = bpy.data.objects[0]
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)


def shorten(y):
    if y <= 0:
        return y                    # the approach and the lounge
    if y <= YA:
        return y * K                # the lanes
    return y - YA + YA * K          # the pinsetter end


for o in bpy.data.objects:
    vs = o.data.vertices
    if o.name.startswith(DECAL):
        cy = sum(v.co.y for v in vs) / len(vs)
        d = shorten(cy) - cy
        for v in vs:
            v.co.y += d
    else:
        for v in vs:
            v.co.y = shorten(v.co.y)
    o.data.update()

# lighter cups, ceiling lights and neon tubes
tris = 0
for o in bpy.data.objects:
    for key, ratio in LIGHTER.items():
        if o.name.startswith(key):
            bpy.ops.object.select_all(action="DESELECT")
            o.select_set(True)
            bpy.context.view_layer.objects.active = o
            m = o.modifiers.new("dec", "DECIMATE")
            m.ratio = ratio
            bpy.ops.object.modifier_apply(modifier="dec")
            break
    tris += sum(len(p.vertices) - 2 for p in o.data.polygons)
print("club objects", len(bpy.data.objects), "tris", tris, "K", round(K, 4))

# one mesh per material (far fewer draw calls), duplicate vertices welded, no UVs where nothing is textured
bpy.ops.object.select_all(action="SELECT")
bpy.context.view_layer.objects.active = max(bpy.data.objects, key=lambda o: len(o.data.vertices))
bpy.ops.object.join()
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.mesh.remove_doubles(threshold=0.0004)
bpy.ops.mesh.separate(type="MATERIAL")
bpy.ops.object.mode_set(mode="OBJECT")
for o in bpy.data.objects:
    mat = o.data.materials[0] if o.data.materials else None
    textured = mat and mat.node_tree and any(n.type == "TEX_IMAGE" for n in mat.node_tree.nodes)
    if not textured:
        while o.data.uv_layers:
            o.data.uv_layers.remove(o.data.uv_layers[0])
    o.name = "club-" + (mat.name if mat else "none")
print("after join", len(bpy.data.objects), "objects")

bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, "club.glb"), export_format="GLB", use_selection=True, export_yup=True)
print("done")
