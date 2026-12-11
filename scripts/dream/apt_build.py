"""Aditi's flat for the opening dream, modelled and lit in Blender, the light baked by Cycles.

An old Kolkata flat on an upper floor, a morning in winter: red-oxide floors, pale distempered walls,
high ceilings, a ceiling fan, a steel almirah, a wooden bed, thin curtains with the sun coming
through. Bedroom (west) and the front room with her audio-restoration desk (east); outside the front
door, the building's landing with the morning coming in through its end window.

Coordinates are written as three.js's (metres, y up, x east, z south) and turned into Blender's here;
sets/dream.tsx uses the same numbers (APT). The light (sun, sky, bounce) is baked with diffuse colour
into two atlases (the rooms' shell, the furniture), denoised, and written as unlit-ready textures; the
things that move (the front door, the fan's blades, the curtains) stay separate objects.

  blender -b --python scripts/dream/apt_build.py -- <textures dir> <out dir> [samples] [atlas px] [interior pack dir]
Writes <out>/apt.glb and preview renders. The interior pack (the purchased "soviet interior props" set, its
src/ folder: Meshes_fbx/, Textures/) gives the flat its furniture; without it, the old box furniture.
"""
import bpy, bmesh, sys, os, math, random, mathutils
import numpy as np
V = mathutils.Vector
argv = sys.argv[sys.argv.index('--') + 1:]
TEX, OUT = argv[0], argv[1]
SAMPLES = int(argv[2]) if len(argv) > 2 else 128
PX = int(argv[3]) if len(argv) > 3 else 4096
PACK = argv[4] if len(argv) > 4 else None
R = random.Random(3)
bpy.ops.wm.read_homefile(use_empty=True)
sc = bpy.context.scene


def B(x, y, z):
    """three.js (x, y up, z south) → Blender (x, y north, z up)"""
    return V((x, -z, y))


# ───────────────────────────── materials ─────────────────────────────
MATS = {}


def mat(name, color, rough=0.8, noise=0.0, scale=6.0, bump=0.0, metal=0.0, trans=0.0, emit=None, image=None, wave=None):
    """a Principled material; `noise` mottles the colour, `wave` adds a wood grain (scale), `bump` a surface"""
    if name in MATS:
        return MATS[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    p = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    c = V(color)
    p.inputs['Base Color'].default_value = (*c, 1)
    p.inputs['Roughness'].default_value = rough
    p.inputs['Metallic'].default_value = metal
    col_out = None
    if image:
        tx = nt.nodes.new('ShaderNodeTexImage')
        tx.image = bpy.data.images.load(os.path.join(TEX, image))
        col_out = tx.outputs['Color']
    if noise or wave:
        tc = nt.nodes.new('ShaderNodeTexCoord')
        if wave:
            wv = nt.nodes.new('ShaderNodeTexWave')
            wv.inputs['Scale'].default_value = wave
            wv.inputs['Distortion'].default_value = 6
            wv.inputs['Detail'].default_value = 3
            nt.links.new(tc.outputs['Object'], wv.inputs['Vector'])
            fac = wv.outputs['Fac']
        else:
            nz = nt.nodes.new('ShaderNodeTexNoise')
            nz.inputs['Scale'].default_value = scale
            nz.inputs['Detail'].default_value = 8
            nt.links.new(tc.outputs['Object'], nz.inputs['Vector'])
            fac = nz.outputs['Fac']
        ramp = nt.nodes.new('ShaderNodeValToRGB')
        k = noise or 0.25
        ramp.color_ramp.elements[0].color = (*(c * (1 - k)), 1)
        ramp.color_ramp.elements[1].color = (*(c * (1 + k * 0.6)), 1)
        nt.links.new(fac, ramp.inputs['Fac'])
        col_out = ramp.outputs['Color'] if not col_out else col_out
        if bump:
            bm = nt.nodes.new('ShaderNodeBump')
            bm.inputs['Strength'].default_value = bump
            nt.links.new(fac, bm.inputs['Height'])
            nt.links.new(bm.outputs['Normal'], p.inputs['Normal'])
    if col_out:
        nt.links.new(col_out, p.inputs['Base Color'])
    if trans:
        # thin cloth: the light comes through it
        tr = nt.nodes.new('ShaderNodeBsdfTranslucent')
        tr.inputs['Color'].default_value = (*c, 1)
        mix = nt.nodes.new('ShaderNodeMixShader')
        mix.inputs['Fac'].default_value = trans
        out = next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL')
        nt.links.new(p.outputs['BSDF'], mix.inputs[1])
        nt.links.new(tr.outputs['BSDF'], mix.inputs[2])
        nt.links.new(mix.outputs['Shader'], out.inputs['Surface'])
    if emit:
        p.inputs['Emission Strength'].default_value = emit
        if col_out:
            nt.links.new(col_out, p.inputs['Emission Color'])
        else:
            p.inputs['Emission Color'].default_value = (*c, 1)
    MATS[name] = m
    return m


def srgb(h):
    h = h.lstrip('#')
    return tuple(((int(h[i:i + 2], 16) / 255) ** 2.2) for i in (0, 2, 4))


M = {
    'floor': mat('floor', srgb('#8a3426'), 0.3, noise=0.18, scale=3, bump=0.02),
    'floor_corr': mat('floor_corr', srgb('#8c877c'), 0.45, noise=0.3, scale=40, bump=0.05),
    'wall_bed': mat('wall_bed', srgb('#a7c2bd'), 0.92, noise=0.12, scale=2.5, bump=0.03),
    'wall_liv': mat('wall_liv', srgb('#d9cfb4'), 0.92, noise=0.12, scale=2.5, bump=0.03),
    'wall_corr': mat('wall_corr', srgb('#e2d4a8'), 0.9, noise=0.25, scale=2, bump=0.04),
    'dado_corr': mat('dado_corr', srgb('#4f6e58'), 0.5, noise=0.15, scale=3),
    'ceiling': mat('ceiling', srgb('#ece8de'), 0.95, noise=0.06, scale=2),
    'skirting': mat('skirting', srgb('#5a2019'), 0.35),
    'wood': mat('wood', srgb('#5e3b22'), 0.5, wave=3.5, noise=0.3),
    'wood_dark': mat('wood_dark', srgb('#3a2416'), 0.45, wave=4, noise=0.3),
    'paint_green': mat('paint_green', srgb('#3f5f4c'), 0.5, noise=0.08),
    'iron': mat('iron', srgb('#2a2b2a'), 0.55),
    'steel': mat('steel', srgb('#7d8c86'), 0.38, noise=0.05),
    'sheet': mat('sheet', srgb('#d9c49e'), 0.85, noise=0.1, scale=14, bump=0.02),
    'sheet_print': mat('sheet_print', srgb('#b4535a'), 0.85, noise=0.4, scale=22),
    'pillow': mat('pillow', srgb('#ece3d2'), 0.85, noise=0.05, scale=10),
    'kantha': mat('kantha', srgb('#9e3a3a'), 0.9, noise=0.35, scale=30, bump=0.05),
    'mattress': mat('mattress', srgb('#cfc6b0'), 0.9),
    'curtain': mat('curtain', srgb('#efe2c2'), 0.9, noise=0.08, scale=8, trans=0.55),
    'coir': mat('coir', srgb('#7a5530'), 0.95, noise=0.4, scale=60, bump=0.2),
    'black': mat('black', srgb('#141414'), 0.6),
    'plastic': mat('plastic', srgb('#2a2a2c'), 0.4),
    'cream': mat('cream', srgb('#e8e2d2'), 0.5),
    'brass': mat('brass', srgb('#a8823c'), 0.35),
    'book1': mat('book1', srgb('#7a2b2b'), 0.7), 'book2': mat('book2', srgb('#2b4a6a'), 0.7),
    'book3': mat('book3', srgb('#c9b27a'), 0.7), 'book4': mat('book4', srgb('#3c5a3a'), 0.7),
    'tape': mat('tape', srgb('#1d1d1f'), 0.4),
    'tape_lbl': mat('tape_lbl', srgb('#e9e1cf'), 0.7, noise=0.3, scale=90),
    'plant': mat('plant', srgb('#3d6b2e'), 0.7, noise=0.35, scale=20),
    'pot': mat('pot', srgb('#9a4a2a'), 0.8),
    'facade': mat('facade', (1, 1, 1), 1.0, image='facade.png', emit=2.2),
    'calendar': mat('calendar', (1, 1, 1), 0.8, image='calendar.png'),
    'photo': mat('photo', (1, 1, 1), 0.5, image='photo.png'),
    'switch': mat('switch', srgb('#efece4'), 0.4),
    'towel': mat('towel', srgb('#6f8fb0'), 0.95, noise=0.2, scale=40),
    'mesh_spk': mat('mesh_spk', srgb('#202022'), 0.8, noise=0.2, scale=200),
}

# ───────────────────────────── geometry helpers ─────────────────────────────
GROUP = {}  # object name -> 'shell' | 'props'


def link(o, group):
    sc.collection.objects.link(o)
    GROUP[o.name] = group
    return o


def box(name, x0, x1, y0, y1, z0, z1, m, group='props', bevel=0.004, seg=2):
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts:
        v.co = B(x0 + (v.co.x + 0.5) * (x1 - x0), y0 + (v.co.z + 0.5) * (y1 - y0), z0 + (0.5 - v.co.y) * (z1 - z0))
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    me.materials.append(m)
    link(o, group)
    if bevel:
        md = o.modifiers.new('bv', 'BEVEL')
        md.width = bevel
        md.segments = seg
        md.limit_method = 'ANGLE'
    return o


def cyl(name, x, y0, y1, z, r, m, group='props', verts=24, axis='y'):
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=verts, radius1=r, radius2=r, depth=1)
    for v in bm.verts:
        if axis == 'y':
            v.co = B(x + v.co.x, y0 + (v.co.z + 0.5) * (y1 - y0), z + v.co.y)
        elif axis == 'x':  # along x from y0..y1 (as x range), at height x, depth z
            v.co = B(y0 + (v.co.z + 0.5) * (y1 - y0), x + v.co.x, z + v.co.y)
        else:  # along z
            v.co = B(x + v.co.x, z + v.co.y, y0 + (v.co.z + 0.5) * (y1 - y0))
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    me.materials.append(m)
    link(o, group)
    sm = o.data
    for p in sm.polygons:
        p.use_smooth = len(p.vertices) == 4
    return o


