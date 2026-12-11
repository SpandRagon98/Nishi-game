"""Adult Aditi for the opening dream, from chinese-female-bikini-rigged.zip (one textured body, T-pose,
its own 27-bone skeleton), dressed and put on the cast skeleton taken from aditi2.glb (fitted to her joints, her own skin weights
kept: the main bones share names) so the posing kit (person.tsx) drives her as it drove aditi2. aditi2 itself is not touched.

  blender -b --python scripts/dream/aditi4_build.py -- <bikini.fbx> <textures dir> <aditi2.glb> <out prefix>

Her clothes are cut from her own body: a cotton T-shirt (short sleeves, hem at the hip) and pyjama
trousers (waist to ankle), pushed out off the skin, smoothed, a little looser below the bust, skinned
as the body is; the skin they cover is deleted (nothing pokes through). Writes <out>.glb, <out>_lids.json
(the eyelid lookup), <out>.blend and test renders.
Landmarks: her joints are her own skeleton's (the FBX's); her eyes were measured on a 1200 px ortho
close-up (source units, -y is her front)."""
import bpy, bmesh, sys, os, math, json, mathutils
from mathutils import Vector as V
from mathutils.bvhtree import BVHTree

fbx, tex, oldglb, out = sys.argv[sys.argv.index('--') + 1:][:4]
bpy.ops.wm.read_homefile(use_empty=True)
sc = bpy.context.scene
S = 1.60 / 1.077          # source height (bare feet) -> 1.60 m
f = lambda x, y, z: V((x * S, y * S, z * S))

# ---- her, at scale, with her own joints read off her skeleton
bpy.ops.import_scene.fbx(filepath=fbx)
src_arm = next(o for o in sc.objects if o.type == 'ARMATURE')
body = next(o for o in sc.objects if o.type == 'MESH')
J = {b.name: (src_arm.matrix_world @ b.head_local, src_arm.matrix_world @ b.tail_local) for b in src_arm.data.bones}
body.name = 'Aditi4'
mw = body.matrix_world.copy()
body.parent = None
body.matrix_world = mathutils.Matrix.Scale(S, 4) @ mw
for o in list(sc.objects):
    o.select_set(o is body)
bpy.context.view_layer.objects.active = body
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
for m in list(body.modifiers):
    body.modifiers.remove(m)
bpy.data.objects.remove(src_arm)
# (her own weights, on bones named as the cast's: kept; they also tell her hair from her back)
headw = {}
for gname in ('Head', 'Neck'):
    g = body.vertex_groups.get(gname)
    if g:
        for v in body.data.vertices:
            for e in v.groups:
                if e.group == g.index and abs(v.co.x) < 0.035:   # (source units: her ponytail, not her trapezius)
                    headw[v.index] = headw.get(v.index, 0) + e.weight

L = {}
for s, P in (('L', 'Left'), ('R', 'Right')):
    j = lambda n, k=0: J[n][k] * S
    L[s] = dict(S=j(f'{P}Arm'), E=j(f'{P}ForeArm'), W=j(f'{P}Hand'), T=j(f'{P}Hand', 1), H=j(f'{P}UpLeg'),
                K=j(f'{P}Leg'), A=j(f'{P}Foot'))
print('JOINTS', {k: tuple(round(c, 3) for c in v) for k, v in L['L'].items()})

# ---- the material: her textures
mat = body.data.materials[0]
nt = mat.node_tree
bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
def img(name, color=True):
    n = nt.nodes.new('ShaderNodeTexImage')
    n.image = bpy.data.images.load(os.path.join(tex, name + '.png'))
    if not color:
        n.image.colorspace_settings.name = 'Non-Color'
    return n
alb = img('albedo')
# (the bikini's teal ties: under her clothes but for a thread at the nape; painted skin, the source file untouched)
import numpy as np
px = np.empty(alb.image.size[0] * alb.image.size[1] * 4, np.float32); alb.image.pixels.foreach_get(px)
px = px.reshape(-1, 4)
teal = (px[:, 2] > px[:, 0] + 0.08) & (px[:, 1] > px[:, 0] + 0.04)
skin = (px[:, 0] > 0.4) & (px[:, 0] > px[:, 1]) & (px[:, 1] > px[:, 2])
px[teal, :3] = np.median(px[skin, :3], axis=0)
print('TEXELS teal', int(teal.sum()))
alb.image.pixels.foreach_set(px.ravel()); alb.image.pack()
nt.links.new(alb.outputs['Color'], bsdf.inputs['Base Color'])
nt.links.new(img('roughness', False).outputs['Color'], bsdf.inputs['Roughness'])
nm = nt.nodes.new('ShaderNodeNormalMap')
nt.links.new(img('normal', False).outputs['Color'], nm.inputs['Color'])
nt.links.new(nm.outputs['Normal'], bsdf.inputs['Normal'])
bsdf.inputs['Metallic'].default_value = 0.0

