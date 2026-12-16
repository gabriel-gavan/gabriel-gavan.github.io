"""Neon Downtown cars: converts two Sketchfab packs (FBX) into one GLB per vehicle for scripts/pack_models.py ndt.

  Traffic Car Pack by MaG80 (CC BY 4.0)                      -> extracted/traffic-car-pack/   (11 cars, t00..t10)
  Generic civil service vehicles pack by Comrade1280 (CC BY 4.0) -> extracted/civil-service-pack/ (10 vehicles)

Unzip both zips from games/Assets for Games into those folders, then run (Blender 4.2+):
  blender -b --factory-startup --python scripts/ndt_cars_blender.py -- [preview folder]
Output: extracted/ndt-cars/glb/<name>.glb, front of the car along +Z, ground at y=0, centred, 1 unit = 1.75 m (the game's unit).
Wheels are separate nodes named wheel-front-left etc. (Blender adds .001 suffixes; the game matches the prefix).
"""
import bpy, sys, os, math, json
from mathutils import Matrix, Vector
A = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'games', 'Assets for Games', 'extracted').replace('\\', '/') + '/'
OUT = A + 'ndt-cars/glb/'
TMP = A + 'ndt-cars/tex/'
_args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
PREV = _args[0] if _args else None
FLIP = set()
os.makedirs(OUT, exist_ok=True); os.makedirs(TMP, exist_ok=True)
if PREV: os.makedirs(PREV, exist_ok=True)
U = 1 / 1.75
info = {}

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)

def bake(o, M):
    if o.data.users > 1: o.data = o.data.copy()
    o.data.transform(M)
    if M.determinant() < 0: o.data.flip_normals()
    o.parent = None
    o.matrix_world = Matrix.Identity(4)

def vbox(objs):
    pts = [o.matrix_world @ v.co for o in objs for v in o.data.vertices]
    return Vector([min(p[i] for p in pts) for i in range(3)]), Vector([max(p[i] for p in pts) for i in range(3)])

def centre_origin(o):
    mn, mx = vbox([o]); c = (mn + mx) / 2
    o.data.transform(Matrix.Translation(-c)); o.location = c

def unsteer(w):
    # turn the wheel about the vertical axis until it is thinnest across the car (axle along X)
    best = min(range(-45, 46), key=lambda a: (lambda vs: max(vs) - min(vs))([(Matrix.Rotation(math.radians(a), 4, 'Z') @ v.co).x for v in w.data.vertices]))
    w.data.transform(Matrix.Rotation(math.radians(best), 4, 'Z'))

def small_tex(img, size, name, jpeg=True):
    img.reload()
    if img.size[0] == 0: print('MISSING', img.filepath); return img
    if max(img.size) > size: img.scale(size, size)
    p = TMP + name + ('.jpg' if jpeg else '.png')
    img.filepath_raw = p; img.file_format = 'JPEG' if jpeg else 'PNG'
    sc = bpy.context.scene; sc.render.image_settings.quality = 85
    img.save(filepath=p, quality=85) if jpeg else img.save(filepath=p)
    img2 = bpy.data.images.load(p); return img2

def export(name, root, objs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in [root] + objs: o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=OUT + name + '.glb', export_format='GLB', use_selection=True, export_yup=True,
                              export_apply=True, export_image_format='AUTO', export_cameras=False, export_lights=False,
                              export_vertex_color='NONE', export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=7,
                              export_draco_position_quantization=14, export_draco_normal_quantization=10, export_draco_texcoord_quantization=12)
    mn, mx = vbox(objs)
    info[name] = {'len': round(mx.y - mn.y, 3), 'wid': round(mx.x - mn.x, 3), 'hgt': round(mx.z - mn.z, 3),
                  'wheels': sorted(o.name for o in objs if o.name.startswith('wheel-')),
                  'tris': sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in objs)}

def preview(name, objs):
    if not PREV: return
    sc = bpy.context.scene
    hide = [o for o in sc.objects if o.type == 'MESH' and o not in objs]
    for o in hide: o.hide_render = True
    mn, mx = vbox(objs); c = (mn + mx) / 2; L = max(mx.y - mn.y, 1.5)
    cam = bpy.data.objects.get('cam')
    if not cam:
        cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
    cam.data.lens = 50
    cam.location = c + Vector((-1.1, -1.25, 0.7)) * L * 1.15
    cam.rotation_euler = (c - cam.location).to_track_quat('-Z', 'Y').to_euler()
    sc.render.engine = 'BLENDER_WORKBENCH'
    sc.display.shading.light = 'STUDIO'; sc.display.shading.color_type = 'TEXTURE'
    sc.render.resolution_x, sc.render.resolution_y = 360, 240
    sc.render.film_transparent = False
    sc.render.filepath = PREV + name + '.png'
    bpy.ops.render.render(write_still=True)
    for o in hide: o.hide_render = False

