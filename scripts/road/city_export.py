"""Lindsay Street past Hogg Market, out of the Esplanade district, for the web.

Road frame (= three's world after the glTF Y-up swap): the street's centreline runs along +z (driving
east), +x is the left/north kerb side, y up, origin on the centreline at Blender x = -30.
Keeps the corridor round the street, crops big meshes to it, cuts them into 50 m cells (so the
renderer can cull), flattens the procedural materials to colours the exporter understands, and
writes the lamps as JSON."""
import bpy, bmesh, sys, json, math, mathutils
argv = sys.argv[sys.argv.index('--') + 1:]
src, out_glb, out_json = argv[:3]
bpy.ops.wm.open_mainfile(filepath=src, load_ui=False)
V = mathutils.Vector

# the street: Lindsay's centreline (OSM extract), nearly straight between these ends
A, B = V((-69.6, -81.8)), V((263.3, -136.8))
u = (B - A).normalized()
n = V((-u.y, u.x))
ORG = A + u * ((-30 - A.x) / u.x)
ZMIN, ZMAX, XMAX = -70, 335, 80
CELL = 50

def frame(p):
    q = V((p.x, p.y)) - ORG
    return q.dot(n), q.dot(u)   # (three x, three z)

def inside(p, pad=0):
    x, z = frame(p)
    return ZMIN - pad < z < ZMAX + pad and abs(x) < XMAX + pad

DROP = ('08_PEDESTRIANS', '11_CAMERAS', '12_COLLISION', '13_GAMEPLAY_REFERENCE', '00_WORLD_REFERENCE')
def top_collection(o):
    for c in bpy.data.collections:
        if o.name in c.objects:
            # walk up to the top-level collection
            name = c.name
            for top in bpy.context.scene.collection.children:
                if top.name == name or name in [cc.name for cc in top.children_recursive]:
                    return top.name
            return name
    return ''

# instanced collections → real objects (so they can be cropped and exported once each)
bpy.ops.object.select_all(action='DESELECT')
inst = [o for o in bpy.context.scene.objects if o.type == 'EMPTY' and o.instance_type == 'COLLECTION']
print('INSTANCERS', len(inst))
for o in inst:
    o.select_set(True)
if inst:
    bpy.context.view_layer.objects.active = inst[0]
    bpy.ops.object.duplicates_make_real(use_base_parent=False, use_hierarchy=False)

# the lamps first (positions in the road frame), then no lights in the file
lamps = []
for o in bpy.context.scene.objects:
    if o.type == 'LIGHT':
        p = o.matrix_world.translation
        if inside(p, 10):
            x, z = frame(p)
            d = o.data
            lamps.append({'name': o.name.split('.')[0], 'type': d.type, 'p': [round(x, 2), round(p.z, 2), round(z, 2)],
                          'c': [round(c, 3) for c in d.color], 'e': round(d.energy, 1),
                          'spot': round(d.spot_size, 2) if d.type == 'SPOT' else 0,
                          'dir': [round(v, 3) for v in (lambda q: (q.dot(V((n.x, n.y, 0))), q.z, q.dot(V((u.x, u.y, 0)))))(o.matrix_world.to_quaternion() @ V((0, 0, -1)))]})

cols = {}
for o in list(bpy.context.scene.objects):
    cols[o.name] = top_collection(o)
kill = []
for o in list(bpy.context.scene.objects):
    top = cols[o.name]
    if o.type in ('LIGHT', 'CAMERA', 'LIGHT_PROBE', 'SPEAKER') or top in DROP or o.hide_render:
        kill.append(o); continue
    if o.type not in ('MESH', 'CURVE', 'EMPTY'):
        kill.append(o); continue
    if o.type == 'EMPTY':
        continue
    bb = [o.matrix_world @ V(c) for c in o.bound_box]
    xs, zs = zip(*[frame(p) for p in bb])
    if max(zs) < ZMIN or min(zs) > ZMAX or min(xs) > XMAX or max(xs) < -XMAX:
        kill.append(o)
for o in kill:
    bpy.data.objects.remove(o, do_unlink=True)
print('KEPT', len(bpy.context.scene.objects))