# ---- her eyes (source units, the ortho close-up): centre x, centre line z, half-width a, upper lid,
# lower lid and crease above/below the centre line
# (up: the top of the painted lashes, so the closing lid takes them with it; cr: the lid skin above them)
EYES = {'L': dict(cx=0.0204, cz=0.9905, a=0.0093, up=0.0050, lo=0.0011, cr=0.0085),
        'R': dict(cx=-0.0197, cz=0.9899, a=0.0095, up=0.0051, lo=0.0014, cr=0.0086)}
bvh = BVHTree.FromObject(body, bpy.context.evaluated_depsgraph_get(), deform=False)
EYE = {}
for s, e in EYES.items():
    c = f(e['cx'], 0, e['cz'])
    hit = bvh.ray_cast(V((c.x, -2.0, c.z)), V((0, 1, 0)))
    EYE[s] = V((c.x, hit[0].y + 0.011, c.z))
    print('EYE', s, tuple(round(v, 4) for v in EYE[s]))

# ---- the cast skeleton (aditi2's), fitted to her joints
before = set(sc.objects)
bpy.ops.import_scene.gltf(filepath=oldglb)
imported = [o for o in sc.objects if o not in before]
arm = next(o for o in imported if o.type == 'ARMATURE')
for o in imported:
    if o is not arm:
        bpy.data.objects.remove(o)
arm.name = 'Aditi_RIG'
bpy.context.view_layer.objects.active = arm
bpy.ops.object.mode_set(mode='EDIT')
eb = arm.data.edit_bones
old = {b.name: (b.head.copy(), b.tail.copy(), b.z_axis.copy()) for b in eb}

def seg(a0, b0, a1, b1, scale=True):
    d0, d1 = b0 - a0, b1 - a1
    R = d0.rotation_difference(d1).to_matrix()
    k = d1.length / d0.length if scale else 1.0
    return (lambda p: a1 + R @ ((p - a0) * k)), R

def side_of(name):
    if name.endswith('_L') or name.startswith('Left'): return 'L'
    if name.endswith('_R') or name.startswith('Right'): return 'R'
    return None

def under(n, root):
    b = arm.data.bones[n]
    while b:
        if b.name == root: return True
        b = b.parent
    return False

# her trunk: the cast's spine scaled onto hers (hips to the eyes), the head and neck moved with it
hipC = (L['L']['H'] + L['R']['H']) / 2
oldhip = (old['LeftUpLeg'][0] + old['RightUpLeg'][0]) / 2
oldeye = (old['LeftEye'][0] + old['RightEye'][0]) / 2
neweye = (EYE['L'] + EYE['R']) / 2
kz = (neweye.z - hipC.z) / (oldeye.z - oldhip.z)
trunk = lambda p: V((p.x, p.y + (neweye.y - oldeye.y) * (p.z - oldhip.z) / (oldeye.z - oldhip.z), hipC.z + (p.z - oldhip.z) * kz))
moves = {}
for n in old:
    if side_of(n) is None or under(n, 'Neck') or n.startswith(('shoulder01', 'pelvis', 'breast', 'clavicle')):
        moves[n] = (trunk, mathutils.Matrix.Identity(3))
for s in 'LR':
    P = 'Left' if s == 'L' else 'Right'
    d = L[s]
    o = lambda n: old[n][0]
    upper = seg(o(f'{P}Arm'), o(f'{P}ForeArm'), d['S'], d['E'])
    fore = seg(o(f'{P}ForeArm'), o(f'{P}Hand'), d['E'], d['W'])
    hand = seg(o(f'{P}Hand'), old[f'finger3_3_{s}'][1], d['W'], d['T'], scale=False)
    thigh = seg(o(f'{P}UpLeg'), o(f'{P}Leg'), d['H'], d['K'])
    shin = seg(o(f'{P}Leg'), o(f'{P}Foot'), d['K'], d['A'])
    dA = d['A'] - o(f'{P}Foot')
    foot = ((lambda p, dA=dA: p + dA), mathutils.Matrix.Identity(3))
    for n in old:
        if side_of(n) != s or under(n, 'Neck') or n in moves: continue
        if n in (f'{P}Arm', f'upperarm02_{s}'): moves[n] = upper
        elif n in (f'{P}ForeArm', f'lowerarm02_{s}'): moves[n] = fore
        elif n == f'{P}Hand' or n.startswith(('finger', 'metacarpal')): moves[n] = hand
        elif n in (f'{P}UpLeg', f'upperleg02_{s}'): moves[n] = thigh
        elif n in (f'{P}Leg', f'lowerleg02_{s}'): moves[n] = shin
        elif n == f'{P}Foot' or n.startswith('toe'): moves[n] = foot
        elif n in ('LeftShoulder', 'RightShoulder'): moves[n] = (trunk, mathutils.Matrix.Identity(3))
