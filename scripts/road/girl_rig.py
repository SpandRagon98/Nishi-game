"""The new Aditi (kurti and jeans) on the Chapter 1 cast skeleton (same bone names and frames, so the
posing kit drives her as it drove the old model). Joints refit into the new body from measured
landmarks, bone-heat weights on the body, the clothes take the body's weights by nearest surface.
Fingers frozen (the sculpted hand rides the hand bone), the face rides the head bone.
Writes: <out>.glb (her, rest pose), <out>_bag.glb (the sling bag alone, static, origin at its centre),
<out>.blend, and test renders of a seated pose."""
import bpy, bmesh, sys, mathutils, math, json
argv = sys.argv[sys.argv.index('--') + 1:]
fbx, oldglb, out = argv[:3]
V = mathutils.Vector
bpy.ops.wm.read_homefile(use_empty=True)
sc = bpy.context.scene

# ---- the new body, scaled to the old cast's height (nose 1.507), feet on z = 0
bpy.ops.import_scene.fbx(filepath=fbx)
S = 0.82
new = [o for o in sc.objects if o.type == 'MESH']
for o in new:
    o.matrix_world = mathutils.Matrix.Translation((0, 0, 1.0 * S)) @ mathutils.Matrix.Scale(S, 4) @ o.matrix_world
    o.select_set(True)
bpy.context.view_layer.objects.active = new[0]
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
for o in new:
    o.parent = None
for o in [o for o in sc.objects if o.type != 'MESH']:
    bpy.data.objects.remove(o)
# weld seam splits (skinning walks the surface)
for o in new:
    bm = bmesh.new(); bm.from_mesh(o.data)
    n0 = len(bm.verts)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bm.to_mesh(o.data); bm.free()
    print('WELD', o.name, n0, '->', len(o.data.vertices))
body = next(o for o in new if 'Source' in o.name)
BAG = ('Leather sling bag', 'Envelope flap', 'Clasp leather', 'Sling bag |')
bag = [o for o in new if o.name.startswith(BAG)]
clothes = [o for o in new if o is not body and o not in bag]

# ---- the old skeleton
before = set(sc.objects)
bpy.ops.import_scene.gltf(filepath=oldglb)
imported = [o for o in sc.objects if o not in before]
arm = next(o for o in imported if o.type == 'ARMATURE')
for o in imported:
    if o is not arm:
        bpy.data.objects.remove(o)
arm.name = 'Aditi_RIG'
print('ARM matrix identity', arm.matrix_world == mathutils.Matrix.Identity(4))

# ---- refit: landmarks measured on the new body (ortho grids, metres)
L = {
    'L': dict(S=V((0.140, 0.02, 1.29)), W=V((0.222, 0.05, 0.835)), T=V((0.225, 0.03, 0.73)),
              H=V((0.085, 0.02, 0.86)), K=V((0.10, -0.05, 0.47)), A=V((0.087, 0.0, 0.095))),
    'R': dict(S=V((-0.128, 0.02, 1.29)), W=V((-0.195, 0.07, 0.85)), T=V((-0.20, 0.06, 0.74)),
              H=V((-0.085, 0.02, 0.86)), K=V((-0.075, -0.04, 0.47)), A=V((-0.067, 0.0, 0.095))),
}
for s, d in L.items():
    sw = d['W'] - d['S']
    d['E'] = d['S'] + sw * 0.524 + V((0, 0.02, 0))

bpy.context.view_layer.objects.active = arm
bpy.ops.object.mode_set(mode='EDIT')
eb = arm.data.edit_bones
old = {b.name: (b.head.copy(), b.tail.copy(), b.z_axis.copy()) for b in eb}
def seg(a0, b0, a1, b1, scale=True):
    d0, d1 = b0 - a0, b1 - a0 if False else b1 - a1
    R = d0.rotation_difference(d1).to_matrix()
    k = d1.length / d0.length if scale else 1.0
    return lambda p: a1 + R @ ((p - a0) * k), R

def side_of(name):
    if name.endswith('_L') or name.startswith('Left'): return 'L'
    if name.endswith('_R') or name.startswith('Right'): return 'R'
    return None

