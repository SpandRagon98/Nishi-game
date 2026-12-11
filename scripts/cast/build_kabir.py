"""
Kabir for the story preview, built from MakeHuman's CC0 system assets the same way as Aditi
(Codex's build_character.py): the hm08 base mesh shaped by the young male targets, MakeHuman's
default skeleton and weights, the young Asian male skin, short01 hair, eyebrow002, and the
male_casualsuit03 shirt-and-jeans with shoes02, all fitted with their .mhclo proxies.

Writes apps/client/src/cine/story/cast/kabir.glb (one skinned mesh, Draco, WebP textures).

  blender -b --python scripts/cast/build_kabir.py
Assets: .kabir-src/assets (downloaded from the MakeHuman CC0 system asset pack and the makehuman
GitHub repo) plus the base mesh, skeleton and eyes from Codex's work/assets.
"""
import bpy, bmesh, json, math, pathlib
import numpy as np
from mathutils import Vector
from mathutils.kdtree import KDTree
from mathutils.bvhtree import BVHTree

GAME = pathlib.Path(__file__).resolve().parents[2]
K = GAME / '.kabir-src/assets'
A = pathlib.Path(r'C:\Users\SPANDAN\Documents\Codex\2026-11-15\can-you-create-a-3d-model\work\assets')
OUT = GAME / 'apps/client/src/cine/story/cast'
OUT.mkdir(parents=True, exist_ok=True)
TMP = GAME / '.kabir-src/tex'
TMP.mkdir(exist_ok=True)
HEIGHT = 1.76

bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(use_global=False)
scene = bpy.context.scene
CHAR = []


def objread(path):
    v, uv, faces = [], [], []
    for l in pathlib.Path(path).read_text().splitlines():
        p = l.split()
        if not p: continue
        if p[0] == 'v': v.append(tuple(map(float, p[1:4])))
        elif p[0] == 'vt': uv.append(tuple(map(float, p[1:3])))
        elif p[0] == 'f':
            faces.append([(int(q.split('/')[0]) - 1, int(q.split('/')[1]) - 1 if '/' in q and q.split('/')[1] else 0) for q in p[1:]])
    return np.array(v), uv, faces


def objgroups(path):
    g, out = '', []
    for l in pathlib.Path(path).read_text().splitlines():
        p = l.split()
        if p and p[0] == 'g': g = ' '.join(p[1:])
        elif p and p[0] == 'f': out.append(g)
    return out


raw, UV, F = objread(A / 'base.obj')
G = objgroups(A / 'base.obj')
# an Indian man in his twenties: mostly the Asian young-male shape, some Caucasian and African
for kind, k in [('asian', .5), ('caucasian', .35), ('african', .15)]:
    for line in (K / f'targets/{kind}-male-young.target').read_text().splitlines():
        if line.strip() and not line.startswith('#'):
            t = line.split(); raw[int(t[0])] += np.array(list(map(float, t[1:]))) * k
for line in (K / 'targets/universal-male-young-averagemuscle-averageweight.target').read_text().splitlines():
    if line.strip() and not line.startswith('#'):
        t = line.split(); raw[int(t[0])] += np.array(list(map(float, t[1:])))
bodyids = sorted({i for f, g in zip(F, G) if g == 'body' for i, u in f})
floor = raw[bodyids, 1].min(); scale = HEIGHT / (raw[bodyids, 1].max() - floor)


def convert(v):
    v = np.array(v).copy(); v[:, 1] -= floor
    return np.stack([v[:, 0], -v[:, 2], v[:, 1]], axis=1) * scale


coords = convert(raw)


def mesh(name, verts, faces, mat=None, uvs=None):
    me = bpy.data.meshes.new(name); me.from_pydata(verts, [], faces); me.update()
    ob = bpy.data.objects.new(name, me); scene.collection.objects.link(ob); CHAR.append(ob)
    if mat: me.materials.append(mat)
    for p in me.polygons: p.use_smooth = True
    if uvs:
        layer = me.uv_layers.new(name='UVMap')
        for p, arr in zip(me.polygons, uvs):
            for li, uv in zip(p.loop_indices, arr): layer.data[li].uv = uv
    return ob