def finish(name, objs, ground_objs=None):
    """objs already baked into Blender world space (metres). Centre them, put them on the ground, scale to game units."""
    mn, mx = vbox(objs)
    gz = min(vbox(ground_objs)[0].z for _ in [0]) if ground_objs else mn.z
    c = Vector(((mn.x + mx.x) / 2, (mn.y + mx.y) / 2, gz))
    M = Matrix.Scale(U, 4) @ Matrix.Translation(-c)
    for o in objs:
        wc = o.matrix_world.translation.copy()
        o.data.transform(M @ Matrix.Translation(wc)); o.matrix_world = Matrix.Identity(4)
    root = bpy.data.objects.new(name, None); bpy.context.scene.collection.objects.link(root)
    for o in objs:
        if o.name.startswith('wheel-'): centre_origin(o)
        o.parent = root
    return root

# ---------------- Traffic Car Pack (units of about 0.55 m, front = -Y) ----------------
reset()
bpy.ops.import_scene.fbx(filepath=A + 'traffic-car-pack/source/TrafficCarPack.fbx')
for o in list(bpy.data.objects):
    if o.name.startswith(('Ground', 'Shadow', 'Plane', 'Text')): bpy.data.objects.remove(o)
for im in bpy.data.images:
    if 'grill' in im.name.lower():
        im.filepath = A + 'traffic-car-pack/textures/grill.jpg'
        g2 = small_tex(im, 256, 'grill'); im.user_remap(g2)
