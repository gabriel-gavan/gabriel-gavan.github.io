# Neon Downtown: the buildings and props of the extra cities, made from the downloaded packs in games/Assets for Games.
# Every model comes out in metres, standing on the ground (z = 0) around its centre, its front (the street side) towards -Y
# (+Z in glTF), Draco-compressed, textures shrunk. Modular kits are put together into whole buildings here.
# Writes games/Assets for Games/extracted/ndt-cities/<city>/<model>.glb and fp.json (footprint and height of each model).
#   blender -b --factory-startup --python scripts/ndt_cities_blender.py -- [city ...] [--preview <dir>]
import bpy, bmesh, sys, os, re, json, math, random
from mathutils import Vector, Matrix

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'games', 'Assets for Games', 'extracted', 'cities') + '/'
OUT = os.path.join(ROOT, 'games', 'Assets for Games', 'extracted', 'ndt-cities') + '/'
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
PREV = None
if '--preview' in argv:
    PREV = argv[argv.index('--preview') + 1]
    argv = argv[:argv.index('--preview')]
ONLY = set(argv)


# ---------- scene helpers ----------
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    lib = bpy.data.collections.new('lib')
    bpy.context.scene.collection.children.link(lib)
    bpy.context.view_layer.layer_collection.children['lib'].exclude = True


def meshes_of(objs):
    return [o for o in objs if o.type == 'MESH']


def tris(objs):
    return sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in meshes_of(objs))


def bbox(objs):
    lo = Vector((1e9,) * 3); hi = Vector((-1e9,) * 3)
    for o in meshes_of(objs):
        for v in o.data.vertices:
            w = o.matrix_world @ v.co
            lo = Vector(map(min, lo, w)); hi = Vector(map(max, hi, w))
    return lo, hi


def import_file(path):
    before = set(bpy.data.objects)
    if path.lower().endswith(('.gltf', '.glb')): bpy.ops.import_scene.gltf(filepath=path)
    else: bpy.ops.import_scene.fbx(filepath=path)
    return [o for o in bpy.data.objects if o not in before]