def activate(ob):
    bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True); bpy.context.view_layer.objects.active = ob


def image(path, tint=(1, 1, 1), size=1024):
    """load, tint, shrink and save as png in TMP (the glTF exporter writes it as WebP)"""
    im = bpy.data.images.load(str(path))
    if tuple(tint) != (1, 1, 1):
        pix = np.array(im.pixels[:], dtype=np.float32).reshape(-1, 4); pix[:, :3] *= np.array(tint)
        im.pixels.foreach_set(pix.ravel())
    if max(im.size) > size: im.scale(size, size)
    im.filepath_raw = str(TMP / pathlib.Path(path).name); im.file_format = 'PNG'; im.save()
    return im


def mat(name, diffuse=None, tint=(1, 1, 1), rough=.6, alpha=False, normal=None, size=1024, color=(.5, .5, .5)):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; p = nt.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value = (*color, 1); p.inputs['Roughness'].default_value = rough
    if diffuse:
        n = nt.nodes.new('ShaderNodeTexImage'); n.image = image(diffuse, tint, size)
        nt.links.new(n.outputs['Color'], p.inputs['Base Color'])
        if alpha:
            nt.links.new(n.outputs['Alpha'], p.inputs['Alpha']); m.blend_method = 'CLIP'
    if normal:
        n = nt.nodes.new('ShaderNodeTexImage'); n.image = image(normal, size=size); n.image.colorspace_settings.name = 'Non-Color'
        nm = nt.nodes.new('ShaderNodeNormalMap'); nt.links.new(n.outputs['Color'], nm.inputs['Color']); nt.links.new(nm.outputs['Normal'], p.inputs['Normal'])
    return m


skin = mat('Kabir_Skin', K / 'skins/young_asian_male/young_lightskinned_male_diffuse3.png', (.55, .39, .28), .52, size=2048)
suit = K / 'clothes/male_casualsuit03'
cloth = mat('Kabir_ShirtJeans', suit / 'male_casualsuit03_diffuse.png', (.9, .9, .9), .85, normal=suit / 'male_casualsuit03_normal.png', size=2048)
shoe = mat('Kabir_Shoes', K / 'clothes/shoes02/shoes02_diffuse.png', (.8, .8, .8), .7, size=512)
hairm = mat('Kabir_Hair', K / 'hair/short01/short01_diffuse.png', (.35, .3, .28), .6, alpha=True)
brow = mat('Kabir_Brows', K / 'eyebrows/eyebrow002/eyebrow002.png', (.2, .17, .15), .8, alpha=True, size=256)
lash = mat('Kabir_Lashes', A / 'eyelashes/eyelashes01/eyelashes01.png', (.12, .1, .08), .7, alpha=True, size=256)
eyem = mat('Kabir_Eyes', A / 'brown_eye.png', (.8, .75, .7), .2, size=512)


def subset(name, group, material):
    ff = [f for f, g in zip(F, G) if g == group]; ids = sorted({i for f in ff for i, u in f}); remap = {o: i for i, o in enumerate(ids)}
    return mesh(name, coords[ids].tolist(), [[remap[i] for i, u in f] for f in ff], material, [[UV[u] for i, u in f] for f in ff]), ids


body, ids = subset('Kabir_Body', 'body', skin)
weights = json.loads((A / 'default_weights.mhw').read_text())['weights']; spec = json.loads((A / 'default.mhskel').read_text())
vw = [{} for _ in raw]
for name, pairs in weights.items():
    for i, w in pairs: vw[i][name] = w
for d in vw:
    s = sum(d.values())
    if s:
        for k in d: d[k] /= s