for m in bpy.data.materials:
    if m.name.startswith('CarPaint'):
        b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'); b.inputs['Metallic'].default_value = 0.3; b.inputs['Roughness'].default_value = 0.3
    elif m.node_tree:
        b = next((n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)
        if b:
            for l in list(m.node_tree.links):
                if l.to_node == b and l.to_socket.name == 'Normal': m.node_tree.links.remove(l)
            if m.name in ('Glass', 'LightGlass'): b.inputs['Roughness'].default_value = 0.1
            if m.name == 'Rim': b.inputs['Metallic'].default_value = 0.6; b.inputs['Roughness'].default_value = 0.35
            if m.name.startswith('Light') and m.name != 'LightGlass':
                b.inputs['Emission Color'].default_value = b.inputs['Base Color'].default_value; b.inputs['Emission Strength'].default_value = 0.6
T = 0.55
for o in list(bpy.data.objects):
    if o.type == 'MESH': bake(o, Matrix.Scale(T, 4) @ o.matrix_world)
bodies = sorted([o for o in bpy.data.objects if o.name.startswith('CarBody')], key=lambda o: o.name)
parts = [o for o in bpy.data.objects if o.type == 'MESH' and o not in bodies]
groups = {b.name: [] for b in bodies}
bc = {b.name: sum(vbox([b]), Vector()) / 2 for b in bodies}
for p in parts:
    pc = sum(vbox([p]), Vector()) / 2
    groups[min(bodies, key=lambda b: (bc[b.name].xy - pc.xy).length).name].append(p)
for i, b in enumerate(bodies):
    name = 't%02d' % i
    for m in b.data.materials:
        if m and m.name.startswith('CarPaint'): m.name = 'paint-' + name
    wheels = [p for p in groups[b.name] if 'Steering' not in p.name]
    steer = [p for p in groups[b.name] if 'Steering' in p.name]
    cy = bc[b.name].y
    for w in wheels:
        centre_origin(w); unsteer(w)
        wc = w.location
        w.name = 'wheel-%s-%s' % ('front' if wc.y < cy else 'back', 'left' if wc.x < bc[b.name].x else 'right')
        w.data.transform(Matrix.Translation(wc)); w.location = (0, 0, 0)
    b.name = name + '-body'
    for st in steer: bpy.data.objects.remove(st)  # hidden behind the dark glass anyway
    # lighter meshes for the browser: about 6k triangles per body, 500 per wheel
    for o, target in [(b, 6000)] + [(w, 500) for w in wheels]:
        tris = sum(len(p.vertices) - 2 for p in o.data.polygons)
        if tris > target:
            m = o.modifiers.new('decimate', 'DECIMATE'); m.ratio = target / tris
            bpy.context.view_layer.objects.active = o
            bpy.ops.object.modifier_apply(modifier=m.name)
    objs = [b] + wheels
    root = finish(name, objs, wheels)
    preview(name, objs)
    export(name, root, objs)
    print('DONE', name, len(wheels), 'wheels')

# ---------------- Generic civil service vehicles pack (metres) ----------------
TEX = A + 'civil-service-pack/textures/'
PFX = {'ambulance': 'ambulance', 'citybus': 'citybus', 'fire_truck': 'firetruck', 'garbage_truck': 'garbagetruck', 'police_sedan': 'police',
       'postvan': 'postvan', 'rdservtruck': 'servicetruck', 'school_bus': 'schoolbus', 'taxi': 'taxi', 'towtruck': 'towtruck'}
DECALS = {'ambulance': 'ambulance_decals', 'citybus': 'CityBusDecals', 'fire_truck': 'FireTruckDecals', 'police_sedan': 'Police_decals',
          'postvan': 'postvan_decal', 'rdservtruck': 'rdservtruck_decal', 'school_bus': 'SchoolBus_decals', 'taxi': 'taxi_decals'}
reset()
bpy.ops.import_scene.fbx(filepath=A + 'civil-service-pack/source/scene.fbx')
loaded = {}
def tex(fn, size, jpeg=True):
    if fn not in loaded:
        im = bpy.data.images.load(TEX + fn); loaded[fn] = small_tex(im, size, os.path.splitext(fn)[0], jpeg)
        if not jpeg: pass
    return loaded[fn]
def setup(m, veh, kind):
    nt = m.node_tree; nodes = nt.nodes
    for n in list(nodes):
        if n.type not in ('OUTPUT_MATERIAL',): nodes.remove(n)
    out = next(n for n in nodes if n.type == 'OUTPUT_MATERIAL')
    b = nodes.new('ShaderNodeBsdfPrincipled'); nt.links.new(b.outputs[0], out.inputs[0])
    p = PFX[veh]
    def img(im, sock, non_color=False, alpha=False):
        t = nodes.new('ShaderNodeTexImage'); t.image = im
        if non_color: im.colorspace_settings.name = 'Non-Color'
        nt.links.new(t.outputs['Color'], b.inputs[sock])
        if alpha: nt.links.new(t.outputs['Alpha'], b.inputs['Alpha'])
        return t
    if kind == 'body':
        img(tex(p + '_albedo.png', 1024), 'Base Color')
        if os.path.exists(TEX + p + '_nm.png'):
            t = nodes.new('ShaderNodeTexImage'); t.image = tex(p + '_nm.png', 512); t.image.colorspace_settings.name = 'Non-Color'
            nm = nodes.new('ShaderNodeNormalMap'); nt.links.new(t.outputs['Color'], nm.inputs['Color']); nt.links.new(nm.outputs[0], b.inputs['Normal'])
        b.inputs['Metallic'].default_value = 0.25; b.inputs['Roughness'].default_value = 0.45
    elif kind == 'glass':
        b.inputs['Base Color'].default_value = (0.02, 0.025, 0.03, 1); b.inputs['Alpha'].default_value = 0.75
        b.inputs['Metallic'].default_value = 0.0; b.inputs['Roughness'].default_value = 0.08
    elif kind == 'decal':
        img(tex(DECALS[veh] + '.png', 512, False), 'Base Color', alpha=True)
        b.inputs['Metallic'].default_value = 0.0; b.inputs['Roughness'].default_value = 0.5
    else:  # optics
        img(tex('CSPOptics.jpg', 512), 'Base Color'); b.inputs['Metallic'].default_value = 0.0; b.inputs['Roughness'].default_value = 0.15
for o in [o for o in bpy.data.objects if o.type == 'MESH']:
    veh = o.name
    for slot in o.material_slots:
        m = slot.material
        if not m: continue
        m = m.copy(); slot.material = m
        n = m.name.lower()
        kind = 'glass' if 'glass' in n else 'decal' if 'decal' in n else 'optics' if 'optic' in n else 'body'
        m.name = veh + '-' + kind
        setup(m, veh, kind)
    # local orientation: long axis is Y; drop the object's turn and position
    M = Matrix.Diagonal(o.scale.to_4d())
    if veh in FLIP: M = Matrix.Rotation(math.pi, 4, 'Z') @ M
    bake(o, M)
for o in sorted([o for o in bpy.data.objects if o.type == 'MESH'], key=lambda o: o.name):
    name = o.name.replace('_', '-')
    o.name = name + '-body'
    root = finish(name, [o])
    preview(name, [o])
    export(name, root, [o])
    print('DONE', name)
json.dump(info, open(OUT + 'info.json', 'w'), indent=1)