def joined(objs, name):
    """the meshes of objs as one object with all transforms applied; empties removed"""
    ms = meshes_of(objs)
    for o in objs:
        if o.type != 'MESH':
            for c in o.children: c.matrix_parent_inverse = Matrix(); c.parent = None
    bpy.context.view_layer.update()
    for o in ms:
        mw = o.matrix_world.copy(); o.parent = None; o.matrix_world = mw
    for o in objs:
        if o.type != 'MESH': bpy.data.objects.remove(o, do_unlink=True)
    bpy.ops.object.select_all(action='DESELECT')
    for o in ms:
        if o.data.users > 1: o.data = o.data.copy()
        o.select_set(True)
    bpy.context.view_layer.objects.active = ms[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    if len(ms) > 1: bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = name
    o.data.name = name
    return o


LIB = {}


def piece(path):
    """a kit piece, imported once (into the hidden lib collection) as one object"""
    if path in LIB: return LIB[path]
    objs = import_file(SRC + path)
    o = joined(objs, 'lib_' + os.path.basename(path))
    for c in list(o.users_collection): c.objects.unlink(o)
    bpy.data.collections['lib'].objects.link(o)
    LIB[path] = o
    return o


class Build:
    """collects placed copies of pieces; done() joins them into one object"""
    def __init__(self):
        self.parts = []

    def put(self, path, x=0, y=0, z=0, rot=0, s=1, sx=None, sy=None, sz=None):
        src = piece(path)
        o = src.copy()  # shares the mesh
        bpy.context.scene.collection.objects.link(o)
        o.matrix_world = Matrix.Translation((x, y, z)) @ Matrix.Rotation(math.radians(rot), 4, 'Z') @ \
            Matrix.Diagonal((sx or s, sy or s, sz or s, 1))
        self.parts.append(o)
        return o

    def done(self, name):
        return joined(self.parts, name)


# ---------- materials and textures ----------
SHRUNK = set()


def shrink_images(o, size):
    for slot in o.material_slots:
        m = slot.material
        if not m or not m.use_nodes: continue
        for n in m.node_tree.nodes:
            if n.type == 'TEX_IMAGE' and n.image and n.image.name not in SHRUNK:
                im = n.image
                SHRUNK.add(im.name)
                if im.size[0] == 0:
                    try: im.reload(); _ = im.pixels[0]
                    except Exception: pass
                w, h = im.size
                if max(w, h) > size and w > 0:
                    k = size / max(w, h)
                    im.scale(max(1, int(w * k)), max(1, int(h * k)))
                # colour maps without alpha go out as JPEG
                uses_alpha = any(l.from_socket.name == 'Alpha' for l in n.outputs['Alpha'].links)
                if not uses_alpha: im.file_format = 'JPEG'


def flat_material(name, color, rough=0.8, emit=None):
    m = bpy.data.materials.get(name)
    if m: return m
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Roughness'].default_value = rough
    if emit:
        b.inputs['Emission Color'].default_value = (*emit, 1)
        b.inputs['Emission Strength'].default_value = 1
    return m


def tex_material(name, path, emit_path=None, nearest=False, alpha=False):
    m = bpy.data.materials.get(name)
    if m: return m
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes['Principled BSDF']
    b.inputs['Roughness'].default_value = 0.85
    t = nt.nodes.new('ShaderNodeTexImage')
    t.image = bpy.data.images.load(path, check_existing=True)
    if nearest: t.interpolation = 'Closest'
    nt.links.new(t.outputs['Color'], b.inputs['Base Color'])
    if alpha:
        nt.links.new(t.outputs['Alpha'], b.inputs['Alpha'])
        m.blend_method = 'CLIP' if hasattr(m, 'blend_method') else None
    if emit_path:
        e = nt.nodes.new('ShaderNodeTexImage')
        e.image = bpy.data.images.load(emit_path, check_existing=True)
        if nearest: e.interpolation = 'Closest'
        nt.links.new(e.outputs['Color'], b.inputs['Emission Color'])
        b.inputs['Emission Strength'].default_value = 1
    return m


def clean_materials(o):
    """FBX imports come in see-through (alpha 0, hashed): make them opaque unless a texture drives the alpha"""
    for slot in o.material_slots:
        m = slot.material
        if not m or not m.use_nodes: continue
        b = m.node_tree.nodes.get('Principled BSDF')
        if not b: continue
        # only colour, alpha and glow maps: drop normal, roughness, metal and occlusion maps
        for inp in b.inputs:
            if inp.name not in ('Base Color', 'Alpha', 'Emission Color') and inp.links:
                for l in list(inp.links): m.node_tree.links.remove(l)
        for nd in list(m.node_tree.nodes):
            if nd.type in ('NORMAL_MAP', 'SEPARATE_COLOR', 'SEPRGB', 'BUMP') : m.node_tree.nodes.remove(nd)
        for nd in list(m.node_tree.nodes):
            if nd.type == 'TEX_IMAGE' and not any(l.to_node.type in ('BSDF_PRINCIPLED', 'MIX_RGB', 'MIX') for o in nd.outputs for l in o.links):
                m.node_tree.nodes.remove(nd)
        b.inputs['Metallic'].default_value = min(b.inputs['Metallic'].default_value, 0.2)
        a = b.inputs['Alpha']
        if not a.links:
            a.default_value = 1.0
            m.blend_method = 'OPAQUE'
        else:
            m.blend_method = 'CLIP'
        e = b.inputs['Emission Color']
        if e.links and b.inputs['Emission Strength'].default_value == 0: b.inputs['Emission Strength'].default_value = 1.0
        if not e.links: b.inputs['Emission Strength'].default_value = 0.0


def decimate(o, target):
    n = tris([o])
    if n <= target: return
    md = o.modifiers.new('dec', 'DECIMATE')
    md.ratio = target / n
    md.use_collapse_triangulate = True
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.modifier_apply(modifier='dec')


# ---------- output ----------
FP = {}
OUTS = []
FMT = {'ruins': 'AUTO', 'sprawl': 'AUTO'}  # these have alpha or pixel art; the rest go out as JPEG


def finish(city, name, o, scale=1.0, rot=0, sxyz=None, tex=1024, dec=None, ground=True):
    """scale/rotate into metres facing -Y, centre on the footprint, export, note the size"""
    s = sxyz or (scale, scale, scale)
    o.matrix_world = Matrix.Rotation(math.radians(rot), 4, 'Z') @ Matrix.Diagonal((*s, 1)) @ o.matrix_world
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    lo, hi = bbox([o])
    off = Vector((-(lo.x + hi.x) / 2, -(lo.y + hi.y) / 2, -lo.z if ground else 0))
    o.data.transform(Matrix.Translation(off))
    if dec: decimate(o, dec)
    clean_materials(o)
    shrink_images(o, tex)
    # one-sided city: no need for back faces in glTF; keep materials as they are
    o.name = name
    os.makedirs(OUT + city, exist_ok=True)
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=f'{OUT}{city}/{name}.glb', export_format='GLB', use_selection=True, export_yup=True,
                              export_apply=True, export_image_format=FMT.get(city, 'JPEG'), export_jpeg_quality=80, export_cameras=False, export_lights=False,
                              export_vertex_color='NONE', export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=7,
                              export_draco_position_quantization=14, export_draco_normal_quantization=10, export_draco_texcoord_quantization=12)
    lo, hi = bbox([o])
    # glTF: x stays, Blender -Y is +Z (front), so width = x, depth = y, height = z
    FP.setdefault(city, {})[name] = [round(hi.x - lo.x, 2), round(hi.y - lo.y, 2), round(hi.z - lo.z, 2)]
    print(f'  {city}/{name}: {FP[city][name]} m, {tris([o])} tris')
    OUTS.append(o)
    return o


