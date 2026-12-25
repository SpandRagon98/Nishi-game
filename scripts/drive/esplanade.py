"""Esplanade's own landmarks for the drive, modelled on their real footprints (OpenStreetMap ways) and from photographs:
the Metropolitan Building with its clock tower at Dorina Crossing, Metro Cinema beside it, Chowringhee Hotel, the
Tipu Sultan mosque, Shaheed Minar out on the Maidan, the metro gate, the crossing's mast, police kiosk, hoardings
and road sign, the hawkers' stalls roped up for the night. Ambient shade is baked into the vertices.

  blender -b --python scripts/drive/esplanade.py -- <out.glb> [preview.png]

World frame as route_export.py (metres, X east, Y north).
"""
import bpy, math, random, sys
from mathutils import Vector as V, Matrix
args = sys.argv[sys.argv.index('--') + 1:]
random.seed(7)
bpy.ops.wm.read_homefile(use_empty=True)

COL = {'LM plaster': (.66, .62, .53), 'LM brick': (.30, .10, .07), 'LM glass': (.02, .025, .03), 'LM lit': (1, .62, .28), 'LM iron': (.03, .035, .04),
       'LM red': (.42, .02, .02), 'LM white': (.74, .74, .71), 'LM blue': (.02, .10, .42), 'LM green': (.05, .34, .14), 'LM sign': (.02, .07, .24),
       'LM letter': (.95, .95, .92), 'LM tarp blue': (.03, .11, .26), 'LM tarp orange': (.38, .13, .03), 'LM shutter': (.16, .17, .17), 'LM lamp': (1, .9, .75), 'LM poster': (.5, .42, .3)}
MAT = {}
for n, c in COL.items():
    m = MAT[n] = bpy.data.materials.new(n)
    m.use_nodes = True
    b = next(x for x in m.node_tree.nodes if x.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = (*c, 1)
    b.inputs['Roughness'].default_value = .2 if 'glass' in n else .8
NAMES = list(COL)


class B:
    """a mesh being put together: faces with a material, in the frame `m`"""
    def __init__(s, name): s.name, s.v, s.f, s.mi, s.m = name, [], [], [], Matrix()
    def face(s, pts, mat):
        i = len(s.v); s.v += [s.m @ V(p) for p in pts]; s.f.append(tuple(range(i, i + len(pts)))); s.mi.append(NAMES.index(mat))
    def box(s, x0, x1, y0, y1, z0, z1, mat, bottom=True):
        p = [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)]
        for q in ((0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7), (4, 5, 6, 7)) + (((3, 2, 1, 0),) if bottom else ()):
            s.face([p[k] for k in q], mat)
    def lathe(s, cx, cy, prof, n, mat, flute=0, a0=0):
        """prof: (radius, z) up; smooth rings"""
        R = []
        for r, z in prof:
            R.append([(cx + r * (1 - flute * (k % 2)) * math.cos(a0 + k * 2 * math.pi / n), cy + r * (1 - flute * (k % 2)) * math.sin(a0 + k * 2 * math.pi / n), z) for k in range(n)])
        for a, b in zip(R, R[1:]):
            for k in range(n): s.face([a[k], a[(k + 1) % n], b[(k + 1) % n], b[k]], mat)
    def text(s, body, size, at, rot, mat, depth=.04, align='CENTER'):
        c = bpy.data.curves.new('t', 'FONT'); c.body = body; c.size = size; c.extrude = depth; c.align_x = align; c.align_y = 'CENTER'; c.resolution_u = 2
        c.font = bpy.data.fonts.load('C:/Windows/Fonts/arialbd.ttf', check_existing=True)
        o = bpy.data.objects.new('t', c); bpy.context.scene.collection.objects.link(o)
        me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
        M = Matrix.Translation(at) @ rot
        for p in me.polygons: s.face([M @ me.vertices[k].co for k in p.vertices], mat)
        bpy.data.objects.remove(o)
    def done(s, smooth=False):
        me = bpy.data.meshes.new(s.name); me.from_pydata(s.v, [], s.f)
        for n in NAMES: me.materials.append(MAT[n])
        me.polygons.foreach_set('material_index', s.mi)
        o = bpy.data.objects.new(s.name, me); bpy.context.scene.collection.objects.link(o)
        bpy.context.view_layer.objects.active = o; o.select_set(True)
        bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=.002); bpy.ops.object.mode_set(mode='OBJECT')
        bpy.ops.object.shade_smooth_by_angle(angle=math.radians(38))
        bpy.ops.object.material_slot_remove_unused(); o.select_set(False)
        return o