def plane(name, corners, m, group='props', uv=True):
    """a quad from four three.js corners (counter-clockwise seen from its front), with 0..1 UVs"""
    me = bpy.data.meshes.new(name)
    me.from_pydata([B(*c) for c in corners], [], [(0, 1, 2, 3)])
    if uv:
        me.uv_layers.new(name='src')
        for i, l in enumerate(me.loops):
            me.uv_layers['src'].data[i].uv = [(0, 0), (1, 0), (1, 1), (0, 1)][i]
    o = bpy.data.objects.new(name, me)
    me.materials.append(m)
    link(o, group)
    return o


def grid(name, x0, x1, z0, z1, nx, nz, height, m, group='props', solid=0.0):
    """a cloth: a grid over (x, z), each vertex's height from height(x, z)"""
    me = bpy.data.meshes.new(name)
    vs, fs = [], []
    for j in range(nz + 1):
        for i in range(nx + 1):
            x = x0 + (x1 - x0) * i / nx
            z = z0 + (z1 - z0) * j / nz
            p = height(x, z)
            vs.append(B(*p) if isinstance(p, tuple) else B(x, p, z))
    for j in range(nz):
        for i in range(nx):
            a = j * (nx + 1) + i
            fs.append((a, a + 1, a + nx + 2, a + nx + 1))
    me.from_pydata(vs, [], fs)
    for p in me.polygons:
        p.use_smooth = True
    o = bpy.data.objects.new(name, me)
    me.materials.append(m)
    link(o, group)
    if solid:
        md = o.modifiers.new('s', 'SOLIDIFY')
        md.thickness = solid
    return o


def wall_x(name, x, z0, z1, y1, m, holes=(), t=0.15, side=1):
    """a wall in the plane x (thickness toward +x if side>0), from z0..z1, with holes (z0, z1, y0, y1)"""
    xa, xb = (x, x + t) if side > 0 else (x - t, x)
    zs = sorted({z0, z1, *[h[0] for h in holes], *[h[1] for h in holes]})
    for k in range(len(zs) - 1):
        a, b = zs[k], zs[k + 1]
        hs = [h for h in holes if h[0] <= a and h[1] >= b]
        if not hs:
            box(f'{name}_{k}', xa, xb, 0, y1, a, b, m, 'shell', 0)
        else:
            h = hs[0]
            if h[2] > 0:
                box(f'{name}_{k}lo', xa, xb, 0, h[2], a, b, m, 'shell', 0)
            box(f'{name}_{k}hi', xa, xb, h[3], y1, a, b, m, 'shell', 0)


