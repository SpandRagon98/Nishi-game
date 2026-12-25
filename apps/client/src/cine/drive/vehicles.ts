/**
 * What stands and moves in the drive's streets, built here: the Hindustan Ambassador (Kolkata's yellow taxi, and the
 * same car in private white), the little Premier Padmini, the green-and-yellow auto-rickshaw, the hand-pulled
 * rickshaw, the cycle van and the handcart.
 *
 * A car is a body lofted through cross-sections (so its wings, bonnet and boot are really round) and a glasshouse
 * lofted upward, with everything drawn on them: windows with the seats behind, door shuts, handles, the blue band,
 * the lettering, rust and road dirt. The wheel arches are cut in the shader, to the pixel. Chrome, lamps, grille,
 * mirrors, wheels and the sign on the roof are solid. Car space: +z forward, +x left, y up, metres.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

let z = 31337;
const r = (a = 0, b = 1) => a + (b - a) * ((z = (z * 16807) % 2147483647) / 2147483647);
const V3 = THREE.Vector3;
type Geo = THREE.BufferGeometry;
type Std = THREE.MeshStandardMaterial;
const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(o);

/** a curve through [x, y] points, smooth between them */
function curve(pts: [number, number][]) {
  return (x: number) => {
    if (x <= pts[0][0]) return pts[0][1];
    for (let i = 1; i < pts.length; i++)
      if (x <= pts[i][0]) {
        // Catmull-Rom on uneven knots, by finite-difference tangents
        const [x0, y0] = pts[i - 1];
        const [x1, y1] = pts[i];
        const m = (j: number) => {
          const a = pts[Math.max(0, j - 1)];
          const b = pts[Math.min(pts.length - 1, j + 1)];
          return (b[1] - a[1]) / (b[0] - a[0]);
        };
        const h = x1 - x0;
        const t = (x - x0) / h;
        const t2 = t * t;
        const t3 = t2 * t;
        return (2 * t3 - 3 * t2 + 1) * y0 + (t3 - 2 * t2 + t) * h * m(i - 1) + (-2 * t3 + 3 * t2) * y1 + (t3 - t2) * h * m(i);
      }
    return pts[pts.length - 1][1];
  };
}
/** a grid of rows × columns of points into a smooth surface */
function surface(P: THREE.Vector3[][], closed = false) {
  const R = P.length;
  const C = P[0].length;
  const pos = P.flat().flatMap((p) => [p.x, p.y, p.z]);
  const idx: number[] = [];
  for (let i = 0; i < R - 1; i++)
    for (let j = 0; j < (closed ? C : C - 1); j++) {
      const a = i * C + j;
      const b = i * C + ((j + 1) % C);
      idx.push(a, b, a + C, b, b + C, a + C);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
const flat = (g: Geo) => {
  const n = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(n.attributes)) if (!['position', 'normal'].includes(k)) n.deleteAttribute(k);
  return n;
};
const merge = (gs: Geo[]) => mergeGeometries(gs.map(flat))!;
const box = (w: number, h: number, d: number, x = 0, y = 0, zz = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, zz);
const cyl = (r0: number, r1: number, h: number, n = 12, open = false) => new THREE.CylinderGeometry(r0, r1, h, n, 1, open);
/** a rod from a to b */
const rod = (a: number[], b: number[], rad: number, n = 6) => {
  const A = new V3(...(a as [number, number, number]));
  const B = new V3(...(b as [number, number, number]));
  const l = A.distanceTo(B);
  return cyl(rad, rad, l, n)
    .applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), B.clone().sub(A).divideScalar(l)))
    .translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2);
};
const tube = (pts: number[][], rad: number, seg = 24, n = 6, closed = false) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new V3(...(p as [number, number, number]))), closed), seg, rad, n, closed);

/* ───────────────────────────── the cars ───────────────────────────── */

type Spec = {
  len: [number, number]; // tail, nose
  half: number;
  top: [number, number][]; // the bonnet, waist and boot, seen from the side
  wide: [number, number][]; // half width along the car
  belt: number;
  /** the glasshouse: [y, z front, z back, half width] rising */
  house: [number, number, number, number][];
  round: number; // how squarish the glasshouse corners are
  axles: [number, number]; // front, rear
  wheel: number;
  arch: number;
  lamps: { x: number; y: number; z: number; r: number };
  boxy: number;
};
const AMBASSADOR: Spec = {
  len: [-2.18, 2.14],
  half: 0.835,
  top: [[-2.18, 0.68], [-2.12, 0.82], [-1.95, 0.915], [-1.6, 0.975], [-1.3, 1.0], [0, 1.0], [0.75, 1.01], [1.1, 1.0], [1.55, 0.97], [1.88, 0.925], [2.03, 0.86], [2.1, 0.77], [2.14, 0.66]],
  wide: [[-2.18, 0.6], [-2.12, 0.7], [-1.95, 0.77], [-1.4, 0.82], [-0.6, 0.835], [0.5, 0.835], [1.2, 0.825], [1.7, 0.805], [1.95, 0.78], [2.08, 0.72], [2.14, 0.6]],
  belt: 0.975,
  house: [[0.92, 0.86, -1.5, 0.775], [1.02, 0.8, -1.46, 0.76], [1.18, 0.67, -1.4, 0.735], [1.35, 0.53, -1.3, 0.7], [1.47, 0.41, -1.17, 0.655], [1.535, 0.27, -1.02, 0.585], [1.58, 0.05, -0.8, 0.46], [1.6, -0.14, -0.58, 0.24], [1.605, -0.33, -0.4, 0.02]],
  round: 4.2,
  axles: [1.27, -1.2],
  wheel: 0.325,
  arch: 0.372,
  lamps: { x: 0.615, y: 0.735, z: 2.0, r: 0.1 },
  boxy: 3.6,
};
const PADMINI: Spec = {
  len: [-1.95, 1.93],
  half: 0.73,
  top: [[-1.95, 0.66], [-1.9, 0.84], [-1.6, 0.9], [-1.2, 0.93], [-0.9, 0.94], [0.6, 0.94], [1, 0.925], [1.5, 0.89], [1.8, 0.855], [1.89, 0.8], [1.93, 0.66]],
  wide: [[-1.95, 0.6], [-1.88, 0.68], [-1.5, 0.71], [-0.5, 0.73], [0.6, 0.73], [1.4, 0.715], [1.8, 0.69], [1.9, 0.655], [1.93, 0.58]],
  belt: 0.92,
  house: [[0.88, 0.74, -1.28, 0.68], [0.96, 0.67, -1.22, 0.665], [1.12, 0.52, -1.12, 0.635], [1.28, 0.36, -1.0, 0.6], [1.37, 0.24, -0.9, 0.56], [1.42, 0.1, -0.78, 0.48], [1.445, -0.1, -0.6, 0.34], [1.455, -0.3, -0.38, 0.05]],
  round: 5,
  axles: [1.13, -1.09],
  wheel: 0.29,
  arch: 0.335,
  lamps: { x: 0.545, y: 0.7, z: 1.84, r: 0.085 },
  boxy: 4.6,
};

