"""Neon Downtown people: Microsoft Rocketbox avatars (MIT) animated with Quaternius' Universal Animation Library (CC0).

Sources (see GAME_IDEAS.md):
  extracted/rocketbox/avatars/<Name>/<Name>.fbx + Textures/*_color.tga   (downloaded from github.com/microsoft/Microsoft-Rocketbox)
  extracted/rocketbox/selection.json                                    game skin id -> [category, avatar name]
  extracted/ual/UAL1_Standard.glb                                       from "Universal Animation Library[Standard].zip"
Run (Blender 4.2+):
  blender -b --factory-startup --python scripts/ndt_people_blender.py -- [preview folder]
Output in extracted/ndt-people/:
  <skin id>.glb   one avatar each: skinned mesh (cut to about 4.5k triangles), its own textures, bones renamed for the game
  clips-m.glb, clips-f.glb   the game's clips retargeted onto the male and the female Rocketbox skeleton (female clips named f_<clip>)
Bones get the names the game code uses (Hips, Spine, Chest, UpperChest, Neck, Head, LeftShoulder, LeftArm, LeftForeArm,
LeftHand, LeftHandFinger.., LeftUpLeg, LeftLeg, LeftFoot, LeftToeBase and the right side); the thighs hang from the hips.
Retargeting: each bone copies the source bone's turn from its T-pose, then is turned so it points the same way as the source.
"""
import bpy, sys, os, json, math
from mathutils import Matrix, Vector, Quaternion

HERE = os.path.dirname(os.path.abspath(__file__))
X = os.path.join(HERE, '..', 'games', 'Assets for Games', 'extracted').replace('\\', '/') + '/'
AV = X + 'rocketbox/avatars/'
OUT = X + 'ndt-people/'
TMP = OUT + 'tex/'
os.makedirs(TMP, exist_ok=True)
args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
PREV = args[0] if args else None
SEL = json.load(open(X + 'rocketbox/selection.json'))
# outfits the player can wear get sharper textures
PLAYER = {'skaterM', 'skaterF', 'adventurer', 'criminal', 'cyborg', 'civ5', 'civ6', 'gangPurple'}
TRIS = 4500

SIDE = {'L': 'Left', 'R': 'Right'}
def game_name(n):
    s = n.replace('Bip01 ', '')
    fixed = {'Pelvis': 'Hips', 'Spine': 'Spine', 'Spine1': 'Chest', 'Spine2': 'UpperChest', 'Neck': 'Neck', 'Head': 'Head'}
    if s in fixed: return fixed[s]
    p = s.split(' ')
    if len(p) == 2 and p[0] in SIDE:
        part = {'Clavicle': 'Shoulder', 'UpperArm': 'Arm', 'Forearm': 'ForeArm', 'Hand': 'Hand', 'Thigh': 'UpLeg', 'Calf': 'Leg',
                'Foot': 'Foot', 'Toe0': 'ToeBase'}.get(p[1])
        if part: return SIDE[p[0]] + part
        if p[1].startswith('Finger'): return SIDE[p[0]] + 'Hand' + p[1]
    return 'Face_' + s.replace(' ', '_')

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)

def apply_all():
    bpy.ops.object.select_all(action='SELECT')
    bpy.context.view_layer.objects.active = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

def load_avatar(name):
    reset()
    bpy.ops.import_scene.fbx(filepath=AV + name + '/' + name + '.fbx')
    for o in list(bpy.data.objects):
        if o.type == 'EMPTY': bpy.data.objects.remove(o)
    for a in list(bpy.data.actions): bpy.data.actions.remove(a)
    arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
    apply_all()
    arm.name = 'Rig'; arm.data.name = 'Rig'
    for b in arm.data.bones: b.name = game_name(b.name)
    # thighs: from the spine (3ds Max Biped) to the hips
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode='EDIT')
    for s in ('Left', 'Right'):
        arm.data.edit_bones[s + 'UpLeg'].parent = arm.data.edit_bones['Hips']
    bpy.ops.object.mode_set(mode='OBJECT')
    return arm