def setweights(ob, arr):
    for k in set(k for d in arr for k in d):
        vg = ob.vertex_groups.get(k) or ob.vertex_groups.new(name=k)
        for i, d in enumerate(arr):
            if d.get(k, 0) > 1e-5: vg.add([i], d[k], 'REPLACE')


kd = KDTree(len(ids))
for i, o in enumerate(ids): kd.insert(Vector(coords[o]), o)
kd.balance()


def nearweights(co):
    out, sw = {}, 0
    for pos, idx, dist in kd.find_n(Vector(co), 4):
        w = 1 / (dist + .002) ** 3; sw += w
        for k, v in vw[idx].items(): out[k] = out.get(k, 0) + v * w
    return {k: v / sw for k, v in out.items()}


arm = bpy.data.armatures.new('Kabir_Skeleton'); rig = bpy.data.objects.new('Kabir_RIG', arm); scene.collection.objects.link(rig)
activate(rig); bpy.ops.object.mode_set(mode='EDIT')
joints = {k: Vector(coords[v].mean(axis=0)) for k, v in spec['joints'].items()}
for name, s in spec['bones'].items():
    b = arm.edit_bones.new(name); b.head = joints[s['head']]; b.tail = joints[s['tail']]
    pl = s.get('rotation_plane'); pl = pl[0] if isinstance(pl, list) else pl
    if pl in spec['planes']:
        a, c, d = [joints[n] for n in spec['planes'][pl]]; normal = (d - c).cross(c - a).normalized(); z = normal.cross(b.tail - b.head).normalized()
        if z.length > .5: b.align_roll(z)
for name, s in spec['bones'].items():
    if s.get('parent'): arm.edit_bones[name].parent = arm.edit_bones[s['parent']]
bpy.ops.object.mode_set(mode='OBJECT')


def bind(ob, arr=None, bone=None):
    if bone: arr = [{bone: 1} for v in ob.data.vertices]
    setweights(ob, arr)
    ob.parent = rig; m = ob.modifiers.new('Skin', 'ARMATURE'); m.object = rig


bind(body, [vw[i] for i in ids])


def proxy(name, path, material, bone=None, nudge=0.0):
    path = pathlib.Path(path); v, uv, ff = objread(path.with_suffix('.obj')); sc = np.ones(3); refs = []; start = False
    for l in path.read_text().splitlines():
        t = l.split()
        if not t or t[0].startswith('#'): continue
        if t[0] in ('x_scale', 'y_scale', 'z_scale'):
            ax = {'x_scale': 0, 'y_scale': 1, 'z_scale': 2}[t[0]]; sc[ax] = abs(raw[int(t[1]), ax] - raw[int(t[2]), ax]) / float(t[3])
        if t[0] == 'verts': start = True; continue
        if start:
            if not t[0].lstrip('-').isdigit():
                if len(refs) == len(v): break
                continue
            try:
                if len(t) == 1: refs.append(raw[int(t[0])])
                elif len(t) >= 9: refs.append(sum(raw[int(t[i])] * float(t[i + 3]) for i in range(3)) + np.array(list(map(float, t[6:9]))) * sc)
                else: break
            except ValueError: break
    assert len(refs) == len(v), (name, len(refs), len(v))
    ob = mesh(name, convert(refs).tolist(), [[i for i, u in f] for f in ff], material, [[uv[u] for i, u in f] for f in ff])
    if nudge:
        for vv in ob.data.vertices: vv.co += vv.normal * nudge
    bind(ob, bone=bone) if bone else bind(ob, [nearweights(vv.co) for vv in ob.data.vertices])
    return ob