for b in eb:
    if b.use_connect: b.use_connect = False
for n, (fn, R) in moves.items():
    h, t, z = old[n]
    b = eb[n]
    b.head = fn(h); b.tail = fn(t)
    b.align_roll(R @ z)
for s in 'LR':
    P = 'Left' if s == 'L' else 'Right'
    for n in (f'shoulder01_{s}', f'{P}Shoulder'):
        if n in eb:
            eb[n].tail = L[s]['S']
            eb[n].align_roll(old[n][2])
    if f'pelvis_{s}' in eb:
        eb[f'pelvis_{s}'].tail = L[s]['H']
        eb[f'pelvis_{s}'].align_roll(old[f'pelvis_{s}'][2])
    e = eb[f'{P}Eye']
    ln = (e.tail - e.head).length
    e.head = EYE[s]; e.tail = EYE[s] + V((0, -ln, 0))
bpy.ops.object.mode_set(mode='OBJECT')

# ---- skin: her own weights (the bones keep their names); the cast's extra bones carry none
missing = [g.name for g in body.vertex_groups if g.name not in arm.data.bones]
print('GROUPS without a bone', missing)
for g in [g for g in body.vertex_groups if g.name not in arm.data.bones]:
    body.vertex_groups.remove(g)
body.parent = arm
am = body.modifiers.new('arm', 'ARMATURE'); am.object = arm
bpy.context.view_layer.objects.active = body
for o in sc.objects: o.select_set(o is body)
bpy.ops.object.vertex_group_limit_total(limit=4)
bpy.ops.object.vertex_group_normalize_all(lock_active=False)

# ---- the eyelid lookup (before any skin is deleted): for points over each eye, the uv on her face
me = body.data
me.calc_loop_triangles()
uvl = me.uv_layers.active.data
bvh = BVHTree.FromObject(body, bpy.context.evaluated_depsgraph_get(), deform=False)
tris = me.loop_triangles
def uv_at(p, idx):
    t = tris[idx]
    a, b, c = (me.vertices[t.vertices[k]].co for k in range(3))
    v0, v1, v2 = b - a, c - a, p - a
    d00, d01, d11, d20, d21 = v0.dot(v0), v0.dot(v1), v1.dot(v1), v2.dot(v0), v2.dot(v1)
    den = d00 * d11 - d01 * d01 or 1e-12
    bb = (d11 * d20 - d01 * d21) / den; cc = (d00 * d21 - d01 * d20) / den; aa = 1 - bb - cc
    return sum((uvl[t.loops[k]].uv * wt for k, wt in zip(range(3), (aa, bb, cc))), V((0.0, 0.0)))
NX, NZ = 64, 40
lids = {'eyes': [], 'nx': NX, 'nz': NZ}
for s in ('L', 'R'):
    e = EYES[s]
    c = f(e['cx'], 0, e['cz'])
    a, up, lo, cr = e['a'] * S, e['up'] * S, e['lo'] * S, e['cr'] * S
    x0, x1 = c.x - a * 1.15, c.x + a * 1.15
    z0, z1 = c.z - lo * 1.6, c.z + cr * 1.5
    grid, miss = [], 0
    for j in range(NZ):
        z = z0 + (z1 - z0) * j / (NZ - 1)
        for i in range(NX):
            x = x0 + (x1 - x0) * i / (NX - 1)
            hit = bvh.ray_cast(V((x, -1.0, z)), V((0, 1, 0)))
            if hit[0] is None:
                grid += [0.0, 0.0]; miss += 1; continue
            u = uv_at(hit[0], hit[2])
            grid += [round(u.x, 5), round(1 - u.y, 5)]
    lids['eyes'].append(dict(side=s, cx=round(c.x, 5), cz=round(c.z, 5), a=round(a, 5), up=round(up, 5),
                             lo=round(lo, 5), cr=round(cr, 5), x0=round(x0, 5), x1=round(x1, 5),
                             z0=round(z0, 5), z1=round(z1, 5), uv=grid))
    print('LIDS', s, 'miss', miss)
