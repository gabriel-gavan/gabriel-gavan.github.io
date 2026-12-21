# Neon Darts: turns the downloaded dartboards and darts into the game's GLBs.
#   blender -b --python scripts/ndr_models_blender.py -- face  <id> <out.png> <out.json>
#       the board turned to face the thrower (Blender -Y, up +Z), rendered straight on for scripts/ndr_calibrate.py
#   blender -b --python scripts/ndr_models_blender.py -- board <id> <calib.json> <out.glb> <preview.png>
#       the board moved so the bull is at the origin, the face at y=0, 20 at the top and the double ring's outer edge
#       170 mm from the centre (the regulation size), then exported (node "board")
#   blender -b --python scripts/ndr_models_blender.py -- dart  <id> <out.glb> <preview.png>
#       one dart with its tip at the origin, pointing at the board (+Y in Blender, -Z in the game), 15 cm long (node "dart")
# Sources are in games/Assets for Games (see games/Neon Darts/CREDITS.txt). Textures are resized to 1K and saved as JPEG.
import bpy, bmesh, sys, os, json, math, mathutils

A = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'games', 'Assets for Games')
X = os.path.join(A, 'extracted')
SOURCES = {
    'ph': os.path.join(X, 'polyhaven-dartboard', 'dartboard_4k.blend'),
    'gb': os.path.join(X, 'sf-dart_board_with_three_darts', 'scene.gltf'),
    'ch': os.path.join(X, 'sf-darts', 'scene.gltf'),
    'inc': os.path.join(X, 'sf-darts_game', 'scene.gltf'),
    'jp': os.path.join(A, 'Dartboard by Jarlan Perez - drNqt_5ReeP.glb'),
    'jpd': os.path.join(A, 'Darts by Jarlan Perez - eab-9L4WRWZ.glb'),
    'oga': os.path.join(A, 'dartboard set.blend'),
}
# boards: source, the objects that make the board, and the turn that makes the face look at -Y with 20 at the top
BOARDS = {
    'ph': ('ph', ['dartboard'], []),
    'gb': ('gb', ['Cylinder_M_Board_0'], []),
    'ch': ('ch', ['Object_6'], []),
    'inc': ('inc', ['Object_4'], [('X', 90)]),
    'jp': ('jp', ['Node'], [('Z', -90)]),
    'oga': ('oga', ['Cylinder'], [('Z', -90)]),
}
# darts: source, objects (or a loose-part cluster of one object, picked by its flight colour)
DARTS = {
    'gb': ('gb', ['Cylinder_M_Dart_0'], 'cluster0'),
    'ch_green': ('ch', ['Object_9'], None),
    'ch_red': ('ch', ['Object_18'], None),
    'inc': ('inc', ['Object_6', 'Object_8', 'Object_10'], None),
    # Jarlan Perez's darts are hundreds of small facets: the middle yellow dart is cut out with a box,
    # and the red one is the same dart with its flight in the set's red
    'jp_yellow': ('jpd', ['Node'], 'box:-0.19:-0.105'),
    'jp_red': ('jpd', ['Node'], 'box:-0.19:-0.105:red'),
    'oga_green': ('oga', ['Cone'], None),
    'oga_purple': ('oga', ['Cone.003'], None),
}
R_DOUBLE = 0.170
DART_LEN = 0.15


def load(src_id):
    f = SOURCES[src_id]
    if f.endswith('.blend'):
        bpy.ops.wm.open_mainfile(filepath=f)
        principled_from_diffuse()
    else:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.import_scene.gltf(filepath=f)
    bpy.context.view_layer.update()