def small_tex(path, size, name):
    from bpy_extras.image_utils import load_image
    im = bpy.data.images.load(path)
    alpha = False
    if im.channels == 4:
        px = im.pixels[:]
        alpha = min(px[3::4][::97]) < 0.95
    if max(im.size) > size: im.scale(size, size)
    p = TMP + name + ('.png' if alpha else '.jpg')
    im.filepath_raw = p
    im.file_format = 'PNG' if alpha else 'JPEG'
    if alpha: im.save(filepath=p)
    else: im.save(filepath=p, quality=85)
    out = bpy.data.images.load(p)
    return out, alpha

def setup_materials(name, sid):
    tex = AV + name + '/Textures/'
    files = os.listdir(tex)
    size = 1024 if sid in PLAYER else 512
    for m in list(bpy.data.materials):
        key = m.name.split('_', 1)[1] if '_' in m.name else m.name  # m220_body -> body
        key = key.replace('equpiment', 'equipment')
        f = next((x for x in files if x.lower().startswith(m.name.lower().split('_')[0]) and key.lower() in x.lower() and 'color' in x.lower()), None)
        if not f: f = next((x for x in files if key.lower() in x.lower()), None)
        nt = m.node_tree
        for n in list(nt.nodes):
            if n.type != 'OUTPUT_MATERIAL': nt.nodes.remove(n)
        out = next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL')
        b = nt.nodes.new('ShaderNodeBsdfPrincipled'); nt.links.new(b.outputs[0], out.inputs[0])
        b.inputs['Roughness'].default_value = 0.75; b.inputs['Metallic'].default_value = 0.0
        if not f:
            print('NO TEXTURE', name, m.name); continue
        img, alpha = small_tex(tex + f, size if 'opac' not in f else 256, sid + '-' + key)
        t = nt.nodes.new('ShaderNodeTexImage'); t.image = img
        nt.links.new(t.outputs['Color'], b.inputs['Base Color'])
        if alpha: nt.links.new(t.outputs['Alpha'], b.inputs['Alpha'])
        m.name = sid + '-' + key + ('-cutout' if alpha else '')

def decimate(mesh):
    tris = sum(len(p.vertices) - 2 for p in mesh.data.polygons)
    if tris <= TRIS: return tris
    m = mesh.modifiers.new('cut', 'DECIMATE'); m.ratio = TRIS / tris
    bpy.context.view_layer.objects.active = mesh
    bpy.ops.object.modifier_move_to_index(modifier='cut', index=0)
    bpy.ops.object.modifier_apply(modifier='cut')
    return sum(len(p.vertices) - 2 for p in mesh.data.polygons)

def export(path, objs, anims):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    kw = dict(filepath=path, export_format='GLB', use_selection=True, export_yup=True, export_apply=False, export_cameras=False,
              export_lights=False, export_image_format='AUTO', export_animations=anims, export_skins=True, export_morph=False,
              export_vertex_color='NONE')
    if anims:
        kw.update(export_animation_mode='ACTIONS', export_force_sampling=True, export_optimize_animation_size=True,
                  export_anim_single_armature=True, export_reset_pose_bones=True, export_def_bones=False)
    else:
        kw.update(export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=7,
                  export_draco_position_quantization=14, export_draco_normal_quantization=10, export_draco_texcoord_quantization=12,
                  export_draco_generic_quantization=12)
    bpy.ops.export_scene.gltf(**kw)

def preview(sid, objs):
    if not PREV: return
    sc = bpy.context.scene
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
    cam.location = (0.9, -3.2, 1.2); cam.rotation_euler = (Vector((0, 0, 0.9)) - cam.location).to_track_quat('-Z', 'Y').to_euler()
    sc.render.engine = 'BLENDER_WORKBENCH'; sc.display.shading.light = 'STUDIO'; sc.display.shading.color_type = 'TEXTURE'
    sc.render.resolution_x, sc.render.resolution_y = 200, 300
    sc.render.filepath = PREV + sid + '.png'
    bpy.ops.render.render(write_still=True)