# ── a facade in its own frame: x along the wall, y out of it (towards the street is −y), z up ──
def arch(b, x0, x1, z0, z1, ax0, ax1, sill, spring, mat='LM plaster', pane='LM glass', deep=.45, seg=9, ring=.17):
    """a panel of wall with a round-headed opening, its reveal, its pane and the moulding round it"""
    c, r = (ax0 + ax1) / 2, (ax1 - ax0) / 2
    P = [(c - r * math.cos(math.pi * k / seg), spring + r * math.sin(math.pi * k / seg)) for k in range(seg + 1)]
    b.face([(x0, 0, z0), (ax0, 0, z0), (ax0, 0, spring), (x0, 0, spring)], mat); b.face([(ax1, 0, z0), (x1, 0, z0), (x1, 0, spring), (ax1, 0, spring)], mat)
    if sill > z0: b.face([(ax0, 0, z0), (ax1, 0, z0), (ax1, 0, sill), (ax0, 0, sill)], mat)
    top = [(x0 + (x1 - x0) * k / seg, z1) for k in range(seg + 1)]
    b.face([(x0, 0, spring), (ax0, 0, spring), (x0, 0, z1)], mat); b.face([(ax1, 0, spring), (x1, 0, spring), (x1, 0, z1)], mat)
    for k in range(seg): b.face([(P[k][0], 0, P[k][1]), (P[k + 1][0], 0, P[k + 1][1]), (top[k + 1][0], 0, z1), (top[k][0], 0, z1)], mat)
    O = [(ax0, sill)] + P + [(ax1, sill)]
    for (xa, za), (xb, zb) in zip(O, O[1:]): b.face([(xa, 0, za), (xa, deep, za), (xb, deep, zb), (xb, 0, zb)], mat)
    b.face([(ax0, 0, sill), (ax1, 0, sill), (ax1, deep, sill), (ax0, deep, sill)], mat)
    b.face([(x, deep, z) for x, z in O], pane)
    if ring:
        q = r + ring
        E = [(c - q * math.cos(math.pi * k / seg), spring + q * math.sin(math.pi * k / seg)) for k in range(seg + 1)]
        for k in range(seg):
            b.face([(P[k][0], -.1, P[k][1]), (P[k + 1][0], -.1, P[k + 1][1]), (E[k + 1][0], -.1, E[k + 1][1]), (E[k][0], -.1, E[k][1])], mat)
            b.face([(E[k][0], -.1, E[k][1]), (E[k + 1][0], -.1, E[k + 1][1]), (E[k + 1][0], 0, E[k + 1][1]), (E[k][0], 0, E[k][1])], mat)
            b.face([(P[k][0], 0, P[k][1]), (P[k + 1][0], 0, P[k + 1][1]), (P[k + 1][0], -.1, P[k + 1][1]), (P[k][0], -.1, P[k][1])], mat)
        b.box(c - .13, c + .13, -.2, 0, spring + r - .05, spring + r + .42, mat)
def frame(b, ax0, ax1, sill, spring, y=.4, n=3):
    for k in range(1, n):
        x = ax0 + (ax1 - ax0) * k / n; b.box(x - .035, x + .035, y - .05, y, sill, spring + (ax1 - ax0) * .4, 'LM brick', False)
    b.box(ax0, ax1, y - .05, y, spring - .05, spring + .05, 'LM brick')
def cornice(b, x0, x1, z, d=.5, h=.6, mat='LM plaster'):
    b.box(x0, x1, -d * .35, 0, z, z + h * .4, mat); b.box(x0, x1, -d * .7, 0, z + h * .4, z + h * .7, mat); b.box(x0, x1, -d, 0, z + h * .7, z + h, mat)
def balusters(b, x0, x1, z, h=1.0, y=-.12, pitch=.42, mat='LM plaster'):
    b.box(x0, x1, y - .12, y + .12, z, z + .12, mat, False); b.box(x0, x1, y - .14, y + .14, z + h - .13, z + h, mat)
    n = max(1, int((x1 - x0) / pitch))
    for k in range(n): b.lathe(x0 + (k + .5) * (x1 - x0) / n, y, [(.05, z + .12), (.095, z + h * .36), (.045, z + h * .62), (.07, z + h - .13)], 5, mat)
def column(b, x, z0, z1, r=.2, y=-.28, mat='LM plaster'):
    b.box(x - r * 1.5, x + r * 1.5, y - r * 1.5, 0, z0, z0 + .28, mat)
    b.lathe(x, y, [(r * 1.25, z0 + .28), (r, z0 + .45), (r * .86, z1 - .5), (r * 1.1, z1 - .42), (r * 1.4, z1 - .26)], 10, mat)
    b.box(x - r * 1.6, x + r * 1.6, y - r * 1.6, 0, z1 - .26, z1, mat)
def urn(b, x, y, z, k=1, mat='LM plaster'):
    b.box(x - .3 * k, x + .3 * k, y - .3 * k, y + .3 * k, z, z + .5 * k, mat)
    b.lathe(x, y, [(.1 * k, z + .5 * k), (.32 * k, z + .95 * k), (.3 * k, z + 1.1 * k), (.1 * k, z + 1.3 * k), (.13 * k, z + 1.45 * k), (0, z + 1.65 * k)], 8, mat)
def along(p, q):
    """the frame of a wall seen from the street with p on its left"""
    d = V((q[0] - p[0], q[1] - p[1], 0)); L = d.length; d /= L
    return Matrix.Translation((p[0], p[1], 0)) @ Matrix(((d.x, -d.y, 0, 0), (d.y, d.x, 0, 0), (0, 0, 1, 0), (0, 0, 0, 1))), L