moves = {}
for s in 'LR':
    P = 'Left' if s == 'L' else 'Right'
    d = L[s]
    o = lambda n: old[n][0]
    upper = seg(o(f'{P}Arm'), o(f'{P}ForeArm'), d['S'], d['E'])
    fore = seg(o(f'{P}ForeArm'), o(f'{P}Hand'), d['E'], d['W'])
    hend_old = old[f'finger3_3_{s}'][1]
    hand = seg(o(f'{P}Hand'), hend_old, d['W'], d['T'], scale=False)
    thigh = seg(o(f'{P}UpLeg'), o(f'{P}Leg'), d['H'], d['K'])
    shin = seg(o(f'{P}Leg'), o(f'{P}Foot'), d['K'], d['A'])
    dA = d['A'] - o(f'{P}Foot')
    foot = (lambda p, dA=dA: p + dA, mathutils.Matrix.Identity(3))
    for n in old:
        if side_of(n) != s: continue
        if n in (f'{P}Arm', f'upperarm02_{s}'): moves[n] = upper
        elif n in (f'{P}ForeArm', f'lowerarm02_{s}'): moves[n] = fore
        elif n == f'{P}Hand' or n.startswith(('finger', 'metacarpal')): moves[n] = hand
        elif n in (f'{P}UpLeg', f'upperleg02_{s}'): moves[n] = thigh
        elif n in (f'{P}Leg', f'lowerleg02_{s}'): moves[n] = shin
        elif n == f'{P}Foot' or n.startswith('toe'): moves[n] = foot
for b in eb:
    if b.use_connect: b.use_connect = False
for n, (f, R) in moves.items():
    h, t, z = old[n]
    b = eb[n]
    b.head = f(h); b.tail = f(t)
    b.align_roll(R @ z)
for s in 'LR':
    P = 'Left' if s == 'L' else 'Right'
    eb[f'shoulder01_{s}'].tail = L[s]['S']
    eb[f'shoulder01_{s}'].align_roll(old[f'shoulder01_{s}'][2])
    eb[f'pelvis_{s}'].tail = L[s]['H']
    eb[f'pelvis_{s}'].align_roll(old[f'pelvis_{s}'][2])
bpy.ops.object.mode_set(mode='OBJECT')

# ---- skin: bone heat on the body, only deforming bones that should carry it
FACE = set()
def under(n, root):
    b = arm.data.bones[n]
    while b:
        if b.name == root: return True
        b = b.parent
    return False
for b in arm.data.bones:
    if under(b.name, 'Head') and b.name != 'Head': FACE.add(b.name)
    if b.name.startswith(('finger', 'metacarpal', 'toe')): FACE.add(b.name)
    if b.name.startswith(('Kurti_', 'Bag', 'CTRL_')): FACE.add(b.name)
for b in arm.data.bones:
    b.use_deform = b.name not in FACE
bpy.ops.object.select_all(action='DESELECT')
body.select_set(True); arm.select_set(True)
bpy.context.view_layer.objects.active = arm
bpy.ops.object.parent_set(type='ARMATURE_AUTO')
unw = sum(1 for v in body.data.vertices if not any(g.weight > 1e-4 for g in v.groups))
print('BODY unweighted', unw, 'of', len(body.data.vertices))

# keep the arm weights on the arm: a vertex near the torso's side stays with the torso
ARMB = {f'{P}{n}' for P in ('Left', 'Right') for n in ('Arm', 'ForeArm', 'Hand')} | {f'{n}_{s}' for s in 'LR' for n in ('upperarm02', 'lowerarm02')}
def seg_dist(p, a, b):
    ab = b - a; t = max(0, min(1, (p - a).dot(ab) / ab.length_squared))
    return (p - (a + ab * t)).length
gi = {g.index: g.name for g in body.vertex_groups}
cut = 0
for v in body.data.vertices:
    p = v.co
    s = 'L' if p.x > 0 else 'R'
    d = L[s]
    da = min(seg_dist(p, d['S'], d['E']), seg_dist(p, d['E'], d['W']), seg_dist(p, d['W'], d['T']))
    if da > 0.075 or p.z > 1.33:   # beyond an arm's radius: not the arm
        for g in list(v.groups):
            if gi[g.group] in ARMB and g.weight > 0:
                g.weight = 0; cut += 1
print('ARM WEIGHT CUT', cut)


# the clothes: the body's weights by nearest surface; skirts and jeans never follow the arms
for o in clothes:
    o.select_set(False)
