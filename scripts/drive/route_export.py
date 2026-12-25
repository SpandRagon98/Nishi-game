"""The drive to Hogg Market, for the web: the Esplanade district cut to a corridor round the route (Sudder Street
west, Chowringhee north past the closed mouth of Lindsay Street, a winding way through the Maidan, Esplanade, Bertram
Street south, Lindsay Street east to the market's clock tower), in 50 m cells so the
renderer can cull, flattened materials, and the street lamps as JSON. Also the yellow taxi and the hatchback,
each alone at the origin, for the traffic.

World frame: Blender's own (metres, X east, Y north) → glTF/three x = east, z = south, y up.

  blender -b <Phase01.blend> --python route_export.py -- <out_dir> [veh]
"""
import bpy, bmesh, sys, json, math, mathutils, collections
out = sys.argv[sys.argv.index('--') + 1]
V = mathutils.Vector

# the winding way through the Maidan (the drive's own road, drawn by drive/park.ts: same points there)
PARK = [(-152.6, 24.0), (-152.4, 30.6), (-152.5, 37.1), (-152.8, 43.6), (-153.6, 49.9), (-155.0, 56.0), (-157.0, 62.1), (-159.6, 68.1), (-162.6, 73.9), (-166.1, 79.3), (-170.0, 84.0), (-175.7, 89.0), (-182.2, 93.1), (-189.1, 96.5), (-196.0, 99.0), (-202.9, 100.5), (-209.9, 101.1), (-217.0, 101.1), (-224.0, 101.0), (-231.1, 100.5), (-238.2, 99.4), (-245.2, 98.6), (-252.0, 99.0), (-258.7, 100.7), (-265.4, 103.3), (-271.7, 106.8), (-277.0, 111.0), (-281.5, 116.3), (-285.4, 122.6), (-288.4, 129.3), (-290.0, 136.0), (-290.2, 142.8), (-289.2, 150.0), (-287.1, 156.9), (-284.0, 163.0), (-279.6, 168.2), (-274.0, 172.8), (-267.9, 176.7), (-262.0, 180.0), (-254.5, 182.7), (-247.0, 184.4), (-240.0, 187.0), (-233.3, 191.4), (-227.0, 196.8), (-222.0, 203.0), (-219.4, 210.2), (-218.1, 218.2), (-216.0, 226.0), (-213.2, 231.5), (-209.9, 237.0), (-206.4, 242.2), (-203.0, 247.0), (-198.8, 251.7), (-194.6, 255.7), (-190.0, 262.0), (-187.5, 266.8), (-184.8, 272.6), (-182.1, 278.9), (-179.3, 285.5), (-176.6, 292.0), (-174.0, 298.0), (-171.1, 304.8), (-168.4, 311.7), (-165.7, 318.3), (-163.0, 324.4), (-160.0, 330.0), (-156.1, 336.3), (-152.2, 341.9), (-147.9, 346.6), (-143.0, 350.0), (-137.3, 351.8), (-131.1, 352.3), (-124.5, 351.9), (-118.0, 351.0), (-111.7, 349.4), (-105.4, 347.0), (-98.9, 344.2), (-92.0, 341.5)]
ROUTE = [(215.4, -260.0), (198.1, -257.2), (127.0, -246.2), (118.5, -244.1), (73.2, -236.7), (23.0, -228.4), (-15.4, -222.1),
         (-30.5, -219.8), (-174.1, -196.1), (-176.5, -190.0), (-170.5, -123.3), (-168.7, -107.3), (-165.7, -81.1),
         (-163.9, -66.8), (-157.0, -10.1), *PARK, (52.8, 292.0), (13.0, 187.0), (12.0, 182.0), (-5.0, 81.0), (-13.7, 26.7),
         (-26.2, -89.6), (46.1, -101.2), (86.3, -107.6), (145.7, -117.1)]
W = 48          # keep everything this close to the route (the mist hides the rest)
CELL = 50
LANE_CLEAR = 5.0  # parked cars nearer the route's line than this would be driven through

def seg_d(p, a, b):
    ab = b - a
    t = max(0, min(1, (p - a).dot(ab) / ab.length_squared))
    return (a + ab * t - p).length

R2 = [V(p) for p in ROUTE]
def dist(x, y):
    p = V((x, y))
    return min(seg_d(p, R2[i], R2[i + 1]) for i in range(len(R2) - 1))

DROP = ('08_PEDESTRIANS', '11_CAMERAS', '12_COLLISION', '13_GAMEPLAY_REFERENCE', '00_WORLD_REFERENCE', '15_EXPORT_READY')
tops = {}
for top in bpy.context.scene.collection.children:
    for o in top.all_objects:
        tops.setdefault(o.name, top.name)

