"""Neon Air Hockey: the downloaded Sketchfab models (all CC-BY 4.0) fitted for the game.

Tables ("Air Hockey Arcade .glb (v0.9)" by LordSamueliSolo, "Air Hockey" by DIWAD, "Air Hockey Table" by Cosimo):
- each one is turned so its long side runs along Blender Y, its playfield centre is at the origin and the playfield
  surface at Z = 0, and scaled so the playfield is 2 units long (the game scales it to its own size);
- the mallets and pucks modelled on the tables are removed (the game has its own);
- the parts above the playfield (scoreboard arches) go into their own "over" node, so the game can fade them while
  you play; the rest is the "body" node.
Items ("Air Hockey Items" by drlecter): two mallets and the puck, standing on Z = 0 with a radius of 1.
Hall ("Chopper's Night - Cyberpunk Nightclub" by LeandroRiquelme, "Claw Machine" by Victoria Reinhold,
"Rusty Japanese Arcade" by Toni Garcia Vilche): real size in metres, standing on Z = 0. The club is made much lighter
(decimated, one mesh per material, no metal/roughness/normal maps, 512 px textures).

Run:  "C:/Program Files/Blender Foundation/Blender 5.0/blender.exe" -b --factory-startup --python scripts/nah_models_blender.py
Writes games/Assets for Games/extracted/nah-models/*.glb (packed by scripts/pack_models.py nah).
"""
import bpy, os, math, mathutils, sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
EX = os.path.join(ROOT, "games", "Assets for Games", "extracted")
OUT = os.path.join(EX, "nah-models")
os.makedirs(OUT, exist_ok=True)
ONLY = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []

# name: (folder, playfield centre x, y, surface z, half length, long side along x?, [(x, y, r) to clear after fitting])
TABLES = {
    "table_lady": ("nah-table-lady", 0.208, -0.162, 1.715, 1.95, True),
    "table_diwad": ("nah-table-diwad", 0.0, 0.0, 2.69, 3.98, False, [(-0.117, 0.833, 0.1), (-0.127, -0.78, 0.07)]),
    "table_cosimo": ("nah-table-cosimo", 0.0, 0.0, 0.67, 1.30, True),
}


def fresh(path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=path)
    # bake every mesh into world space, without parents; drop the rest
    for o in [o for o in bpy.data.objects if o.type == "MESH"]:
        mw = o.matrix_world.copy()
        o.parent = None
        o.data = o.data.copy()
        o.data.transform(mw)
        o.matrix_world = mathutils.Matrix()
    for o in list(bpy.data.objects):
        if o.type != "MESH":
            bpy.data.objects.remove(o, do_unlink=True)


def transform_all(M):
    for o in bpy.data.objects:
        o.data.transform(M)
        o.data.update()


def select(objs, active=None):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = active or objs[0]


def separate_loose():
    for o in list(bpy.data.objects):
        select([o])
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.mesh.separate(type="LOOSE")
        bpy.ops.object.mode_set(mode="OBJECT")


def bbox(o):
    vs = [v.co for v in o.data.vertices]
    return (mathutils.Vector([min(v[i] for v in vs) for i in range(3)]), mathutils.Vector([max(v[i] for v in vs) for i in range(3)]))


def join(objs, name):
    if not objs:
        return None
    select(objs)
    if len(objs) > 1:
        bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = name
    return o


def shrink_images(size):
    for im in bpy.data.images:
        if im.size[0] > size or im.size[1] > size:
            k = size / max(im.size)
            im.scale(max(1, round(im.size[0] * k)), max(1, round(im.size[1] * k)))


def plain_materials():
    """No metal/roughness, normal or occlusion maps: the club is a dark backdrop."""
    for m in bpy.data.materials:
        if not m.node_tree:
            continue
        nt = m.node_tree
        for n in list(nt.nodes):
            if n.type == "GROUP" and n.node_tree and "glTF" in n.node_tree.name:
                nt.nodes.remove(n)  # the occlusion map
        for n in nt.nodes:
            if n.type != "BSDF_PRINCIPLED":
                continue
            for key in ("Metallic", "Roughness", "Normal"):
                for l in list(n.inputs[key].links):
                    nt.links.remove(l)
            n.inputs["Metallic"].default_value = 0.1
            n.inputs["Roughness"].default_value = 0.6


def export(name, image_format="AUTO"):
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, name + ".glb"), export_format="GLB", use_selection=True,
                              export_yup=True, export_image_format=image_format)
    tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in bpy.data.objects)
    print("WROTE", name, "objects", len(bpy.data.objects), "tris", tris)


