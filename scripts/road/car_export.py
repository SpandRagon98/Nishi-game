"""Kabir's car for the web: the old saloon, right-hand drive (mirrored), in metres, car space = three's
(+z forward, +x the car's left, y up, origin on the road under the middle of the cabin)."""
import bpy, bmesh, sys, mathutils, math, json
argv = sys.argv[sys.argv.index('--') + 1:]
src, out_glb, out_json, tex_dir = argv[:4]
bpy.ops.wm.open_mainfile(filepath=src, load_ui=False)

# real size: a Renault 12 / Dacia 1300 is 4.34 m long
body = bpy.data.objects['Body']
S = 4.34 / body.dimensions.x
arm = bpy.data.objects['Armature']
meshes = [o for o in bpy.data.objects if o.type == 'MESH']
for o in meshes:
    mw = o.matrix_world.copy()
    for m in list(o.modifiers):
        o.modifiers.remove(m)
    o.parent = None
    o.matrix_world = mw
bpy.data.objects.remove(arm)

# Blender: front +x, left +y  →  front -y (glTF +z), and mirrored left/right (the wheel to the right)
R = mathutils.Matrix.Rotation(-math.pi / 2, 4, 'Z')
M = mathutils.Matrix.Diagonal((-S, S, S, 1))
T = M @ R
for o in meshes:
    o.matrix_world = T @ o.matrix_world
bpy.context.view_layer.update()
for o in meshes:
    o.select_set(True)
bpy.context.view_layer.objects.active = body
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
# a mirror turns faces inside out: turn them back
for o in meshes:
    bm = bmesh.new(); bm.from_mesh(o.data)
    if T.determinant() < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
    bm.to_mesh(o.data); bm.free(); o.data.update()

# ground and centre: the wheels' bottoms on z=0, origin under the middle of the wheelbase
zs = [ (o.matrix_world @ v.co).z for o in meshes if o.name.startswith('Wheel') for v in o.data.vertices]
zmin = min(zs)
wy = [ (o.matrix_world @ v.co).y for o in meshes if o.name.startswith('Wheel') for v in o.data.vertices]
cy = (min(wy) + max(wy)) / 2
for o in meshes:
    o.data.transform(mathutils.Matrix.Translation((0, -cy, -zmin)))
# wheels pivot on their own centres
info = {'scale': S}
for o in meshes:
    if o.name.startswith('Wheel'):
        c = sum((v.co for v in o.data.vertices), mathutils.Vector()) / len(o.data.vertices)
        o.data.transform(mathutils.Matrix.Translation(-c))
        o.location = c
        info[o.name] = [round(c.x, 4), round(c.z, 4), round(-c.y, 4)]   # three coords

# find parts: the steering wheel (a thin ring in front of the right seat), the rear glass
bm = bmesh.new(); bm.from_mesh(body.data); bm.faces.ensure_lookup_table()
mats = [m.name if m else '' for m in body.data.materials]
print('MATS', mats)
# loose parts
seen = set(); parts = []
for f in bm.faces:
    if f.index in seen: continue
    stack = [f]; comp = []
    seen.add(f.index)
    while stack:
        g = stack.pop(); comp.append(g)
        for e in g.edges:
            for h in e.link_faces:
                if h.index not in seen:
                    seen.add(h.index); stack.append(h)
    vs = {v for g in comp for v in g.verts}
    lo = mathutils.Vector((min(v.co.x for v in vs), min(v.co.y for v in vs), min(v.co.z for v in vs)))
    hi = mathutils.Vector((max(v.co.x for v in vs), max(v.co.y for v in vs), max(v.co.z for v in vs)))
    m = collections_mat = {}
    for g in comp: m[mats[g.material_index]] = m.get(mats[g.material_index], 0) + 1
    parts.append((len(comp), lo, hi, max(m, key=m.get)))
parts.sort(key=lambda p: -p[0])
for n, lo, hi, mat in parts[:80]:
    c = (lo + hi) / 2; d = hi - lo
    print('PART', n, mat, 'centre(three)', (round(c.x, 3), round(c.z, 3), round(-c.y, 3)), 'size', (round(d.x, 3), round(d.z, 3), round(d.y, 3)))
# glass faces behind the rear seat: their mean point and normal (the rear window)
gi = mats.index('glass') if 'glass' in mats else -1
rear = [f for f in bm.faces if f.material_index == gi and f.calc_center_median().y > 0.6]
if rear:
    c = sum((f.calc_center_median() for f in rear), mathutils.Vector()) / len(rear)
    n = sum((f.normal * f.calc_area() for f in rear), mathutils.Vector()).normalized()
    lo = [min(v.co[i] for f in rear for v in f.verts) for i in range(3)]
    hi = [max(v.co[i] for f in rear for v in f.verts) for i in range(3)]
    info['rearGlass'] = {'c': [c.x, c.z, -c.y], 'n': [n.x, n.z, -n.y], 'lo': [lo[0], lo[2], -hi[1]], 'hi': [hi[0], hi[2], -lo[1]], 'faces': len(rear)}
bm.free()
dims = body.dimensions
info['dims'] = [dims.x, dims.z, dims.y]
json.dump(info, open(out_json, 'w'), indent=1)
print('INFO', json.dumps(info))

# textures: smaller, the exporter writes WebP
for img in bpy.data.images:
    if img.size[0] > 2048:
        img.scale(2048, 2048 * img.size[1] // img.size[0])
bpy.ops.export_scene.gltf(filepath=out_glb, export_format='GLB', use_selection=False, export_apply=True,
    export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=6,
    export_image_format='WEBP', export_animations=False, export_cameras=False, export_lights=False)
print('EXPORTED', out_glb)
