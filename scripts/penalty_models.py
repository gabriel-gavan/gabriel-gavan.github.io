"""Builds the football models of Neon Penalty from the downloaded packs. Run it with Blender, before `python scripts/pack_models.py npen`:
   blender -b -P scripts/penalty_models.py
Reads games/Assets for Games/, writes games/Assets for Games/extracted/penalty-built/*.glb:
   players.glb  KayKit's mannequin, its faces sorted into shirt, shorts, socks, boots, skin and gloves, plus the five Adventurers heads, on one rig
   fan.glb      a light, posed copy for the crowd        goal.glb     the Poly by Google goal, reshaped, its frame and net apart
   pitch.glb    the OpenGameArt field and one bleacher   stadium.glb  the Poly by Google stadium without its own grass    ball.glb"""
import bpy, bmesh, math, os
from mathutils import Matrix, Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
A = os.path.join(ROOT, "games", "Assets for Games") + os.sep
K = A + "extracted/kaykit-adventurers/KayKit_Adventurers_2.0_FREE/"
OUT = A + "extracted/penalty-built/"
os.makedirs(OUT, exist_ok=True)
HEADS = ("Knight", "Barbarian", "Mage", "Ranger", "Rogue")


def clear():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def meshes():
    return [o for o in bpy.context.scene.objects if o.type == "MESH"]


def select(obs):
    bpy.ops.object.select_all(action="DESELECT")
    for o in obs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]


def join(obs, name):
    select(obs)
    if len(obs) > 1:
        bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = o.data.name = name
    return o


def freeze():  # write every object's placement into its mesh
    for o in meshes():
        o.data = o.data.copy()
        o.data.transform(o.matrix_world)
        o.parent = None
        o.matrix_world = Matrix.Identity(4)


def bounds(obs):
    ps = [o.matrix_world @ v.co for o in obs for v in o.data.vertices]
    return Vector(min(p[i] for p in ps) for i in range(3)), Vector(max(p[i] for p in ps) for i in range(3))


def export(name, **kw):
    bpy.ops.export_scene.gltf(filepath=OUT + name + ".glb", export_format="GLB", export_animations=False, export_yup=True, **kw)
    print("BUILT", name, os.path.getsize(OUT + name + ".glb") // 1024, "KB")


def material(name, rgb, rough=0.75):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*rgb, 1)
    b.inputs["Roughness"].default_value = rough
    m.diffuse_color = (*rgb, 1)
    return m


# ---------- the players ----------
KIT = {"shirt": (0.02, 0.15, 0.8), "shorts": (0.9, 0.9, 0.9), "socks": (0.02, 0.15, 0.8), "boots": (0.03, 0.03, 0.04), "skin": (0.62, 0.33, 0.2), "glove": (0.62, 0.33, 0.2)}


def kit_of(bone):
    if bone.startswith(("hips", "upperleg")): return "shorts"
    if bone.startswith("lowerleg"): return "socks"
    if bone.startswith(("foot", "toes")): return "boots"
    if bone.startswith(("spine", "chest", "upperarm")): return "shirt"
    return "glove" if bone.startswith(("hand", "wrist")) else "skin"