def wall_z(name, z, x0, x1, y1, m, holes=(), t=0.15, side=1):
    za, zb = (z, z + t) if side > 0 else (z - t, z)
    xs = sorted({x0, x1, *[h[0] for h in holes], *[h[1] for h in holes]})
    for k in range(len(xs) - 1):
        a, b = xs[k], xs[k + 1]
        hs = [h for h in holes if h[0] <= a and h[1] >= b]
        if not hs:
            box(f'{name}_{k}', a, b, 0, y1, za, zb, m, 'shell', 0)
        else:
            h = hs[0]
            if h[2] > 0:
                box(f'{name}_{k}lo', a, b, 0, h[2], za, zb, m, 'shell', 0)
            box(f'{name}_{k}hi', a, b, h[3], y1, za, zb, m, 'shell', 0)


PACK_MAT = None


def pack(name, at, face, native=(0, 1), scale=1.0, y=0.0, group='props'):
    """a piece of the interior pack: turned from facing `native` to facing `face` (three's x, z), scaled,
    its footprint centred on `at` (three's x, z), standing at `y`. Its own texture atlas reads its own UVs."""
    global PACK_MAT
    if PACK_MAT is None:
        PACK_MAT = bpy.data.materials.new('pack')
        PACK_MAT.use_nodes = True
        nt = PACK_MAT.node_tree
        p = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
        tx = nt.nodes.new('ShaderNodeTexImage')
        tx.image = bpy.data.images.load(os.path.join(PACK, 'Textures', 'Interior_D.tga'))
        nt.links.new(tx.outputs['Color'], p.inputs['Base Color'])
        p.inputs['Roughness'].default_value = 0.7
    before = set(bpy.data.objects)
    bpy.ops.import_scene.fbx(filepath=os.path.join(PACK, 'Meshes_fbx', name + '.fbx'))
    new = [o for o in bpy.data.objects if o not in before]
    o = next(x for x in new if x.type == 'MESH')
    me = o.data
    me.transform(o.matrix_world)
    for x in new:
        bpy.data.objects.remove(x)
    me.transform(mathutils.Matrix.Rotation(math.atan2(-face[1], face[0]) - math.atan2(-native[1], native[0]), 4, 'Z') @ mathutils.Matrix.Scale(scale, 4))
    lo = V([min(v.co[i] for v in me.vertices) for i in range(3)])
    hi = V([max(v.co[i] for v in me.vertices) for i in range(3)])
    to = B(at[0], y, at[1])
    me.transform(mathutils.Matrix.Translation(V((to.x - (lo.x + hi.x) / 2, to.y - (lo.y + hi.y) / 2, to.z - lo.z))))
    me.uv_layers[0].name = 'src'
    me.materials.clear()
    me.materials.append(PACK_MAT)
    for pg in me.polygons:
        pg.material_index = 0
    o = bpy.data.objects.new('pk_' + name, me)
    link(o, group)
    print('PACK', o.name, [round(x, 2) for x in (lo.x, hi.x, lo.y, hi.y, lo.z, hi.z)])
    return o


# ───────────────────────────── the flat ─────────────────────────────
H = 3.1
# floors and ceilings
box('floor_bed', -3.8, 0.0, -0.06, 0, 0, 3.6, M['floor'], 'shell', 0)
box('floor_liv', 0.0, 4.2, -0.06, 0, 0, 3.6, M['floor'], 'shell', 0)
box('floor_corr', 0.7, 5.0, -0.06, 0, -1.8, -0.15, M['floor_corr'], 'shell', 0)
box('ceil_bed', -3.8, 0.0, H, H + 0.1, 0, 3.6, M['ceiling'], 'shell', 0)
box('ceil_liv', 0.0, 4.2, H, H + 0.1, 0, 3.6, M['ceiling'], 'shell', 0)
box('ceil_corr', 0.7, 5.0, 3.0, 3.1, -1.8, -0.15, M['ceiling'], 'shell', 0)
# the doorway's threshold (the front door's sill, red stone)
box('sill', 2.4, 3.3, 0, 0.02, -0.15, 0, M['skirting'], 'shell', 0.003)
# walls
WIN_BED = (-3.0, -1.6, 0.85, 2.35)
WIN_LIV = (1.0, 2.4, 0.85, 2.35)
FRONT = (2.4, 3.3, 0, 2.1)
BEDDOOR = (0.35, 1.25, 0, 2.1)
wall_x('w_west', -3.8, 0, 3.6, H, M['wall_bed'], side=-1)
wall_z('w_south_bed', 3.6, -3.95, 0, H, M['wall_bed'], [WIN_BED])
wall_z('w_south_liv', 3.6, 0, 4.35, H, M['wall_liv'], [WIN_LIV])
wall_z('w_north_bed', 0, -3.95, 0, H, M['wall_bed'], side=-1)
wall_z('w_north_liv', 0, 0, 4.35, H, M['wall_liv'], [FRONT], side=-1)
wall_x('w_east', 4.2, 0, 3.6, H, M['wall_liv'])
# the partition: bedroom side and front-room side are different colours (two thin skins)
wall_x('w_part_b', 0, 0, 3.6, H, M['wall_bed'], [BEDDOOR], t=0.075, side=-1)
wall_x('w_part_l', 0, 0, 3.6, H, M['wall_liv'], [BEDDOOR], t=0.075, side=1)
# the landing outside: green oil paint to the dado, cream above; the end window to the east
wall_z('c_north', -1.8, 0.7, 5.15, 3.0, M['wall_corr'], side=-1)
box('c_north_dado', 0.7, 5.0, 0, 1.2, -1.81, -1.8, M['dado_corr'], 'shell', 0)
wall_x('c_east', 5.0, -1.8, -0.15, 3.0, M['wall_corr'], [(-1.45, -0.5, 1.0, 2.35)])
box('c_east_dado_a', 4.99, 5.0, 0, 1.0, -1.8, -0.15, M['dado_corr'], 'shell', 0)
wall_x('c_west', 0.7, -1.8, -0.15, 3.0, M['wall_corr'], side=-1)
box('c_west_dado', 0.7, 0.71, 0, 1.2, -1.8, -0.15, M['dado_corr'], 'shell', 0)
box('c_south_dado_a', 0.7, 2.4, 0, 1.2, -0.16, -0.15, M['dado_corr'], 'shell', 0)
box('c_south_dado_b', 3.3, 5.0, 0, 1.2, -0.16, -0.15, M['dado_corr'], 'shell', 0)
# skirting
for nm, a in [('sk_w', (-3.8, -3.79, 0, 3.6)), ('sk_nb', (-3.8, 0, 0, 0.01)), ('sk_sb', (-3.8, 0, 3.59, 3.6)),
              ('sk_e', (4.19, 4.2, 0, 3.6)), ('sk_sl', (0, 4.2, 3.59, 3.6)), ('sk_nl1', (0, 2.4, 0, 0.01)), ('sk_nl2', (3.3, 4.2, 0, 0.01))]:
    box(nm, a[0], a[1], 0, 0.1, a[2], a[3], M['skirting'], 'shell', 0)