json.dump(lids, open(out + '_lids.json', 'w'), separators=(',', ':'))

# ---- her clothes, cut from her own body
Sl, Sr = L['L']['S'], L['R']['S']
shZ = (Sl.z + Sr.z) / 2
hipZ = (L['L']['H'].z + L['R']['H'].z) / 2
ankZ = (L['L']['A'].z + L['R']['A'].z) / 2
bustZ = shZ - 0.17
def is_hair(i):
    return headw.get(i, 0) > 0.5
HEM = hipZ + 0.06                                                   # the tee's hem, over the trousers' waist
SLEEVE = abs(Sl.x) + 0.62 * (abs(L['L']['E'].x) - abs(Sl.x))         # its sleeves, to above the elbow (t-pose)
CUFF, WAIST = ankZ + 0.04, hipZ + 0.11
def in_shirt(p, m=0.0, g=0.0):
    ax = abs(p.x)
    if p.z < HEM + m - g: return False
    d = L['L' if p.x > 0 else 'R']
    if ax > abs(Sl.x) - 0.01 and abs(p.z - d['S'].z) < 0.1:
        return ax < SLEEVE - m + g and abs(p.z - d['S'].z) < 0.09 - m
    # a round crew neck: a U in front (deepest at the middle), a shallow curve at the nape
    r = math.sqrt(max(0.0, 1.0 - (ax / 0.088) ** 2))
    neck = shZ + 0.045 - (0.075 if p.y < 0 else 0.012) * r
    if ax < 0.088 and p.z > neck - m: return False
    return p.z < shZ + 0.1 - m
def in_trousers(p, m=0.0, g=0.0):
    return CUFF + m - g < p.z < WAIST - m + g
def gap(p, cloth):
    """how far off the skin the cloth hangs here (a cotton tee falls from the bust; pyjamas hang from the hips)"""
    if cloth == 'shirt':
        loose = max(0.0, min(1.0, (bustZ + 0.04 - p.z) / max(bustZ + 0.04 - hipZ, 1e-3)))
        return 0.007 + 0.022 * loose * loose * (3 - 2 * loose)
    below = max(0.0, min(1.0, (hipZ - p.z) / max(hipZ - ankZ, 1e-3)))
    return 0.009 + 0.026 * below
def push(i, p, n, cloth):
    return p + n * (gap(p, cloth) + 0.01)

BODY_BVH = None
def smooth_body():
    global BODY_BVH
    if BODY_BVH is None:
        # (her body smoothed: the scan's raised bikini edges would print through as ridges)
        bm0 = bmesh.new(); bm0.from_mesh(body.data)
        bmesh.ops.delete(bm0, geom=[fc for fc in bm0.faces if any(is_hair(v.index) for v in fc.verts)], context='FACES')
        bmesh.ops.remove_doubles(bm0, verts=bm0.verts, dist=0.003)
        def smooth(b, n):
            for _ in range(n):
                bmesh.ops.smooth_vert(b, verts=b.verts, factor=0.6, use_axis_x=True, use_axis_y=True, use_axis_z=True)
        smooth(bm0, 25)
        BODY_BVH = BVHTree.FromBMesh(bm0); bm0.free()
    return BODY_BVH
def relax(bm, k, n):
    """n Laplacian passes; a vertex on an open edge moves only toward its neighbours along that edge"""
    for _ in range(n):
        new = []
        for v in bm.verts:
            nb = [e.other_vert(v) for e in v.link_edges]
            if v.is_boundary:
                nb = [u for u in nb if u.is_boundary]
            if nb:
                new.append((v, v.co.lerp(sum((u.co for u in nb), V((0, 0, 0))) / len(nb), k)))
        for v, c in new:
            v.co = c