def principled_from_diffuse():
    """Old .blend files use a Diffuse BSDF, which the glTF exporter drops with its texture: rewire to a Principled BSDF."""
    for m in bpy.data.materials:
        if not m.use_nodes or not m.node_tree:
            continue
        nt = m.node_tree
        for n in list(nt.nodes):
            if n.type != 'BSDF_DIFFUSE':
                continue
            p = nt.nodes.new('ShaderNodeBsdfPrincipled')
            p.inputs['Roughness'].default_value = 0.85
            col = n.inputs['Color']
            if col.links:
                nt.links.new(col.links[0].from_socket, p.inputs['Base Color'])
            else:
                p.inputs['Base Color'].default_value = col.default_value
            for l in list(n.outputs['BSDF'].links):
                nt.links.new(p.outputs['BSDF'], l.to_socket)
            nt.nodes.remove(n)


def keep_only(names):
    keep = [bpy.data.objects[n] for n in names]
    for o in keep:  # bake the parents' transforms into the kept meshes
        mw = o.matrix_world.copy()
        o.parent = None
        o.matrix_world = mw
    for o in list(bpy.data.objects):
        if o not in keep:
            bpy.data.objects.remove(o, do_unlink=True)
    bpy.ops.object.select_all(action='DESELECT')
    for o in keep:
        o.select_set(True)
        if o.data.users > 1:
            o.data = o.data.copy()
    bpy.context.view_layer.objects.active = keep[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    if len(keep) > 1:
        bpy.ops.object.join()
    return bpy.context.view_layer.objects.active


def turn(o, steps):
    for axis, deg in steps:
        o.data.transform(mathutils.Matrix.Rotation(math.radians(deg), 4, axis))
    o.data.update()


def bounds(o):
    vs = [v.co for v in o.data.vertices]
    return mathutils.Vector([min(v[i] for v in vs) for i in range(3)]), mathutils.Vector([max(v[i] for v in vs) for i in range(3)])


def setup_render(size):
    sc = bpy.context.scene
    sc.render.engine = 'BLENDER_WORKBENCH'
    sc.display.shading.light = 'FLAT'
    sc.display.shading.color_type = 'TEXTURE'
    sc.render.resolution_x = sc.render.resolution_y = size
    sc.render.film_transparent = True
    sc.view_settings.view_transform = 'Standard'
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    sc.collection.objects.link(cam)
    sc.camera = cam
    cam.data.type = 'ORTHO'
    return sc, cam


def render_front(o, out_png, size=1024):
    mn, mx = bounds(o)
    c = (mn + mx) / 2
    span = max(mx.x - mn.x, mx.z - mn.z) * 1.04
    sc, cam = setup_render(size)
    cam.data.ortho_scale = span
    cam.location = (c.x, mn.y - 5, c.z)
    cam.rotation_euler = (math.radians(90), 0, 0)  # looks along +Y
    cam.data.clip_end = 50
    sc.render.filepath = out_png
    bpy.ops.render.render(write_still=True)
    return {'cx': c.x, 'cz': c.z, 'span': span, 'size': size}


def shrink_textures():
    for im in bpy.data.images:
        if im.size[0] > 1024:
            im.scale(1024, 1024)


def export(out_glb, name):
    o = bpy.context.view_layer.objects.active
    o.name = name
    o.data.name = name
    shrink_textures()
    bpy.ops.object.select_all(action='DESELECT')
    o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=out_glb, use_selection=True, export_format='GLB', export_image_format='JPEG',
                              export_jpeg_quality=82, export_apply=True, export_yup=True)


