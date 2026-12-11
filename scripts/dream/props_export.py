"""
The opening dream's cassette and recorder, from the two downloaded models:
  blender -b --python scripts/dream/props_export.py -- <pony_trueman_cassette_player.glb> <cassette_player dir> <out dir>
cassette.glb: the Pony Trueman model's cassette (TwilightFox, Sketchfab Standard licence), its two hubs
  kept apart (hubL, hubR), long side along x, label out along -y (three.js +z), 0.1004 m long, centred.
recorder.glb: the upright portable recorder (cassette-player.zip): body, flap (its door, origin on its
  hinge at its foot), playKey (the fourth key from the left, cut out of the body); its own cassette is
  dropped (the scene's goes in its place: recorder.json says where). Front out along -y, base at z 0.
"""
import bpy, bmesh, sys, os, json
from mathutils import Vector, Matrix

pony, deckdir, out = sys.argv[sys.argv.index('--') + 1:][:3]
os.makedirs(out, exist_ok=True)


def clean():
    bpy.ops.wm.read_homefile(use_empty=True)


def only(o):
    for x in bpy.context.selected_objects:
        x.select_set(False)
    o.select_set(True)
    bpy.context.view_layer.objects.active = o


def bake(o):
    """apply every transform, the parent's too"""
    mw = o.matrix_world.copy()
    o.parent = None
    o.matrix_world = mw
    only(o)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)


def box(o):
    bpy.context.view_layer.update()
    bb = [o.matrix_world @ Vector(c) for c in o.bound_box]
    lo = Vector([min(v[i] for v in bb) for i in range(3)])
    hi = Vector([max(v[i] for v in bb) for i in range(3)])
    return lo, hi


def export(path, objs):
    for x in bpy.context.scene.objects:
        x.select_set(x in objs)
    bpy.ops.export_scene.gltf(filepath=path, use_selection=True, export_format='GLB',
                              export_draco_mesh_compression_enable=True, export_image_format='WEBP',
                              export_animations=False)


# ── the cassette ──
clean()
bpy.ops.import_scene.gltf(filepath=pony)
keep = {'Tape_b_Tape_0': 'tape', 'Rotator_b_0_Tape_0': 'hubL', 'Rotator_b_1_Tape_0': 'hubR'}
objs = []
for o in list(bpy.context.scene.objects):
    if o.type == 'MESH' and o.name in keep:
        bake(o)
        objs.append(o)
for o in list(bpy.context.scene.objects):
    if o not in objs:
        bpy.data.objects.remove(o, do_unlink=True)
for o in objs:
    o.name = keep[o.name]
tape = next(o for o in objs if o.name == 'tape')
lo, hi = box(tape)
ctr, size = (lo + hi) / 2, hi - lo
print('TAPE size', tuple(round(v, 4) for v in size))
# its long side is y, its short side x, its thickness z: long side to x, thickness to y, short side to z
R = Matrix(((0, -1, 0, 0), (0, 0, 1, 0), (-1, 0, 0, 0), (0, 0, 0, 1)))  # (and turned over: its mouth down)
M = Matrix.Scale(0.1004 / max(size), 4) @ R @ Matrix.Translation(-ctr)
for o in objs:
    o.data.transform(M)
    o.data.update()
lo, hi = box(tape)
print('TAPE now', tuple(round(v, 4) for v in hi - lo))
for h in objs:
    if h.name.startswith('hub'):
        a, b = box(h)
        c = (a + b) / 2
        h.data.transform(Matrix.Translation(-c))
        h.location = c
        print('HUB', h.name, tuple(round(v, 4) for v in c))
export(os.path.join(out, 'cassette.glb'), objs)