/** the body picture: left half the side (z along, y up), right half the nose, the tail and plain paint */
const TW = 2048;
const TH = 1024;
function skin(S: Spec, o: { paint: string; taxi?: boolean; plate: string; rust: number }, big: boolean) {
  const [c, g] = (() => {
    const e = document.createElement('canvas');
    e.width = TW;
    e.height = TH;
    return [e, e.getContext('2d')!] as const;
  })();
  const rough = document.createElement('canvas');
  rough.width = TW / 2;
  rough.height = TH / 2;
  const q = rough.getContext('2d')!;
  q.scale(0.5, 0.5);
  // green = roughness, blue = metal
  const R = (v: number) => `rgb(0,${Math.round(v * 255)},0)`;
  g.fillStyle = o.paint;
  g.fillRect(0, 0, TW, TH);
  q.fillStyle = R(0.32);
  q.fillRect(0, 0, TW, TH);
  // the side: 4.6 m across the full width, in the top half; the nose and the tail in the bottom half, 2 m each
  const K = TW / 4.6;
  const sx = (zz: number) => (zz + 2.3) * K;
  const sy = (y: number) => 512 - (y / 1.62) * 512 + 0;
  const glass = (path: () => void, seats: () => void) => {
    g.save();
    path();
    g.fillStyle = '#090c0e';
    g.fill();
    g.clip();
    const gr = g.createLinearGradient(0, sy(1.5), 0, sy(0.95));
    gr.addColorStop(0, 'rgba(120,150,165,0.16)');
    gr.addColorStop(1, 'rgba(10,12,14,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, TW, TH);
    seats();
    g.restore();
    q.save();
    path2(q, path);
    q.fillStyle = R(0.04);
    q.fill();
    q.restore();
    g.strokeStyle = '#0c0d0e'; // the rubber
    g.lineWidth = 9;
    path();
    g.stroke();
    g.strokeStyle = o.taxi ? '#7f8486' : '#a9afb2'; // the bright trim round it
    g.lineWidth = 3;
    path();
    g.stroke();
  };
  // (a path drawn on one canvas, replayed on the other)
  let replay: ((k: CanvasRenderingContext2D) => void) | null = null;
  const path2 = (k: CanvasRenderingContext2D, _p: () => void) => replay?.(k);
  const poly = (pts: number[][], rad: number) => {
    const fn = (k: CanvasRenderingContext2D) => {
      k.beginPath();
      const n = pts.length;
      const m = (a: number[], b: number[]) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      const s = m(pts[n - 1], pts[0]);
      k.moveTo(s[0], s[1]);
      pts.forEach((p, i) => k.arcTo(p[0], p[1], ...(m(p, pts[(i + 1) % n]) as [number, number]), rad));
      k.closePath();
    };
    return () => ((replay = fn), fn(g));
  };

  // ── the side ──
  const hz = (y: number, back: boolean) => {
    const f = curve(S.house.map((h) => [h[0], h[back ? 2 : 1]]));
    return f(y);
  };
  const y0 = S.belt + 0.075;
  const y1 = S.house[4][0] - 0.03;
  const zf0 = hz(y0, false) - 0.17;
  const zf1 = hz(y1, false) - 0.14;
  const zb0 = hz(y0, true) + 0.2;
  const zb1 = hz(y1, true) + 0.2;
  const B = -0.28; // the pillar between the doors
  const seat = (zz: number) => {
    g.fillStyle = '#1d1814';
    g.beginPath();
    g.roundRect(sx(zz) - 55, sy(1.21), 78, 200, 22);
    g.fill();
  };
  glass(poly([[sx(B + 0.045), sy(y0)], [sx(zf0), sy(y0)], [sx(zf1), sy(y1)], [sx(B + 0.045), sy(y1)]], 22), () => seat(-0.02));
  glass(poly([[sx(zb0), sy(y0)], [sx(B - 0.045), sy(y0)], [sx(B - 0.045), sy(y1)], [sx(zb1 + 0.05), sy(y1)]], 26), () => seat(-0.95));
  // the quarter-light's bar in the front window
  g.fillStyle = '#7d8385';
  g.fillRect(sx(zf0 - 0.27), sy(y1), 6, sy(y0) - sy(y1));
  // the taxi's blue band under the windows
  if (o.taxi) {
    g.fillStyle = '#16407c';
    g.fillRect(0, sy(0.865), TW, 26);
    g.fillStyle = 'rgba(20,20,20,0.25)';
    for (let i = 0; i < 120; i++) g.fillRect(r(0, TW), sy(0.865) + r(0, 24), r(4, 40), 2);
  }
  // a chrome strip along the flank
  g.fillStyle = '#9aa0a3';
  g.fillRect(sx(-1.95), sy(S.belt - 0.19), sx(1.85) - sx(-1.95), 7);
  g.fillStyle = 'rgba(0,0,0,0.35)';
  g.fillRect(sx(-1.95), sy(S.belt - 0.19) + 7, sx(1.85) - sx(-1.95), 3);
  // door shuts, sill, wing seams
  g.strokeStyle = 'rgba(8,6,4,0.85)';
  g.lineWidth = 4;
  const line = (...p: number[][]) => (g.beginPath(), p.forEach(([a, b], i) => (i ? g.lineTo(sx(a), sy(b)) : g.moveTo(sx(a), sy(b)))), g.stroke());
  line([zf0 + 0.14, S.belt + 0.05], [zf0 + 0.08, 0.7], [zf0 + 0.04, 0.32], [B, 0.32], [B, y1 + 0.03]);
  line([B, 0.32], [S.axles[1] + 0.46, 0.32], [S.axles[1] + 0.42, 0.62], [zb0 - 0.02, S.belt - 0.02], [zb0 - 0.04, y0]);
  line([-2.1, 0.28], [2.1, 0.28]);
  // a lit edge beside every shut line: the metal is folded
  g.strokeStyle = 'rgba(255,250,235,0.22)';
  g.lineWidth = 2;
  g.save();
  g.translate(4, 0);
  line([zf0 + 0.08, 0.7], [zf0 + 0.04, 0.32]);
  line([B, 0.34], [B, S.belt]);
  g.restore();
  for (const h of [B + 0.13, S.axles[1] + 0.52]) {
    g.fillStyle = '#15120e';
    g.fillRect(sx(h) - 8, sy(S.belt - 0.085), 84, 20);
    g.fillStyle = '#c9ced0';
    g.fillRect(sx(h) - 6, sy(S.belt - 0.085) + 2, 80, 9);
  }
  // the fuel flap
  g.strokeStyle = 'rgba(8,6,4,0.6)';
  g.lineWidth = 3;
  g.beginPath();
  g.arc(sx(-1.62), sy(0.76), 26, 0, 7);
  g.stroke();
  if (o.taxi) {
    // (WORDS: the shader turns these two patches round on the left flank, so they read the right way on both)
    g.textAlign = 'center';
    g.fillStyle = '#16407c';
    g.font = '700 50px "IBM Plex Sans", Arial, sans-serif';
    g.fillText('NO REFUSAL', sx(0.21), sy(0.625));
    g.font = '700 30px "IBM Plex Mono", monospace';
    g.fillText(o.plate, sx(0.21), sy(0.52));
    g.font = '600 34px "Nirmala UI", "Noto Sans Bengali", sans-serif';
    g.fillText('কলকাতা', sx(-0.54), sy(0.64));
    g.fillText('ট্যাক্সি', sx(-0.54), sy(0.53));
  }

  // ── the nose (left) and the tail (right), 2 m across each ──
  const F = TW / 2 / 2;
  const nx = (x: number) => TW / 4 + x * F;
  const tx = (x: number) => (TW * 3) / 4 + x * F;
  const ny = (y: number) => 1024 - (y / 1.62) * 512;
  const wy0 = S.belt + 0.1;
  const hw = (y: number) => curve(S.house.map((h) => [h[0], h[3]]))(y);
  const pane = (X: (x: number) => number, inset: number, ya: number, yb: number, rad: number, dim: boolean) =>
    glass(poly([[X(-(hw(ya) - inset)), ny(ya)], [X(hw(ya) - inset), ny(ya)], [X(hw(yb) - inset), ny(yb)], [X(-(hw(yb) - inset)), ny(yb)]], rad), () => {
      // seat backs, a head-rest, the wheel; the driver's garland and gods on the dash
      g.fillStyle = dim ? '#1a1613' : '#16130f';
      for (const x of [-0.33, 0.33]) g.beginPath(), g.roundRect(X(x) - 110, ny(1.2), 220, 200, 40), g.fill();
      if (!dim && o.taxi) {
        for (let i = 0; i < 26; i++) (g.fillStyle = i % 2 ? '#c96a16' : '#d9a520'), g.beginPath(), g.arc(X(-0.4 + i * 0.032), ny(1.36) + 26 * Math.sin((i / 25) * Math.PI), 9, 0, 7), g.fill();
      }
    });
  pane(nx, 0.1, wy0, y1 + 0.01, 34, false);
  pane(tx, 0.18, wy0 + 0.01, y1 - 0.03, 60, true);
  // wipers
  g.strokeStyle = '#0a0a0a';
  g.lineWidth = 6;
  for (const x of [-0.28, 0.2]) g.beginPath(), g.moveTo(nx(x), ny(wy0) + 4), g.lineTo(nx(x + 0.33), ny(wy0 + 0.14)), g.stroke();
  // the bonnet's shut on the nose, the boot's on the tail with its number plate well and handle
  g.strokeStyle = 'rgba(8,6,4,0.75)';
  g.lineWidth = 4;
  g.strokeRect(tx(-0.5), ny(S.belt - 0.02), 1.0 * F, (0.43 / 1.62) * 512);
  g.fillStyle = '#c9ced0';
  g.fillRect(tx(-0.09), ny(0.81), 0.18 * F, 12);
  g.fillStyle = '#d9b21a';
  g.fillRect(tx(-0.26), ny(0.71), 0.52 * F, 38);
  g.fillStyle = '#111';
  g.font = '700 30px "IBM Plex Mono", monospace';
  g.textAlign = 'center';
  g.fillText(o.plate, tx(0), ny(0.71) + 30, 0.5 * F);

  // ── thirty years of it: dirt thrown up from the road, chalky roof, dents, rust at the seams ──
  for (const top of [0, 512]) {
    const gr = g.createLinearGradient(0, top + 512, 0, top + 512 - 230);
    gr.addColorStop(0, 'rgba(38,31,23,0.85)');
    gr.addColorStop(0.45, 'rgba(45,37,28,0.4)');
    gr.addColorStop(1, 'rgba(45,37,28,0)');
    g.fillStyle = gr;
    g.fillRect(0, top + 262, TW, 250);
    const qr = q.createLinearGradient(0, top + 512, 0, top + 512 - 230);
    qr.addColorStop(0, 'rgba(0,235,0,0.9)');
    qr.addColorStop(1, 'rgba(0,235,0,0)');
    q.fillStyle = qr;
    q.fillRect(0, top + 262, TW, 250);
  }
  for (let i = 0; i < 900 * o.rust; i++) {
    const x = r(0, TW);
    const y = r(0, TH);
    const low = (y % 512) / 512;
    if (r() > low * low + 0.08) continue;
    const s = r(2, 11);
    g.fillStyle = `rgba(${Math.floor(r(80, 125))},${Math.floor(r(40, 62))},22,${r(0.25, 0.8)})`;
    g.beginPath();
    g.ellipse(x, y, s, s * r(0.4, 1), r(0, 3), 0, 7);
    g.fill();
    q.fillStyle = R(0.9);
    q.fillRect(x - s, y - s, s * 2, s * 1.6);
  }
  for (let i = 0; i < 160; i++) {
    g.strokeStyle = `rgba(${r() < 0.5 ? '240,235,220' : '25,20,15'},${r(0.08, 0.3)})`;
    g.lineWidth = r(1, 2.5);
    const [x, y] = [r(0, TW), r(120, 500)];
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + r(-60, 60), y + r(-8, 8));
    g.stroke();
  }
  const half = (src: HTMLCanvasElement) => {
    if (big) return src;
    const e = document.createElement('canvas');
    e.width = src.width / 2;
    e.height = src.height / 2;
    e.getContext('2d')!.drawImage(src, 0, 0, e.width, e.height);
    return e;
  };
  const map = new THREE.CanvasTexture(half(c));
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const rm = new THREE.CanvasTexture(half(rough));
  return { map, rm };
}