def make_table(name, folder, cx, cy, z0, half, along_x, clear=()):
    fresh(os.path.join(EX, folder, "scene.gltf"))
    for o in list(bpy.data.objects):
        a, b = bbox(o)
        if max(b - a) > 20:  # the showroom sphere around one of the tables
            bpy.data.objects.remove(o, do_unlink=True)
    s = 1 / half
    M = mathutils.Matrix.Scale(s, 4) @ (mathutils.Matrix.Rotation(math.pi / 2, 4, "Z") if along_x else mathutils.Matrix()) \
        @ mathutils.Matrix.Translation((-cx, -cy, -z0))
    transform_all(M)
    separate_loose()
    body, over, gone = [], [], 0
    for o in list(bpy.data.objects):
        a, b = bbox(o)
        size = max(b - a)
        inside = abs(a.x) < 0.75 and abs(b.x) < 0.75 and abs(a.y) < 0.98 and abs(b.y) < 0.98
        if inside and size < 0.25 and b.z < 0.2 and (a.z > 0.0015 or (a.z > -0.006 and b.z > 0.004)):
            bpy.data.objects.remove(o, do_unlink=True)  # a mallet or a puck standing on the playfield
            gone += 1
        elif b.z > 0.3 and a.z > -0.05:
            over.append(o)
        else:
            body.append(o)
    print(name, "removed", gone, "parts; over", len(over), "body", len(body))
    body = join(body, "body")
    join(over, "over")
    # mallets and pucks that are part of the playfield mesh: the small faces around these points (the playfield's own
    # faces are much bigger)
    if clear:
        import bmesh
        bm = bmesh.new()
        bm.from_mesh(body.data)
        dead = [f for f in bm.faces if any(all((v.co.x - x) ** 2 + (v.co.y - y) ** 2 < r * r for v in f.verts) for x, y, r in clear)]
        bmesh.ops.delete(bm, geom=dead, context="FACES")
        bm.to_mesh(body.data)
        bm.free()
        print(name, "cleared", len(dead), "faces")
    select(list(bpy.data.objects))
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.remove_doubles(threshold=0.0002)
    bpy.ops.object.mode_set(mode="OBJECT")
    shrink_images(1024)
    export(name)


def make_items():
    # the two strikers share one mesh, standing upside down along local Y (knob at -Y, base at +0.395); the puck is
    # a unit cylinder along Y, squashed to 0.0845 of its width. Each is rebuilt from its local mesh, without the
    # scene's odd rotations.
    # (the model's "RED STRIKER" has the blue texture and its "PUCK" is the red striker)
    names = {"RED STRIKER": "mallet_blue", "PUCK_": "mallet_red", "Cylinder": "puck"}
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(EX, "nah-items", "scene.gltf"))
    for o in list(bpy.data.objects):
        if o.type != "MESH":
            continue
        key = next(k for k in names if o.name.startswith(k))
        me = o.data.copy()
        if key == "Cylinder":
            M = mathutils.Matrix.Translation((0, 0, 0.0845)) @ mathutils.Matrix.Rotation(math.pi / 2, 4, "X") \
                @ mathutils.Matrix.Diagonal((1, 0.0845, 1, 1))
        else:
            s = 1 / 0.874
            M = mathutils.Matrix.Translation((0, 0, 0.395 * s)) @ mathutils.Matrix.Scale(s, 4) @ mathutils.Matrix.Rotation(-math.pi / 2, 4, "X")
        me.transform(M)
        n = bpy.data.objects.new(names[key], me)
        bpy.context.scene.collection.objects.link(n)
    for o in list(bpy.data.objects):
        if o.name not in names.values():
            bpy.data.objects.remove(o, do_unlink=True)
    for o in bpy.data.objects:
        a, b = bbox(o)
        print(o.name, [round(x, 3) for x in a], [round(x, 3) for x in b])
    shrink_images(1024)
    export("items")


def make_prop(name, folder, height, tex=512):
    fresh(os.path.join(EX, folder, "scene.gltf"))
    objs = list(bpy.data.objects)
    a = mathutils.Vector([min(bbox(o)[0][i] for o in objs) for i in range(3)])
    b = mathutils.Vector([max(bbox(o)[1][i] for o in objs) for i in range(3)])
    s = height / (b.z - a.z)
    transform_all(mathutils.Matrix.Scale(s, 4) @ mathutils.Matrix.Translation((-(a.x + b.x) / 2, -(a.y + b.y) / 2, -a.z)))
    join(objs, name)
    shrink_images(tex)
    export(name)


def make_club():
    fresh(os.path.join(EX, "nah-club", "scene.gltf"))
    transform_all(mathutils.Matrix.Scale(3.2, 4))
    # one mesh per material (about 1000 objects become 18), then each is decimated
    select(list(bpy.data.objects), max(bpy.data.objects, key=lambda o: len(o.data.vertices)))
    bpy.ops.object.join()
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.remove_doubles(threshold=0.0005)
    bpy.ops.mesh.separate(type="MATERIAL")
    bpy.ops.object.mode_set(mode="OBJECT")
    tris = 0
    for o in list(bpy.data.objects):
        mat = o.data.materials[0] if o.data.materials else None
        o.name = "club-" + (mat.name if mat else "none")
        f = len(o.data.polygons)
        if f > 4000:
            select([o])
            m = o.modifiers.new("dec", "DECIMATE")
            m.ratio = 0.04 if "Botellas" in o.name else 0.08 if "Vasos" in o.name else 0.16 if f > 20000 else 0.4
            bpy.ops.object.modifier_apply(modifier="dec")
        t = sum(len(p.vertices) - 2 for p in o.data.polygons)
        print("  ", o.name, f, "->", t)
        tris += t
    print("club tris", tris)
    plain_materials()
    shrink_images(512)
    export("club")


for name, args in TABLES.items():
    if not ONLY or name in ONLY:
        make_table(name, *args)
if not ONLY or "items" in ONLY:
    make_items()
if not ONLY or "claw" in ONLY:
    make_prop("claw", "nah-claw", 1.9)
if not ONLY or "arcade" in ONLY:
    make_prop("arcade", "nah-rusty", 2.3)
if not ONLY or "club" in ONLY:
    make_club()
print("done")