pane = lambda k=.1: 'LM lit' if random.random() < k else 'LM glass'

# ── the Metropolitan Building (Whiteaway, Laidlaw & Co., 1905): way 421239199 ──
G0, F1, F2, F3, TOP = 5.4, 10.9, 15.9, 20.6, 22.0
def metro_front(b, p, q, central=None):
    b.m, L = along(p, q); n = round(L / 4.7); w = L / n
    for i in range(n):
        x0, x1 = i * w, (i + 1) * w; c = (x0 + x1) / 2
        # the street arcade: rusticated red piers, the shutters down behind them
        for px in (x0, x1 - .55):
            for k in range(6): b.box(px, px + .55, -.12 if k % 2 else -.18, .6, k * .72, (k + 1) * .72 - .04, 'LM brick', False)
        b.box(x0, x1, 0, .5, 4.3, G0, 'LM plaster'); b.face([(x0 + .55, .6, 0), (x1 - .55, .6, 0), (x1 - .55, .6, 4.3), (x0 + .55, .6, 4.3)], 'LM shutter')
        for k in range(9): b.box(x0 + .55, x1 - .55, .54, .6, k * .46, k * .46 + .05, 'LM shutter', False)
        b.box(x0 + .6, x1 - .6, -.02, .1, 3.45, 4.25, random.choice(['LM red', 'LM sign', 'LM green', 'LM poster']))
        # first floor: one great arched window
        r = w * .29; arch(b, x0, x1, G0, F1, c - r, c + r, G0 + .75, G0 + 3.1, pane=pane()); frame(b, c - r, c + r, G0 + .75, G0 + 3.1, n=4)
        # second: a pair of small round heads behind a balcony; third: the open loggia
        for s in (-1, 1):
            a = c + s * w * .16; arch(b, min(c, c + s * w / 2), max(c, c + s * w / 2), F1, F2, a - .48, a + .48, F1 + .9, F1 + 3.2, pane=pane(.07), ring=.1, seg=6)
        r = w * .32; arch(b, x0, x1, F2, F3, c - r, c + r, F2 + .15, F2 + 2.3, pane='LM glass', deep=1.5)
        balusters(b, c - r, c + r, F2 + .15, .95, y=.12)
        b.box(c - w * .34, c + w * .34, -.75, 0, F1 + .3, F1 + .5, 'LM plaster'); balusters(b, c - w * .34, c + w * .34, F1 + .5, .85, y=-.6)
        for s in (-1, 1): b.box(c + s * w * .3 - .12, c + s * w * .3 + .12, -.55, 0, F1 - .3, F1 + .3, 'LM plaster')
        if i: column(b, x0, F1 + .1, F3 - .1, .21)
        balusters(b, x0 + .3, x1 - .3, TOP, 1.05, y=.25); b.box(x0 - .3, x0 + .3, 0, .5, TOP, TOP + 1.2, 'LM plaster')
        if i % 2 == 0: urn(b, x0, .25, TOP + 1.2, .8)
        for k in range(7): b.box(x0 + (k + .3) * w / 7, x0 + (k + .62) * w / 7, -.42, -.2, F3 + .28, F3 + .55, 'LM plaster')
    cornice(b, 0, L, G0 - .25, .45, .5); cornice(b, 0, L, F1 - .25, .35, .4); cornice(b, 0, L, F2 - .15, .22, .25); cornice(b, 0, L, F3 + .1, .95, 1.3)
    if central is not None:
        # the middle of the front comes forward: a bowed oriel, columns, a pediment with its scrolls
        c = central * w; R = 2.5
        for z0, z1 in ((G0, F1), (F1, F2), (F2, F3)):
            ring = [(c + R * math.sin(a), -R * .62 * math.cos(a)) for a in [math.radians(-90 + 180 * k / 6) for k in range(7)]]
            for (xa, ya), (xb, yb) in zip(ring, ring[1:]):
                b.face([(xa, ya, z0), (xb, yb, z0), (xb, yb, z0 + 1.1), (xa, ya, z0 + 1.1)], 'LM plaster'); b.face([(xa, ya, z1 - .8), (xb, yb, z1 - .8), (xb, yb, z1), (xa, ya, z1)], 'LM plaster')
                mx, my, nx, ny = xa * .12 + xb * .88, ya * .12 + yb * .88, xa * .88 + xb * .12, ya * .88 + yb * .12
                b.face([(nx, ny + .15, z0 + 1.1), (mx, my + .15, z0 + 1.1), (mx, my + .15, z1 - .8), (nx, ny + .15, z1 - .8)], pane(.25))
                b.lathe(xa, ya, [(.17, z0 + 1.1), (.13, z1 - .8)], 6, 'LM plaster')
            for zz, k in ((z0, 1.07), (z1 - .3, 1.09)):
                b.lathe(c, 0, [(R * k * .95, zz), (R * k, zz + .3), (0, zz + .3)], 14, 'LM plaster')
        for s in (-1, 1):
            for o in (3.0, 3.7): column(b, c + s * o, F1 + .1, F3 - .1, .26, -.4)
        b.box(c - 4.2, c + 4.2, -.7, .4, F3 + 1.4, F3 + 2.2, 'LM plaster')
        for k in range(8):  # the segmental pediment
            a0, a1 = [math.pi * j / 8 for j in (k, k + 1)]
            pa, pb = [(c - 3.6 * math.cos(a), F3 + 2.2 + 2.3 * math.sin(a)) for a in (a0, a1)]
            b.face([(pa[0], -.6, F3 + 2.2), (pb[0], -.6, F3 + 2.2), (pb[0], -.6, pb[1]), (pa[0], -.6, pa[1])], 'LM plaster')
            b.face([(pa[0], -.85, pa[1]), (pb[0], -.85, pb[1]), (pb[0], .4, pb[1]), (pa[0], .4, pa[1])], 'LM plaster')
            b.face([(pa[0], -.85, pa[1] - .3), (pb[0], -.85, pb[1] - .3), (pb[0], -.85, pb[1]), (pa[0], -.85, pa[1])], 'LM plaster')
        urn(b, c, -.4, F3 + 4.4, 1.1)
    b.m = Matrix()