# windows: a green-painted wooden frame, iron bars, two shutter leaves folded back against the wall
for nm, (x0, x1, y0, y1) in [('win_bed', WIN_BED), ('win_liv', WIN_LIV)]:
    z = 3.6
    for a, b, c, d in [(x0 - 0.07, x0, y0 - 0.07, y1 + 0.07), (x1, x1 + 0.07, y0 - 0.07, y1 + 0.07), (x0, x1, y1, y1 + 0.07), (x0, x1, y0 - 0.07, y0)]:
        box(f'{nm}_fr', a, b, c, d, z - 0.02, z + 0.17, M['paint_green'], 'props', 0.006)
    box(f'{nm}_ledge', x0 - 0.1, x1 + 0.1, y0 - 0.04, y0, z - 0.1, z + 0.02, M['paint_green'], 'props', 0.006)
    n = int((x1 - x0) / 0.12)
    for i in range(1, n):
        x = x0 + (x1 - x0) * i / n
        cyl(f'{nm}_bar{i}', x, y0, y1, z + 0.1, 0.007, M['iron'], 'props', 8)
    box(f'{nm}_bar_h', x0, x1, (y0 + y1) / 2 - 0.01, (y0 + y1) / 2 + 0.01, z + 0.09, z + 0.11, M['iron'], 'props', 0)
    for k, (sx, d) in enumerate([(x0, -1), (x1, 1)]):  # shutters open inward, flat to the wall
        box(f'{nm}_sh{k}', min(sx, sx + d * 0.7) if d > 0 else sx - 0.7, sx + 0.7 if d > 0 else sx, y0, y1, z - 0.05, z - 0.02, M['paint_green'], 'props', 0.005)
    # the house across the lane (it lights the room, it casts nothing)
    cx = (x0 + x1) / 2
    f = plane(f'{nm}_facade', [(cx + 4, -2, z + 5.5), (cx - 4, -2, z + 5.5), (cx - 4, 7, z + 5.5), (cx + 4, 7, z + 5.5)], M['facade'], 'props')
    f.visible_shadow = False
    GROUP.pop(f.name)  # not baked: shown in three as it is
# the landing's window: iron bars, the morning behind it
for i in range(1, 8):
    z = -1.45 + 0.95 * i / 8
    cyl(f'cwin_bar{i}', 5.07, 1.0, 2.35, z, 0.007, M['iron'], 'props', 8)
box('cwin_fr', 5.0, 5.15, 0.97, 1.0, -1.48, -0.47, M['paint_green'], 'props', 0.004)

# curtains: thin cotton on a rod, gathered in folds, one side drawn back
CURT = []
for nm, (x0, x1, y0, y1) in [('cur_bed', WIN_BED), ('cur_liv', WIN_LIV)]:
    z = 3.52
    cyl(f'{nm}_rod', y1 + 0.18, x0 - 0.25, x1 + 0.25, z, 0.012, M['brass'], 'props', 10, axis='x')
    for k, (a, b) in enumerate([(x0 - 0.22, x0 + 0.38), (x1 - 0.75, x1 + 0.22)]):
        def drape(x, yy, a=a, b=b, k=k):
            t = (x - a) / (b - a)
            fold = math.sin(t * math.pi * 9) * 0.035
            return (x, yy, z - fold - 0.03 + (0.02 if k else 0))
        me2 = bpy.data.meshes.new(f'{nm}_{k}')
        vs, fs = [], []
        nx, ny = 40, 14
        for j in range(ny + 1):
            yy = 0.06 + (y1 + 0.18 - 0.06) * j / ny
            for i in range(nx + 1):
                x = a + (b - a) * i / nx
                vs.append(B(*drape(x, yy)))
        for j in range(ny):
            for i in range(nx):
                q = j * (nx + 1) + i
                fs.append((q, q + 1, q + nx + 2, q + nx + 1))
        me2.from_pydata(vs, [], fs)
        for p in me2.polygons:
            p.use_smooth = True
        oc = bpy.data.objects.new(f'{nm}_{k}', me2)
        me2.materials.append(M['curtain'])
        link(oc, 'props')
        CURT.append(oc.name)

# ── the bedroom ──
# bed: a wooden frame, headboard to the west wall, the mattress
BX0, BX1, BZ0, BZ1, TOP = -3.74, -1.66, 1.62, 3.18, 0.6
box('bed_base', BX0, BX1, 0.18, 0.42, BZ0, BZ1, M['wood'], 'props', 0.01)
for x in (BX0 + 0.04, BX1 - 0.04):
    for z in (BZ0 + 0.04, BZ1 - 0.04):
        box('bed_leg', x - 0.035, x + 0.035, 0, 0.2, z - 0.035, z + 0.035, M['wood'], 'props', 0.006)
box('bed_head', -3.8, -3.72, 0, 1.08, BZ0 - 0.02, BZ1 + 0.02, M['wood'], 'props', 0.012)
box('bed_head_top', -3.81, -3.71, 1.04, 1.12, BZ0 - 0.04, BZ1 + 0.04, M['wood_dark'], 'props', 0.015)
box('bed_foot', BX1, BX1 + 0.07, 0, 0.66, BZ0 - 0.02, BZ1 + 0.02, M['wood'], 'props', 0.012)
box('mattress', BX0 + 0.03, BX1 - 0.03, 0.42, 0.58, BZ0 + 0.03, BZ1 - 0.03, M['mattress'], 'props', 0.04, 4)