# ---------------- avatars ----------------
info = {}
# CLIPS_ONLY=1 skips the avatars and only redoes the clips
for sid, (cat, name) in ([] if os.environ.get('CLIPS_ONLY') else SEL.items()):
    arm = load_avatar(name)
    mesh = next(o for o in bpy.data.objects if o.type == 'MESH')
    mesh.name = sid + '-body'
    setup_materials(name, sid)
    tris = decimate(mesh)
    mn = min((mesh.matrix_world @ Vector(c)).z for c in mesh.bound_box); mx = max((mesh.matrix_world @ Vector(c)).z for c in mesh.bound_box)
    info[sid] = {'avatar': name, 'tris': tris, 'height': round(mx - mn, 3), 'female': name.startswith(('Female', 'Business_Female'))}
    preview(sid, [arm, mesh])
    export(OUT + sid + '.glb', [arm, mesh], False)
    print('AVATAR', sid, name, tris)
if info: json.dump(info, open(OUT + 'info.json', 'w'), indent=1)

# ---------------- clips: Universal Animation Library -> Rocketbox ----------------
CLIPS = {'idle': 'Idle_Loop', 'walk': 'Walk_Loop', 'run': 'Jog_Fwd_Loop', 'jump': 'Jump_Start', 'shoot': 'Pistol_Aim_Neutral',
         'punch': 'Punch_Cross', 'kick': 'Punch_Jab', 'attack': 'Punch_Jab', 'death': 'Death01', 'crouch': 'Crouch_Idle_Loop',
         'sit': 'Sitting_Idle_Loop'}  # sit: riders on Frontier Town's horses and carts (the legs are spread in the game)
# target bone: (source bone, target bone it points at, source bone it points at)
MAP = {'Hips': ('pelvis', None, None), 'Spine': ('spine_01', 'Chest', 'spine_02'), 'Chest': ('spine_02', 'UpperChest', 'spine_03'),
       'UpperChest': ('spine_03', 'Neck', 'neck_01'), 'Neck': ('neck_01', 'Head', 'Head'), 'Head': ('Head', None, None)}
for s, u in (('Left', 'l'), ('Right', 'r')):
    MAP.update({
        s + 'Shoulder': ('clavicle_' + u, s + 'Arm', 'upperarm_' + u), s + 'Arm': ('upperarm_' + u, s + 'ForeArm', 'lowerarm_' + u),
        s + 'ForeArm': ('lowerarm_' + u, s + 'Hand', 'hand_' + u), s + 'Hand': ('hand_' + u, s + 'HandFinger2', 'middle_01_' + u),
        s + 'UpLeg': ('thigh_' + u, s + 'Leg', 'calf_' + u), s + 'Leg': ('calf_' + u, s + 'Foot', 'foot_' + u),
        s + 'Foot': ('foot_' + u, s + 'ToeBase', 'ball_' + u), s + 'ToeBase': ('ball_' + u, None, None)})
    for k, f in enumerate(('thumb', 'index', 'middle', 'ring', 'pinky')):
        a, b, c = s + 'HandFinger%d' % k, s + 'HandFinger%d1' % k, s + 'HandFinger%d2' % k
        MAP[a] = ('%s_01_%s' % (f, u), b, '%s_02_%s' % (f, u))
        MAP[b] = ('%s_02_%s' % (f, u), c, '%s_03_%s' % (f, u))
        MAP[c] = ('%s_03_%s' % (f, u), None, None)