def main():
    argv = sys.argv[sys.argv.index('--') + 1:]
    mode, key = argv[0], argv[1]
    if mode in ('face', 'board'):
        src, names, steps = BOARDS[key]
        load(src)
        o = keep_only(names)
        turn(o, steps)
        if mode == 'face':
            info = render_front(o, argv[2])
            json.dump(info, open(argv[3], 'w'))
            return
        cal = json.load(open(argv[2]))[key]
        # bull at the origin, turned about the face normal, scaled to the regulation double ring
        cx, cz, r = cal['cx'], cal['cz'], cal['r']
        o.data.transform(mathutils.Matrix.Translation((-cx, 0, -cz)))
        o.data.transform(mathutils.Matrix.Rotation(math.radians(cal.get('rot', 0)), 4, 'Y'))
        s = R_DOUBLE / r
        o.data.transform(mathutils.Matrix.Scale(s, 4))
        # the face: the front-most vertices inside the double ring
        front = [v.co.y for v in o.data.vertices if math.hypot(v.co.x, v.co.z) < R_DOUBLE * 0.98]
        fy = min(front or [v.co.y for v in o.data.vertices])  # a plain disc has vertices only on its rim
        o.data.transform(mathutils.Matrix.Translation((0, -fy, 0)))
        o.data.update()
        export(argv[3], 'board')
        render_front(o, argv[4], 512)
        print('BOARD', key, 'face', fy, 'bounds', [tuple(round(x, 3) for x in b) for b in bounds(o)])
    elif mode == 'dart':
        src, names, pick = DARTS[key]
        load(src)
        o = keep_only(names)
        if pick and pick.startswith('box:'):
            o = pick_box(o, pick)
        elif pick:
            o = pick_cluster(o, pick)
        # turn the dart's long (principal) axis onto Blender Y first, so a dart stuck at an angle comes out straight
        o.data.transform(mathutils.Matrix.Rotation(0, 4, 'X'))
        axis = principal_axis([v.co for v in o.data.vertices])
        o.data.transform(axis.rotation_difference(mathutils.Vector((0, 1, 0))).to_matrix().to_4x4())
        ax = 1
        vs = [v.co.copy() for v in o.data.vertices]
        lo = min(v[ax] for v in vs); hi = max(v[ax] for v in vs)
        L = hi - lo
        # the tip is the end with the thinner last tenth
        def spread(sel):
            pts = [v for v in vs if sel(v[ax])]
            if not pts: return 0
            c = sum(pts, mathutils.Vector()) / len(pts)
            return max(math.hypot(v.x - c.x, v.z - c.z) for v in pts)
        tip_lo = spread(lambda t: t < lo + L * 0.1) < spread(lambda t: t > hi - L * 0.1)
        tip = lo if tip_lo else hi
        near = [v for v in vs if abs(v[ax] - tip) < L * 0.03]
        cen = sum(near, mathutils.Vector()) / len(near)
        cen[ax] = tip
        o.data.transform(mathutils.Matrix.Translation(-cen))
        if tip_lo:  # the tip must point along +Y
            o.data.transform(mathutils.Matrix.Rotation(math.pi, 4, 'X'))
        o.data.transform(mathutils.Matrix.Scale(DART_LEN / L, 4))
        o.data.update()
        export(argv[2], 'dart')
        # preview from the side
        mn, mx = bounds(o)
        sc, cam = setup_render(256)
        cam.data.ortho_scale = DART_LEN * 1.1
        cam.location = (5, (mn.y + mx.y) / 2, (mn.z + mx.z) / 2)
        cam.rotation_euler = (math.radians(90), 0, math.radians(90))
        cam.data.clip_end = 50
        sc.render.filepath = argv[3]
        bpy.ops.render.render(write_still=True)
        print('DART', key, 'bounds', [tuple(round(x, 3) for x in b) for b in bounds(o)])


def pick_box(o, pick):
    # keeps the faces whose middle is inside a band of Blender Y (one dart of a set lying side by side)
    parts = pick.split(':')
    lo, hi = float(parts[1]), float(parts[2])
    bm = bmesh.new(); bm.from_mesh(o.data)
    gone = [f for f in bm.faces if not (lo < f.calc_center_median().y < hi)]
    bmesh.ops.delete(bm, geom=gone, context='FACES')
    bm.to_mesh(o.data); bm.free()
    if len(parts) > 3 and parts[3] == 'red':
        for sl in o.material_slots:
            if sl.material and sl.material.name.startswith('mat12'):
                m = sl.material.copy(); m.name = 'flight_red'
                for n in m.node_tree.nodes:
                    if n.type == 'BSDF_PRINCIPLED': n.inputs['Base Color'].default_value = (0.91, 0.05, 0.03, 1)
                m.diffuse_color = (0.91, 0.05, 0.03, 1)  # what the preview render shows
                sl.material = m
    return o