# ── the traffic cars first, each on its own ──
def export_vehicle(name, path):
    """a copy of the car at the origin (its own frame), exported alone, then removed"""
    keep = [o for o in bpy.data.objects if o.name == name or o.name.startswith(name + ' |')]
    root = next(o for o in keep if o.name == name)
    inv = root.matrix_world.inverted()
    made = []
    for o in keep:
        if o.type != 'MESH': continue
        c = o.copy(); c.data = o.data.copy()
        bpy.context.scene.collection.objects.link(c)
        c.parent = None
        c.matrix_world = inv @ o.matrix_world
        c.name = 'X ' + o.name.split('|')[-1].strip()
        made.append(c)
    bpy.ops.object.select_all(action='DESELECT')
    for c in made: c.select_set(True)
    bpy.context.view_layer.update()
    bb = [c.matrix_world @ V(p) for c in made for p in c.bound_box]
    print('VEH', name, 'lo', [round(min(p[i] for p in bb), 2) for i in range(3)], 'hi', [round(max(p[i] for p in bb), 2) for i in range(3)])
    for c in made:
        print('  PART', c.name, [round(v, 2) for v in c.matrix_world.translation], sorted({m.name for m in c.data.materials if m}))
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_apply=True,
        export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=7,
        export_image_format='WEBP', export_animations=False, export_cameras=False, export_lights=False, export_yup=True)
    for c in made: bpy.data.objects.remove(c, do_unlink=True)

# (a run of its own: Blender 5.3 crashes going on to the district after these exports)
if sys.argv[-1] == 'veh':
    export_vehicle('VEH | Hero yellow taxi', out + '/taxi.glb')
    export_vehicle('VEH | Hatch 02', out + '/hatch.glb')
    sys.exit(0)

# ── the lamps (world frame), then no lights in the file ──
lamps = []
for o in bpy.context.scene.objects:
    if o.type == 'LIGHT':
        p = o.matrix_world.translation
        if dist(p.x, p.y) < W:
            lamps.append({'name': o.name.split('.')[0], 'type': o.data.type, 'p': [round(p.x, 2), round(p.z, 2), round(-p.y, 2)],
                          'c': [round(c, 3) for c in o.data.color], 'e': round(o.data.energy, 1)})

kill = []
for o in list(bpy.context.scene.objects):
    top = tops.get(o.name, '')
    if o.type in ('LIGHT', 'CAMERA', 'LIGHT_PROBE', 'SPEAKER') or top in DROP or o.hide_render or o.type not in ('MESH', 'CURVE', 'EMPTY'):
        kill.append(o); continue
    if o.type == 'EMPTY':
        continue
    bb = [o.matrix_world @ V(c) for c in o.bound_box]
    cx = sum(p.x for p in bb) / 8; cy = sum(p.y for p in bb) / 8
    half = math.hypot(max(p.x for p in bb) - min(p.x for p in bb), max(p.y for p in bb) - min(p.y for p in bb)) / 2
    if dist(cx, cy) > W + half:
        kill.append(o); continue
    if top == '07_VEHICLES' and dist(cx, cy) < LANE_CLEAR:
        kill.append(o)
for o in kill:
    bpy.data.objects.remove(o, do_unlink=True)
print('KEPT', len(bpy.context.scene.objects), flush=True)

import time; T0 = time.time()
def log(*a): print('[%6.1fs]' % (time.time() - T0), *a, flush=True)
curves = [o for o in bpy.context.scene.objects if o.type == 'CURVE']
for o in curves:
    if o.data.bevel_depth == 0 and not o.data.bevel_object and o.data.extrude == 0:
        o.data.bevel_depth = 0.012; o.data.bevel_resolution = 1
bpy.ops.object.select_all(action='DESELECT')
for o in curves: o.select_set(True)
if curves:
    bpy.context.view_layer.objects.active = curves[0]
    bpy.ops.object.convert(target='MESH')
log('CURVES', len(curves))

for o in bpy.context.scene.objects:
    if o.type == 'MESH' and o.modifiers:
        if o.data.users > 1:
            o.data = o.data.copy()
        bpy.context.view_layer.objects.active = o
        for m in list(o.modifiers):
            try:
                log('MOD', o.name, m.type, len(o.data.polygons))
                bpy.ops.object.modifier_apply(modifier=m.name)
            except Exception as e:
                print('MODFAIL', o.name, m.type, e); o.modifiers.remove(m)