def dome_tower(b, x, y, r, z0, zc, clock):
    """a drum with pilasters and round heads, a clock, the dome and its lantern"""
    n = 16; b.lathe(x, y, [(r, G0), (r, z0)], n, 'LM plaster')
    for k in range(6): b.lathe(x, y, [(r + (.1 if k % 2 else .16), k * .9), (r + (.1 if k % 2 else .16), k * .9 + .86)], n, 'LM brick')
    b.lathe(x, y, [(r + .02, 0), (r + .02, G0)], n, 'LM brick')
    for k in range(8):
        b.m = Matrix.Translation((x, y, 0)) @ Matrix.Rotation(k * math.pi / 4 + math.pi / 8 + math.pi / 2, 4, 'Z'); b.box(-.95, .95, -r - .24, -r, .2, 3.3, 'LM shutter'); b.box(-1.05, 1.05, -r - .34, -r, 3.4, 4.2, ['LM red', 'LM sign'][k % 2]); b.m = Matrix()
    for z in (G0 - .2, F1 - .2, F2 - .1, F3 + .3, z0): b.lathe(x, y, [(r, z), (r + .5, z + .3), (r + .55, z + .55), (r, z + .6)], 24, 'LM plaster')
    for zf, h in ((G0, 3.4), (F1, 3.1), (F2, 3.0), (z0 + .8, 3.2)):
        rr = r if zf < z0 else r * .84
        if zf > z0: b.lathe(x, y, [(rr, z0 + .5), (rr, zc)], n, 'LM plaster')
        for k in range(8):
            a = k * math.pi / 4 + math.pi / 8
            b.m = Matrix.Translation((x + rr * .985 * math.cos(a), y + rr * .985 * math.sin(a), 0)) @ Matrix.Rotation(a + math.pi / 2, 4, 'Z')
            P = [(-.55, zf + .9)] + [(-.55 * math.cos(math.pi * j / 6), zf + h + .55 * math.sin(math.pi * j / 6)) for j in range(7)] + [(.55, zf + .9)]
            b.face([(px, -.06, pz) for px, pz in P], pane(.15))
            for (xa, za), (xb, zb) in zip(P, P[1:]): b.face([(xa, -.06, za), (xb, -.06, zb), (xb * 1.3, -.2, zf + .9 + (zb - zf - .9) * 1.07), (xa * 1.3, -.2, zf + .9 + (za - zf - .9) * 1.07)], 'LM plaster')
            b.m = Matrix()
            a += math.pi / 8; b.lathe(x + rr * 1.03 * math.cos(a), y + rr * 1.03 * math.sin(a), [(.24, zf + .3), (.19, zf + 4.2)], 7, 'LM plaster')
    R = r * .84
    b.lathe(x, y, [(R, zc - .4), (R + .6, zc), (R + .65, zc + .35), (R * .97, zc + .5)], 24, 'LM plaster')
    if clock:
        b.lathe(x, y, [(R * .9, zc + .4), (R * .9, zc + 3.2), (R * 1.05, zc + 3.4), (R * 1.05, zc + 3.7)], 24, 'LM plaster')
        for k in range(4):
            a = k * math.pi / 2 + math.radians(205); o = R * .95
            b.m = Matrix.Translation((x + o * math.cos(a), y + o * math.sin(a), zc + 1.9)) @ Matrix.Rotation(a + math.pi / 2, 4, 'Z')
            D = [(1.15 * math.cos(j * math.pi / 12), -.1, 1.15 * math.sin(j * math.pi / 12)) for j in range(24)]
            b.face(D, 'LM lamp')
            for j in range(24): b.face([D[j], D[(j + 1) % 24], (D[(j + 1) % 24][0] * 1.16, .2, D[(j + 1) % 24][2] * 1.16), (D[j][0] * 1.16, .2, D[j][2] * 1.16)], 'LM plaster')
            for ang, ln, wd in ((math.radians(-10), .62, .09), (math.radians(96), .95, .06)):  # eight past three
                dx, dz = math.sin(ang), math.cos(ang) ; dx, dz = (math.sin(math.radians(94)), math.cos(math.radians(94))) if ln < .7 else (math.sin(math.radians(48)), math.cos(math.radians(48)))
                b.face([(-dz * wd, -.13, dx * wd), (dz * wd, -.13, -dx * wd), (dx * ln, -.13, dz * ln)], 'LM iron')
            b.m = Matrix()
        zc += 3.4
    H = R * 1.15
    b.lathe(x, y, [(R * .98 * math.cos(t), zc + .5 + H * math.sin(t)) for t in [math.pi / 2 * k / 9 for k in range(9)]] + [(.35, zc + .5 + H * .99)], 24, 'LM plaster')
    z = zc + .5 + H; b.lathe(x, y, [(.45, z - .1), (.4, z + .7), (.6, z + .8), (.45, z + 1.2), (.12, z + 1.7), (.18, z + 2), (0, z + 2.6)], 10, 'LM plaster')