/** the street the chrome and paint mirror: set before anything is built */
let ENV: THREE.Texture | null = null;
export const setEnv = (t: THREE.Texture) => (ENV = t);
type Mats = { chrome: Std; rubber: Std; dark: Std; steel: Std };
let mats: Mats | null = null;
const M = () =>
  (mats ??= {
    chrome: std({ color: '#c3c8ca', metalness: 1, roughness: 0.16, envMap: ENV, envMapIntensity: 1.6 }),
    rubber: std({ color: '#0e0e0e', roughness: 0.75 }),
    dark: std({ color: '#050505', roughness: 0.95 }),
    steel: std({ color: '#8f9496', metalness: 0.8, roughness: 0.4, envMap: ENV, envMapIntensity: 1.2 }),
  });

/** a wheel on the +x side, its axle along x: tyre, painted steel rim, chrome cap */
function wheelGeo(S: Spec) {
  const R = S.wheel;
  const prof = [[R - 0.115, -0.075], [R - 0.03, -0.082], [R - 0.004, -0.06], [R, -0.03], [R, 0.03], [R - 0.004, 0.06], [R - 0.03, 0.082], [R - 0.115, 0.075]].map(([a, b]) => new THREE.Vector2(a, b));
  const turn = (g: Geo) => g.rotateZ(-Math.PI / 2);
  const tyre = turn(new THREE.LatheGeometry(prof, 28));
  const rim = turn(new THREE.LatheGeometry([[R - 0.115, 0.07], [R - 0.13, 0.055], [R - 0.15, 0.03], [0.1, 0.045], [0.075, 0.055]].map(([a, b]) => new THREE.Vector2(a, b)), 24));
  const cap = turn(new THREE.LatheGeometry([[0.082, 0.05], [0.075, 0.068], [0.05, 0.08], [0.0, 0.085]].map(([a, b]) => new THREE.Vector2(a, b)), 20));
  return { tyre, rim, cap };
}