def drape(o, cloth, hems):
    """cloth over a body, not painted on it: smoothed hard (the body's detail goes), then pushed back out
    to hang `gap` off the skin, a few rounds; the hems' edge loops kept on their cutting planes"""
    smooth_body()
    me = o.data
    bm = bmesh.new(); bm.from_mesh(me)
    bm.verts.ensure_lookup_table(); bm.normal_update()
    for v in bm.verts:
        v.co = push(v.index, v.co.copy(), v.normal.copy(), cloth)
    edge = [v for v in bm.verts if v.is_boundary]
    zs = sorted(round(v.co.z, 2) for v in edge)
    from collections import Counter
    print('EDGES', cloth, len(edge), Counter(zs).most_common(12))
    hem_of = {}
    for v in edge:
        for k, (co, no) in enumerate(hems):
            if abs((v.co - V(co)).dot(V(no))) < 0.012:
                hem_of[v.index] = k
    for rnd in range(6):
        relax(bm, 0.85, 5 if rnd < 4 else 2)
        # (out of the skin, to where it hangs)
        for v in bm.verts:
            hit = BODY_BVH.find_nearest(v.co)
            if hit[0] is None: continue
            loc, nrm = hit[0], hit[1]
            want = gap(v.co, cloth)
            d = (v.co - loc).dot(nrm)
            if d < want:
                v.co = v.co + nrm * (want - d)
            elif d > want + (0.012 if cloth == 'shirt' else 0.003):   # (and no knots or lumps standing off her)
                v.co = v.co - nrm * (d - want - (0.012 if cloth == 'shirt' else 0.003))
        # (the hems back on their planes: straight, as a cut and sewn edge is)
        for v in edge:
            k = hem_of.get(v.index)
            if k is None: continue
            co, no = V(hems[k][0]), V(hems[k][1]).normalized()
            v.co = v.co - no * (v.co - co).dot(no)
    for _ in range(3):
        for _ in range(8):
            new = []
            for v in edge:
                nb = [e.other_vert(v) for e in v.link_edges if e.other_vert(v).is_boundary]
                if nb:
                    new.append((v, v.co.lerp(sum((u.co for u in nb), V((0, 0, 0))) / len(nb), 0.7)))
            for v, c in new:
                v.co = c
        for v in edge:
            hit = BODY_BVH.find_nearest(v.co)
            if hit[0] is not None:
                d = (v.co - hit[0]).dot(hit[1]); want = gap(v.co, cloth)
                if d < want: v.co = v.co + hit[1] * (want - d)
            k = hem_of.get(v.index)
            if k is not None:
                co, no = V(hems[k][0]), V(hems[k][1]).normalized()
                v.co = v.co - no * (v.co - co).dot(no)
    # (where the scan pinched it, a fold: those spots and their neighbours relaxed again, then out of the skin)
    for _ in range(3):
        bm.normal_update()
        bad = set()
        for f in bm.faces:
            nb = [g for e in f.edges for g in e.link_faces if g is not f]
            if nb and not any(v.is_boundary for v in f.verts):
                avg = sum((g.normal for g in nb), V((0, 0, 0)))
                if avg.length and f.normal.dot(avg.normalized()) < 0.5:
                    bad.update(f.verts)
        for _ in range(3):
            bad |= {e.other_vert(v) for v in list(bad) for e in v.link_edges}
        bad = [v for v in bad if not v.is_boundary]
        print('FOLDS', cloth, len(bad))
        if not bad: break
        for _ in range(12):
            new = [(v, v.co.lerp(sum((e.other_vert(v).co for e in v.link_edges), V((0, 0, 0))) / len(v.link_edges), 0.8)) for v in bad]
            for v, c in new: v.co = c
        for v in bad:
            hit = BODY_BVH.find_nearest(v.co)
            if hit[0] is not None:
                d = (v.co - hit[0]).dot(hit[1]); want = gap(v.co, cloth)
                if d < want: v.co = v.co + hit[1] * (want - d)
    bm.to_mesh(me); bm.free()
    me.update()