b = B('Metropolitan')
S = [(-85.1, 351.2), (-34.5, 332.7), (.4, 320)]
metro_front(b, (-84.8, 396.7), (-90.6, 359.2), 4)                    # Chowringhee, looking west
metro_front(b, S[0], S[1], 6); metro_front(b, S[1], S[2])            # S. N. Banerjee Road, looking south
dome_tower(b, -88.6, 354.2, 4.3, TOP + 1.4, 29.5, True)
dome_tower(b, -83.2, 400.3, 3.2, TOP + .4, 27.6, False)
ROOF = [(.4, 320), (3, 328.3), (6.9, 326.8), (17.5, 341.3), (23.1, 358.6), (-80.7, 397.2), (-84.8, 396.7), (-90.6, 359.2), (-85.1, 351.2), (-34.5, 332.7)]
b.face([(x, y, TOP) for x, y in ROOF], 'LM plaster')
for (xa, ya), (xb, yb) in list(zip(ROOF, ROOF[1:]))[:6]: b.face([(xa, ya, 0), (xb, yb, 0), (xb, yb, TOP + 1), (xa, ya, TOP + 1)], 'LM plaster')
b.m, L = along(S[0], S[1]); b.box(16, 40, -1.0, -.8, 23.6, 24.9, 'LM iron')
b.text('METROPOLITAN', 1.15, (28, -1.05, 24.2), Matrix.Rotation(math.pi / 2, 4, 'X'), 'LM letter'); b.m = Matrix()
metropolitan = b.done()

# ── Metro Cinema (1935, art deco): way 359302126 ──
b = B('Metro cinema'); b.m, L = along((-77.7, 432.8), (-81.8, 413.8))
H = [11, 13, 15.5, 18.5, 22, 24.5, 24.5, 22, 18.5]; w = L / len(H)
for i, h in enumerate(H):
    b.box(i * w, (i + 1) * w, 0, 24, 0, h, 'LM white'); b.box(i * w + .1, i * w + .75, -.7, 0, 5, h + .7, 'LM white')
    for z in range(6, int(h) - 1, 2): b.box(i * w + 1.0, (i + 1) * w - .3, -.05, .05, z, z + 1.1, pane(.05))
b.box(-.4, L + .4, -3.4, 0, 4.3, 5.1, 'LM white'); b.box(-.45, L + .45, -3.5, -3.4, 4.45, 4.95, 'LM lamp')
for i in range(4): b.box(1 + i * 4.6, 4.4 + i * 4.6, .02, .1, .6, 3.6, ['LM poster', 'LM glass', 'LM glass', 'LM poster'][i]);
b.box(L * .62 - .15, L * .62 + .15, -2.6, -.6, 7, 21.5, 'LM red')
for k, ch in enumerate('METRO'):
    for s in (-1, 1): b.text(ch, 2.1, (L * .62 + s * .17, -1.6, 19.6 - k * 2.6), Matrix.Rotation(s * math.pi / 2, 4, 'Z') @ Matrix.Rotation(math.pi / 2, 4, 'X'), 'LM letter')
b.text('METRO', 1.5, (L * .3, -.75, 9), Matrix.Rotation(math.pi / 2, 4, 'X'), 'LM red'); b.m = Matrix()
b.done()

# ── Chowringhee Hotel: way 421239200, two old storeys over the shops ──
b = B('Chowringhee hotel')
for p, q in (((-57.1, 534.7), (-62.7, 506.9)), ((-62.7, 506.9), (-48.7, 504.2))):
    b.m, L = along(p, q); n = round(L / 3.9); w = L / n
    for i in range(n):
        c = (i + .5) * w; b.box(i * w, i * w + .5, -.1, .5, 0, 4, 'LM plaster'); b.box(i * w, (i + 1) * w, 0, .5, 3.8, 4.8, 'LM plaster'); b.face([(i * w, .5, 0), ((i + 1) * w, .5, 0), ((i + 1) * w, .5, 3.8), (i * w, .5, 3.8)], 'LM shutter')
        arch(b, i * w, (i + 1) * w, 4.8, 11.5, c - .8, c + .8, 6, 8.7, pane=pane(.2)); frame(b, c - .8, c + .8, 6, 8.7)
        b.box(i * w + .3, (i + 1) * w - .3, -1.6, 0, 3.4, 3.5, random.choice(['LM tarp blue', 'LM red']))
    cornice(b, 0, L, 11.2, .7, .9); b.box(0, L, 0, .4, 12, 13, 'LM plaster')
    b.box(L * .2, L * .8, -.5, -.3, 13.1, 14.8, 'LM red'); b.text('CHOWRINGHEE HOTEL', .85 if L > 20 else .6, (L * .5, -.55, 13.95), Matrix.Rotation(math.pi / 2, 4, 'X'), 'LM letter')