export type Car = { root: THREE.Group; wheels: THREE.Object3D[]; head: Std; tail: Std; lamps: { x: number; y: number; z: number } };
function buildCar(S: Spec, o: { paint: string; taxi?: boolean; plate: string; rust: number }, big: boolean): Car {
  const root = new THREE.Group();
  const add = (g: Geo, m: THREE.Material, shadow = true) => {
    const mesh = new THREE.Mesh(g, m);
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    root.add(mesh);
    return mesh;
  };
  // the body: a section every few centimetres, sill to centreline and down the other side
  const topAt = curve(S.top);
  const wideAt = curve(S.wide);
  const [z0, z1] = S.len;
  const NZ = big ? 56 : 40;
  const NA = 13;
  const rows: THREE.Vector3[][] = [];
  for (let i = 0; i <= NZ; i++) {
    // sections crowd toward both ends, where the shape turns
    const t = i / NZ;
    const zz = z0 + (z1 - z0) * (0.5 - 0.5 * Math.cos(Math.PI * t)) * 0.75 + (z1 - z0) * t * 0.25;
    const w = wideAt(zz);
    const top = topAt(zz);
    const end = Math.min(zz - z0, z1 - zz);
    const bot = 0.24 + 0.16 * Math.exp(-end * 9);
    const row: THREE.Vector3[] = [];
    for (let j = -NA; j <= NA; j++) {
      const a = (1 - Math.abs(j) / NA) * (Math.PI / 2);
      const cx = Math.pow(Math.cos(a), 2 / S.boxy) * w;
      let y = bot + (top - bot) * Math.pow(Math.sin(a), 2 / S.boxy);
      // tumblehome below the waist, a crease of a wing above it, the bonnet standing proud between the wings
      const u = cx / w;
      if (S === AMBASSADOR && zz > 0.7) y += 0.035 * Math.exp(-((u / 0.5) ** 4)) * Math.min(1, (zz - 0.7) * 2) - 0.02 * Math.exp(-(((u - 0.66) / 0.1) ** 2));
      const belly = 1 - 0.05 * Math.pow(1 - Math.min(1, (y - bot) / 0.4), 2);
      row.push(new V3((j < 0 ? -1 : 1) * cx * belly, y, zz));
    }
    rows.push(row);
  }
  // close the ends on their middles
  const shut = (row: THREE.Vector3[], dz: number) => row.map((p) => new V3(p.x * 0.05, 0.55 + (p.y - 0.55) * 0.05, p.z + dz));
  rows.unshift(shut(rows[0], -0.012));
  rows.push(shut(rows[rows.length - 1], 0.012));
  const shell = surface(rows);
  // the glasshouse: rings going up
  const NR = 44;
  const ring = ([y, zf, zb, w]: [number, number, number, number]) =>
    Array.from({ length: NR }, (_, k) => {
      const a = (k / NR) * Math.PI * 2;
      const e = 2 / S.round;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      return new V3(Math.sign(ca) * Math.abs(ca) ** e * w, y, (zf + zb) / 2 + Math.sign(sa) * Math.abs(sa) ** e * ((zf - zb) / 2));
    });
  const fz = curve(S.house.map((h) => [h[0], h[1]]));
  const bz = curve(S.house.map((h) => [h[0], h[2]]));
  const hw = curve(S.house.map((h) => [h[0], h[3]]));
  const ys = S.house.flatMap((h, i) => (i && i < 6 ? [(h[0] + S.house[i - 1][0]) / 2, h[0]] : [h[0]]));
  const house = surface(ys.map((y) => ring([y, fz(y), bz(y), hw(y)])), true);
  // (either winding: make both face out)
  const out = (g: Geo) => {
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    let s = 0;
    for (let i = 0; i < p.count; i += 7) s += p.getX(i) * n.getX(i) + (p.getY(i) - 0.7) * n.getY(i);
    if (s < 0) {
      const ix = g.index!;
      for (let i = 0; i < ix.count; i += 3) {
        const a = ix.getX(i);
        ix.setX(i, ix.getX(i + 1));
        ix.setX(i + 1, a);
      }
      g.computeVertexNormals();
    }
    return g;
  };
  const { map, rm } = skin(S, o, big);
  const paint = std({ color: o.paint, roughness: 1, metalness: 0, envMap: ENV, envMapIntensity: 1 });
  const f3 = (n: number) => n.toFixed(3);
  // each pixel takes its picture from the way it faces: flank, nose or tail, or plain paint from above
  paint.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uSkin: { value: map }, uRgh: { value: rm } });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCar; varying vec3 vCarN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCar = position; vCarN = normal;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCar; varying vec3 vCarN; uniform sampler2D uSkin, uRgh; float carR = 0.32;')
      .replace(
        '#include <map_fragment>',
        `
        float aD = min(length(vCar.zy - vec2(${f3(S.axles[0])}, ${f3(S.wheel)})), length(vCar.zy - vec2(${f3(S.axles[1])}, ${f3(S.wheel)})));
        bool flank = abs(vCar.x) > 0.42;
        if (flank && aD < ${f3(S.arch)}) discard;
        {
          vec3 n = normalize(vCarN);
          float v = clamp(vCar.y / 1.62, 0.0, 0.998) * 0.5;
          vec2 us = vec2((vCar.z + 2.3) / 4.6, v + 0.5);
          // the doors' words, turned round on the left flank so they read on both
          if (vCar.x > 0.5 && vCar.y > 0.42 && vCar.y < 0.74) {
            if (abs(vCar.z - 0.21) < 0.45) us.x += (0.42 - 2.0 * vCar.z) / 4.6;
            else if (abs(vCar.z + 0.54) < 0.24) us.x += (-1.08 - 2.0 * vCar.z) / 4.6;
          }
          vec2 uf = vec2(n.z > 0.0 ? 0.25 + vCar.x / 4.0 : 0.75 - vCar.x / 4.0, v);
          vec3 cs = texture2D(uSkin, us).rgb, cf = texture2D(uSkin, uf).rgb;
          float rs = texture2D(uRgh, us).g, rf = texture2D(uRgh, uf).g;
          bool house = vCar.y > ${f3(S.belt + 0.02)};
          float side = abs(n.x) >= abs(n.z) * (house ? 1.0 : 0.8) ? 1.0 : 0.0;
          vec3 c = mix(cf, cs, side);
          carR = mix(rf, rs, side);
          float up = step(house ? 0.93 : 0.82, n.y);
          vec3 plain = diffuseColor.rgb;
          // bonnet and boot shuts, seen from above; the roof's gutter
          float ax = abs(vCar.x);
          float shut = 1.0 - smoothstep(0.003, 0.007, abs(ax - 0.53));
          shut *= step(0.95, vCar.z) * step(vCar.z, 1.95) + step(vCar.z, -1.55);
          plain *= 1.0 - 0.75 * shut;
          c = mix(c, plain, up);
          carR = mix(carR, 0.3, up);
          float gut = 1.0 - smoothstep(0.006, 0.012, abs(vCar.y - ${f3(S.house[4][0] + 0.015)}));
          c *= 1.0 - 0.6 * gut;
          diffuseColor.rgb = c * mix(0.4, 1.0, smoothstep(${f3(S.arch)}, ${f3(S.arch + 0.03)}, flank ? aD : 1.0));
        }`,
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = carR;');
  };
  paint.customProgramCacheKey = () => `car${S.arch}${S.wheel}${S.axles[0]}`;
  add(merge([out(shell), out(house)]), paint);

  const { chrome, rubber, dark, steel } = M();
  // the wells behind the arches, the underside, the pillars of dark between body and road
  add(merge([box(S.half * 1.75, 0.2, z1 - z0 - 0.5, 0, 0.36, 0), ...S.axles.flatMap((a) => [-1, 1].map((s) => new THREE.CylinderGeometry(S.arch, S.arch, 0.3, 18, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).translate(s * (S.half - 0.24), S.wheel, a)))]), dark, false);
  // bumpers: a bar that wraps the corners, its over-riders; the grille; door mirrors
  const bump = (zz: number, s: number) => {
    const w = wideAt(zz) + 0.05;
    const bar = tube([[-w, 0.42, zz - s * 0.3], [-w + 0.02, 0.42, zz - s * 0.06], [-w * 0.82, 0.42, zz + s * 0.1], [0, 0.42, zz + s * 0.16], [w * 0.82, 0.42, zz + s * 0.1], [w - 0.02, 0.42, zz - s * 0.06], [w, 0.42, zz - s * 0.3]], 0.05, 36, 8);
    return [bar.translate(0, -0.42, 0).scale(1, 1.25, 1).translate(0, 0.42, 0), ...[-0.33, 0.33].map((x) => new THREE.CapsuleGeometry(0.035, 0.1, 3, 8).translate(x, 0.45, zz + s * 0.17))];
  };
  const bright: Geo[] = [...bump(z1 - 0.06, 1), ...bump(z0 + 0.06, -1)];
  const L = S.lamps;
  for (const s of [-1, 1]) {
    bright.push(new THREE.TorusGeometry(L.r, 0.018, 8, 24).translate(s * L.x, L.y, L.z + 0.045));
    bright.push(cyl(L.r, L.r * 0.9, 0.12, 24, true).rotateX(Math.PI / 2).translate(s * L.x, L.y, L.z - 0.01));
    // the mirrors on the doors
    bright.push(rod([s * (S.half - 0.1), S.belt - 0.04, 0.62], [s * (S.half + 0.1), S.belt + 0.1, 0.66], 0.008));
    bright.push(new THREE.SphereGeometry(0.06, 10, 8).scale(1, 0.8, 0.35).translate(s * (S.half + 0.12), S.belt + 0.13, 0.66));
  }
  // the grille: a mouth of bars in a bright frame
  const gw = S === AMBASSADOR ? 0.36 : 0.4;
  const gh = S === AMBASSADOR ? 0.13 : 0.1;
  const gy = S === AMBASSADOR ? 0.66 : 0.69;
  const gz = z1 + 0.012;
  add(new THREE.ShapeGeometry(roundRect(gw, gh, 0.07)).translate(0, gy, gz), dark, false);
  for (let k = -3; k <= 3; k++) bright.push(box(gw * 1.9 * Math.sqrt(1 - (k / 4.4) ** 2), 0.012, 0.02, 0, gy + (k * gh) / 3.6, gz + 0.012));
  bright.push(tube([[-gw, gy, gz], [-gw * 0.85, gy + gh, gz], [0, gy + gh * 1.05, gz + 0.01], [gw * 0.85, gy + gh, gz], [gw, gy, gz], [gw * 0.85, gy - gh, gz], [0, gy - gh * 1.05, gz + 0.01], [-gw * 0.85, gy - gh, gz]], 0.013, 48, 6, true));
  // the bonnet's flash, a strip down its middle
  bright.push(tube([[0, topAt(1.85) + 0.02, 1.85], [0, topAt(1.5) + 0.045, 1.5], [0, topAt(1.0) + 0.045, 1.0]], 0.01, 10, 5));
  add(merge(bright), chrome);

  // lamps
  const head = std({ name: 'Head lamp', color: '#d9dcd6', emissive: '#ffe6bf', emissiveIntensity: 3, roughness: 0.2, toneMapped: false });
  add(merge([-1, 1].map((s) => new THREE.SphereGeometry(L.r * 1.06, 18, 8, 0, Math.PI * 2, 0, 1.15).rotateX(Math.PI / 2).scale(1, 1, 0.55).translate(s * L.x, L.y, L.z + 0.012))), head, false);
  const amber = std({ color: '#7a3c08', roughness: 0.25 });
  add(merge([-1, 1].map((s) => new THREE.SphereGeometry(0.04, 10, 8).scale(1, 1, 0.6).translate(s * L.x, L.y - L.r - 0.075, L.z + 0.03))), amber, false);
  const tail = std({ name: 'Tail lamp', color: '#4a0805', emissive: '#ff1a08', emissiveIntensity: 1.5, roughness: 0.25, toneMapped: false });
  const tw = wideAt(z0 + 0.12) - 0.13;
  add(merge([-1, 1].map((s) => new THREE.CapsuleGeometry(0.042, 0.1, 4, 10).scale(1, 1, 0.8).translate(s * tw, 0.66, z0 + 0.03))), tail, false);

  // the sign on the roof, lit when it stands for hire; the carrier that half of them have
  if (o.taxi) {
    const st = document.createElement('canvas');
    st.width = 256;
    st.height = 64;
    const g = st.getContext('2d')!;
    g.fillStyle = '#f3e9c4';
    g.fillRect(0, 0, 256, 64);
    g.fillStyle = '#a3170f';
    g.font = '800 48px Arial, sans-serif';
    g.textAlign = 'center';
    g.fillText('TAXI', 128, 50);
    const t = new THREE.CanvasTexture(st);
    t.colorSpace = THREE.SRGBColorSpace;
    const sign = std({ name: 'Taxi sign', map: t, emissive: '#ffffff', emissiveMap: t, emissiveIntensity: 0.55, roughness: 0.5 });
    const sg = new THREE.BoxGeometry(0.42, 0.12, 0.12).translate(0, 1.675, -0.05);
    add(sg, sign);
    add(merge([rod([-0.12, 1.56, -0.05], [-0.12, 1.64, -0.05], 0.012), rod([0.12, 1.56, -0.05], [0.12, 1.64, -0.05], 0.012)]), steel, false);
  }

  // the wheels
  const W = wheelGeo(S);
  const rimM = std({ color: o.taxi ? '#8a7a2a' : '#9b9d9a', roughness: 0.5, metalness: 0.2 });
  const wheels: THREE.Object3D[] = [];
  for (const a of S.axles)
    for (const s of [-1, 1]) {
      const w = new THREE.Group();
      const spin = new THREE.Group();
      spin.name = 'Wheel'; // (found by name in the copies)
      for (const [g, m] of [[W.tyre, rubber], [W.rim, rimM], [W.cap, chrome]] as const) {
        const mesh = new THREE.Mesh(g, m);
        mesh.castShadow = m === rubber;
        spin.add(mesh);
      }
      if (s < 0) spin.scale.x = -1;
      w.position.set(s * (S.half - 0.115), S.wheel, a);
      w.add(spin);
      root.add(w);
      wheels.push(spin);
    }
  rimM.side = rubber.side = chrome.side = THREE.DoubleSide;
  return { root, wheels, head, tail, lamps: { x: L.x, y: L.y, z: L.z } };
}
function roundRect(w: number, h: number, rad: number) {
  const s = new THREE.Shape();
  s.moveTo(-w + rad, -h);
  s.lineTo(w - rad, -h);
  s.quadraticCurveTo(w, -h, w, -h + rad);
  s.lineTo(w, h - rad);
  s.quadraticCurveTo(w, h, w - rad, h);
  s.lineTo(-w + rad, h);
  s.quadraticCurveTo(-w, h, -w, h - rad);
  s.lineTo(-w, -h + rad);
  s.quadraticCurveTo(-w, -h, -w + rad, -h);
  return s;
}