def sheet_h(x, z):
    """the bedsheet: on the mattress, over its edges and down; slept in (a hollow where she lay, creases)"""
    ex = max(0.0, max(BX0 + 0.02 - x, x - (BX1 - 0.02)))
    ez = max(0.0, max(BZ0 + 0.02 - z, z - (BZ1 - 0.02)))
    e = max(ex, ez)
    y = TOP + 0.005 - min(e * 1.6, 0.2) - max(0, e - 0.12) * 0.8
    if e > 0.02:  # pulled out from the side, hanging away
        dx = (1 if x > BX1 else -1 if x < BX0 else 0) * min(e, 0.12) * 0.25
        dz = (1 if z > BZ1 else -1 if z < BZ0 else 0) * min(e, 0.12) * 0.25
    else:
        dx = dz = 0
    hollow = math.exp(-(((z - 2.62) / 0.32) ** 2)) * (1 / (1 + math.exp(-(x + 3.35) * 12))) * (1 / (1 + math.exp((x + 2.0) * 10)))
    y -= hollow * 0.035
    y += 0.006 * math.sin(x * 23 + z * 7) * math.sin(z * 17 - x * 5) + 0.004 * math.sin(x * 51 + z * 37)
    return (x + dx, y, z + dz)


grid('sheet', BX0 - 0.18, BX1 + 0.04, BZ0 - 0.2, BZ1 + 0.2, 72, 56, sheet_h, M['sheet'], 'props')
# her pillow (pressed) and the other one


def pillow(nm, cx, cz, press):
    o = box(nm, cx - 0.23, cx + 0.23, TOP, TOP + 0.15, cz - 0.33, cz + 0.33, M['pillow'], 'props', 0.06, 4)
    sub = o.modifiers.new('s', 'SUBSURF')
    sub.levels = 2
    sub.render_levels = 2
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
    o.modifiers.clear()
    o.data = me
    for v in me.vertices:
        p = v.co
        d = math.hypot(p.x - cx, (-p.y) - cz)
        if p.z > TOP + 0.06:
            p.z -= press * math.exp(-(d / 0.16) ** 2)
        p.z = TOP + (p.z - TOP) * (1 - 0.25 * min(1, abs((-p.y) - cz) / 0.33) ** 2)
    me.materials.clear()
    me.materials.append(M['pillow'])
    for pl in me.polygons:
        pl.use_smooth = True


pillow('pillow_a', -3.47, 2.66, 0.07)
pillow('pillow_b', -3.5, 2.0, 0.015)
# the kantha thrown off toward the foot, crumpled


def kantha_h(x, z):
    u = (x + 2.55) / 0.9
    base = TOP + 0.03 + 0.07 * math.exp(-((x + 2.0) / 0.25) ** 2) + 0.05 * math.sin(z * 9 + x * 4) * math.sin(x * 11)
    return base + 0.015 * math.sin(z * 31) * math.sin(x * 27) + 0.03 * max(0, 1 - abs(u - 0.5) * 2)


grid('kantha', -2.55, -1.62, 1.68, 3.12, 40, 52, kantha_h, M['kantha'], 'props', 0.006)
# side table and what's on it: a steel glass, a small clock, a book
ST = 0.55  # its top
if PACK:
    pack('Nightstand_closed', (-3.56, 1.26), (1, 0), scale=0.68)
    ST = 0.83 * 0.68
else:
    box('side_table', -3.78, -3.3, 0.5, 0.55, 1.02, 1.5, M['wood'], 'props', 0.008)
    box('side_table_b', -3.76, -3.32, 0.08, 0.5, 1.04, 1.48, M['wood'], 'props', 0.006)
cyl('glass', -3.62, ST, ST + 0.11, 1.18, 0.032, M['steel'], 'props', 20)
box('clock', -3.48, -3.4, ST, ST + 0.11, 1.3, 1.42, M['cream'], 'props', 0.01)
box('book_bed', -3.74, -3.52, ST, ST + 0.03, 1.3, 1.44, M['book1'], 'props', 0.004)
# the steel almirah (Godrej-grey green), against the north wall
if PACK:
    pack('Closet01', (-2.8, 0.29), (0, 1), scale=0.8)
else:
    box('almirah', -3.3, -2.3, 0, 1.95, 0.02, 0.57, M['steel'], 'props', 0.012)
    box('almirah_seam', -2.802, -2.798, 0.06, 1.9, 0.57, 0.575, M['black'], 'props', 0)
    box('almirah_handle', -2.85, -2.82, 0.95, 1.15, 0.575, 0.59, M['iron'], 'props', 0.004)
    box('almirah_lock', -2.79, -2.76, 1.12, 1.16, 0.575, 0.585, M['brass'], 'props', 0.003)
# her photograph of her mother above the bed, in a dark frame; the calendar by the door
box('photo_frame', -3.8, -3.775, 1.42, 1.9, 2.18, 2.6, M['wood_dark'], 'props', 0.006)
plane('photo', [(-3.77, 1.46, 2.56), (-3.77, 1.46, 2.22), (-3.77, 1.86, 2.22), (-3.77, 1.86, 2.56)], M['photo'], 'props')
plane('calendar', [(-0.08, 1.25, 2.55), (-0.08, 1.25, 2.15), (-0.08, 1.85, 2.15), (-0.08, 1.85, 2.55)], M['calendar'], 'props')
# a wooden chair by the window, a towel over its back
CX, CZ = -1.25, 3.1
if PACK:
    pack('Chair05', (CX, CZ - 0.02), (0, -1))
else:
  box('chair_seat', CX - 0.22, CX + 0.22, 0.44, 0.48, CZ - 0.22, CZ + 0.22, M['wood'], 'props', 0.006)
  for dx in (-0.19, 0.19):
    for dz in (-0.19, 0.19):
        box('chair_leg', CX + dx - 0.02, CX + dx + 0.02, 0, 0.44, CZ + dz - 0.02, CZ + dz + 0.02, M['wood'], 'props', 0.004)
  box('chair_back', CX - 0.22, CX + 0.22, 0.48, 0.95, CZ + 0.18, CZ + 0.22, M['wood'], 'props', 0.006)
  box('towel', CX - 0.2, CX + 0.2, 0.62, 0.97, CZ + 0.15, CZ + 0.25, M['towel'], 'props', 0.03, 3)