b.m = Matrix(); b.face([(-57.1, 534.7, 12), (-62.7, 506.9, 12), (-48.7, 504.2, 12), (-43.1, 531.9, 12)], 'LM plaster'); b.done()

# ── the Tipu Sultan mosque, over Lenin Sarani: white arcades, green domes, minarets banded green ──
b = B('Tipu Sultan mosque'); b.m = Matrix.Translation((-38, 562, 0)) @ Matrix.Rotation(math.radians(-15), 4, 'Z')
b.box(-19, 19, .5, 20, 0, 8, 'LM white')
for i in range(10): arch(b, -19 + i * 3.8, -15.2 + i * 3.8, 0, 8, -18.2 + i * 3.8, -16 + i * 3.8, 1.2, 4.4, 'LM white', pane(.3), seg=6)
for i in range(5):
    for j in range(2):
        x, y, r = -15.2 + i * 7.6, 4 + j * 9, 2.5; b.lathe(x, y, [(r, 8), (r, 9), (r * 1.18, 10.2), (r * 1.1, 11.6), (r * .6, 13), (.15, 14), (.1, 15.4), (0, 15.6)], 14, 'LM green')
for x in (-19, 19, -6, 6):
    k = 1.25 if abs(x) < 10 else 1; b.lathe(x, 0, [(1.1, 0), (1.0, 8), (1.4, 8.4), (1.0, 8.8), (.9, 13 * k), (1.3, 13.4 * k), (.8, 13.8 * k), (.7, 16.5 * k)], 10, 'LM white'); b.lathe(x, 0, [(.95, 16.5 * k), (1.05, 17.4 * k), (.6, 18.4 * k), (0, 19.8 * k)], 10, 'LM green')
b.m = Matrix(); b.done()

# ── Shaheed Minar (the Ochterlony Monument, 1828), 48 m, on the Maidan ──
b = B('Shaheed Minar'); X, Y = -309, 281
b.box(X - 7, X + 7, Y - 7, Y + 7, 0, .7, 'LM white')
for z, r in ((.7, 5.6), (1.2, 5.3)): b.box(X - r, X + r, Y - r, Y + r, z, z + .5, 'LM white')
for k in range(4):  # the battered Egyptian base, its cavetto cornice, a wreath on each face
    b.m = Matrix.Translation((X, Y, 0)) @ Matrix.Rotation(k * math.pi / 2, 4, 'Z')
    pr = [(4.9, 1.7), (4.5, 5), (4.1, 8.4), (4.2, 8.7), (4.9, 9.7), (4.95, 10.1), (3.4, 10.1)]
    for (ra, za), (rb, zb) in zip(pr, pr[1:]):
        for j in range(4): fa, fb = -1 + j / 2, -.5 + j / 2; b.face([(ra * fa, -ra, za), (ra * fb, -ra, za), (rb * fb, -rb, zb), (rb * fa, -rb, zb)], 'LM white')
    T = 16; c = (0, -4.62, 5.2)
    for j in range(T):
        a0, a1 = 2 * math.pi * j / T, 2 * math.pi * (j + 1) / T
        b.face([(1.0 * math.cos(a0), c[1] - .3, c[2] + 1.0 * math.sin(a0)), (1.0 * math.cos(a1), c[1] - .3, c[2] + 1.0 * math.sin(a1)), (1.35 * math.cos(a1), c[1] - .3, c[2] + 1.35 * math.sin(a1)), (1.35 * math.cos(a0), c[1] - .3, c[2] + 1.35 * math.sin(a0))], 'LM plaster')
    b.m = Matrix()
b.box(X - 3.2, X + 3.2, Y - 3.2, Y + 3.2, 10.1, 11, 'LM white')
b.lathe(X, Y, [(2.7, 11), (2.45, 12)] + [(2.35 - .55 * k / 6, 12 + 24.5 * k / 6) for k in range(7)], 40, 'LM white', flute=.055)
for z, r in ((36.5, 1.8), (41.2, 1.55)):
    b.lathe(X, Y, [(r, z - .8), (r + 1.0, z), (r + 1.0, z + .25), (r * .86, z + .3)], 24, 'LM white')
    b.lathe(X, Y, [(r + .92, z + .25), (r + .92, z + 1.2), (r + .8, z + 1.2), (r + .8, z + .25)], 24, 'LM white')