def preview(city):
    """all of the city's models in rows, rendered from the front-left"""
    if not PREV: return
    objs = [o for o in OUTS][:int(os.environ.get('PREV_N', '999'))]
    for o in OUTS:
        if o not in objs: bpy.data.objects.remove(o, do_unlink=True)
    x = 0; y = 0; rowh = 0; rowx = 0
    maxw = 140
    for o in objs:
        lo, hi = bbox([o]); w = hi.x - lo.x; d = hi.y - lo.y
        if rowx + w > maxw: rowx = 0; y += rowh + 6; rowh = 0
        o.location = (rowx + w / 2, y + d / 2, 0)
        rowx += w + 6; rowh = max(rowh, d)
        bpy.ops.object.text_add(location=(rowx - w - 6, y - 4, 0))
        t = bpy.context.object; t.data.body = o.name[:18]; t.data.size = 2.4
    bpy.context.view_layer.update()
    lo, hi = bbox(objs)
    c = (lo + hi) / 2; L = max(hi.x - lo.x, hi.y - lo.y, 20)
    sc = bpy.context.scene
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
    cam.data.lens = 35 if len(objs) > 3 else 50
    cam.location = c + Vector((-0.35, -1.15, 0.75)) * L
    cam.rotation_euler = (c - cam.location).to_track_quat('-Z', 'Y').to_euler()
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sc.collection.objects.link(sun)
    sun.rotation_euler = (math.radians(50), 0, math.radians(-30)); sun.data.energy = 3
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
    w.node_tree.nodes['Background'].inputs['Color'].default_value = (0.55, 0.6, 0.7, 1)
    sc.render.engine = 'BLENDER_EEVEE'
    sc.render.resolution_x = 1600; sc.render.resolution_y = 900
    sc.render.filepath = os.path.join(PREV, city + '.png')
    bpy.ops.render.render(write_still=True)


# ---------- the cities ----------
def sunny():
    """Sunny Bay: KayKit City Builder Bits (CC0)"""
    d = 'kaykit/KayKit_City_Builder_Bits_1.0_FREE/Assets/gltf/'
    for c in 'ABCDEFGH':
        o = joined(import_file(SRC + d + f'building_{c}_withoutBase.gltf'), 'b')
        finish('sunny', f'house-{c.lower()}', o, scale=8, rot=0)
    for n, s in [('bench', 6), ('bush', 7), ('dumpster', 6), ('firehydrant', 6), ('streetlight', 7), ('trafficlight_A', 7), ('trash_A', 6),
                 ('watertower', 8), ('box_A', 6)]:
        o = joined(import_file(SRC + d + n + '.gltf'), 'p')
        finish('sunny', n.replace('_', '-').lower(), o, scale=s)