for o in clothes:
    for g in body.vertex_groups:
        if g.name not in o.vertex_groups: o.vertex_groups.new(name=g.name)
    m = o.modifiers.new('dt', 'DATA_TRANSFER')
    m.object = body; m.use_vert_data = True; m.data_types_verts = {'VGROUP_WEIGHTS'}
    m.vert_mapping = 'POLYINTERP_NEAREST'
    m.layers_vgroup_select_src = 'ALL'; m.layers_vgroup_select_dst = 'NAME'
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.datalayer_transfer(modifier='dt') if False else None
    bpy.ops.object.modifier_apply(modifier='dt')
    gi2 = {g.index: g.name for g in o.vertex_groups}
    if not o.name.startswith('Crossbody'):
        for v in o.data.vertices:
            for g in v.groups:
                if gi2[g.group] in ARMB: g.weight = 0
    # the kurti's skirt hangs from the hips over the thighs: below the hip it goes with the thigh
    # (seated, it lies along the lap), blended across the middle
    if o.name.startswith('Kurti'):
        for nm in ('LeftUpLeg', 'RightUpLeg'):
            if nm not in o.vertex_groups: o.vertex_groups.new(name=nm)
        gL, gR = o.vertex_groups['LeftUpLeg'], o.vertex_groups['RightUpLeg']
        for v in o.data.vertices:
            t = max(0.0, min(1.0, (0.95 - v.co.z) / 0.16)); t = t * t * (3 - 2 * t)
            if t <= 0: continue
            for g in v.groups:
                g.weight *= (1 - t)
            l = max(0.0, min(1.0, (v.co.x + 0.03) / 0.06))
            gL.add([v.index], t * l, 'ADD'); gR.add([v.index], t * (1 - l), 'ADD')
    am = o.modifiers.new('arm', 'ARMATURE'); am.object = arm
    o.parent = arm

# (the left hand's fingertips are fused into the thigh in the source sculpt; the left hand stays with
# the forearm, and the scenes keep it under the bag)

for o in [body] + clothes:
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.vertex_group_normalize_all(lock_active=False)
    bpy.ops.object.vertex_group_limit_total(limit=4)
    bpy.ops.object.vertex_group_normalize_all(lock_active=False)

# ---- the bag, alone: its centre to the origin
bagc = sum((v.co for o in bag for v in o.data.vertices), V()) / sum(len(o.data.vertices) for o in bag)
print('BAG centre', tuple(round(c, 3) for c in bagc))
for o in bag:
    o.data.transform(mathutils.Matrix.Translation(-bagc))
    o.location = (0, 0, 0)

bpy.ops.wm.save_as_mainfile(filepath=out + '.blend')

def export(objs, path, skin):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_apply=False,
        export_skins=skin, export_morph=False, export_animations=False, export_image_format='WEBP',
        export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=6, export_yup=True)
# her (rest pose)
for o in bag: o.hide_set(True)
export([arm, body] + clothes, out + '.glb', True)
for o in bag: o.hide_set(False)
export(bag, out + '_bag.glb', False)

# ---- seated test: thighs forward, knees down, hands to the lap, rendered from her eyes and the side
for o in bag:
    o.data.transform(mathutils.Matrix.Translation((0.02, -0.30, 0.66)))
pb = arm.pose.bones
def rot(n, axis, deg):
    b = pb[n]; b.rotation_mode = 'XYZ'
    e = list(b.rotation_euler); e['XYZ'.index(axis)] += math.radians(deg); b.rotation_euler = e
for s, sg in (('Left', 1), ('Right', -1)):
    rot(f'{s}UpLeg', 'X', -72); rot(f'{s}Leg', 'X', 80)
bpy.context.view_layer.update()
# arms: an IK to a point in the lap
for s, x in (('Left', 0.06), ('Right', -0.08)):
    c = pb[f'{s}Hand'].constraints.new('IK')
    tgt = bpy.data.objects.new(f'tgt{s}', None); sc.collection.objects.link(tgt)
    tgt.location = (x, -0.28, 0.67)
    c.target = tgt; c.chain_count = 5
bpy.context.view_layer.update()
sc.render.engine = 'BLENDER_WORKBENCH'
sc.display.shading.color_type = 'TEXTURE'
sc.render.resolution_x, sc.render.resolution_y = 800, 600
cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); sc.collection.objects.link(cam); sc.camera = cam
for name, loc, look, lens in (('eyes', (0.03, -0.12, 1.30), (0.0, -0.33, 0.62), 22),
                             ('side', (-1.6, -0.6, 0.9), (0, -0.15, 0.75), 35),
                             ('front', (0.3, -1.6, 1.0), (0, -0.15, 0.75), 35)):
    cam.location = loc; cam.data.lens = lens; cam.data.clip_start = 0.05
    cam.rotation_euler = (V(look) - V(loc)).to_track_quat('-Z', 'Y').to_euler()
    sc.render.filepath = out + f'_sit_{name}.png'
    bpy.ops.render.render(write_still=True)
    if name == 'eyes':
        for o in clothes:
            if o.name.startswith('Kurti'): o.hide_render = True
        sc.render.filepath = out + '_sit_eyes_nokurti.png'
        bpy.ops.render.render(write_still=True)
        for o in clothes: o.hide_render = False
print('DONE')