# wires and other curves → thin tubes
for o in [o for o in bpy.context.scene.objects if o.type == 'CURVE']:
    if o.data.bevel_depth == 0 and not o.data.bevel_object and o.data.extrude == 0:
        o.data.bevel_depth = 0.012
        o.data.bevel_resolution = 1
    bpy.ops.object.select_all(action='DESELECT')
    o.select_set(True); bpy.context.view_layer.objects.active = o
    bpy.ops.object.convert(target='MESH')

# modifiers applied (single-user data first)
bpy.ops.object.select_all(action='DESELECT')
for o in bpy.context.scene.objects:
    if o.type == 'MESH' and o.modifiers:
        if o.data.users > 1:
            o.data = o.data.copy()
        bpy.context.view_layer.objects.active = o
        for m in list(o.modifiers):
            try:
                bpy.ops.object.modifier_apply(modifier=m.name)
            except Exception as e:
                print('MODFAIL', o.name, m.type, e); o.modifiers.remove(m)

# vehicles parked in our lane would be driven through: move them out of it
for o in list(bpy.context.scene.objects):
    if cols.get(o.name) == '07_VEHICLES' and o.type == 'MESH':
        c = sum((o.matrix_world @ V(b) for b in o.bound_box), V()) / 8
        x, z = frame(c)
        if -0.6 < x < 4.2 and -20 < z < 300:
            print('LANE VEHICLE removed', o.name, round(x, 1), round(z, 1))
            bpy.data.objects.remove(o, do_unlink=True)

# crop the big single-user meshes to the corridor and cut them into cells along the street
made = 0
for o in [o for o in bpy.context.scene.objects if o.type == 'MESH']:
    me = o.data
    if me.users > 1 or len(me.polygons) < 200:
        continue
    mw = o.matrix_world
    bm = bmesh.new(); bm.from_mesh(me)
    keyz = {}
    gone = []
    for f in bm.faces:
        c = mw @ f.calc_center_median()
        x, z = frame(c)
        if not (ZMIN < z < ZMAX and abs(x) < XMAX):
            gone.append(f)
        else:
            keyz[f.index] = int(math.floor(z / CELL))
    cells = sorted(set(keyz.values()))
    if len(cells) <= 1:
        bmesh.ops.delete(bm, geom=gone, context='FACES')
        bm.to_mesh(me); bm.free(); me.update()
        continue
    bm.free()
    for cell in cells:
        dup = o.copy(); dup.data = me.copy()
        for c in o.users_collection:
            c.objects.link(dup)
        b2 = bmesh.new(); b2.from_mesh(dup.data); b2.faces.ensure_lookup_table()
        out = [f for f in b2.faces if keyz.get(f.index) != cell]
        bmesh.ops.delete(b2, geom=out, context='FACES')
        b2.to_mesh(dup.data); b2.free(); dup.data.update()
        dup.name = f'{o.name}_c{cell}'
        made += 1
    bpy.data.objects.remove(o, do_unlink=True)
print('CELL PIECES', made)

# materials: a colour the exporter can carry, from the procedural tree
def avg(cols):
    cols = [c for c in cols if c is not None]
    if not cols: return None
    return [sum(c[i] for c in cols) / len(cols) for i in range(3)]

def est(sock, depth=0):
    """an average colour for what feeds this socket (None: unknown); 'IMG' + node for an image"""
    if depth > 12: return None
    if not sock.is_linked:
        v = sock.default_value
        try: return [v[0], v[1], v[2]]
        except TypeError: return [v, v, v]
    nd = sock.links[0].from_node
    t = nd.type
    if t == 'TEX_IMAGE': return ('IMG', nd)
    if t == 'VALTORGB':
        return avg([list(e.color[:3]) for e in nd.color_ramp.elements])
    if t == 'TEX_BRICK':
        c1, c2, mo = (est(nd.inputs[k], depth + 1) for k in ('Color1', 'Color2', 'Mortar'))
        b = avg([c1, c2])
        return [0.85 * b[i] + 0.15 * mo[i] for i in range(3)] if b and mo else b
    if t == 'RGB':
        return list(nd.outputs[0].default_value[:3])
    if t in ('MIX', 'MIX_RGB'):
        ins = [s for s in nd.inputs if s.type == 'RGBA' and s.enabled]
        got = [est(s, depth + 1) for s in ins[:2]]
        for g in got:
            if isinstance(g, tuple): return g
        return avg(got)
    for s in nd.inputs:
        if s.enabled and s.type in ('RGBA',):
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