def harbor():
    """Harbour Town: Ultimate Textured Building Pack by Quaternius (CC0), the coloured versions"""
    d = 'qbuild/Ultimate Textured Building Pack - Dec 2019/Models with Materials/FBX/'
    names = ['1Story_GableRoof', '1Story', '1Story_RoundRoof', '1Story_Sign', '2Story_2', '2Story_Balcony', '2Story_Center', '2Story_Columns',
             '2Story_Double', '2Story_GableRoof', '2Story', '2Story_RoundRoof', '2Story_Sidehouse', '2Story_Sign', '2Story_Slim', '2Story_Stairs',
             '2Story_Wide_2Doors', '2Story_Wide', '3Story_Balcony', '3Story_Slim', '3Story_Small', '4Story_Center', '4Story', '4Story_Wide_2Doors',
             '4Story_Wide_2Doors_Roof', '6Story_Stack']
    for n in names:
        o = joined(import_file(SRC + d + n + '_Mat.fbx'), 'b')
        repaint(o, HARBOR_PAL[names.index(n) % len(HARBOR_PAL)], names.index(n))
        finish('harbor', n.lower().replace('_', '-'), o, scale=4.2, rot=0, dec=6000)


# harbour colours: walls, bricks/trim, light details (linear RGB)
HARBOR_PAL = [((0.80, 0.33, 0.25), (0.55, 0.18, 0.12), (0.92, 0.88, 0.78)), ((0.95, 0.72, 0.30), (0.70, 0.45, 0.15), (0.95, 0.93, 0.88)),
              ((0.30, 0.52, 0.80), (0.15, 0.30, 0.55), (0.92, 0.92, 0.92)), ((0.92, 0.55, 0.62), (0.65, 0.30, 0.38), (0.97, 0.95, 0.92)),
              ((0.88, 0.86, 0.80), (0.55, 0.50, 0.45), (0.35, 0.55, 0.70)), ((0.40, 0.70, 0.55), (0.20, 0.45, 0.35), (0.95, 0.92, 0.85)),
              ((0.98, 0.90, 0.60), (0.72, 0.58, 0.30), (0.40, 0.62, 0.78)), ((0.60, 0.48, 0.78), (0.38, 0.28, 0.55), (0.95, 0.92, 0.88))]


def repaint(o, pal, k):
    """the pack's colour materials (Main, Bricks, Light ...) replaced by one harbour palette per building"""
    wall, trim, light = pal
    for i, slot in enumerate(o.material_slots):
        m = slot.material
        if not m: continue
        base = m.name.split('.')[0]
        col = {'Main': wall, 'Bricks': trim, 'Light': light, 'White': (0.92, 0.92, 0.9)}.get(base)
        if not col: continue
        nm = f'harbor-{base}-{k}'
        slot.material = flat_material(nm, col, 0.85)


def ruins():
    """Dead Zone: LowPoly Apocalyptic Buildings by Majadroid (CC0)"""
    d = 'apoc/LowPoly-Apocalyptic-Buildings-By-Majadroid/fbx files/'
    for k in (1, 2, 5, 6, 7):  # 3 and 4 are mostly loose debris
        o = joined(import_file(SRC + d + f'building-0{k}.fbx'), 'b')
        finish('ruins', f'ruin-{k}', o, scale=0.42, rot=0, dec=9000, tex=512)
    for n, s in [('billboards-4-types', 1.6), ('fire-stairs', 1.6), ('wreckage-3-types', 0.9)]:
        o = joined(import_file(SRC + d + n + '.fbx'), 'p')
        finish('ruins', n, o, scale=s, dec=3000)