# ── the recorder ──
clean()
bpy.ops.import_scene.fbx(filepath=os.path.join(deckdir, 'source', 'cassette_player.fbx'))
tex = os.path.join(deckdir, 'textures')
for m in bpy.data.materials:
    if not m.use_nodes:
        continue
    nt = m.node_tree
    bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    pre = 'tape' if m.name == 'tape' else 'body'
    for n in nt.nodes:
        if n.type == 'TEX_IMAGE' and n.image:
            n.image.filepath = os.path.join(tex, os.path.basename(n.image.filepath or n.image.name))
            n.image.reload()

    def img(name, socket):
        p = os.path.join(tex, f'{pre}_{name}.jpg')
        if not os.path.exists(p):
            return
        n = nt.nodes.new('ShaderNodeTexImage')
        n.image = bpy.data.images.load(p)
        n.image.colorspace_settings.name = 'Non-Color'
        nt.links.new(n.outputs['Color'], bsdf.inputs[socket])

    img('roughness', 'Roughness')
    img('metallic', 'Metallic')
    if m.name == 'flap':
        img('opacity', 'Alpha')
        try:
            m.surface_render_method = 'BLENDED'
        except Exception:
            m.blend_method = 'BLEND'
    if m.name == 'body':
        em = next((n for n in nt.nodes if n.type == 'TEX_IMAGE' and n.image and 'emission' in n.image.name), None)
        if em:
            nt.links.new(em.outputs['Color'], bsdf.inputs['Emission Color'])
            bsdf.inputs['Emission Strength'].default_value = 1.0
for o in list(bpy.context.scene.objects):
    if o.type == 'MESH':
        bake(o)
body, flap, tp = (bpy.data.objects[n] for n in ('body', 'flap', 'tape'))
lo, hi = box(tp)
info = {'tape': [round(v, 5) for v in (lo + hi) / 2], 'tapeSize': [round(v, 5) for v in hi - lo]}
bpy.data.objects.remove(tp, do_unlink=True)

# the keys: small loose parts of the body, at its foot
bm = bmesh.new()
bm.from_mesh(body.data)
bm.verts.ensure_lookup_table()
seen, parts = set(), []
for v in bm.verts:
    if v.index in seen:
        continue
    stack, comp = [v], []
    seen.add(v.index)
    while stack:
        a = stack.pop()
        comp.append(a.index)
        for e in a.link_edges:
            b = e.other_vert(a)
            if b.index not in seen:
                seen.add(b.index)
                stack.append(b)
    co = [bm.verts[i].co for i in comp]
    plo = Vector([min(c[i] for c in co) for i in range(3)])
    phi = Vector([max(c[i] for c in co) for i in range(3)])
    parts.append((comp, plo, phi))
bm.free()
keys = sorted([p for p in parts if (p[2] - p[1]).x < 0.03 and p[2].z < 0.06 and len(p[0]) > 20], key=lambda p: p[1].x)
print('PARTS', len(parts), 'KEYS', [(len(p[0]), tuple(round(c, 4) for c in p[1]), tuple(round(c, 4) for c in p[2])) for p in keys])
if len(keys) >= 4:
    play = set(keys[3][0])  # (Record, Rewind, FFwd, Play, Stop/Eject, left to right)
    info['playKey'] = [round(c, 5) for c in (keys[3][1] + keys[3][2]) / 2]
    only(body)
    me = body.data
    for v in me.vertices:
        v.select = v.index in play
    for e in me.edges:
        e.select = all(i in play for i in e.vertices)
    for f in me.polygons:
        f.select = all(i in play for i in f.vertices)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.separate(type='SELECTED')
    bpy.ops.object.mode_set(mode='OBJECT')
    pk = next(o for o in bpy.context.scene.objects if o.type == 'MESH' and o.name not in ('body', 'flap'))
    pk.name = 'playKey'

# the flap: its origin on its hinge (its foot, its front face)
lo, hi = box(flap)
hinge = Vector(((lo.x + hi.x) / 2, lo.y, lo.z))
flap.data.transform(Matrix.Translation(-hinge))
flap.location = hinge
info['hinge'] = [round(v, 5) for v in hinge]
print('INFO', json.dumps(info))
json.dump(info, open(os.path.join(out, 'recorder.json'), 'w'))
export(os.path.join(out, 'recorder.glb'), [o for o in bpy.context.scene.objects if o.type == 'MESH'])