def make_cloth(name, test, cuts, color, rough, sheen, openings):
    hems = cuts
    bm = bmesh.new(); bm.from_mesh(body.data)
    bm.verts.ensure_lookup_table(); bm.normal_update()
    keep = set(fc.index for fc in bm.faces if all(test(v.co, 0.0, 0.03) and not is_hair(v.index) for v in fc.verts))
    bmesh.ops.delete(bm, geom=[fc for fc in bm.faces if fc.index not in keep], context='FACES')
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.003)      # (the scan is split at its uv seams: one cloth)
    # (and slit along its bikini's edges: open edges that face each other are welded shut)
    bmesh.ops.remove_doubles(bm, verts=[v for v in bm.verts if v.is_boundary], dist=0.012)
    bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=0.0005)
    # (where the scan folds over itself, at its bikini's edges, the patch goes: the fill below bridges it)
    bm.normal_update()
    fold = {f for e in bm.edges if len(e.link_faces) > 2 for f in e.link_faces}     # (welded three ways)
    for f in bm.faces:
        nb = [g for e in f.edges for g in e.link_faces if g is not f]
        if nb:
            avg = sum((g.normal for g in nb), V((0, 0, 0)))
            if avg.length and f.normal.dot(avg.normalized()) < 0.3 and name == 'shirt': fold.add(f)
    for _ in range(1):
        fold |= {g for f in list(fold) for v in f.verts for g in v.link_faces}
    # (and what stands off her, the bikini's knotted ties)
    for f in bm.faces:
        c = f.calc_center_median(); hit = smooth_body().find_nearest(c)
        if hit[0] is not None and (c - hit[0]).dot(hit[1]) > 0.006 and name == 'trousers': fold.add(f)
    from collections import Counter
    print('FOLD', name, len(fold), Counter(round(f.calc_center_median().z, 2) for f in fold).most_common(8))
    bmesh.ops.delete(bm, geom=list(fold), context='FACES')
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    for _ in range(3):                                             # (and no bow-tie vertices left over)
        bow = [v for v in bm.verts if v.is_boundary and sum(e.is_boundary for e in v.link_edges) > 2]
        if not bow: break
        bmesh.ops.delete(bm, geom=list({f for v in bow for f in v.link_faces}), context='FACES')
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    print('NONMAN', name, sum(1 for e in bm.edges if len(e.link_faces) > 2))
    for co, no in cuts:                                           # hems, sleeves and cuffs cut straight
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=co, plane_no=no, clear_outer=True)
    for _ in range(4):                                             # (no ragged teeth on the edges)
        teeth = [fc for fc in bm.faces if sum(e.is_boundary for e in fc.edges) >= 2]
        if not teeth: break
        bmesh.ops.delete(bm, geom=teeth, context='FACES')
    # (whatever is still open and is not one of the garment's own openings is filled)
    loops, seen = [], set()
    for e0 in [e for e in bm.edges if e.is_boundary]:
        if e0 in seen: continue
        comp, stack = [], [e0]
        while stack:
            e = stack.pop()
            if e in seen: continue
            seen.add(e); comp.append(e)
            for v in e.verts:
                stack.extend(x for x in v.link_edges if x.is_boundary and x not in seen)
        loops.append(comp)
    def opening(c):
        """the garment's own openings: on a cutting plane, or (the tee) the neck"""
        vs = {v for e in c for v in e.verts}
        on = sum(1 for v in vs if any(abs((v.co - V(co)).dot(V(no).normalized())) < 0.015 for co, no in cuts))
        mz = sum(v.co.z for v in vs) / len(vs)
        neck = name == 'shirt' and max(v.co.z for v in vs) > shZ and max(abs(v.co.x) for v in vs) < 0.12
        return on > 0.8 * len(vs) or neck
    lens = [(round(sum(e.calc_length() for e in c), 2), opening(c)) for c in loops]
    holes = [e for c in loops if not opening(c) for e in c]
    if holes:
        # (filled, and the fill given vertices of its own so the drape can round it over her)
        fl = bm.faces.layers.int.new('fill')
        got = bmesh.ops.holes_fill(bm, edges=holes, sides=0)
        got = bmesh.ops.triangulate(bm, faces=got['faces'], quad_method='BEAUTY', ngon_method='BEAUTY')
        for f in got['faces']: f[fl] = 1
        for c in loops:
            if opening(c) or not any(e.is_valid and e.is_boundary for e in c): continue
            c = [e for e in c if e.is_valid and e.is_boundary]
            print('OPEN', name, round(sum(e.calc_length() for e in c), 3), len(c))
            continue
            # (what that could not close: a fan from the loop's middle)
            vs = list({v for e in c for v in e.verts})
            mid = bm.verts.new(sum((v.co for v in vs), V((0, 0, 0))) / len(vs))
            for e in c:
                a_, b_ = e.verts
                lp = next(l for l in e.link_faces[0].loops if l.edge is e)
                if lp.vert is a_: a_, b_ = b_, a_          # (wound against the face it borders)
                try:
                    bm.faces.new((a_, b_, mid))[fl] = 1
                except ValueError:
                    pass
        for _ in range(5):
            long = {e for f in bm.faces if f[fl] for e in f.edges if e.calc_length() > 0.015}
            if not long: break
            bmesh.ops.subdivide_edges(bm, edges=list(long), cuts=1, use_grid_fill=False)
            bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if f[fl] and len(f.verts) > 3])
        bm.faces.layers.int.remove(fl)
    print('HOLES', name, len(loops), 'loops', lens[:10])
    o = bpy.data.objects.new(f'Aditi4_{name}', bpy.data.meshes.new(name))
    sc.collection.objects.link(o)
    for g in body.vertex_groups:
        o.vertex_groups.new(name=g.name)
    if name == 'trousers':
        # (the scan's bikini ties are knotted at her hips: the pyjamas are closed up, remeshed watertight
        #  in 6 mm voxels, and cut open again at the waist and cuffs: one clean surface)
        bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary], sides=0)
        bm.to_mesh(o.data); bm.free()
        only = lambda x: [y.select_set(y is x) for y in sc.objects]
        only(o); bpy.context.view_layer.objects.active = o
        r = o.modifiers.new('r', 'REMESH'); r.mode = 'VOXEL'; r.voxel_size = 0.006
        bpy.ops.object.modifier_apply(modifier='r')
        bm = bmesh.new(); bm.from_mesh(o.data)
        for co, no in cuts:
            bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=co, plane_no=no, clear_outer=True)
        print('REMESH', name, len(bm.verts), sum(e.is_boundary for e in bm.edges))
    bm.to_mesh(o.data); bm.free()
    # (her skin weights, from the nearest point of her body)
    only = lambda x: [y.select_set(y is x) for y in sc.objects]
    only(o); bpy.context.view_layer.objects.active = o
    dt = o.modifiers.new('w', 'DATA_TRANSFER'); dt.object = body
    dt.use_vert_data = True; dt.data_types_verts = {'VGROUP_WEIGHTS'}; dt.vert_mapping = 'POLYINTERP_NEAREST'
    dt.layers_vgroup_select_src = 'ALL'; dt.layers_vgroup_select_dst = 'NAME'
    bpy.ops.object.modifier_apply(modifier='w')
    o.parent = arm
    only = lambda x: [y.select_set(y is x) for y in sc.objects]
    only(o); bpy.context.view_layer.objects.active = o
    drape(o, name, hems)
    so = o.modifiers.new('thick', 'SOLIDIFY'); so.thickness = 0.0025; so.offset = -1.0
    bpy.ops.object.modifier_apply(modifier='thick')
    am = o.modifiers.new('arm', 'ARMATURE'); am.object = arm
    m = bpy.data.materials.new(f'{name}_cloth'); m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = (*color, 1.0)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Sheen Weight'].default_value = sheen
    b.inputs['Sheen Tint'].default_value = (1, 1, 1, 1)
    b.inputs['Specular IOR Level'].default_value = 0.2               # (cotton: no satin shine)
    o.data.materials.clear(); o.data.materials.append(m)
    for pg in o.data.polygons: pg.use_smooth = True
    # (the scan's own split normals came along, split at its bikini's edges: they would draw as seams)
    for at in ('custom_normal', 'sharp_edge', 'sharp_face'):
        if at in o.data.attributes: o.data.attributes.remove(o.data.attributes[at])
    if o.data.has_custom_normals:
        only(o); bpy.context.view_layer.objects.active = o
        bpy.ops.mesh.customdata_custom_splitnormals_clear()
    print('CLOTH', name, len(o.data.vertices), 'custom', o.data.has_custom_normals)
    return o