def keep_faces(o, keep):
    """rebuild o's mesh from the kept polygons (numpy): bmesh delete/remove hang or crash Blender 5.3 here"""
    me = o.data; n = len(me.polygons); nv = len(me.vertices); nl = len(me.loops)
    co = np.empty(nv * 3); me.vertices.foreach_get('co', co); co = co.reshape(nv, 3)
    lt = np.empty(n, np.int32); me.polygons.foreach_get('loop_total', lt)
    lv = np.empty(nl, np.int32); me.loops.foreach_get('vertex_index', lv)
    mi = np.empty(n, np.int32); me.polygons.foreach_get('material_index', mi)
    sm = np.empty(n, bool); me.polygons.foreach_get('use_smooth', sm)
    lm = np.repeat(keep, lt)
    uvs = []
    for L in me.uv_layers:
        u = np.empty(nl * 2, np.float32); L.data.foreach_get('uv', u); uvs.append((L.name, u.reshape(nl, 2)[lm]))
    nlv = lv[lm]; used = np.unique(nlv); remap = np.full(nv, -1, np.int32); remap[used] = np.arange(len(used))
    k = int(keep.sum()); klt = lt[keep]
    me2 = bpy.data.meshes.new(me.name)
    me2.vertices.add(len(used)); me2.vertices.foreach_set('co', co[used].ravel())
    me2.loops.add(len(nlv)); me2.loops.foreach_set('vertex_index', remap[nlv])
    me2.polygons.add(k)
    me2.polygons.foreach_set('loop_start', np.concatenate(([0], np.cumsum(klt)[:-1])).astype(np.int32))
    me2.polygons.foreach_set('loop_total', klt)
    for m in me.materials: me2.materials.append(m)
    me2.polygons.foreach_set('material_index', mi[keep]); me2.polygons.foreach_set('use_smooth', sm[keep])
    for name, u in uvs:
        L = me2.uv_layers.new(name=name); L.data.foreach_set('uv', u.ravel())
    me2.update(calc_edges=True); me2.validate()
    o.data = me2

# crop the big single-user meshes to the corridor (numpy: the district has over a million faces)
import numpy as np
RA = np.array([[p.x, p.y] for p in R2[:-1]]); RB = np.array([[p.x, p.y] for p in R2[1:]])
def dists(xy):
    """distance from each point (N, 2) to the route polyline"""
    ab = RB - RA
    t = np.clip(((xy[:, None, :] - RA[None]) * ab[None]).sum(-1) / (ab * ab).sum(-1)[None], 0, 1)
    q = RA[None] + t[..., None] * ab[None]
    return np.sqrt(((q - xy[:, None, :]) ** 2).sum(-1)).min(1)
PA = np.array(PARK[2:-8]); PB = np.array(PARK[3:-7])   # (past both junctions: Chowringhee's own things stay)
def park_dists(xy):
    ab = PB - PA
    t = np.clip(((xy[:, None, :] - PA[None]) * ab[None]).sum(-1) / (ab * ab).sum(-1)[None], 0, 1)
    return np.sqrt((((PA[None] + t[..., None] * ab[None]) - xy[:, None, :]) ** 2).sum(-1)).min(1)
CLEAR = 6.2  # nothing of the district's stands on the park road
cleared = 0
for o in [o for o in bpy.context.scene.objects if o.type == 'MESH' and tops.get(o.name, '') not in ('01_TERRAIN', '02_ROAD_NETWORK')]:
    me = o.data; n = len(me.polygons)
    if not n: continue
    c = np.empty(n * 3); me.polygons.foreach_get('center', c); c = c.reshape(n, 3)
    M = np.array(o.matrix_world); w = c @ M[:3, :3].T + M[:3, 3]
    near = (park_dists(w[:, :2]) < CLEAR) & (w[:, 2] < 7)
    if not near.any(): continue
    if me.users > 1 or near.all():
        bpy.data.objects.remove(o, do_unlink=True)
    else:
        keep_faces(o, ~near)
    cleared += 1
print('PARK CLEARED', cleared, flush=True)
cropped = 0
for o in [o for o in bpy.context.scene.objects if o.type == 'MESH']:
    me = o.data
    if me.users > 1 or len(me.polygons) < 200:
        continue
    n = len(me.polygons)
    log('CROP', o.name, n)
    c = np.empty(n * 3); me.polygons.foreach_get('center', c); c = c.reshape(n, 3)
    M = np.array(o.matrix_world)
    w = c @ M[:3, :3].T + M[:3, 3]
    far = np.nonzero(dists(w[:, :2]) > W)[0]
    if not len(far):
        continue
    if len(far) == n:
        bpy.data.objects.remove(o, do_unlink=True); continue
    keep = np.ones(n, bool); keep[far] = False
    keep_faces(o, keep)
    cropped += 1
print('CROPPED', cropped, flush=True)

# materials: a colour the exporter can carry, from the procedural tree
def avg(cs):
    cs = [c for c in cs if c is not None and not isinstance(c, tuple)]
    if not cs: return None
    return [sum(c[i] for c in cs) / len(cs) for i in range(3)]

