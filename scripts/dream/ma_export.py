"""Aditi's mother for the opening dream (the saree avatar: Mixamo-named rig, ARKit face shapes), made
the way scripts/road/kabir_export.py made Kabir (then glb_unrotate.py on the result), plus: the textures relinked from <texdir> (the FBX
points at a deleted temp folder) and the roughness/metal maps it never shipped dropped. Same as Kabir: transforms
applied (metres, feet on 0, facing -Y), fingers renamed to the kit's MakeHuman names (finger1 = thumb ..
finger5 = little) with a metacarpal bone added under each finger's root, the forearm's last twist bone
named lowerarm02. Writes <out>.glb and a front render."""
import bpy, sys, mathutils, json
argv = sys.argv[sys.argv.index('--') + 1:]
fbx, texdir, out = argv[:3]
import os
V = mathutils.Vector
bpy.ops.wm.read_homefile(use_empty=True)
bpy.ops.import_scene.fbx(filepath=fbx)
sc = bpy.context.scene
files = {os.path.splitext(f)[0].lower(): os.path.join(texdir, f) for f in os.listdir(texdir)}
for m in bpy.data.materials:
    if not m.use_nodes: continue
    for n in list(m.node_tree.nodes):
        if n.type != 'TEX_IMAGE' or not n.image: continue
        st = os.path.splitext(os.path.basename(n.image.filepath or n.image.name))[0].lower()
        hit = files.get(st) or next((p for k, p in files.items() if k.startswith(st) or st.startswith(k)), None)
        if not hit:
            hit = next((p for k, p in files.items() if k.startswith(st[:14]) and ('color' in k) == ('color' in st)), None)
        if hit and not any(x in st for x in ('roughness', 'metallic', '_ao_')):
            n.image.filepath = hit; n.image.reload(); print('TEX', m.name, st, '->', os.path.basename(hit))
        else:
            print('DROP', m.name, st); m.node_tree.nodes.remove(n)
arm = next(o for o in sc.objects if o.type == 'ARMATURE')
meshes = [o for o in sc.objects if o.type == 'MESH']
print('ARM', arm.name, 'loc', tuple(arm.location), 'rot', tuple(arm.rotation_euler), 'scale', tuple(arm.scale))
for o in sc.objects:
    o.select_set(o.type in ('ARMATURE', 'MESH'))
bpy.context.view_layer.objects.active = arm
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
bpy.context.view_layer.update()
pts = [o.matrix_world @ v.co for o in meshes for v in o.data.vertices]
lo = V([min(p[i] for p in pts) for i in range(3)]); hi = V([max(p[i] for p in pts) for i in range(3)])
print('BBOX', tuple(round(x, 3) for x in lo), tuple(round(x, 3) for x in hi))
head = arm.matrix_world @ arm.data.bones['Head'].head_local
eye = arm.matrix_world @ arm.data.bones['LeftEye'].head_local
print('HEAD', tuple(round(x, 3) for x in head), 'EYE', tuple(round(x, 3) for x in eye))

NAMES = {'Thumb': 1, 'Index': 2, 'Middle': 3, 'Ring': 4, 'Pinky': 5}
bpy.ops.object.mode_set(mode='EDIT')
eb = arm.data.edit_bones
for side, s in (('Left', 'L'), ('Right', 'R')):
    hand = eb[f'{side}Hand']
    for f, i in NAMES.items():
        for k in (1, 2, 3):
            b = eb.get(f'{side}Hand{f}{k}')
            if b: b.name = f'finger{i}_{k}_{s}'
        e4 = eb.get(f'{side}Hand{f}4')
        if e4: e4.name = f'finger{i}_4_{s}'
        if i >= 2:
            root = eb[f'finger{i}_1_{s}']
            m = eb.new(f'metacarpal{i - 1}_{s}')
            m.head = hand.head.copy(); m.tail = root.head.copy()
            m.roll = 0; m.parent = hand; m.use_deform = False
            root.use_connect = False
            root.parent = m
    fa2 = eb.get(f'{side}ForeArm2')
    if fa2: fa2.name = f'lowerarm02_{s}'
bpy.ops.object.mode_set(mode='OBJECT')
# the meshes' weight groups by the same names (renaming an edit bone from python leaves them behind,
# and the exporter then drops them: the fingers would ride the hand as one rigid mitt)
REN = {}
for side, s in (('Left', 'L'), ('Right', 'R')):
    for f, i in NAMES.items():
        for k in (1, 2, 3, 4):
            REN[f'{side}Hand{f}{k}'] = f'finger{i}_{k}_{s}'
    REN[f'{side}ForeArm2'] = f'lowerarm02_{s}'
for o in meshes:
    for g in o.vertex_groups:
        if g.name in REN: g.name = REN[g.name]
# the kurta's cuff follows the hand, never a finger (thumb weights on the sleeve smeared it over the knuckles)
for o in meshes:
    if not o.name.startswith('outfit_top'): continue
    gi = {g.index: g.name for g in o.vertex_groups}
    for side, s in (('Left', 'L'), ('Right', 'R')):
        hg = o.vertex_groups.get(f'{side}Hand') or o.vertex_groups.new(name=f'{side}Hand')
        for v in o.data.vertices:
            moved = 0.0
            for g in list(v.groups):
                n = gi[g.group]
                if n.startswith('finger') and n.endswith('_' + s) and g.weight > 0:
                    moved += g.weight; g.weight = 0
            if moved: hg.add([v.index], moved, 'ADD')
print('BONES', len(arm.data.bones), sorted(b.name for b in arm.data.bones if 'finger' in b.name or 'meta' in b.name or 'arm' in b.name.lower())[:60])
for o in meshes:
    print('MESH', o.name, len(o.data.vertices), 'keys', len(o.data.shape_keys.key_blocks) if o.data.shape_keys else 0,
          [k.name for k in o.data.shape_keys.key_blocks][:8] if o.data.shape_keys else '')
bpy.ops.export_scene.gltf(filepath=out + '.glb', export_format='GLB', export_skins=True, export_morph=True,
    export_morph_normal=False, export_animations=False, export_image_format='WEBP',
    export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=6, export_yup=True)
sc.render.engine = 'BLENDER_WORKBENCH'; sc.display.shading.color_type = 'TEXTURE'
sc.render.resolution_x, sc.render.resolution_y = 500, 800
cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); sc.collection.objects.link(cam); sc.camera = cam
cam.data.type = 'ORTHO'; cam.data.ortho_scale = (hi.z - lo.z) * 1.1
c = (lo + hi) / 2
cam.location = (c.x, c.y - 5, c.z); cam.rotation_euler = (V((0, 5, 0))).to_track_quat('-Z', 'Y').to_euler()
sc.render.filepath = out + '_front.png'
bpy.ops.render.render(write_still=True)
print('DONE')