export const taxi = (big: boolean) => buildCar(AMBASSADOR, { paint: '#c98a08', taxi: true, plate: 'WB04 D 6217', rust: 0.8 }, big);
export const ambassador = (big: boolean) => buildCar(AMBASSADOR, { paint: '#a9a598', plate: 'WB02 K 1408', rust: 1 }, big);
export const padmini = (big: boolean) => buildCar(PADMINI, { paint: '#2c5566', plate: 'WMC 7351', rust: 1.4 }, big);

/* ───────────────────────────── three wheels, two wheels, and men's backs ───────────────────────────── */

const place = (root: THREE.Group, g: Geo, m: THREE.Material) => {
  const mesh = new THREE.Mesh(g, m);
  mesh.castShadow = mesh.receiveShadow = true;
  root.add(mesh);
  return mesh;
};
/** a spoked wheel, axle along x: iron tyre on a wooden or steel felloe, hub, spokes */
const spoked = (R: number, n: number, rimR: number, spokeR: number) => [
  new THREE.TorusGeometry(R, rimR, 7, 36).rotateY(Math.PI / 2),
  cyl(0.05, 0.05, 0.13, 10).rotateZ(Math.PI / 2),
  ...Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    return rod([(i % 2 ? 1 : -1) * 0.03, Math.sin(a) * 0.05, Math.cos(a) * 0.05], [0, Math.sin(a) * R, Math.cos(a) * R], spokeR, 5);
  }),
];