def sprawl():
    """Neon Sprawl: Cyber City by papptimus (CC-BY 4.0): towers stacked from bottom, middle and top sections"""
    d = 'cyber/FBX/'
    sec = 'cyber/FBX/sections/'
    print(os.listdir(SRC + sec))
    sxy, sz = 0.267, 0.40
    rnd = random.Random(5)
    for k in range(8):
        b = Build()
        h = 0
        n = [2, 3, 4, 5, 6, 7, 8, 10][k]
        for f in range(n):
            part = 'btm_%d' % rnd.randint(1, 5) if f == 0 else 'top_%d' % rnd.randint(1, 5) if f == n - 1 else 'mid_%d' % rnd.randint(1, 4)
            src = piece(sec + part + '.fbx')
            lo, hi = bbox([src])
            b.put(sec + part + '.fbx', 0, 0, h - lo.z)
            h += hi.z - lo.z
        b.put(sec + 'roof_sqr.fbx', 0, 0, h)
        o = b.done('t')
        cyber_skin(o, TEX[k % len(TEX)])
        finish('sprawl', f'tower-{k + 1}', o, sxyz=(sxy, sxy, sz), tex=256)
    for k, n in enumerate(['2_story', '2story_long', '4_story', '4_story_long']):
        o = joined(import_file(SRC + d + n + '.fbx'), 'b')
        cyber_skin(o, TEX[(k + 3) % len(TEX)])
        finish('sprawl', n.replace('_', '-'), o, sxyz=(sxy, sxy, sz), tex=256)


TEX = ['2', '8', '4', '10', '1', '9', '3', '7', '5']


def cyber_skin(o, n):
    """walls: one of the pack's facade textures with its glow map; flat tops: the roof texture"""
    t = SRC + 'cyber/Textures/'
    wall = tex_material('cyber-' + n, t + f'building_{n}.png', t + f'building_{n}_emiss.png', nearest=True)
    roof = tex_material('cyber-roof', t + 'roof.png', nearest=True)
    o.data.materials.clear()
    o.data.materials.append(wall); o.data.materials.append(roof)
    for p in o.data.polygons: p.material_index = 1 if p.normal.z > 0.9 else 0


# ---------- modular kits: buildings from wall pieces ----------
def ring(b, W, D, cell, z, pick, push=0.0, rot0=0, cubes=False):
    """walls around a W x D cell footprint at height z; pick(side, i, n) gives the piece (or None).
    side: 0 front (-Y), 1 right (+X), 2 back (+Y), 3 left (-X). Pieces face -Y at rot0, their outer face `push` in from the edge.
    cubes: the pieces are whole cells (put at cell centres; the side rows skip the corner cells)"""
    hw, hd = W * cell / 2, D * cell / 2
    for side in range(4):
        n = W if side % 2 == 0 else D
        rng_i = range(n) if (not cubes or side % 2 == 0) else range(1, n - 1)
        for i in rng_i:
            path = pick(side, i, n)
            if not path: continue
            t = (i + 0.5) * cell
            inset = cell / 2 if cubes else push
            if side == 0: x, y, r = -hw + t, -hd + inset, 0
            elif side == 1: x, y, r = hw - inset, -hd + t, 90
            elif side == 2: x, y, r = hw - t, hd - inset, 180
            else: x, y, r = -hw + inset, hd - t, -90
            b.put(path, x, y, z, r + rot0)