def est(sock, depth=0):
    if depth > 12: return None
    if not sock.is_linked:
        v = sock.default_value
        try: return [v[0], v[1], v[2]]
        except TypeError: return [v, v, v]
    nd = sock.links[0].from_node
    t = nd.type
    if t == 'TEX_IMAGE': return ('IMG', nd)
    if t == 'VALTORGB': return avg([list(e.color[:3]) for e in nd.color_ramp.elements])
    if t == 'TEX_BRICK':
        c1, c2, mo = (est(nd.inputs[k], depth + 1) for k in ('Color1', 'Color2', 'Mortar'))
        b = avg([c1, c2])
        return [0.85 * b[i] + 0.15 * mo[i] for i in range(3)] if b and mo and not isinstance(mo, tuple) else b
    if t == 'RGB': return list(nd.outputs[0].default_value[:3])
    if t in ('MIX', 'MIX_RGB'):
        got = [est(s, depth + 1) for s in [s for s in nd.inputs if s.type == 'RGBA' and s.enabled][:2]]
        for g in got:
            if isinstance(g, tuple): return g
        return avg(got)
    for s in nd.inputs:
        if s.enabled and s.type == 'RGBA':
            return est(s, depth + 1)
    return None

def scalar(sock, dflt):
    if not sock.is_linked: return sock.default_value
    nd = sock.links[0].from_node
    if nd.type == 'VALTORGB':
        e = nd.color_ramp.elements
        return sum(sum(x.color[:3]) / 3 for x in e) / len(e)
    if nd.type == 'MAP_RANGE':
        return (nd.inputs['To Min'].default_value + nd.inputs['To Max'].default_value) / 2
    return dflt

for m in bpy.data.materials:
    if not m.use_nodes or not m.node_tree: continue
    nt = m.node_tree
    bsdf = next((x for x in nt.nodes if x.type == 'BSDF_PRINCIPLED'), None)
    if not bsdf: continue
    bc = bsdf.inputs['Base Color']
    c = est(bc); img = None
    if isinstance(c, tuple): img = c[1]; c = None
    r = scalar(bsdf.inputs['Roughness'], 0.8)
    for s in list(bsdf.inputs):
        for l in list(s.links):
            nt.links.remove(l)
    if img is not None: nt.links.new(img.outputs['Color'], bc)
    elif c is not None: bc.default_value = (c[0], c[1], c[2], 1)
    bsdf.inputs['Roughness'].default_value = max(0.05, min(1, r))

# trees are most of the triangles and stand in the mist: thin them
per = collections.Counter()
for ob in [ob for ob in bpy.context.scene.objects if ob.type == 'MESH']:
    top = tops.get(ob.name, '')
    if top == '09_VEGETATION' and len(ob.data.polygons) > 400:
        if ob.data.users > 1: ob.data = ob.data.copy()
        m = ob.modifiers.new('dec', 'DECIMATE'); m.ratio = 0.35
        bpy.context.view_layer.objects.active = ob
        bpy.ops.object.modifier_apply(modifier='dec')
    per[top] += sum(len(p.vertices) - 2 for p in ob.data.polygons)
print('PER', per.most_common())

# the street lamps' bulbs: each loose lump of the lamp material, its centre (three frame)
bulbs = []
for ob in [ob for ob in bpy.context.scene.objects if ob.type == 'MESH']:
    mi = [i for i, m in enumerate(ob.data.materials) if m and m.name.startswith('Lamp cream')]
    if not mi: continue
    bm = bmesh.new(); bm.from_mesh(ob.data)
    seen = set()
    for f in bm.faces:
        if f.material_index not in mi or f.index in seen: continue
        stack = [f]; comp = []; seen.add(f.index)
        while stack:
            g = stack.pop(); comp.append(g)
            for e in g.edges:
                for h in e.link_faces:
                    if h.index not in seen and h.material_index in mi:
                        seen.add(h.index); stack.append(h)
        c = sum((ob.matrix_world @ g.calc_center_median() for g in comp), V()) / len(comp)
        bulbs.append([round(c.x, 2), round(c.z, 2), round(-c.y, 2)])
    bm.free()
print('BULBS', len(bulbs))
tris = sum(sum(len(p.vertices) - 2 for p in ob.data.polygons) for ob in bpy.context.scene.objects if ob.type == 'MESH')
print('MESH OBJECTS', sum(1 for ob in bpy.context.scene.objects if ob.type == 'MESH'), 'TRIS', tris)
json.dump({'lamps': lamps, 'bulbs': bulbs, 'tower': [110.6, -78.5]}, open(out + '/route.json', 'w'))
for img in bpy.data.images:
    if img.size[0] > 1024:
        img.scale(1024, max(1, 1024 * img.size[1] // img.size[0]))
bpy.ops.export_scene.gltf(filepath=out + '/route.glb', export_format='GLB', use_selection=False, export_apply=True,
    export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=7,
    export_image_format='WEBP', export_animations=False, export_cameras=False, export_lights=False,
    export_extras=False, export_yup=True)
print('EXPORTED', out)