/** the auto-rickshaw: green tub, yellow canvas, one wheel in front (Kolkata's shared CNG autos) */
export function auto() {
  const root = new THREE.Group();
  const green = std({ color: '#0f5a34', roughness: 0.38, envMapIntensity: 1.2 });
  const yellow = std({ color: '#d8a315', roughness: 0.8, side: THREE.DoubleSide });
  const { dark, rubber, chrome, steel } = M();
  // the front cowl: lofted, narrowing to the one wheel
  const zs = curve([[0, 1.42], [0.5, 1.34], [0.85, 1.12], [1.1, 0.95]]);
  const wf = curve([[0, 0.2], [0.4, 0.34], [0.8, 0.5], [1.1, 0.6]]);
  const cowl = surface(
    [0.0, 0.12, 0.28, 0.45, 0.62, 0.8, 0.95, 1.06].map((t) =>
      Array.from({ length: 21 }, (_, j) => {
        const a = ((j / 20) * 2 - 1) * 1.45;
        return new V3(Math.sin(a) * wf(t) * 1.02, 0.34 + t * 0.62, 0.72 + (zs(t) - 0.72) * Math.cos(a) ** 0.7);
      }),
    ),
  );
  green.side = THREE.DoubleSide;
  place(root, cowl, green);
  // the tub: floor, sides, the seat box, the tail over the engine
  place(root, merge([
    box(1.2, 0.08, 1.9, 0, 0.36, -0.15),
    ...[-1, 1].flatMap((s) => [box(0.04, 0.5, 0.95, s * 0.63, 0.62, -0.75), box(0.05, 0.12, 0.8, s * 0.6, 0.42, 0.25)]),
    box(1.28, 0.62, 0.05, 0, 0.7, -1.24),
  ]), green);
  place(root, merge([box(1.14, 0.2, 0.5, 0, 0.62, -0.78), new THREE.CapsuleGeometry(0.09, 1.0, 4, 8).rotateZ(Math.PI / 2).scale(1, 2.4, 1).translate(0, 0.98, -1.08), box(0.42, 0.14, 0.3, 0, 0.66, 0.3)]), std({ color: '#2a1713', roughness: 0.6 }));
  // the canvas: stretched over hoops, sagging a little between them
  const hoop = (zz: number, h: number) => Array.from({ length: 17 }, (_, j) => {
    const a = (j / 16) * Math.PI;
    return new V3(-Math.cos(a) * 0.66 * (1 - 0.06 * Math.sin(a)), 1.0 + Math.sin(a) ** 0.55 * (h - 1.0), zz);
  });
  const roof = [[0.82, 1.66], [0.6, 1.72], [0.3, 1.71], [0, 1.74], [-0.35, 1.72], [-0.7, 1.73], [-1.0, 1.7], [-1.2, 1.6], [-1.27, 1.3], [-1.28, 1.0]].map(([a, b]) => hoop(a, b));
  // the sides are open forward of the seat: only the roof's crown there
  const top = surface(roof.map((row, i) => (i < 5 ? row.map((p) => (p.y < 1.5 ? new V3(p.x, 1.5, p.z) : p)) : row)));
  place(root, top, yellow);
  place(root, merge([
    ...[-1, 1].flatMap((s) => [rod([s * 0.56, 0.95, 0.95], [s * 0.6, 1.62, 0.72], 0.018), rod([s * 0.64, 0.45, -0.28], [s * 0.64, 1.6, -0.3], 0.018), rod([s * 0.64, 0.85, -0.28], [s * 0.64, 0.85, -1.2], 0.014)]),
    rod([-0.3, 1.02, 0.86], [0.3, 1.02, 0.86], 0.014),
    ...[-1, 1].map((s) => new THREE.SphereGeometry(0.05, 8, 6).scale(1, 1.3, 0.4).translate(s * 0.72, 1.2, 0.95)),
    ...[-1, 1].map((s) => rod([s * 0.58, 1.05, 0.93], [s * 0.72, 1.18, 0.95], 0.008)),
  ]), steel);
  const glass = std({ color: '#1b2428', roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.55, envMapIntensity: 3 });
  place(root, new THREE.PlaneGeometry(1.08, 0.62).rotateX(-0.34).translate(0, 1.3, 0.86), glass);
  place(root, merge([new THREE.TorusGeometry(0.085, 0.014, 6, 20).translate(0, 0.76, 1.33), new THREE.SphereGeometry(0.08, 14, 8).scale(1, 1, 0.5).translate(0, 0.76, 1.31)]), chrome);
  place(root, merge([-1, 1].map((s) => new THREE.SphereGeometry(0.045, 8, 6).translate(s * 0.55, 0.62, -1.26))), std({ color: '#5a0a06', emissive: '#ff1a08', emissiveIntensity: 0.15, roughness: 0.3 }));
  const wheel = (x: number, zz: number) => [new THREE.TorusGeometry(0.17, 0.055, 8, 22).rotateY(Math.PI / 2).translate(x, 0.225, zz), cyl(0.13, 0.13, 0.07, 14).rotateZ(Math.PI / 2).translate(x, 0.225, zz)];
  place(root, merge([...wheel(0, 1.12), ...wheel(-0.55, -0.85), ...wheel(0.55, -0.85)]), rubber);
  place(root, merge([box(0.18, 0.05, 0.42, 0, 0.46, 1.14), box(1.1, 0.24, 1.5, 0, 0.28, -0.4)]), dark);
  return root;
}