# the ceiling fan: the canopy, the rod, the motor; its blades are their own object (they turn)
FAN = (-2.2, 1.9)
cyl('fan_canopy', FAN[0], H - 0.06, H, FAN[1], 0.07, M['cream'], 'props', 24)
cyl('fan_rod', FAN[0], 2.72, H - 0.06, FAN[1], 0.012, M['cream'], 'props', 10)
cyl('fan_motor', FAN[0], 2.6, 2.74, FAN[1], 0.11, M['cream'], 'props', 32)
bl = []
for k in range(3):
    a = k * 2 * math.pi / 3
    ca, sa = math.cos(a), math.sin(a)
    pts = [(0.1, -0.03), (0.62, -0.06), (0.62, 0.06), (0.1, 0.03)]
    corners = [(FAN[0] + ca * r - sa * w, 2.66 + 0.012 * (r - 0.1), FAN[1] + sa * r + ca * w) for r, w in pts]
    o = plane(f'fan_blade{k}', corners[::-1], M['cream'], 'props', uv=False)
    md = o.modifiers.new('s', 'SOLIDIFY')
    md.thickness = 0.006
    bl.append(o)
# a tube light batten on the north wall (off), the switchboard by the door
box('tube', -2.0, -0.9, 2.45, 2.5, 0.01, 0.06, M['cream'], 'props', 0.01)
box('switch_bed', -0.09, -0.075, 1.15, 1.35, 1.35, 1.55, M['switch'], 'props', 0.004)
# the bedroom door, open, flat against the wall behind it
box('bed_door', -0.86, -0.04, 0, 2.08, 0.38, 0.42, M['wood'], 'props', 0.006)
box('bed_door_frame_a', -0.075, 0.075, 0, 2.15, 0.3, 0.35, M['wood_dark'], 'props', 0.004)
box('bed_door_frame_b', -0.075, 0.075, 0, 2.15, 1.25, 1.3, M['wood_dark'], 'props', 0.004)
box('bed_door_frame_c', -0.075, 0.075, 2.1, 2.15, 0.35, 1.25, M['wood_dark'], 'props', 0.004)

# ── the front room ──
# her desk against the east wall: speakers, a closed laptop, headphones, the tapes; the deck itself is
# the scene's (it plays)
DX0, DX1, DZ0, DZ1, DTOP = 3.5, 4.18, 1.35, 3.05, 0.76
box('desk_top', DX0, DX1, DTOP - 0.035, DTOP, DZ0, DZ1, M['wood_dark'], 'props', 0.006)
for z in (DZ0 + 0.04, DZ1 - 0.04):
    box('desk_side', DX0 + 0.02, DX1 - 0.02, 0, DTOP - 0.035, z - 0.02, z + 0.02, M['wood_dark'], 'props', 0.004)
box('desk_back', DX1 - 0.03, DX1 - 0.01, 0.3, DTOP - 0.035, DZ0, DZ1, M['wood_dark'], 'props', 0.004)
for z in (DZ0 + 0.17, DZ1 - 0.17):
    box('speaker', 3.95, 4.15, DTOP, DTOP + 0.3, z - 0.1, z + 0.1, M['plastic'], 'props', 0.008)
    cyl('woofer', DTOP + 0.11, 3.94, 3.945, z, 0.06, M['mesh_spk'], 'props', 24, axis='x')
box('laptop', 3.62, 3.92, DTOP, DTOP + 0.02, 2.62, 2.92, M['steel'], 'props', 0.004)
box('tape_stack', 4.0, 4.1, DTOP, DTOP + 0.09, 1.62, 1.72, M['tape'], 'props', 0.002)
box('mug', 3.66, 3.74, DTOP, DTOP + 0.1, 1.55, 1.63, M['cream'], 'props', 0.01)
if PACK:
    pack('Light01_table', (3.98, 2.9), (-1, 0.35), native=(1, 0), y=DTOP)
else:
    cyl('lamp_base', 4.05, DTOP, DTOP + 0.02, 2.95, 0.07, M['iron'], 'props', 20)
    cyl('lamp_arm', 4.05, DTOP + 0.02, DTOP + 0.42, 2.95, 0.008, M['iron'], 'props', 8)
# shelves of tapes over the desk
for k, y in enumerate((1.28, 1.62, 1.96)):
    box(f'shelf{k}', 4.0, 4.2, y - 0.02, y, DZ0, DZ1, M['wood'], 'props', 0.004)
    z = DZ0 + 0.03
    while z < DZ1 - 0.04:
        w = 0.016 if R.random() < 0.85 else 0.11
        if w > 0.1:
            box('reelbox', 4.02, 4.19, y, y + 0.19, z, z + 0.03, M[R.choice(['book2', 'book3'])], 'props', 0.002)
            z += 0.04
            continue
        box('tapebox', 4.05, 4.18, y, y + 0.11, z, z + w, M[R.choice(['tape', 'tape', 'tape_lbl', 'book1', 'book4'])], 'props', 0.001)
        z += w + 0.002
# her chair
CHX, CHZ = 3.12, 2.2
if PACK:
    # (its seat at 0.5, where hers was: the scene seats her there)
    pack('Chair01', (CHX - 0.03, CHZ), (1, 0))
else:
    box('dchair_seat', CHX - 0.22, CHX + 0.22, 0.45, 0.5, CHZ - 0.22, CHZ + 0.22, M['wood'], 'props', 0.008)
    for dx in (-0.19, 0.19):
        for dz in (-0.19, 0.19):
            box('dchair_leg', CHX + dx - 0.02, CHX + dx + 0.02, 0, 0.45, CHZ + dz - 0.02, CHZ + dz + 0.02, M['wood'], 'props', 0.004)
    box('dchair_back', CHX - 0.25, CHX - 0.21, 0.5, 0.98, CHZ - 0.22, CHZ + 0.22, M['wood'], 'props', 0.006)
# a low bookshelf under the window side, a plant on it
box('bookshelf', 0.15, 1.0, 0, 0.9, 3.22, 3.58, M['wood'], 'props', 0.008)
x = 0.18
while x < 0.95:
    w = 0.025 + R.random() * 0.03
    h = 0.22 + R.random() * 0.1
    box('book', x, x + w, 0.47, 0.47 + h, 3.27, 3.5, M[R.choice(['book1', 'book2', 'book3', 'book4'])], 'props', 0.002)
    x += w + 0.003
if PACK:
    pack('Houseplant02', (0.62, 3.4), (0, -1), y=0.9)
    pack('Armchair01a', (2.05, 2.95), (-0.45, -0.9), native=(1, 0), scale=0.95)
    pack('Clock01', (0.9, 0.02), (0, 1), native=(-1, 0), y=1.85)
    pack('Painting01a', (0.11, 2.3), (1, 0), native=(1, 0), scale=0.85, y=1.25)
else:
  cyl('pot', 0.7, 0.9, 1.1, 3.4, 0.1, M['pot'], 'props', 20)