def build_players():
    clear()
    bpy.ops.import_scene.gltf(filepath=K + "Animations/gltf/Rig_Medium/Rig_Medium_General.glb")
    for o in meshes():
        if o.name == "Mannequin_Head" or o.name.startswith("Icosphere"):
            bpy.data.objects.remove(o)
    rig = bpy.data.objects["Rig_Medium"]
    rig.animation_data_clear()
    for a in list(bpy.data.actions):
        bpy.data.actions.remove(a)
    for pb in rig.pose.bones:
        pb.matrix_basis.identity()
    mats, names = {n: material(n, c) for n, c in KIT.items()}, list(KIT)
    for o in meshes():
        me = o.data
        me.materials.clear()
        for n in names:
            me.materials.append(mats[n])
        for p in me.polygons:
            w = {}
            for i in p.vertices:
                for g in me.vertices[i].groups:
                    n = o.vertex_groups[g.group].name
                    w[n] = w.get(n, 0) + g.weight
            p.material_index = names.index(kit_of(max(w, key=w.get)))
    body = join(meshes(), "body")
    for h in HEADS:
        before = set(bpy.context.scene.objects)
        bpy.ops.import_scene.gltf(filepath=K + f"Characters/gltf/{h}.glb")
        for o in set(bpy.context.scene.objects) - before:
            if o.type == "MESH" and o.name.split(".")[0] == h + "_Head":
                o.name = o.data.name = "head_" + h.lower()
                o.parent = rig
                for m in o.modifiers:
                    if m.type == "ARMATURE": m.object = rig
                for im in bpy.data.images:
                    if im.size[0] > 256: im.scale(256, 256)
            else:
                bpy.data.objects.remove(o)
    export("players", export_skins=True, export_image_format="WEBP")
    # the crowd: arms up, one light mesh
    for side, s in (("l", 1), ("r", -1)):
        pb = rig.pose.bones["upperarm." + side]
        bpy.context.view_layer.update()
        at = pb.matrix.translation.copy()
        pb.matrix = Matrix.Translation(at) @ Matrix.Rotation(-s * math.radians(62), 4, "Y") @ Matrix.Translation(-at) @ pb.matrix
    bpy.context.view_layer.update()
    for o in meshes():
        if o.name not in ("body", "head_knight"):
            bpy.data.objects.remove(o)
    dep = bpy.context.evaluated_depsgraph_get()
    for o in meshes():
        me = bpy.data.meshes.new_from_object(o.evaluated_get(dep))
        mw = o.matrix_world.copy()
        o.modifiers.clear()
        o.parent = None
        o.data = me
        o.matrix_world = mw
    # the head keeps two plain colours instead of its texture
    hair, skin = material("hair", (0.9, 0.9, 0.9)), mats["skin"]
    head = bpy.data.objects["head_knight"]
    z = [v.co.z for v in head.data.vertices]
    cut = min(z) + (max(z) - min(z)) * 0.62
    head.data.materials.clear()
    head.data.materials.append(skin)
    head.data.materials.append(hair)
    for p in head.data.polygons:
        p.material_index = 1 if p.center.z > cut or (p.center.y > 0.12 and p.center.z > min(z) + 0.25) else 0
    for o in meshes():
        m = o.modifiers.new("d", "DECIMATE")
        m.ratio = 0.05 if o.name == "body" else 0.12
        select([o])
        bpy.ops.object.modifier_apply(modifier="d")
    bpy.data.objects.remove(rig)
    fan = join(meshes(), "fan")
    print("fan faces", len(fan.data.polygons))
    export("fan")


# ---------- the goal: 7.4 wide, 2.75 high, 2.3 deep, its mouth on y = 0 looking at -y ----------
def build_goal():
    clear()
    bpy.ops.import_scene.gltf(filepath=A + "Soccer goal by Poly by Google - 7t4hmicGHV4.glb")
    freeze()
    num = lambda o: int(o.name[3:6])
    posts = {num(o): o for o in meshes()}
    c1, c2 = (sum((v.co for v in posts[i].data.vertices), Vector()) / len(posts[i].data.vertices) for i in (1, 2))
    d = c2 - c1
    turn = Matrix.Rotation(-math.atan2(d.y, d.x), 4, "Z")
    for o in meshes():
        o.data.transform(turn)
    a, b = bounds(meshes())
    front = (turn @ c1).y
    size = Vector((7.4, 2.3, 2.75))
    away = 1 if abs(b.y - front) > abs(a.y - front) else -1
    S = Matrix.Diagonal((size.x / (b.x - a.x), away * size.y / (b.y - a.y), size.z / (b.z - a.z), 1))
    T = Matrix.Translation((-(a.x + b.x) / 2, -front, -a.z))
    for o in meshes():
        o.data.transform(S @ T)
        if away < 0: o.data.flip_normals()
        me = o.data
        lo, hi = bounds([o])
        mid, ext = (lo + hi) / 2, hi - lo
        n = num(o)
        k = 0.42 if n > 8 else 0.5 if n in (1, 2, 5) else 0.4
        f = [k if e < 0.75 else 1 for e in ext]
        if n in (1, 2): f[2] = 1
        for v in me.vertices:
            v.co = Vector(mid[i] + (v.co[i] - mid[i]) * f[i] for i in range(3))
    white, red, net = material("frame", (0.95, 0.95, 0.95), 0.35), material("stripe", (0.95, 0.95, 0.95), 0.35), material("net", (0.85, 0.88, 0.92), 0.9)
    for o in meshes():
        strand = num(o) > 8
        two = len(o.data.materials) > 1
        o.data.materials.clear()
        if strand:
            o.data.materials.append(net)
            for p in o.data.polygons: p.material_index = 0
        else:
            o.data.materials.append(white)
            if two: o.data.materials.append(red)
        if o.data.materials and not two:
            for p in o.data.polygons: p.material_index = 0
    strands = [o for o in meshes() if num(o) > 8]
    frame = [o for o in meshes() if num(o) <= 8]
    join(strands, "net")
    join(frame, "frame")
    print("goal", [[round(x, 2) for x in v] for v in bounds(meshes())])
    export("goal")