/** the hand-pulled rickshaw: two tall spoked wheels, a lacquered seat, the folding hood, the long shafts on the road */
export function rickshaw(hoodUp: boolean) {
  const root = new THREE.Group();
  const wood = std({ color: '#5b3a1e', roughness: 0.62 });
  const black = std({ color: '#0d0c0c', roughness: 0.42, side: THREE.DoubleSide });
  const red = std({ color: '#7d1712', roughness: 0.4 });
  const brass = std({ color: '#b08a3c', metalness: 0.9, roughness: 0.3, envMapIntensity: 3 });
  const R = 0.52;
  // wheels: varnished felloes and sixteen spokes in an iron tyre
  place(root, merge([-1, 1].flatMap((s) => spoked(R, 16, 0.022, 0.011).map((g) => g.translate(s * 0.52, R, 0)))), wood);
  place(root, merge([-1, 1].map((s) => new THREE.TorusGeometry(R + 0.02, 0.012, 5, 36).rotateY(Math.PI / 2).translate(s * 0.52, R, 0))), M().rubber);
  // the whole body tips forward: it rests on its shafts
  const body = new THREE.Group();
  body.position.set(0, R, 0);
  body.rotation.x = 0.21;
  root.add(body);
  // axle, elliptic springs, shafts with the crossbar the puller leans on
  place(body, merge([rod([-0.52, 0, 0], [0.52, 0, 0], 0.018), ...[-1, 1].map((s) => tube([[s * 0.4, 0.02, -0.3], [s * 0.4, 0.13, 0], [s * 0.4, 0.02, 0.3]], 0.014, 10, 5)), ...[-1, 1].map((s) => tube([[s * 0.4, 0.24, -0.34], [s * 0.4, 0.13, 0], [s * 0.4, 0.24, 0.34]], 0.014, 10, 5))]), M().steel);
  place(body, merge([...[-1, 1].map((s) => tube([[s * 0.42, 0.24, -0.45], [s * 0.42, 0.22, 0.3], [s * 0.4, 0.05, 1.0], [s * 0.36, -0.03, 1.9]], 0.024, 24, 7)), rod([-0.4, -0.03, 1.86], [0.4, -0.03, 1.86], 0.022), box(0.84, 0.03, 0.42, 0, 0.12, 0.52), box(0.84, 0.05, 0.05, 0, 0.24, 0.3), box(0.84, 0.05, 0.05, 0, 0.24, -0.42)]), wood);
  // the tub: sides that sweep up to the arms, a back that curls over
  const side = new THREE.Shape();
  side.moveTo(-0.46, 0.22);
  side.lineTo(0.3, 0.22);
  side.quadraticCurveTo(0.36, 0.42, 0.3, 0.62);
  side.quadraticCurveTo(0.05, 0.56, -0.16, 0.68);
  side.quadraticCurveTo(-0.38, 0.82, -0.52, 0.98);
  side.quadraticCurveTo(-0.56, 0.6, -0.46, 0.22);
  const panel = new THREE.ExtrudeGeometry(side, { depth: 0.025, bevelEnabled: false, curveSegments: 6 }).rotateY(-Math.PI / 2);
  place(body, merge([panel.clone().translate(0.43, 0, 0), panel.clone().translate(-0.405, 0, 0), surface([[0.22, -0.44], [0.5, -0.5], [0.8, -0.54], [0.98, -0.53]].map(([y, zz]) => [-0.42, 0.42].map((x) => new V3(x, y, zz)))), box(0.84, 0.24, 0.03, 0, 0.34, 0.22)]), black);
  // the seat and its back, buttoned rexine
  const cushion = (w: number, h: number, d: number) => new THREE.CapsuleGeometry(0.5, 0.6, 4, 10).rotateZ(Math.PI / 2).scale(w / 1.6, h, d);
  place(body, merge([cushion(0.8, 0.14, 0.5).translate(0, 0.52, -0.08), cushion(0.8, 0.42, 0.12).rotateX(-0.16).translate(0, 0.76, -0.42)]), red);
  // brass: the mudguard stays, studs along the sides, the lamp
  place(body, merge([...[-1, 1].flatMap((s) => [0, 1, 2, 3, 4].map((k) => new THREE.SphereGeometry(0.012, 6, 5).translate(s * 0.445, 0.3, -0.3 + k * 0.13))), ...[-1, 1].map((s) => tube([[s * 0.46, 0.62, 0.3], [s * 0.46, 0.57, 0.05], [s * 0.46, 0.7, -0.18], [s * 0.46, 0.99, -0.53]], 0.012, 16, 5))]), brass);
  // the hood: oiled canvas on bent-wood ribs, up over the seat or folded back
  const hood = (a0: number, a1: number, n: number, pleat: number) =>
    surface(
      Array.from({ length: n + 1 }, (_, i) => {
        const a = a0 + ((a1 - a0) * i) / n;
        const rr = 0.72 - (i % 2 ? pleat : 0);
        return Array.from({ length: 13 }, (_, j) => {
          const t = (j / 12) * Math.PI;
          const w = -Math.cos(t);
          const h = Math.sin(t) ** 0.5;
          return new V3(Math.sign(w) * Math.abs(w) ** 0.7 * 0.45, 0.62 + Math.sin(a) * rr * h, -0.22 + Math.cos(a) * rr * h);
        });
      }),
    );
  place(body, hoodUp ? hood(1.0, 2.9, 10, 0.02) : hood(2.55, 3.1, 8, 0.05), black);
  return root;
}