report = []
for m in bpy.data.materials:
    if not m.use_nodes or not m.node_tree: continue
    nt = m.node_tree
    bsdf = next((x for x in nt.nodes if x.type == 'BSDF_PRINCIPLED'), None)
    if not bsdf: continue
    bc = bsdf.inputs['Base Color']
    c = est(bc)
    img = None
    if isinstance(c, tuple):
        img = c[1]; c = None
    r = scalar(bsdf.inputs['Roughness'], 0.8)
    for s in list(bsdf.inputs):
        for l in list(s.links):
            nt.links.remove(l)
    if img is not None:
        nt.links.new(img.outputs['Color'], bc)
    elif c is not None:
        bc.default_value = (c[0], c[1], c[2], 1)
    bsdf.inputs['Roughness'].default_value = max(0.05, min(1, r))
    em = bsdf.inputs['Emission Strength'].default_value
    report.append((m.name, [round(x, 3) for x in (c or [-1, -1, -1])], round(r, 2), round(em, 2), 'img' if img else ''))
for r in report:
    print('MAT', r)

# trees are most of the triangles and sit in the mist: halve them; per-collection triangle counts
import collections
per = collections.Counter()
for ob in [ob for ob in bpy.context.scene.objects if ob.type == 'MESH']:
    top = cols.get(ob.name) or cols.get(ob.name.rsplit('_c', 1)[0], '')
    if top == '09_VEGETATION' and len(ob.data.polygons) > 400:
        if ob.data.users > 1: ob.data = ob.data.copy()
        m = ob.modifiers.new('dec', 'DECIMATE'); m.ratio = 0.35
        bpy.context.view_layer.objects.active = ob
        bpy.ops.object.modifier_apply(modifier='dec')
    per[top] += sum(len(p.vertices) - 2 for p in ob.data.polygons)
print('PER', per.most_common())
# the street lamps: each loose lump of the lamp material, its centre in the road frame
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
        x, z = frame(c)
        bulbs.append([round(x, 2), round(c.z, 2), round(z, 2)])
    bm.free()
print('BULBS', len(bulbs))
# the road frame as one parent rotation: Blender (x, y) → (n·p, −u·p) so glTF lands +z along the street
root = bpy.data.objects.new('LINDSAY', None)
bpy.context.scene.collection.objects.link(root)
Rm = mathutils.Matrix(((n.x, n.y, 0, 0), (-u.x, -u.y, 0, 0), (0, 0, 1, 0), (0, 0, 0, 1)))
root.matrix_world = Rm @ mathutils.Matrix.Translation((-ORG.x, -ORG.y, 0))
for ob in bpy.context.scene.objects:
    if ob is root or ob.parent: continue
    mw = ob.matrix_world.copy()
    ob.parent = root
    ob.matrix_world = root.matrix_world @ mw

tris = sum(sum(len(p.vertices) - 2 for p in ob.data.polygons) for ob in bpy.context.scene.objects if ob.type == 'MESH')
print('MESH OBJECTS', sum(1 for ob in bpy.context.scene.objects if ob.type == 'MESH'), 'TRIS', tris)
# the street's own line in the road frame, for the car's lane
line = [(-163.9, -66.8), (-69.6, -81.8), (-26.2, -89.6), (46.1, -101.2), (86.3, -107.6), (145.7, -117.1), (155.7, -118.7), (263.3, -136.8)]
json.dump({'lamps': lamps, 'bulbs': bulbs, 'centre': [[round(v, 2) for v in frame(V(p))] for p in line],
           'tower': [round(v, 2) for v in frame(V((110.6, -78.5)))]}, open(out_json, 'w'), indent=0)
print('LAMPS', len(lamps))
for img in bpy.data.images:
    if img.size[0] > 1024:
        img.scale(1024, max(1, 1024 * img.size[1] // img.size[0]))
bpy.ops.export_scene.gltf(filepath=out_glb, export_format='GLB', use_selection=False, export_apply=True,
    export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=7,
    export_image_format='WEBP', export_animations=False, export_cameras=False, export_lights=False,
    export_extras=False, export_yup=True)
print('EXPORTED', out_glb)