shirt = make_cloth('shirt', in_shirt, [((0, 0, HEM), (0, 0, -1)), ((SLEEVE, 0, 0), (1, 0, 0)), ((-SLEEVE, 0, 0), (-1, 0, 0))],
                   (0.20, 0.055, 0.065), 0.95, 0.45, 4)     # a faded wine-red cotton tee (reads against the teal blanket and the cool grade)
trousers = make_cloth('trousers', in_trousers, [((0, 0, CUFF), (0, 0, -1)), ((0, 0, WAIST), (0, 0, 1))],
                      (1, 1, 1), 0.92, 0.35, 3)  # cotton pyjamas: a small check (below)

def check_cloth(o, px=512, tile=0.055):
    """a woven check on the pyjamas: pale grey ground, a navy check and a thin wine line, box-projected in
    her rest pose (the pattern's lines stay level across the seams of the projection)"""
    import numpy as np
    n = px
    x = np.arange(n)
    band = lambda w, c: (np.abs(((x + c) % n) - n / 2) < w)
    navy_v = band(n * 0.09, 0)[None, :]; navy_h = band(n * 0.09, 0)[:, None]
    wine_v = band(n * 0.012, n / 2)[None, :]; wine_h = band(n * 0.012, n / 2)[:, None]
    img = np.ones((n, n, 4), np.float32)
    ground = np.array([0.50, 0.52, 0.55]); navy = np.array([0.06, 0.08, 0.17]); wine = np.array([0.30, 0.06, 0.08])
    a = navy_v.astype(np.float32) * 0.55 + navy_h.astype(np.float32) * 0.55     # (a woven check: where they cross, darker)
    a = np.clip(a, 0, 0.85)
    rgb = ground[None, None, :] * (1 - a[..., None]) + navy[None, None, :] * a[..., None]
    w = np.clip(wine_v.astype(np.float32) + wine_h.astype(np.float32), 0, 1) * 0.8
    rgb = rgb * (1 - w[..., None]) + wine[None, None, :] * w[..., None]
    img[..., :3] = rgb
    im = bpy.data.images.new('pyjama_check', n, n, alpha=False)
    im.pixels.foreach_set(img.ravel())
    im.filepath_raw = out + '_check.png'
    im.file_format = 'PNG'
    im.save()
    im.source = 'FILE'
    im.reload()
    print('CHECK image', im.size[:], sum(im.pixels[0:400]) / 400)
    # (box projection: each face takes the two axes its normal is not along)
    me = o.data
    uv = me.uv_layers.new(name='check')
    me.uv_layers.active = uv
    for poly in me.polygons:
        ax = max(range(3), key=lambda k: abs(poly.normal[k]))
        a_, b_ = [k for k in range(3) if k != ax]
        for li in poly.loop_indices:
            co = me.vertices[me.loops[li].vertex_index].co
            uv.data[li].uv = (co[a_] / tile, co[b_] / tile)
    for other in list(me.uv_layers):
        if other.name != 'check': me.uv_layers.remove(other)
    m = me.materials[0]
    nt = m.node_tree
    b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    t = nt.nodes.new('ShaderNodeTexImage'); t.image = im
    nt.links.new(t.outputs['Color'], b.inputs['Base Color'])