b.lathe(X, Y, [(1.55, 36.8), (1.45, 41.2)], 20, 'LM white'); b.lathe(X, Y, [(1.3, 41.5), (1.25, 44.6), (1.55, 44.9), (1.5, 45.2)], 16, 'LM white')
b.lathe(X, Y, [(1.45 * math.cos(t), 45.2 + 1.7 * math.sin(t)) for t in [math.pi / 2 * k / 6 for k in range(7)]], 16, 'LM white'); b.lathe(X, Y, [(.12, 46.8), (.1, 47.8), (0, 48.2)], 6, 'LM iron')
b.done()

# ── the crossing: mast light, police kiosk, hoardings, road sign, the metro gate, roped stalls ──
b = B('Crossing')
b.lathe(-121, 374, [(.42, 0), (.38, 1.2), (.3, 1.3), (.14, 30)], 10, 'LM iron'); b.lathe(-121, 374, [(1.2, 29.2), (1.35, 29.3), (1.35, 29.5), (1.2, 29.6)], 16, 'LM iron')
for k in range(8):
    a = k * math.pi / 4; b.m = Matrix.Translation((-121 + 1.6 * math.cos(a), 374 + 1.6 * math.sin(a), 29.2)) @ Matrix.Rotation(a, 4, 'Z') @ Matrix.Rotation(math.radians(28), 4, 'Y')
    b.box(-.1, .5, -.3, .3, 0, .22, 'LM iron'); b.face([(-.08, -.27, -.01), (-.08, .27, -.01), (.48, .27, -.01), (.48, -.27, -.01)], 'LM lamp')
def kiosk(x, y, a):
    b.m = Matrix.Translation((x, y, 0)) @ Matrix.Rotation(a, 4, 'Z')
    b.box(-1.1, 1.1, -1.1, 1.1, 0, .2, 'LM white'); b.box(-1, 1, -1, 1, .2, 1.15, 'LM blue'); b.box(-1, 1, -1, 1, 2.1, 2.6, 'LM blue')
    for sx in (-1, 1):
        for sy in (-1, 1): b.box(sx * .92 - .08, sx * .92 + .08, sy * .92 - .08, sy * .92 + .08, 1.15, 2.1, 'LM white')
    b.box(-.9, .9, -.9, .9, 1.15, 2.1, 'LM glass'); b.box(-1.3, 1.3, -1.3, 1.3, 2.6, 2.72, 'LM white')
    for k in range(4): b.face([[(-1.3, -1.3, 2.72), (1.3, -1.3, 2.72), (1.3, 1.3, 2.72), (-1.3, 1.3, 2.72)][k], [(-1.3, -1.3, 2.72), (1.3, -1.3, 2.72), (1.3, 1.3, 2.72), (-1.3, 1.3, 2.72)][(k + 1) % 4], (0, 0, 3.4)], 'LM blue')
    b.text('KOLKATA POLICE', .2, (0, -1.03, 2.36), Matrix.Rotation(math.pi / 2, 4, 'X'), 'LM letter', depth=.01)
kiosk(-124, 334, math.radians(-80)); kiosk(-150, 372, math.radians(-100))
for x, y, a, s in ((-126, 322, -70, 'LM poster'), (-76, 331, -100, 'LM white')):  # hoardings on their legs
    b.m = Matrix.Translation((x, y, 0)) @ Matrix.Rotation(math.radians(a), 4, 'Z')
    b.lathe(0, .2, [(.3, 0), (.25, 9)], 10, 'LM iron'); b.box(-4, 4, -.2, .2, 8, 12.4, 'LM iron'); b.box(-3.85, 3.85, -.24, -.2, 8.15, 12.25, s)
# the blue road sign on its arm, right of the way in from the Maidan (its words, and the other boards', are drawn in landmarks.ts:
# Blender cannot shape Bengali)
b.m = Matrix.Translation((-165, 340.5, 0)) @ Matrix.Rotation(math.radians(-84), 4, 'Z')
b.lathe(7.2, 0, [(.2, 0), (.15, 7.4)], 10, 'LM iron'); b.box(-4.4, 7.2, -.08, .08, 6.9, 7.1, 'LM iron'); b.box(-4.4, 7.2, -.08, .08, 5.6, 5.75, 'LM iron')
b.box(-4.2, 3.6, -.2, -.1, 5.2, 7.7, 'LM sign')
# Esplanade metro, gate 4: the stair's walls, the roof, its board
b.m = Matrix.Translation((-94.5, 329.5, 0)) @ Matrix.Rotation(math.radians(-97), 4, 'Z')
b.box(-2.2, -1.95, 0, 7, 0, 1.1, 'LM white'); b.box(1.95, 2.2, 0, 7, 0, 1.1, 'LM white'); b.box(-2.2, 2.2, 6.8, 7, 0, 3, 'LM white')
for x in (-2.05, 2.05):
    for y in (.15, 3.4, 6.8): b.box(x - .07, x + .07, y - .07, y + .07, 0, 3, 'LM iron')