def brick():
    """Brick Harbor: Downtown City MegaKit by Quaternius (CC0): brick blocks built from its wall pieces, and its 3 ready-made buildings"""
    d = 'downtown/Exports/glTF (Godot)/'
    P = lambda n: d + n + '.gltf'
    rnd = random.Random(11)
    specs = [(5, 5, 4), (6, 5, 5), (4, 4, 3), (7, 5, 6), (5, 6, 7), (6, 4, 3), (4, 5, 5), (7, 6, 4)]
    for k, (W, D, F) in enumerate(specs):
        b = Build()
        style = k % 3
        upper = ['Brick_Window_Square_Single', 'Brick_Window_Trim_Single', 'Brick_Window_Trim'][style]
        for f in range(F):
            z = f * 3.0
            def pick(side, i, n, f=f):
                if f == 0:
                    if side == 0: return P('Metal_FirstFloor_Window') if i % 3 != 1 else P('Metal_FirstFloor_Wall')
                    if side == 2: return P('Brick_Plain_3')
                    return P('Metal_FirstFloor_Window') if i in (1, n - 2) and side == 1 else P('Brick_Plain_3')
                if side == 2: return P('Brick_Plain_3') if i % 2 else P('Brick_Window_Square_Single')
                return P(upper) if (i % 2 == 0 or style == 2) else P('Brick_Plain_3')
            ring(b, W, D, 2.0, z, pick)
            if f == 0:  # a door in the front shop wall
                b.put(P('Door_1'), -W + 3.5, -D + 0.02, 0)
        top = F * 3.0
        # cornice along the top and a flat roof
        ring(b, W, D, 2.0, top, lambda s, i, n: P('Cornice_Brick_Center'))
        for i in range(W):
            for j in range(D):
                b.put(P('Roof_2x2'), -W + 1 + 2 * i, -D + 1 + 2 * j, top + 0.2)
        for _ in range(2):
            b.put(P('Prop_ACUnit'), rnd.uniform(-W + 2, W - 2), rnd.uniform(-D + 2, D - 2), top + 0.2, rnd.choice([0, 90]))
        finish('brick', f'block-{k + 1}', b.done('b'), tex=1024)
    for n, k in [('Building_Large_2', 'tower-1'), ('Building_Medium_2_001', 'tower-2'), ('Building_Small_1', 'tower-3')]:
        finish('brick', k, joined(import_file(SRC + P(n)), 'b'), dec=14000, tex=1024)
    for n, s in [('Prop_Planter_Single', 1), ('Prop_Bollard', 1.1), ('Prop_ACUnit', 1)]:
        finish('brick', n.replace('Prop_', '').lower(), joined(import_file(SRC + P(n)), 'p'))


def retro():
    """Retro City: Retro Urban Kit by Kenney (CC0): blocks of brick cells with windows, doors, garages and metal roofs"""
    d = 'retro/Models/GLB format/'
    P = lambda n: d + n + '.glb'
    S = 3.0
    specs = [(3, 3, 2), (4, 3, 3), (5, 4, 2), (3, 4, 4), (4, 4, 3), (5, 3, 4), (3, 3, 3), (6, 4, 2)]
    for k, (W, D, F) in enumerate(specs):
        b = Build()
        wall = 'wall-a' if k % 2 == 0 else 'wall-b'
        for f in range(F):
            def pick(side, i, n, f=f):
                if f == 0 and side == 0:
                    if i == n // 2: return P(wall + '-door')
                    if k % 3 == 0 and i == 0: return P(wall + '-garage')
                    return P(wall + '-window') if i % 2 else P(wall)
                if side == 2 and f == 0: return P(wall)
                return P(wall + '-window') if (i + f) % 2 == 0 else P(wall)
            ring(b, W, D, 1.0, f * 1.0, pick, rot0=180, cubes=True)
        # the top floor is solid (the cells' tops are the roof), with a low wall round the edge
        for i in range(1, W - 1):
            for j in range(1, D - 1):
                b.put(P(wall), -W / 2 + 0.5 + i, -D / 2 + 0.5 + j, (F - 1) * 1.0)
        ring(b, W, D, 1.0, F * 1.0, lambda s, i, n: P(wall + '-low'), rot0=0, cubes=True)
        b.put(P('roof-metal-poles'), 0, 0, F * 1.0)
        finish('retro', f'block-{k + 1}', b.done('b'), scale=S, tex=512)
    for n, s in [('detail-light-single', S), ('detail-light-double', S), ('detail-dumpster-closed', S), ('detail-bench', S),
                 ('detail-barrier-type-a', S), ('pallet', S), ('scaffolding-structure', S), ('detail-light-traffic', S)]:
        finish('retro', n, joined(import_file(SRC + P(n)), 'p'), scale=s, tex=512)


