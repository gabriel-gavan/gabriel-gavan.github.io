# Frontier Town: cut the wheels of the stagecoach and the cart (made by ndt_cities_blender.py) out into their own
# objects, named wheel-<n>, each with its pivot on its axle, so the game can turn them. Rewrites the .glb in place.
# "C:/Program Files/Blender Foundation/Blender 5.0/blender.exe" -b --factory-startup --python scripts/ndt_wheels_blender.py
import bpy, bmesh, os
from mathutils import Matrix, Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WEST = os.path.join(ROOT, 'games', 'Assets for Games', 'extracted', 'ndt-cities', 'west') + '/'
# per model: wheel centres (Blender y, z), radius, and the |x| range of the wheels (both sides)
MODELS = {
    'stagecoach': {'centres': [(-3.825, 0.86), (-0.36, 0.86)], 'r': 0.88, 'x': (1.45, 1.80)},
    'cart-a': {'centres': [(-1.12, 0.51)], 'r': 0.53, 'x': (0.86, 1.08)},
}


def cut(name, cfg):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=WEST + name + '.glb')
    if any(o.name.startswith('wheel-') for o in bpy.data.objects):
        print(name, 'already has its wheels cut out: skipped'); return
    body = next(o for o in bpy.data.objects if o.type == 'MESH')
    for o in list(bpy.data.objects):
        if o is not body and o.type != 'MESH': bpy.data.objects.remove(o, do_unlink=True)
    mw = body.matrix_world.copy()
    body.parent = None; body.matrix_world = mw
    bpy.context.view_layer.objects.active = body
    body.select_set(True)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    body.name = name
    x0, x1 = cfg['x']
    wheels = []
    n = 0
    for cy, cz in cfg['centres']:
        for side in (-1, 1):
            bpy.ops.object.select_all(action='DESELECT')
            bpy.context.view_layer.objects.active = body
            body.select_set(True)
            bpy.ops.object.mode_set(mode='EDIT')
            bm = bmesh.from_edit_mesh(body.data)
            for f in bm.faces:
                f.select = all(x0 <= side * v.co.x <= x1 and (Vector((v.co.y - cy, v.co.z - cz))).length <= cfg['r'] for v in f.verts)
            bmesh.update_edit_mesh(body.data)
            picked = sum(1 for f in bm.faces if f.select)
            if picked: bpy.ops.mesh.separate(type='SELECTED')
            bpy.ops.object.mode_set(mode='OBJECT')
            if not picked: print('NO FACES', name, cy, side); continue
            w = next(o for o in bpy.context.selected_objects if o is not body)
            w.name = w.data.name = f'wheel-{n}'
            n += 1
            # pivot on the axle: the wheel's own x centre, the given y, z
            xs = [v.co.x for v in w.data.vertices]
            c = Vector(((min(xs) + max(xs)) / 2, cy, cz))
            w.data.transform(Matrix.Translation(-c))
            w.location = c
            w.parent = body
            wheels.append(w)
            print(name, w.name, picked, 'faces, centre', tuple(round(q, 2) for q in c))
    bpy.ops.object.select_all(action='DESELECT')
    body.select_set(True)
    for w in wheels: w.select_set(True)
    bpy.ops.export_scene.gltf(filepath=WEST + name + '.glb', export_format='GLB', use_selection=True, export_yup=True,
                              export_apply=True, export_image_format='JPEG', export_jpeg_quality=80, export_cameras=False, export_lights=False,
                              export_vertex_color='NONE', export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=7,
                              export_draco_position_quantization=14, export_draco_normal_quantization=10, export_draco_texcoord_quantization=12)


for k, v in MODELS.items(): cut(k, v)