b.box(-2.7, 2.7, -.8, 7.4, 3, 3.18, 'LM white'); b.box(-2.7, 2.7, -.95, -.8, 2.85, 3.95, 'LM blue'); b.face([(-1.95, .3, .02), (1.95, .3, .02), (1.95, 6.8, .02), (-1.95, 6.8, .02)], 'LM iron')
b.box(-1.9, 1.9, 1.5, 1.7, 2.8, 2.88, 'LM lamp')
# the hawkers' pitches along both fronts, sheeted and roped until morning
def stall(x, y, a):
    b.m = Matrix.Translation((x, y, 0)) @ Matrix.Rotation(a, 4, 'Z'); w, d, h = random.uniform(1.0, 1.6), random.uniform(.5, .75), random.uniform(.75, 1.25); m = random.choice(['LM tarp blue', 'LM tarp blue', 'LM tarp orange', 'LM iron'])
    n = 7; g = [[(w * (-1 + 2 * i / n), d * (-1 + 2 * j / 4), 0) for i in range(n + 1)] for j in range(5)]
    def z(i, j): e = min(i, n - i, j * 1.6, (4 - j) * 1.6); return h * (.86 if e < 1.5 else 1) * random.uniform(.84, 1.1) if e > 0 else 0
    Z = [[z(i, j) for i in range(n + 1)] for j in range(5)]
    for j in range(4):
        for i in range(n): b.face([(g[q][p][0] * (1 + .08 * (Z[q][p] == 0)), g[q][p][1] * (1 + .1 * (Z[q][p] == 0)), Z[q][p]) for q, p in ((j, i), (j, i + 1), (j + 1, i + 1), (j + 1, i))], m)
    for k in (-.5, .5): b.box(w * k - .015, w * k + .015, -d * 1.08, -d * 1.04, 0, h * .8, 'LM letter', False)
    b.m = Matrix()
for i in range(9):
    f = (i + random.uniform(.2, .8)) / 9; stall(-92.9 + 5.4 * f - 1.0, 361 + 35 * f, math.radians(-98))
for i in range(12):
    f = (i + random.uniform(.2, .8)) / 12; stall(-80 + 78 * f, 347.6 - 28.6 * f, math.radians(-20))
b.m = Matrix(); b.done()

# ── ambient shade into the vertices ──
sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.samples = 24; sc.cycles.device = 'CPU'
if not sc.world: sc.world = bpy.data.worlds.new('w')
sc.world.light_settings.distance = 6
bpy.ops.mesh.primitive_plane_add(size=1600, location=(-150, 380, 0)); floor = bpy.context.object
sc.render.bake.target = 'VERTEX_COLORS'
tot = 0
for o in [o for o in sc.objects if o.type == 'MESH' and o != floor]:
    a = o.data.color_attributes.new('Col', 'BYTE_COLOR', 'POINT'); o.data.color_attributes.active_color = a
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
    bpy.ops.object.bake(type='AO')
    n = sum(len(p.vertices) - 2 for p in o.data.polygons); tot += n; print('LANDMARK', o.name, n, 'tris', flush=True)
bpy.data.objects.remove(floor); print('TOTAL', tot)
bpy.ops.export_scene.gltf(filepath=args[0], export_format='GLB', export_apply=True, export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=7,
    export_vertex_color='ACTIVE', export_all_vertex_colors=True, export_animations=False, export_cameras=False, export_lights=False, export_yup=True)
if len(args) > 1:
    for m in MAT.values():
        nt = m.node_tree; p = next(x for x in nt.nodes if x.type == 'BSDF_PRINCIPLED'); vc = nt.nodes.new('ShaderNodeVertexColor'); vc.layer_name = 'Col'; mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'; mx.inputs['Factor'].default_value = 1
        c = [s for s in mx.inputs if s.type == 'RGBA' and s.enabled]; c[0].default_value = p.inputs['Base Color'].default_value; nt.links.new(vc.outputs['Color'], c[1]); nt.links.new([s for s in mx.outputs if s.type == 'RGBA'][0], p.inputs['Base Color'])
    sc.world.use_nodes = True; sc.world.node_tree.nodes['Background'].inputs[0].default_value = (.55, .68, .85, 1)
    L = bpy.data.objects.new('s', bpy.data.lights.new('s', 'SUN')); L.data.energy = 3; L.rotation_euler = (.8, .1, -.9); sc.collection.objects.link(L)
    cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); sc.collection.objects.link(cam); sc.camera = cam; cam.data.clip_end = 900
    sc.render.resolution_x, sc.render.resolution_y = 1100, 620; sc.cycles.samples = 12; sc.cycles.use_denoising = True
    for i, (e, t, lens) in enumerate([((-150, 338, 2), (-82, 362, 13), 26), ((-122, 344, 1.8), (-60, 344, 9), 24), ((-345, 262, 2), (-309, 281, 21), 22), ((-135, 440, 6), (-60, 420, 11), 26)]):
        cam.location = e; cam.data.lens = lens; cam.rotation_euler = (V(t) - V(e)).to_track_quat('-Z', 'Y').to_euler()
        sc.render.filepath = args[1].replace('.png', f'{i}.png'); bpy.ops.render.render(write_still=True)