def retarget(avatar, out_path, prefix=''):
    arm = load_avatar(avatar)
    for o in [o for o in bpy.data.objects if o.type == 'MESH']: bpy.data.objects.remove(o)
    bpy.ops.import_scene.gltf(filepath=X + 'ual/UAL1_Standard.glb')
    src = next(o for o in bpy.data.objects if o.type == 'ARMATURE' and o != arm)
    for o in [o for o in bpy.data.objects if o.type == 'MESH']: bpy.data.objects.remove(o)
    sc = bpy.context.scene
    acts = {a.name: a for a in bpy.data.actions}
    def src_pose(act, frame):
        src.animation_data.action = act
        if hasattr(src.animation_data, 'action_slot') and act.slots: src.animation_data.action_slot = act.slots[0]
        sc.frame_set(int(frame)); bpy.context.view_layer.update()
        return {pb.name: src.matrix_world @ pb.matrix for pb in src.pose.bones}
    # the source should face the same way as the target (-Y): turn it if its toes point to +Y
    ref = src_pose(acts['A_TPose'], acts['A_TPose'].frame_range[0])
    if (ref['ball_l'].translation - ref['foot_l'].translation).y > 0:
        src.rotation_euler.z += math.pi
        bpy.context.view_layer.update()
        ref = src_pose(acts['A_TPose'], acts['A_TPose'].frame_range[0])
    bones = arm.data.bones
    order = [b for b in bones]  # parents come before children
    order.sort(key=lambda b: len(b.parent_recursive))
    rest_rel = {b.name: (b.parent.matrix_local.inverted() @ b.matrix_local) if b.parent else b.matrix_local.copy() for b in bones}
    def local_point(b, nb):  # head of nb in b's rest space
        return (bones[b].matrix_local.inverted() @ bones[nb].matrix_local.translation)
    vloc = {t: local_point(t, m[1]) for t, m in MAP.items() if m[1] and t in bones and m[1] in bones}

    def solve(pose, tref, sref, hips_ofs):
        world = {}
        for b in order:
            n = b.name
            base = (world[b.parent.name] @ rest_rel[n]) if b.parent else rest_rel[n].copy()
            if n not in MAP or MAP[n][0] not in pose:
                world[n] = base; continue
            s, tn, sn = MAP[n]
            if tref is None:
                R = base.to_3x3()
            else:
                delta = pose[s].to_3x3() @ sref[s].to_3x3().inverted()
                R = delta @ tref[n]
            if n in vloc and sn in pose:
                cur = R @ vloc[n]
                want = pose[sn].translation - pose[s].translation
                if cur.length > 1e-6 and want.length > 1e-6:
                    R = cur.normalized().rotation_difference(want.normalized()).to_matrix() @ R
            head = base.translation.copy()
            if not b.parent and hips_ofs is not None: head = head + hips_ofs
            world[n] = Matrix.Translation(head) @ R.to_4x4()
        return world
    tref_w = solve(ref, None, None, None)
    tref = {n: m.to_3x3() for n, m in tref_w.items()}
    k = bones['Hips'].head_local.z / ref['pelvis'].translation.z
    for game, srcname in CLIPS.items():
        act_src = acts[srcname]
        f0, f1 = int(act_src.frame_range[0]), int(act_src.frame_range[1])
        act = bpy.data.actions.new(prefix + game); act.use_fake_user = True
        arm.animation_data_create(); arm.animation_data.action = act
        for f in range(f0, f1 + 1):
            pose = src_pose(act_src, f)
            ofs = (pose['pelvis'].translation - ref['pelvis'].translation) * k
            if game != 'death': ofs.x = ofs.y = 0  # in place: the game moves people itself
            W = solve(pose, tref, ref, ofs)
            for b in order:
                n = b.name
                if n not in MAP: continue
                pb = arm.pose.bones[n]
                basis = rest_rel[n].inverted() @ ((W[b.parent.name].inverted() @ W[n]) if b.parent else W[n])
                pb.rotation_mode = 'QUATERNION'
                pb.rotation_quaternion = basis.to_quaternion()
                pb.keyframe_insert('rotation_quaternion', frame=f - f0 + 1)
                if not b.parent:
                    pb.location = basis.translation
                    pb.keyframe_insert('location', frame=f - f0 + 1)
        print('CLIP', avatar, game, f1 - f0 + 1, 'frames')
    arm.animation_data.action = None
    for pb in arm.pose.bones: pb.rotation_quaternion = Quaternion(); pb.location = Vector()
    bpy.data.objects.remove(src)
    for a in list(bpy.data.actions):
        if a.name[len(prefix):] not in CLIPS or not a.name.startswith(prefix): bpy.data.actions.remove(a)
    export(out_path, [arm], True)

retarget('Male_Adult_02', OUT + 'clips-m.glb')
retarget('Female_Adult_05', OUT + 'clips-f.glb', 'f_')
print('ALL DONE')