# ---------- the pitch: the goal line at y = 0, the field towards -y, 3.9 times the model's size ----------
def build_pitch():
    clear()
    bpy.ops.import_scene.fbx(filepath=A + "extracted/oga-soccer/Soccer Field.fbx")
    freeze()
    keep = {"Soccer Field": "field", "Bleachers": "bleacher"}
    for o in meshes():
        if o.name not in keep:
            bpy.data.objects.remove(o)
    for o in meshes():
        o.name = o.data.name = keep[o.name]
        if o.name == "field":
            o.data.transform(Matrix.Scale(3.9, 4) @ Matrix.Rotation(math.pi / 2, 4, "Z") @ Matrix.Translation((-12.08, 0, -0.04)))
        else:
            a, b = bounds([o])
            o.data.transform(Matrix.Scale(3.9, 4) @ Matrix.Translation((-(a.x + b.x) / 2, -b.y, -a.z)))
    export("pitch")


# ---------- the stadium: its pitch fits the field, the ground is gone ----------
def build_stadium():
    clear()
    bpy.ops.import_scene.gltf(filepath=A + "Football stadium by Poly by Google - 6TZCkGh76m5.glb")
    freeze()
    o = meshes()[0]
    # keep the stands, the floodlights and the grass ring inside; drop the ground around it, the road and the annex
    names = [m.name for m in o.data.materials]
    bm = bmesh.new()
    bm.from_mesh(o.data)
    def inside(f):
        n, c = names[f.material_index], f.calc_center_median()
        if n in ("14___Default", "Material__694", "20___Default", "10___Default", "15___Default"): return True
        return n == "08___Default" and c.z > 31 and -1 < c.x < 56 and abs(c.y + 0.6) < 48
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if not inside(f)], context="FACES")
    bm.to_mesh(o.data)
    bm.free()
    o.data.transform(Matrix.Translation((0, -47, -0.08)) @ Matrix.Diagonal((1.75, 1.7, 1, 1)) @ Matrix.Translation((-27.2, 0.6, -31.32)))
    for i, n in enumerate(("wall", "dark", "", "grass", "", "", "", "", "", "", "", "", "", "concrete", "seat", "lamp")):
        if n: o.data.materials[i].name = n
    select([o])
    bpy.ops.object.material_slot_remove_unused()
    o.name = o.data.name = "stadium"
    print("stadium", [[round(x, 1) for x in v] for v in bounds([o])])
    export("stadium")
    for n in ("ball",):
        clear()
        bpy.ops.import_scene.gltf(filepath=A + "Soccer ball by Poly by Google - fnDmeCySRhV.glb")
        freeze()
        o = join(meshes(), "ball")
        a, b = bounds([o])
        o.data.transform(Matrix.Scale(2 / max(b - a), 4) @ Matrix.Translation(-(a + b) / 2))
        for i, name in enumerate(("patch", "leather")):
            o.data.materials[i].name = name
        export("ball")


if __name__ == "__main__":
    build_players()
    build_goal()
    build_pitch()
    build_stadium()