check_cloth(trousers)
# the skin under them goes (well inside the edges)
bm = bmesh.new(); bm.from_mesh(body.data)
gone = [fc for fc in bm.faces if all((in_shirt(v.co, 0.025) or in_trousers(v.co, 0.025)) and not is_hair(v.index) for v in fc.verts)]
bmesh.ops.delete(bm, geom=gone, context='FACES')
bm.to_mesh(body.data); bm.free()
print('SKIN deleted faces', len(gone))

bpy.ops.wm.save_as_mainfile(filepath=out + '.blend')
bpy.ops.object.select_all(action='DESELECT')
for o in (body, shirt, trousers, arm): o.select_set(True)
bpy.ops.export_scene.gltf(filepath=out + '.glb', export_format='GLB', use_selection=True, export_apply=False,
    export_skins=True, export_morph=False, export_animations=False, export_image_format='WEBP',
    export_image_quality=88, export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=6,
    export_yup=True)

# ---- tests: arms down, workbench, front and side
pb = arm.pose.bones
for e in ('BLENDER_EEVEE_NEXT', 'BLENDER_EEVEE'):
    try: sc.render.engine = e; break
    except TypeError: pass
sc.world = bpy.data.worlds.new('w'); sc.world.use_nodes = True
sc.world.node_tree.nodes['Background'].inputs[0].default_value = (0.5, 0.5, 0.52, 1)
sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sc.collection.objects.link(sun)
sun.data.energy = 3.0; sun.rotation_euler = (0.9, 0.2, -0.5)
sc.render.resolution_x, sc.render.resolution_y = 700, 700
cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); sc.collection.objects.link(cam); sc.camera = cam
def render(name, loc, look, lens):
    cam.location = loc; cam.data.lens = lens; cam.data.clip_start = 0.05
    cam.rotation_euler = (V(look) - V(loc)).to_track_quat('-Z', 'Y').to_euler()
    sc.render.filepath = out + f'_{name}.png'
    bpy.ops.render.render(write_still=True)
render('rest_front', (0, -4.2, 0.85), (0, 0, 0.82), 35)
for s in ('Left', 'Right'):
    c = pb[f'{s}Hand'].constraints.new('IK')
    tgt = bpy.data.objects.new(f'tgt{s}', None); sc.collection.objects.link(tgt)
    tgt.location = ((0.2 if s == 'Left' else -0.2), -0.02, 0.78)
    c.target = tgt; c.chain_count = 5
bpy.context.view_layer.update()
render('down_front', (0, -2.4, 1.0), (0, 0, 0.95), 35)
render('down_side', (-2.4, -0.4, 1.0), (0, 0, 0.95), 35)
render('down_back', (0.3, 2.4, 1.0), (0, 0, 0.95), 35)
print('DONE')