for k in range(9 if not PACK else 0):
    a = k * 0.7
    box('leaf', 0.7 + math.cos(a) * 0.06 - 0.02, 0.7 + math.cos(a) * 0.06 + 0.02, 1.1, 1.38 + R.random() * 0.15, 3.4 + math.sin(a) * 0.06 - 0.01, 3.4 + math.sin(a) * 0.06 + 0.01, M['plant'], 'props', 0.008)
# a wooden divan along the partition, south of the bedroom door
if PACK:
    pack('Sofa03_2_red', (0.47, 2.27), (1, 0), native=(1, 0), scale=0.93)
else:
    box('divan', 0.08, 0.86, 0, 0.42, 1.55, 3.3, M['wood'], 'props', 0.01)
    box('divan_mat', 0.1, 0.84, 0.42, 0.5, 1.58, 3.27, M['sheet_print'], 'props', 0.03, 3)
    box('cushion', 0.1, 0.3, 0.5, 0.85, 1.7, 2.3, M['pillow'], 'props', 0.05, 3)
# shoe rack by the front door, sandals on it
box('shoe_rack', 1.55, 2.25, 0, 0.45, 0.03, 0.38, M['wood'], 'props', 0.006)
for k, x in enumerate((1.62, 1.72, 1.92, 2.04)):
    box('sandal', x, x + 0.09, 0.45, 0.47, 0.06, 0.32, M[['coir', 'black', 'coir', 'kantha'][k]], 'props', 0.008)
box('switch_liv', 2.0, 2.15, 1.15, 1.35, 0.0, 0.015, M['switch'], 'props', 0.004)
box('tube_liv', 1.0, 2.1, 2.45, 2.5, 3.55, 3.59, M['cream'], 'props', 0.01)
# the front door: a framed wooden door with raised panels, hinged on its east side; it opens inward
box('front_frame_a', 2.33, 2.4, 0, 2.17, -0.16, 0.0, M['wood_dark'], 'props', 0.004)
box('front_frame_b', 3.3, 3.37, 0, 2.17, -0.16, 0.0, M['wood_dark'], 'props', 0.004)
box('front_frame_c', 2.33, 3.37, 2.1, 2.17, -0.16, 0.0, M['wood_dark'], 'props', 0.004)
door = [box('front_door', 2.41, 3.29, 0.01, 2.09, -0.065, -0.02, M['wood_dark'], 'props', 0.004)]
for y0, y1 in ((0.12, 0.95), (1.08, 1.95)):
    for x0, x1 in ((2.5, 2.82), (2.88, 3.2)):
        door.append(box('front_panel', x0, x1, y0, y1, -0.075, -0.01, M['wood'], 'props', 0.012, 3))
door.append(box('front_bolt', 2.5, 2.62, 1.9, 1.93, -0.012, 0.0, M['brass'], 'props', 0.003))
# the landing: bare tiles at the door, the neighbours' door opposite, the meter boards, a tulsi pot
box('ndoor', 3.5, 4.4, 0.01, 2.09, -1.8, -1.76, M['wood_dark'], 'props', 0.004)
box('ndoor_plate', 3.75, 3.95, 1.45, 1.53, -1.76, -1.75, M['brass'], 'props', 0.002)
box('meter', 1.0, 1.55, 1.6, 2.2, -1.8, -1.72, M['wood'], 'props', 0.006)
box('meter_b', 1.08, 1.25, 1.75, 1.95, -1.72, -1.69, M['black'], 'props', 0.004)
cyl('tulsi_pot', 4.75, 0, 0.32, -1.5, 0.13, M['pot'], 'props', 20)
for k in range(7):
    a = k * 0.9
    box('tulsi', 4.75 + math.cos(a) * 0.05 - 0.015, 4.75 + math.cos(a) * 0.05 + 0.015, 0.32, 0.6 + R.random() * 0.12, -1.5 + math.sin(a) * 0.05 - 0.008, -1.5 + math.sin(a) * 0.05 + 0.008, M['plant'], 'props', 0.006)
cyl('corr_pipe', 4.92, 0, 3.0, -1.7, 0.03, M['iron'], 'props', 12)

# ───────────────────────────── light ─────────────────────────────
world = bpy.data.worlds.new('w')
sc.world = world
world.use_nodes = True
bg = world.node_tree.nodes['Background']
bg.inputs['Color'].default_value = (0.55, 0.68, 0.86, 1)
bg.inputs['Strength'].default_value = 3.0
sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
sc.collection.objects.link(sun)
sun.data.energy = 9.0
sun.data.color = (1.0, 0.86, 0.68)
sun.data.angle = math.radians(1.2)
# the sun low in the south-east: its light travels west, down and north
SUN = V((-0.62, -0.42, -0.66)).normalized()  # three.js direction of travel
sun.rotation_euler = (-B(*SUN)).to_track_quat('Z', 'Y').to_euler()
print('SUN three dir', tuple(SUN))

# ───────────────────────────── bake ─────────────────────────────
for o in list(sc.objects):
    if o.type == 'MESH':
        if o.modifiers:
            dg = bpy.context.evaluated_depsgraph_get()
            me = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
            o.modifiers.clear()
            mats = [s.material for s in o.material_slots]
            o.data = me
            me.materials.clear()
            for m in mats:
                me.materials.append(m)
sc.render.engine = 'CYCLES'
sc.cycles.device = 'CPU'
sc.cycles.samples = SAMPLES
sc.cycles.use_denoising = False
sc.cycles.max_bounces = 6
sc.cycles.diffuse_bounces = 4
sc.view_settings.view_transform = 'Standard'
sc.view_settings.look = 'None'

groups = {'shell': [], 'props': []}
for n, g in GROUP.items():
    o = sc.objects.get(n)
    if o and o.type == 'MESH':
        groups[g].append(o)
MOVING = {'front_door', 'fan_blades', *CURT}


def moving(o):
    return o.name in CURT or o.name.startswith(('fan_blade', 'front_door', 'front_panel', 'front_bolt'))