def west():
    """Dust Creek: Low Poly Wild West (CC0): false-front shops with signs, porches and balconies"""
    import glob
    def P(n):
        f = glob.glob(SRC + 'west/**/' + n + '.fbx', recursive=True)
        return f[0][len(SRC):]
    S = 1.25
    signs = ['Saloon Sign A', 'Sheriff Sign A', 'Bank Sign A', 'General Sign A', 'Hotel Sign A', 'Gun Sign A', 'Doctor Sign A', 'Saloon Sign B']
    specs = [(2, 3, 1), (2, 2, 2), (3, 3, 1), (2, 3, 2), (3, 2, 1), (2, 2, 1), (3, 3, 2), (2, 3, 1)]
    for k, (W, D, F) in enumerate(specs):
        b = Build()
        for f in range(F):
            def pick(side, i, n, f=f):
                if side == 0:
                    if f == 0: return P('Wall Door A') if i == n // 2 else P('Window A')
                    return P('Window C')
                if side == 2: return P('Wall A')
                return P('Window C') if i == n // 2 else P('Wall A')
            ring(b, W, D, 3.0, f * 2.2, pick, push=0.09, rot0=90)
        top = F * 2.2
        # the false front: one more row of wall on the street side, with the shop's sign
        ring(b, W, D, 3.0, top, lambda s, i, n: P('Wall A') if s == 0 else None, push=0.09, rot0=90)
        b.put(P(signs[k]), 0, -D * 1.5 - 0.25, top + 0.3, 90)
        for i in range(W):
            for j in range(D):
                b.put(P('Roof A'), -W * 1.5 + 1.5 + 3 * i, -D * 1.5 + 1.5 + 3 * j, top - 0.05)
        # a porch roof on posts in front
        for i in range(W):
            b.put(P('Roof A'), -W * 1.5 + 1.5 + 3 * i, -D * 1.5 - 1.5, 2.2, 0)
        for i in range(W + 1):
            b.put(P('Corner Post B'), -W * 1.5 + 3 * i, -D * 1.5 - 2.9, 0)
        finish('west', f'shop-{k + 1}', b.done('b'), scale=S, tex=512, dec=12000)
    for n, s in [('Cactus A', 1.4), ('Cactus B', 1.4), ('Cactus D', 1.4), ('Barrel A', 1.2), ('Crate', 1.2), ('Water Tank', 1.3), ('Windmill', 1.3),
                 ('Trough A', 1.2), ('Lantern', 1.2), ('Stagecoach', 1.1), ('Hitching Post', 1.2), ('Tumbleweed', 1.2), ('Cart A', 1.2), ('Welcome Sign', 1.3),
                 ('Fence A', 1.2), ('Wheel A', 1.2)]:
        try:
            finish('west', n.lower().replace(' ', '-'), joined(import_file(SRC + P(n)), 'p'), scale=s, tex=512, dec=3000)
        except Exception as e:
            print('SKIP', n, e)


def old():
    """Old Quarter: Medieval Village MegaKit by Quaternius (CC0): plaster and brick town houses with tiled roofs"""
    d = 'medieval/Medieval Village MegaKit[Standard]/glTF/'
    P = lambda n: d + n + '.gltf'
    specs = [(2, 3, 2), (3, 4, 3), (2, 2, 2), (3, 3, 2), (4, 4, 3), (2, 4, 3), (3, 5, 2), (4, 5, 2)]
    roofs = {(2, 2): '4x4', (2, 3): '4x6', (2, 4): '4x8', (3, 2): '6x4', (3, 3): '6x6', (3, 4): '6x8', (3, 5): '6x10', (4, 4): '8x8', (4, 5): '8x10'}
    for k, (W, D, F) in enumerate(specs):
        b = Build()
        plaster = k % 2 == 0
        for f in range(F):
            def pick(side, i, n, f=f):
                if f == 0:
                    if side == 0 and i == n // 2: return P('Wall_UnevenBrick_Door_Round' if k % 3 else 'Wall_UnevenBrick_Door_Flat')
                    return P('Wall_UnevenBrick_Window_Wide_Round' if (i % 2 and side != 2) else 'Wall_UnevenBrick_Straight')
                if not plaster: return P('Wall_UnevenBrick_Window_Thin_Round' if i % 2 == 0 else 'Wall_UnevenBrick_Straight')
                return P(['Wall_Plaster_Window_Wide_Round', 'Wall_Plaster_WoodGrid', 'Wall_Plaster_Window_Thin_Round'][(i + f) % 3])
            ring(b, W, D, 2.0, f * 3.0, pick)
            for cx, cy, r in [(-W, -D, 0), (W, -D, 90), (W, D, 180), (-W, D, -90)]:
                b.put(P('Corner_Exterior_Brick' if f == 0 else 'Corner_Exterior_Wood'), cx, cy, f * 3.0, r)
        top = F * 3.0
        b.put(P('Roof_RoundTiles_' + roofs[(W, D)]), 0, 0, top)
        for sgn, r in [(-1, 0), (1, 180)]:
            b.put(P('Roof_Front_Brick' + str(W * 2)), 0, sgn * D, top, r)
        b.put(P('Prop_Chimney'), W * 0.5, D * 0.3, top + 1.5)
        finish('old', f'house-{k + 1}', b.done('b'), scale=1.1, tex=1024, dec=16000)
    for n in ['Prop_Wagon', 'Prop_Crate', 'Prop_MetalFence_Simple', 'Prop_WoodenFence_Single', 'Prop_Vine2', 'Prop_Brick1']:
        finish('old', n.replace('Prop_', '').lower(), joined(import_file(SRC + P(n)), 'p'), scale=1.1, tex=512)