/** the cycle van: a flat plank bed over two wheels behind a bicycle's front half */
export function cycleVan(load: boolean) {
  const root = new THREE.Group();
  const paint = std({ color: '#7a2a1c', roughness: 0.5 });
  const wood = std({ color: '#6b543a', roughness: 0.85 });
  const { steel, rubber } = M();
  const R = 0.33;
  place(root, merge([[0, 1.45], [-0.5, -0.45], [0.5, -0.45]].flatMap(([x, zz]) => spoked(R, 20, 0.01, 0.0035).map((g) => g.translate(x, R, zz)))), steel);
  place(root, merge([[0, 1.45], [-0.5, -0.45], [0.5, -0.45]].map(([x, zz]) => new THREE.TorusGeometry(R + 0.012, 0.02, 6, 32).rotateY(Math.PI / 2).translate(x, R, zz))), rubber);
  place(root, merge([
    rod([0, 0.86, 1.28], [0, R, 1.45], 0.016), rod([0, 0.8, 1.3], [0, 0.4, 0.75], 0.018), rod([0, 0.78, 1.3], [0, 0.72, 0.6], 0.016), rod([0, 0.4, 0.75], [0, 0.86, 0.55], 0.016),
    rod([0, 0.4, 0.75], [0, 0.42, -0.4], 0.02), rod([-0.5, R, -0.45], [0.5, R, -0.45], 0.016),
    ...[-0.42, 0.42].map((x) => rod([x, 0.55, 0.45], [x, 0.55, -1.15], 0.02)), rod([-0.42, 0.55, 0.45], [0.42, 0.55, 0.45], 0.02), rod([-0.42, 0.55, -1.15], [0.42, 0.55, -1.15], 0.02),
  ]), paint);
  place(root, merge([tube([[-0.3, 0.98, 1.05], [-0.2, 1.0, 1.24], [0, 0.94, 1.28], [0.2, 1.0, 1.24], [0.3, 0.98, 1.05]], 0.012, 16, 5), cyl(0.09, 0.09, 0.02, 14).rotateZ(Math.PI / 2).translate(0.03, 0.4, 0.75), rod([-0.12, 0.3, 0.75], [0.12, 0.5, 0.75], 0.012)]), steel);
  place(root, new THREE.CapsuleGeometry(0.07, 0.14, 3, 8).rotateX(Math.PI / 2).scale(1.3, 0.6, 1).translate(0, 0.9, 0.52), M().rubber);
  // planks with gaps between them
  place(root, merge(Array.from({ length: 7 }, (_, i) => box(0.125, 0.03, 1.75, -0.42 + i * 0.14, 0.6, -0.35 + r(-0.02, 0.02)))), wood);
  if (load) place(root, sacks(5, 0.8, 1.3).translate(0, 0.62, -0.4), std({ color: '#8c7a58', roughness: 0.95 }));
  return root;
}

/** gunny sacks heaped: `n` of them over w × d */
export function sacks(n: number, w: number, d: number) {
  const gs: Geo[] = [];
  for (let i = 0; i < n; i++) {
    const g = new THREE.SphereGeometry(0.5, 12, 8);
    const p = g.getAttribute('position');
    for (let k = 0; k < p.count; k++) {
      const v = new V3().fromBufferAttribute(p, k);
      const l = 1 + 0.12 * Math.sin(v.x * 9 + i) * Math.sin(v.z * 8 + i * 2) + 0.08 * Math.sin(v.y * 11 + i);
      p.setXYZ(k, Math.sign(v.x) * Math.abs(v.x * 2) ** 0.75 * 0.5 * l, Math.max(-0.38, v.y * l), Math.sign(v.z) * Math.abs(v.z * 2) ** 0.75 * 0.5 * l);
    }
    g.scale(r(0.42, 0.52), r(0.26, 0.34), r(0.62, 0.78)).rotateY(r(-0.4, 0.4) + (r() < 0.5 ? 1.57 : 0));
    const layer = i < n * 0.65 ? 0 : 1;
    g.translate(r(-0.5, 0.5) * (w - 0.45) * (1 - layer * 0.5), 0.13 + layer * 0.21, r(-0.5, 0.5) * (d - 0.5) * (1 - layer * 0.5));
    g.computeVertexNormals();
    gs.push(g);
  }
  return merge(gs);
}

/** the porter's handcart (thela), its load roped under a tarpaulin or bare planks */
export function handcart(tarp: boolean) {
  const root = new THREE.Group();
  const wood = std({ color: '#5a4630', roughness: 0.85 });
  const R = 0.42;
  place(root, merge([-1, 1].flatMap((s) => [...spoked(R, 10, 0.034, 0.02).map((g) => g.translate(s * 0.58, R, 0))])), wood);
  place(root, merge([-1, 1].map((s) => new THREE.TorusGeometry(R + 0.028, 0.014, 5, 30).rotateY(Math.PI / 2).translate(s * 0.58, R, 0))), M().steel);
  const bed = new THREE.Group();
  bed.position.y = R + 0.14;
  bed.rotation.x = 0.1;
  root.add(bed);
  place(bed, merge([...[-1, 1].map((s) => tube([[s * 0.42, 0, -1.25], [s * 0.42, 0, 0.9], [s * 0.4, -0.05, 2.0]], 0.032, 10, 6)), ...Array.from({ length: 11 }, (_, i) => box(1.0, 0.025, 0.14, r(-0.02, 0.02), 0.045, -1.15 + i * 0.2)), rod([-0.42, -0.05, 1.95], [0.42, -0.05, 1.95], 0.025)]), wood);
  if (tarp) {
    // a sheet thrown over boxes: it peaks on their corners and hangs in folds
    const g = new THREE.PlaneGeometry(1.35, 2.15, 18, 24).rotateX(-Math.PI / 2);
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const [x, zz] = [p.getX(i), p.getZ(i)];
      const e = Math.min(1, Math.max(0, (0.5 - Math.abs(x)) * 9)) * Math.min(1, Math.max(0, (0.88 - Math.abs(zz)) * 8));
      const h = 0.42 + 0.14 * Math.sin(zz * 3.1 + 1) * Math.cos(x * 2.4) + 0.035 * Math.sin(x * 21 + zz * 6) + 0.02 * Math.sin(zz * 27);
      p.setXYZ(i, x * (e > 0.5 ? 1 : 0.86) + 0.02 * Math.sin(zz * 19), 0.06 + h * e + 0.03 * Math.sin(zz * 16) * (1 - e), zz * (e > 0.5 ? 1 : 0.95));
    }
    g.computeVertexNormals();
    place(bed, g.translate(0, 0, -0.2), std({ color: '#1f4a86', roughness: 0.42, side: THREE.DoubleSide }));
    place(bed, merge([-0.7, -0.05, 0.5].map((zz) => tube([[-0.6, 0.02, zz], [-0.5, 0.5, zz], [0, 0.6, zz + 0.05], [0.5, 0.5, zz], [0.6, 0.02, zz]], 0.009, 20, 4))), std({ color: '#b8a67c', roughness: 0.9 }));
  } else place(bed, sacks(4, 0.9, 1.4).translate(0, 0.06, -0.2), std({ color: '#7d6c4d', roughness: 0.95 }));
  return root;
}