SIZE = {'shell': PX // 2 if PX >= 4096 else PX, 'props': PX}
atlas = {}
for g, objs in groups.items():
    # one material per (material, atlas): the bake target node must not be shared across atlases
    for o in objs:
        for s in o.material_slots:
            if s.material and not s.material.name.endswith('@' + g):
                key = s.material.name + '@' + g
                s.material = bpy.data.materials.get(key) or s.material.copy()
                s.material.name = key
    # (one mesh per atlas, besides what moves: Cycles bakes object by object, and hundreds of small ones
    # cost more in setup than in light)
    keep = [o for o in objs if moving(o)]
    rest = [o for o in objs if o not in keep]
    bpy.ops.object.select_all(action='DESELECT')
    for o in rest:
        o.select_set(True)
    bpy.context.view_layer.objects.active = rest[0]
    bpy.ops.object.join()
    j = bpy.context.view_layer.objects.active
    j.name = f'apt_{g}'
    objs = groups[g] = [j, *keep]
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
        if 'bake' not in o.data.uv_layers:
            o.data.uv_layers.new(name='bake')
        o.data.uv_layers.active = o.data.uv_layers['bake']
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.0025, area_weight=0.0, scale_to_bounds=False)
    bpy.ops.uv.pack_islands(margin=0.002, rotate=True)
    bpy.ops.object.mode_set(mode='OBJECT')
    img = bpy.data.images.new(f'apt_{g}', SIZE[g], SIZE[g], float_buffer=True)
    atlas[g] = img
    for o in objs:
        for s in o.material_slots:
            nt = s.material.node_tree
            n = nt.nodes.get('bake_target') or nt.nodes.new('ShaderNodeTexImage')
            n.name = 'bake_target'
            n.image = img
            uvn = nt.nodes.get('bake_uv') or nt.nodes.new('ShaderNodeUVMap')
            uvn.name = 'bake_uv'
            uvn.uv_map = 'bake'
            nt.links.new(uvn.outputs['UV'], n.inputs['Vector'])
            nt.nodes.active = n
            # the source images (calendar, photo) read their own UVs, not the bake layout
            for tn in nt.nodes:
                if tn.type == 'TEX_IMAGE' and tn is not n and not tn.inputs['Vector'].links:
                    su = nt.nodes.new('ShaderNodeUVMap')
                    su.uv_map = 'src'
                    nt.links.new(su.outputs['UV'], tn.inputs['Vector'])
    import time
    t0 = time.time()
    bpy.ops.object.bake(type='COMBINED', pass_filter={'DIRECT', 'INDIRECT', 'DIFFUSE', 'TRANSMISSION', 'EMIT'}, margin=12, use_clear=True)
    print('BAKED', g, len(objs), 'objects', img.size[:], f'{time.time() - t0:.0f}s', flush=True)

# denoise each atlas (Open Image Denoise in the compositor of an empty scene), scale to fit 8 bits
den = bpy.data.scenes.new('den')
den.use_nodes = True
den.render.engine = 'CYCLES'
den.view_settings.view_transform = 'Standard'
den.render.image_settings.file_format = 'PNG'
EXPO = 0.4  # stored at 0.4x (sunlit patches stay under 1); sets/dream.tsx multiplies back
for g, img in atlas.items():
    px = np.empty(img.size[0] * img.size[1] * 4, np.float32)
    img.pixels.foreach_get(px)
    px[0::4] *= EXPO
    px[1::4] *= EXPO
    px[2::4] *= EXPO
    img.pixels.foreach_set(px)
    nt = den.node_tree
    nt.nodes.clear()
    i = nt.nodes.new('CompositorNodeImage')
    i.image = img
    dn = nt.nodes.new('CompositorNodeDenoise')
    dn.use_hdr = True
    co = nt.nodes.new('CompositorNodeComposite')
    nt.links.new(i.outputs['Image'], dn.inputs['Image'])
    nt.links.new(dn.outputs['Image'], co.inputs['Image'])
    den.render.resolution_x, den.render.resolution_y = img.size
    den.render.resolution_percentage = 100
    den.render.filepath = os.path.join(OUT, f'apt_{g}.png')
    bpy.ops.render.render(write_still=True, scene=den.name)
    print('DENOISED', g, flush=True)
    img2 = bpy.data.images.load(os.path.join(OUT, f'apt_{g}.png'))
    img2.name = f'apt_{g}_final'
    atlas[g] = img2

# ───────────────────────────── export ─────────────────────────────
if bpy.context.window:
    bpy.context.window.scene = sc
# each atlas's objects share one plain material (the baked image on the bake UVs); joined, except
# what moves
for g, objs in groups.items():
    m = bpy.data.materials.new(f'apt_{g}')
    m.use_nodes = True
    nt = m.node_tree
    p = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    tx = nt.nodes.new('ShaderNodeTexImage')
    tx.image = atlas[g]
    nt.links.new(tx.outputs['Color'], p.inputs['Base Color'])
    p.inputs['Roughness'].default_value = 1
    for o in objs:
        me = o.data
        for k in [l.name for l in me.uv_layers if l.name != 'bake']:
            me.uv_layers.remove(me.uv_layers[k])
        me.materials.clear()
        me.materials.append(m)
# the fan's blades as one object about the fan's axis, the door as one about its hinge
for name, members, pivot in [('fan_blades', [o for o in sc.objects if o.name.startswith('fan_blade')], B(FAN[0], 2.66, FAN[1])),
                             ('front_door', [o for o in sc.objects if o.name.startswith(('front_door', 'front_panel', 'front_bolt'))], B(3.29, 0, -0.04))]:
    bpy.ops.object.select_all(action='DESELECT')
    for o in members:
        o.select_set(True)
    bpy.context.view_layer.objects.active = members[0]
    bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = name
    sc.cursor.location = pivot
    bpy.ops.object.origin_set(type='ORIGIN_CURSOR')
for o in sc.objects:
    if o.name.endswith('_facade'):
        o.data.materials.clear()
        m = bpy.data.materials.new('facade_out')
        m.use_nodes = True
        p = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
        tx = m.node_tree.nodes.new('ShaderNodeTexImage')
        tx.image = bpy.data.images.load(os.path.join(TEX, 'facade.png'))
        m.node_tree.links.new(tx.outputs['Color'], p.inputs['Base Color'])
        o.data.materials.append(m)
for im in bpy.data.images:
    if im.name.startswith('apt_') and im.name.endswith('_final'):
        im.file_format = 'PNG'
bpy.ops.object.select_all(action='DESELECT')
for o in sc.objects:
    o.select_set(o.type == 'MESH')
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, 'apt.glb'), export_format='GLB', use_selection=True, export_image_format='WEBP',
                          export_image_quality=88, export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=6, export_yup=True)
for o in sc.objects:
    print('OUT', o.name, o.type, len(o.data.vertices) if o.type == 'MESH' else '')
print('DONE', flush=True)