def principal_axis(pts):
    import numpy as np
    a = np.array([tuple(p) for p in pts]); a = a - a.mean(axis=0)
    w, v = np.linalg.eigh(a.T @ a)
    d = v[:, int(np.argmax(w))]
    return mathutils.Vector((float(d[0]), float(d[1]), float(d[2]))).normalized()


def split_parallel(group):
    # darts lying side by side: parts of one dart sit on the same line along the shared axis
    axis = principal_axis([q.matrix_world @ v.co for q in group for v in q.data.vertices])
    u = axis.orthogonal().normalized(); w = axis.cross(u)
    cs = []
    for q in group:
        c = sum((v.co for v in q.data.vertices), mathutils.Vector()) / len(q.data.vertices)
        cs.append((q, mathutils.Vector((c.dot(u), c.dot(w)))))
    span = max(max(abs(a[1].x - b[1].x), abs(a[1].y - b[1].y)) for a in cs for b in cs) or 1
    out = []
    for q, p in cs:
        for g in out:
            if any((p - r).length < span * 0.12 for _, r in g): g.append((q, p)); break
        else: out.append([(q, p)])
    return [[q for q, _ in g] for g in out]


def pick_cluster(o, pick):
    # splits the mesh into loose parts, groups the parts that touch (bounding boxes overlap) into darts, and keeps one
    bpy.ops.object.select_all(action='DESELECT')
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.mesh.separate(type='LOOSE')
    parts = [p for p in bpy.context.selected_objects]
    boxes = {}
    for p in parts:
        mn, mx = bounds(p)
        boxes[p.name] = (mn, mx)
    groups = []
    for p in parts:
        mn, mx = boxes[p.name]
        hit = [g for g in groups if any(all(mn[i] <= boxes[q.name][1][i] + 0.002 and boxes[q.name][0][i] <= mx[i] + 0.002 for i in range(3)) for q in g)]
        merged = [p]
        for g in hit:
            merged += g
            groups.remove(g)
        groups.append(merged)
    groups.sort(key=lambda g: -sum(len(q.data.vertices) for q in g))
    darts = [g for g in groups if sum(len(q.data.vertices) for q in g) > 50]
    print('CLUSTERS', len(groups), 'darts', len(darts), [sum(len(q.data.vertices) for q in g) for g in darts])
    if pick.startswith('cluster:'):
        want = pick.split(':')[1]
        def colour(g):
            best = None
            for q in g:
                for s in q.material_slots:
                    m = s.material
                    if not m or not m.node_tree: continue
                    for n in m.node_tree.nodes:
                        if n.type == 'BSDF_PRINCIPLED':
                            c = n.inputs['Base Color'].default_value
                            sat = max(c[:3]) - min(c[:3])
                            if best is None or sat > best[0]:
                                best = (sat, c)
            return best[1] if best else (0, 0, 0, 1)
        def score(g):
            c = colour(g)
            return (min(c[0], c[1]) - c[2]) if want == 'yellow' else (c[0] - c[1] - c[2])
        darts.sort(key=score, reverse=True)
    g = darts[0]
    singles = split_parallel(g)
    print('SINGLES', len(singles), [sum(len(q.data.vertices) for q in x) for x in singles])
    if len(singles) > 1 and pick.startswith('cluster:'):
        g = max(singles, key=lambda x: sum(len(q.data.vertices) for q in x))
    bpy.ops.object.select_all(action='DESELECT')
    for q in g:
        q.select_set(True)
    bpy.context.view_layer.objects.active = g[0]
    bpy.ops.object.join()
    keep = bpy.context.view_layer.objects.active
    for q in list(bpy.data.objects):
        if q is not keep and q.type == 'MESH':
            bpy.data.objects.remove(q, do_unlink=True)
    return keep


main()