ROOF_R = int(os.environ.get('ROOF_R', '-90'))


def frost():
    """Frostville: Holiday Kit by Kenney (CC0): snowed-in log cabins, snowy firs, snowmen and lanterns"""
    d = 'holiday/Models/GLB format/'
    P = lambda n: d + n + '.glb'
    S = 3.2
    specs = [(3, 2), (4, 2), (2, 2), (5, 2), (3, 2), (4, 2)]
    for k, (W, D) in enumerate(specs):
        b = Build()
        def pick(side, i, n):
            if side == 0: return P('cabin-doorway') if i == n // 2 else P(['cabin-window-a', 'cabin-window-b', 'cabin-window-c'][(i + k) % 3])
            if side == 2: return P('cabin-window-large') if i == n // 2 else P('cabin-wall')
            return P('cabin-wall')
        ring(b, W, D, 1.0, 0, pick, push=0.5)
        # gable ends: the triangle walls on the short sides
        for i in range(D):
            for sx, r in [(1, 90), (-1, -90)]:
                b.put(P('cabin-wall-roof'), sx * (W / 2 - 0.5), -D / 2 + 0.5 + i if sx > 0 else D / 2 - 0.5 - i, 1.0, r)
        for cx, cy, r in [(-1, -1, 0), (1, -1, 90), (1, 1, 180), (-1, 1, -90)]:
            b.put(P('cabin-corner-logs'), cx * (W / 2 - 0.5), cy * (D / 2 - 0.5), 0, r)
        for i in range(W):
            x = -W / 2 + 0.5 + i
            b.put(P('cabin-roof-snow-chimney' if (i == W - 1 and k % 2 == 0) else 'cabin-roof-snow'), x, -0.5, 1.0, ROOF_R)
            b.put(P('cabin-roof-snow'), x, 0.5, 1.0, ROOF_R + 180)
        finish('frost', f'cabin-{k + 1}', b.done('b'), scale=S, tex=512)
    for n in ['tree-snow-a', 'tree-snow-b', 'tree-snow-c', 'tree-decorated-snow', 'snowman', 'snowman-hat', 'lantern', 'bench', 'rocks-large',
              'snow-pile', 'snow-bunker', 'sled', 'present-a-cube', 'present-b-round']:
        finish('frost', n, joined(import_file(SRC + P(n)), 'p'), scale=S, tex=512)


CITIES = {'sunny': sunny, 'harbor': harbor, 'ruins': ruins, 'sprawl': sprawl, 'brick': brick, 'retro': retro, 'west': west, 'old': old, 'frost': frost}

if __name__ == '__main__':
    for city, fn in CITIES.items():
        if ONLY and city not in ONLY: continue
        print('==', city)
        reset(); LIB.clear(); OUTS.clear(); SHRUNK.clear()
        fn()
        preview(city)
        os.makedirs(OUT + city, exist_ok=True)
        json.dump(FP[city], open(OUT + city + '/fp.json', 'w'), indent=1)
    print('ALL DONE')
