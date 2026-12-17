"""Neon Trio Match: the Quaternius Ultimate Animated Animals as small static models (posed in their Idle clip, no bones, no clips).

Run with Blender 5 (headless), from the repo root:
    "C:/Program Files/Blender Foundation/Blender 5.0/blender.exe" -b --factory-startup --python scripts/ntm_animals_blender.py
Reads  games/Assets for Games/extracted/animals-all/Ultimate Animated Animals - July 2021/glTF/<Name>.gltf
Writes games/Assets for Games/extracted/ntm-animals/<Name>.glb, packed by scripts/pack_models.py ntm.
"""
import os

import bpy

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "games", "Assets for Games", "extracted", "animals-all", "Ultimate Animated Animals - July 2021", "glTF")
OUT = os.path.join(ROOT, "games", "Assets for Games", "extracted", "ntm-animals")
NAMES = ["Alpaca", "Bull", "Cow", "Deer", "Donkey", "Fox", "Horse", "Husky", "ShibaInu", "Stag", "Wolf"]

os.makedirs(OUT, exist_ok=True)
for name in NAMES:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(SRC, name + ".gltf"))
    arm = next((o for o in bpy.context.scene.objects if o.type == "ARMATURE"), None)
    if arm and arm.animation_data:
        idle = bpy.data.actions.get("Idle") or next((a for a in bpy.data.actions if a.name.startswith("Idle")), None)
        if idle:
            arm.animation_data.action = idle
            if hasattr(arm.animation_data, "action_slot") and idle.slots:
                arm.animation_data.action_slot = idle.slots[0]
        bpy.context.scene.frame_set(1)
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    for m in meshes:
        bpy.context.view_layer.objects.active = m
        for mod in list(m.modifiers):
            if mod.type == "ARMATURE":
                bpy.ops.object.modifier_apply(modifier=mod.name)
        m.parent_type = "OBJECT"
        mw = m.matrix_world.copy()
        m.parent = None
        m.matrix_world = mw
        for vg in list(m.vertex_groups):
            m.vertex_groups.remove(vg)
    for o in list(bpy.context.scene.objects):
        if o.type != "MESH":
            bpy.data.objects.remove(o, do_unlink=True)
    for a in list(bpy.data.actions):
        bpy.data.actions.remove(a)
    bpy.ops.object.select_all(action="SELECT")
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    meshes[0].name = name
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, name + ".glb"), export_format="GLB", export_animations=False,
                              export_skins=False, export_apply=True)
    print("wrote", name)