eyes = proxy('Kabir_Eyes', A / 'high-poly.mhclo', eyem, bone='head')
eyes.vertex_groups.clear(); setweights(eyes, [{'eye.L' if vv.co.x > 0 else 'eye.R': 1} for vv in eyes.data.vertices])
hair = proxy('Kabir_Hair', K / 'hair/short01/short01.mhclo', hairm, bone='head')
proxy('Kabir_Brows', K / 'eyebrows/eyebrow002/eyebrow002.mhclo', brow, bone='head')
proxy('Kabir_Lashes', A / 'eyelashes/eyelashes01/eyelashes01.mhclo', lash, bone='head')
clothes = proxy('Kabir_Clothes', suit / 'male_casualsuit03.mhclo', cloth, nudge=.002)
shoes = proxy('Kabir_Shoes', K / 'clothes/shoes02/shoes02.mhclo', shoe)

# skin under the clothes and shoes: a body face whose outward ray meets cloth within 4 cm is hidden
cover = []
for ob in (clothes, shoes):
    cover += [([ob.data.vertices[i].co.copy() for i in p.vertices]) for p in ob.data.polygons]
verts = [v for poly in cover for v in poly]; faces = []; k = 0
for poly in cover:
    faces.append(list(range(k, k + len(poly)))); k += len(poly)
bvh = BVHTree.FromPolygons(verts, faces)
bm = bmesh.new(); bm.from_mesh(body.data)
kill = []
for f in bm.faces:
    c = f.calc_center_median(); n = f.normal
    hit = bvh.ray_cast(c + n * .001, n, .04)[0]
    if hit is not None and c.z < 1.45: kill.append(f)
bmesh.ops.delete(bm, geom=kill, context='FACES'); bm.to_mesh(body.data); bm.free()
print('hidden skin faces', len(kill), flush=True)

# one skinned mesh, the way the cast's other GLBs are built
meshes = [o for o in CHAR if o.type == 'MESH']
for o in meshes:
    activate(o)
    if not o.data.uv_layers:
        bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(); bpy.ops.object.mode_set(mode='OBJECT')
bpy.ops.object.select_all(action='DESELECT')
for o in meshes: o.select_set(True)
bpy.context.view_layer.objects.active = body; bpy.ops.object.join()
body.name = 'Kabir'
# the main bones carry the Mixamo names avatar.ts's Rig expects (as Aditi's GLB does); the rest keep
# MakeHuman's names with "_" for "-" and "_L"/"_R" sides (three strips dots from node names)
MAIN = {'root': 'Hips', 'spine04': 'Spine', 'spine03': 'Spine1', 'spine02': 'Spine2', 'spine01': 'Spine3', 'neck01': 'Neck', 'neck02': 'Neck1',
        'neck03': 'Neck2', 'head': 'Head', 'eye.L': 'LeftEye', 'eye.R': 'RightEye'}
for s_, side in (('L', 'Left'), ('R', 'Right')):
    MAIN.update({f'clavicle.{s_}': f'{side}Shoulder', f'upperarm01.{s_}': f'{side}Arm', f'lowerarm01.{s_}': f'{side}ForeArm', f'wrist.{s_}': f'{side}Hand',
                 f'upperleg01.{s_}': f'{side}UpLeg', f'lowerleg01.{s_}': f'{side}Leg', f'foot.{s_}': f'{side}Foot'})
for b in list(arm.bones):
    old_ = b.name
    new_ = MAIN.get(old_) or old_.replace('-', '_').replace('.L', '_L').replace('.R', '_R')
    vg = body.vertex_groups.get(old_)
    b.name = new_
    if vg: vg.name = new_
# glTF is Y-up; rest pose is the MakeHuman A-pose
bpy.ops.object.select_all(action='DESELECT'); body.select_set(True); rig.select_set(True); bpy.context.view_layer.objects.active = rig
print('verts', len(body.data.vertices), 'bones', len(arm.bones), flush=True)
bpy.ops.export_scene.gltf(filepath=str(OUT / 'kabir.glb'), export_format='GLB', use_selection=True, export_image_format='WEBP',
                          export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=6,
                          export_animations=False, export_skins=True, export_morph=False, export_yup=True)
print('KABIR_DONE', (OUT / 'kabir.glb').stat().st_size, flush=True)
