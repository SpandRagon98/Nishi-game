import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

/**
 * Ma's Room, the things in it made by hand: her tape deck, the oscilloscope, the mixing desk and her
 * headphones, the microphone on its boom with its pop filter, the briefcase, and the wall of everything she
 * found about Nishipur Junction. Each is built at its own origin (on the floor or the desk, front to +z);
 * main.ts puts them in the room.
 */

type Draw = (c: CanvasRenderingContext2D, w: number, h: number) => void;
export function canvasTex(w: number, h: number, fn: Draw, srgb = true) {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  fn(cv.getContext('2d')!, w, h);
  const t = new THREE.CanvasTexture(cv);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
const M = (color: string, roughness = 0.6, metalness = 0, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...o });
function part(parent: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const o = new THREE.Mesh(g, m);
  o.position.set(x, y, z);
  o.rotation.set(rx, ry, rz);
  o.castShadow = o.receiveShadow = true;
  parent.add(o);
  return o;
}
const rbox = (w: number, h: number, d: number, r: number) => new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2, h / 2, d / 2) * 0.999);
/** a cylinder between two points */
function rod(parent: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3, r: number, m: THREE.Material, seg = 14) {
  const len = a.distanceTo(b);
  const o = part(parent, new THREE.CylinderGeometry(r, r, len, seg), m);
  o.position.copy(a).add(b).multiplyScalar(0.5);
  o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  return o;
}
/** a soft cable through points */
export function cable(points: THREE.Vector3[], r = 0.0035, color = '#0c0c0d') {
  const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal');
  const o = new THREE.Mesh(new THREE.TubeGeometry(curve, Math.max(24, points.length * 14), r, 7), M(color, 0.62));
  o.castShadow = o.receiveShadow = true;
  return o;
}

// ── shared surfaces ──
const speck = (c: CanvasRenderingContext2D, W: number, H: number, n: number, rgba: () => string, size = 2) => {
  for (let i = 0; i < n; i++) {
    c.fillStyle = rgba();
    c.fillRect(Math.random() * W, Math.random() * H, size * Math.random() + 0.5, size * Math.random() + 0.5);
  }
};
function brushed(c: CanvasRenderingContext2D, W: number, H: number, base = '#a9adb0') {
  c.fillStyle = base;
  c.fillRect(0, 0, W, H);
  for (let y = 0; y < H; y++) {
    c.fillStyle = `rgba(${Math.random() < 0.5 ? '255,255,255' : '0,0,0'},${Math.random() * 0.07})`;
    c.fillRect(0, y, W, 1);
  }
  for (let i = 0; i < 200; i++) {
    c.fillStyle = `rgba(255,255,255,${Math.random() * 0.05})`;
    c.fillRect(Math.random() * W, Math.random() * H, 40 + Math.random() * 200, 1);
  }
}
const label = (c: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, color = '#e8e4d8', align: CanvasTextAlign = 'center', weight = 600) => {
  c.fillStyle = color;
  c.font = `${weight} ${size}px "Arial Narrow", Arial, sans-serif`;
  c.textAlign = align;
  c.textBaseline = 'middle';
  c.fillText(text, x, y);
};
/** a knob: a skirted, fluted cap with a white pointer; built pointing up (+y) */
function knobGeo(r: number, h: number) {
  const body = new THREE.CylinderGeometry(r * 0.86, r, h, 24);
  body.translate(0, h / 2 + h * 0.18, 0);
  const skirt = new THREE.CylinderGeometry(r * 1.28, r * 1.32, h * 0.18, 28);
  skirt.translate(0, h * 0.09, 0);
  return { body, skirt };
}
const knobMat = M('#151617', 0.34, 0.2);
const skirtMat = M('#b8bcbf', 0.28, 0.9);
const pointerMat = M('#f2efe6', 0.5);
function knob(parent: THREE.Object3D, x: number, y: number, z: number, r: number, h: number, turn = 0, front = false) {
  const g = new THREE.Group();
  const { body, skirt } = knobGeo(r, h);
  part(g, body, knobMat);
  part(g, skirt, skirtMat);
  part(g, new THREE.BoxGeometry(r * 0.14, 0.0008, r * 0.75), pointerMat, 0, h * 1.18 + 0.0004, -r * 0.4);
  g.rotation.y = turn;
  const holder = new THREE.Group();
  holder.add(g);
  holder.position.set(x, y, z);
  if (front) holder.rotation.x = Math.PI / 2;
  parent.add(holder);
  return holder;
}
/** a VU meter's face: cream card, the arc, the red end, the needle; lit a little from behind */
function vuTex(tag: string) {
  return canvasTex(256, 160, (c, W, H) => {
    const g = c.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#f3e3b6');
    g.addColorStop(1, '#d9c28a');
    c.fillStyle = g;
    c.fillRect(0, 0, W, H);
    c.strokeStyle = '#2a2116';
    c.lineWidth = 3;
    c.beginPath();
    c.arc(W / 2, H * 1.15, H * 0.92, -Math.PI * 0.78, -Math.PI * 0.32);
    c.stroke();
    c.strokeStyle = '#b3201a';
    c.lineWidth = 6;
    c.beginPath();
    c.arc(W / 2, H * 1.15, H * 0.92, -Math.PI * 0.42, -Math.PI * 0.32);
    c.stroke();
    for (let i = 0; i <= 10; i++) {
      const a = -Math.PI * 0.78 + (i / 10) * Math.PI * 0.46;
      c.strokeStyle = i > 7 ? '#b3201a' : '#2a2116';
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(W / 2 + Math.cos(a) * H * 0.92, H * 1.15 + Math.sin(a) * H * 0.92);
      c.lineTo(W / 2 + Math.cos(a) * H * 0.8, H * 1.15 + Math.sin(a) * H * 0.8);
      c.stroke();
    }
    label(c, 'VU', W / 2, H * 0.62, 26, '#2a2116');
    label(c, tag, W * 0.85, H * 0.86, 16, '#2a2116');
    // the needle, resting low
    c.strokeStyle = '#111';
    c.lineWidth = 2.5;
    c.beginPath();
    c.moveTo(W / 2, H * 1.1);
    c.lineTo(W / 2 + Math.cos(-Math.PI * 0.7) * H * 0.95, H * 1.1 + Math.sin(-Math.PI * 0.7) * H * 0.95);
    c.stroke();
  });
}
function meter(parent: THREE.Object3D, tag: string, w: number, h: number, x: number, y: number, z: number, rx: number) {
  const g = new THREE.Group();
  part(g, rbox(w + 0.008, h + 0.008, 0.006, 0.002), M('#1a1a1b', 0.4), 0, 0, -0.002);
  const face = part(g, new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: vuTex(tag), emissive: '#ffcf7a', emissiveMap: null, emissiveIntensity: 0.06, roughness: 0.6 }), 0, 0, 0.0012);
  face.castShadow = false;
  part(g, new THREE.PlaneGeometry(w, h), M('#ffffff', 0.04, 0, { transparent: true, opacity: 0.08 }), 0, 0, 0.0022).castShadow = false;
  g.position.set(x, y, z);
  g.rotation.x = rx;
  parent.add(g);
  return g;
}

/* ───────────────────────────── the tape deck (lying on the desk, transport up) ───────────────────────────── */

export function reelDeck() {
  const g = new THREE.Group();
  const W = 0.46;
  const D = 0.4;
  const Hh = 0.11;
  const walnut = M('#4b2c18', 0.52);
  part(g, rbox(W - 0.03, Hh, D, 0.008), M('#121314', 0.45), 0, Hh / 2, 0);
  for (const s of [-1, 1]) part(g, rbox(0.022, Hh + 0.006, D + 0.004, 0.006), walnut, (s * (W - 0.01)) / 2, (Hh + 0.006) / 2, 0);
  // the transport plate: brushed aluminium, the front strip black with its controls printed
  const plate = canvasTex(1024, 900, (c, Wt, Ht) => {
    brushed(c, Wt, Ht, '#b0b3b5');
    c.fillStyle = '#111214';
    c.fillRect(0, Ht * 0.7, Wt, Ht * 0.3);
    c.strokeStyle = 'rgba(0,0,0,0.5)';
    c.lineWidth = 3;
    c.strokeRect(6, 6, Wt - 12, Ht - 12);
    label(c, 'STEREO TAPE DECK  ·  4 TRACK  ·  3¾ / 7½ IPS', Wt / 2, Ht * 0.04 + 14, 26, '#2a2c2e');
    // around each spindle, a printed ring
    for (const x of [0.25, 0.75]) {
      c.strokeStyle = 'rgba(20,20,20,0.35)';
      c.lineWidth = 2;
      c.beginPath();
      c.arc(Wt * x, Ht * 0.36, 120, 0, Math.PI * 2);
      c.stroke();
    }
    // the head cover's surround
    c.fillStyle = '#1b1c1e';
    c.fillRect(Wt * 0.34, Ht * 0.58, Wt * 0.32, Ht * 0.1);
    label(c, 'REWIND', Wt * 0.5, Ht * 0.735, 18);
    ['REW', 'PLAY', 'F.FWD', 'STOP', 'REC'].forEach((t, i) => label(c, t, Wt * (0.48 + i * 0.075), Ht * 0.95, 17, i === 4 ? '#e0563f' : '#d8d4c8'));
    label(c, 'TAPE COUNTER', Wt * 0.37, Ht * 0.95, 16);
    label(c, 'LEFT', Wt * 0.09, Ht * 0.95, 16);
    label(c, 'RIGHT', Wt * 0.24, Ht * 0.95, 16);
    label(c, 'SPEED', Wt * 0.88, Ht * 0.735, 16);
    label(c, 'LEVEL', Wt * 0.94, Ht * 0.95, 16);
    speck(c, Wt, Ht, 600, () => `rgba(60,50,30,${Math.random() * 0.12})`, 3);
  });
  const top = part(g, new THREE.PlaneGeometry(W - 0.034, D - 0.006), M('#ffffff', 0.36, 0.75, { map: plate }), 0, Hh + 0.0006, 0, -Math.PI / 2);
  top.castShadow = false;
  const T = Hh + 0.001;
  // the reels: two metal flanges, three windows each, the brown tape wound between, a three-pronged spindle
  const flange = (() => {
    const sh = new THREE.Shape();
    sh.absarc(0, 0, 0.088, 0, Math.PI * 2, false);
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2;
      const h = new THREE.Path();
      h.absarc(Math.cos(a) * 0.056, Math.sin(a) * 0.056, 0.024, 0, Math.PI * 2, true);
      sh.holes.push(h);
    }
    const hub = new THREE.Path();
    hub.absarc(0, 0, 0.006, 0, Math.PI * 2, true);
    sh.holes.push(hub);
    const geo = new THREE.ExtrudeGeometry(sh, { depth: 0.0014, bevelEnabled: false, curveSegments: 40 });
    geo.rotateX(-Math.PI / 2);
    return geo;
  })();
  const flangeM = M('#aab1b7', 0.25, 0.9);
  const tapeM = M('#3a2414', 0.42, 0.05);
  const reels: { x: number; z: number; pack: number }[] = [
    { x: -0.115, z: -0.055, pack: 0.081 },
    { x: 0.115, z: -0.055, pack: 0.046 },
  ];
  for (const r of reels) {
    part(g, flange, flangeM, r.x, T + 0.003, r.z);
    part(g, flange, flangeM, r.x, T + 0.0135, r.z);
    part(g, new THREE.CylinderGeometry(r.pack, r.pack, 0.0084, 48), tapeM, r.x, T + 0.0086, r.z);
    part(g, new THREE.CylinderGeometry(0.03, 0.03, 0.0086, 32), M('#d8d8d4', 0.4), r.x, T + 0.0087, r.z);
    part(g, new THREE.CylinderGeometry(0.004, 0.004, 0.034, 10), skirtMat, r.x, T + 0.017, r.z);
    for (let k = 0; k < 3; k++) part(g, new THREE.BoxGeometry(0.018, 0.003, 0.003), skirtMat, r.x, T + 0.031, r.z, 0, (k / 3) * Math.PI);
  }
  // the head block, the guides, the capstan and its rubber pinch roller
  part(g, rbox(0.13, 0.034, 0.05, 0.007), M('#1d1e20', 0.4, 0.3), 0, T + 0.017, 0.078);
  for (const x of [-0.035, 0, 0.035]) part(g, rbox(0.016, 0.022, 0.012, 0.003), M('#c9c8c2', 0.2, 1), x, T + 0.022, 0.05);
  const guides = [new THREE.Vector3(-0.078, 0, 0.058), new THREE.Vector3(0.078, 0, 0.058)];
  for (const p of guides) part(g, new THREE.CylinderGeometry(0.0065, 0.0065, 0.02, 16), skirtMat, p.x, T + 0.01, p.z);
  part(g, new THREE.CylinderGeometry(0.0025, 0.0025, 0.024, 10), skirtMat, 0.056, T + 0.012, 0.046);
  part(g, new THREE.CylinderGeometry(0.011, 0.011, 0.014, 20), M('#0a0a0a', 0.8), 0.056, T + 0.009, 0.03);
  // the tape's path: off the full reel, round the guide, across the heads, round the other guide, onto the reel
  const tapeLine = (a: THREE.Vector3, b: THREE.Vector3) => {
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    part(g, new THREE.BoxGeometry(0.0008, 0.0063, len), tapeM, (a.x + b.x) / 2, T + 0.0086, (a.z + b.z) / 2, 0, Math.atan2(b.x - a.x, b.z - a.z));
  };
  const off = (r: (typeof reels)[number], to: THREE.Vector3) => {
    const d = new THREE.Vector2(to.x - r.x, to.z - r.z).normalize();
    // the tangent point on the pack's far side from the head block
    const n = new THREE.Vector2(-d.y, d.x).multiplyScalar(r.x < 0 ? 1 : -1);
    return new THREE.Vector3(r.x + n.x * r.pack, 0, r.z + n.y * r.pack);
  };
  tapeLine(off(reels[0], guides[0]), guides[0].clone().add(new THREE.Vector3(-0.006, 0, 0)));
  tapeLine(guides[0].clone().add(new THREE.Vector3(0, 0, -0.006)), guides[1].clone().add(new THREE.Vector3(0, 0, -0.006)));
  tapeLine(guides[1].clone().add(new THREE.Vector3(0.006, 0, 0)), off(reels[1], guides[1]));
  // the controls on the front strip: two meters, the counter, piano keys, knobs
  meter(g, 'L', 0.05, 0.03, -0.185, T + 0.012, 0.155, -Math.PI / 2 + 0.55);
  meter(g, 'R', 0.05, 0.03, -0.12, T + 0.012, 0.155, -Math.PI / 2 + 0.55);
  const counter = canvasTex(128, 48, (c, Wt, Ht) => {
    c.fillStyle = '#0b0b0b';
    c.fillRect(0, 0, Wt, Ht);
    '0314'.split('').forEach((d, i) => {
      c.fillStyle = '#e9e6dc';
      c.fillRect(6 + i * 30, 6, 26, 36);
      label(c, d, 19 + i * 30, 25, 30, '#111', 'center', 700);
    });
  });
  part(g, rbox(0.05, 0.01, 0.022, 0.002), M('#0f0f10', 0.5), -0.06, T + 0.004, 0.16);
  part(g, new THREE.PlaneGeometry(0.044, 0.016), M('#ffffff', 0.5, 0, { map: counter }), -0.06, T + 0.0092, 0.16, -Math.PI / 2);
  ['#1a1a1b', '#1a1a1b', '#1a1a1b', '#1a1a1b', '#8f1d14'].forEach((col, i) => {
    part(g, rbox(0.03, 0.01, 0.034, 0.003), M(col, 0.35, 0.1), 0.006 + i * 0.034, T + 0.005, 0.158);
    part(g, new THREE.BoxGeometry(0.026, 0.0012, 0.01), M('#c6c8ca', 0.3, 0.9), 0.006 + i * 0.034, T + 0.0105, 0.165);
  });
  knob(g, 0.19, T, 0.105, 0.011, 0.012, 0.6);
  knob(g, 0.2, T, 0.16, 0.009, 0.01, -0.4);
  // rubber feet; and where its leads go in (back left)
  for (const [x, z] of [[-0.2, -0.17], [0.2, -0.17], [-0.2, 0.17], [0.2, 0.17]]) part(g, new THREE.CylinderGeometry(0.012, 0.012, 0.006, 12), M('#090909', 0.9), x, -0.002, z);
  g.userData.port = new THREE.Vector3(-0.19, 0.04, -D / 2 - 0.004);
  return g;
}

/* ───────────────────────────── the oscilloscope ───────────────────────────── */

export function scope(trace: THREE.Texture) {
  const g = new THREE.Group();
  const W = 0.34;
  const Hh = 0.22;
  const D = 0.36;
  const beige = M('#b8ad93', 0.55, 0.05);
  part(g, rbox(W, Hh, D, 0.012), beige, 0, Hh / 2 + 0.012, 0);
  // vents along the top
  for (let i = 0; i < 9; i++) part(g, new THREE.BoxGeometry(0.2, 0.002, 0.006), M('#1a1916', 0.8), 0.02, Hh + 0.0125, -0.12 + i * 0.016);
  // the front panel: grey, everything labelled
  const panel = canvasTex(1024, 664, (c, Wt, Ht) => {
    c.fillStyle = '#393c3f';
    c.fillRect(0, 0, Wt, Ht);
    speck(c, Wt, Ht, 3000, () => `rgba(255,255,255,${Math.random() * 0.03})`, 2);
    c.fillStyle = '#22252a';
    c.fillRect(30, 40, 500, 390);
    label(c, 'OSCILLOSCOPE  ·  15 MHz  ·  DUAL TRACE', 280, 470, 26, '#cfd2cc');
    label(c, 'INTENSITY', 110, 600, 20, '#cfd2cc');
    label(c, 'FOCUS', 250, 600, 20, '#cfd2cc');
    label(c, 'POWER', 420, 600, 20, '#cfd2cc');
    label(c, 'CH 1   VOLTS/DIV', 650, 40, 20, '#cfd2cc');
    label(c, 'CH 2   VOLTS/DIV', 880, 40, 20, '#cfd2cc');
    label(c, 'TIME / DIV', 770, 300, 22, '#cfd2cc');
    label(c, 'TRIG  LEVEL', 900, 300, 18, '#cfd2cc');
    label(c, 'INPUT  CH 1      CH 2', 760, 600, 18, '#cfd2cc');
    // dial scales round the big knobs
    for (const [cx, cy, rr] of [[650, 170, 80], [880, 170, 80], [770, 430, 92]]) {
      for (let i = 0; i <= 10; i++) {
        const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
        c.strokeStyle = '#cfd2cc';
        c.lineWidth = i % 5 ? 2 : 4;
        c.beginPath();
        c.moveTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
        c.lineTo(cx + Math.cos(a) * (rr + 14), cy + Math.sin(a) * (rr + 14));
        c.stroke();
      }
    }
    c.strokeStyle = '#7a7d78';
    c.lineWidth = 2;
    c.strokeRect(560, 70, 440, 220);
    c.strokeRect(560, 330, 440, 230);
  });
  const fz = D / 2 + 0.0125;
  part(g, rbox(W - 0.012, Hh - 0.012, 0.014, 0.004), M('#2d3033', 0.5, 0.2), 0, Hh / 2 + 0.012, fz - 0.004);
  part(g, new THREE.PlaneGeometry(W - 0.02, Hh - 0.02), M('#ffffff', 0.5, 0.2, { map: panel }), 0, Hh / 2 + 0.012, fz + 0.0035).castShadow = false;
  // the tube: a hood, the phosphor screen set in, glass over it
  const sx = -0.065;
  const sy = 0.148;
  const sw = 0.145;
  const sh = 0.11;
  for (const [w, h, x, y] of [[sw + 0.02, 0.01, 0, sh / 2 + 0.005], [sw + 0.02, 0.01, 0, -sh / 2 - 0.005], [0.01, sh, sw / 2 + 0.005, 0], [0.01, sh, -sw / 2 - 0.005, 0]])
    part(g, new THREE.BoxGeometry(w, h, 0.02), M('#101112', 0.6), sx + x, sy + y, fz + 0.012);
  part(g, new THREE.PlaneGeometry(sw, sh), new THREE.MeshStandardMaterial({ color: '#000', emissive: '#ffffff', emissiveMap: trace, emissiveIntensity: 1.4 }), sx, sy, fz + 0.004).castShadow = false;
  part(g, new THREE.PlaneGeometry(sw, sh), M('#9fd8b0', 0.03, 0, { transparent: true, opacity: 0.1 }), sx, sy, fz + 0.016).castShadow = false;
  // the knobs: three big dials, two small, the power switch and its lamp
  const px = (u: number) => -W / 2 + 0.01 + (u / 1024) * (W - 0.02);
  const py = (v: number) => Hh + 0.012 - 0.01 - (v / 664) * (Hh - 0.02);
  for (const [u, v, r] of [[650, 170, 0.017], [880, 170, 0.017], [770, 430, 0.019], [900, 430, 0.01]] as const) knob(g, px(u), py(v), fz + 0.003, r, 0.016, Math.random() * 3, true);
  for (const u of [110, 250]) knob(g, px(u), py(560), fz + 0.003, 0.009, 0.012, Math.random() * 3, true);
  part(g, rbox(0.018, 0.012, 0.012, 0.002), M('#0d0d0d', 0.4), px(420), py(560), fz + 0.008);
  part(g, new THREE.SphereGeometry(0.0035, 12, 8), new THREE.MeshStandardMaterial({ color: '#300', emissive: '#ff3018', emissiveIntensity: 2 }), px(470), py(560), fz + 0.005);
  // two BNC inputs, the probe leads plugged in
  const bnc: THREE.Vector3[] = [];
  for (const u of [700, 860]) {
    const p = new THREE.Vector3(px(u), py(560), fz + 0.004);
    part(g, new THREE.CylinderGeometry(0.0065, 0.0065, 0.014, 16), skirtMat, p.x, p.y, p.z + 0.007, Math.PI / 2);
    part(g, new THREE.CylinderGeometry(0.0085, 0.0085, 0.004, 16), skirtMat, p.x, p.y, p.z + 0.004, Math.PI / 2);
    part(g, new THREE.CylinderGeometry(0.005, 0.006, 0.03, 12), M('#151515', 0.5), p.x, p.y, p.z + 0.029, Math.PI / 2);
    bnc.push(new THREE.Vector3(p.x, p.y, p.z + 0.045));
  }
  // the carrying handle round the top, on its two hubs
  for (const s of [-1, 1]) part(g, new THREE.CylinderGeometry(0.022, 0.022, 0.012, 24), M('#2a2b2c', 0.45, 0.3), s * (W / 2 + 0.006), Hh * 0.6, 0.06, 0, 0, Math.PI / 2);
  const hc = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-W / 2 - 0.006, Hh * 0.6, 0.06),
    new THREE.Vector3(-W / 2 - 0.008, Hh + 0.03, 0.09),
    new THREE.Vector3(0, Hh + 0.045, 0.1),
    new THREE.Vector3(W / 2 + 0.008, Hh + 0.03, 0.09),
    new THREE.Vector3(W / 2 + 0.006, Hh * 0.6, 0.06),
  ]);
  part(g, new THREE.TubeGeometry(hc, 40, 0.006, 8), M('#2a2b2c', 0.45, 0.3));
  for (const [x, z] of [[-0.14, -0.15], [0.14, -0.15], [-0.14, 0.15], [0.14, 0.15]]) part(g, new THREE.CylinderGeometry(0.012, 0.012, 0.012, 12), M('#090909', 0.9), x, 0.006, z);
  g.userData.ports = bnc;
  return g;
}

/* ───────────────────────────── the mixing desk, her headphones on it ───────────────────────────── */

export function mixer() {
  const g = new THREE.Group();
  const W = 0.42;
  const D = 0.3;
  const hB = 0.07;
  const hF = 0.028;
  const prof = new THREE.Shape();
  prof.moveTo(-D / 2, 0);
  prof.lineTo(D / 2, 0);
  prof.lineTo(D / 2, hF);
  prof.lineTo(-D / 2, hB);
  prof.closePath();
  const body = new THREE.ExtrudeGeometry(prof, { depth: W, bevelEnabled: true, bevelSize: 0.003, bevelThickness: 0.003, bevelSegments: 2 });
  body.translate(0, 0, -W / 2);
  body.rotateY(Math.PI / 2); // profile's +x (front) → +z
  part(g, body, M('#18191b', 0.4, 0.2));
  for (const s of [-1, 1]) {
    const cheek = new THREE.ExtrudeGeometry(prof, { depth: 0.014, bevelEnabled: true, bevelSize: 0.002, bevelThickness: 0.002, bevelSegments: 2 });
    cheek.translate(0, 0, -0.007);
    cheek.rotateY(Math.PI / 2);
    cheek.scale(1, 1.06, 1.02);
    part(g, cheek, M('#4b2c18', 0.5), s * (W / 2 + 0.011), 0, 0);
  }
  const a = Math.atan2(hB - hF, D);
  const N = new THREE.Vector3(0, Math.cos(a), Math.sin(a));
  const U = new THREE.Vector3(0, Math.sin(a), -Math.cos(a));
  const C = new THREE.Vector3(0, (hB + hF) / 2 + 0.0035, 0);
  const at = (u: number, v: number, lift = 0) => C.clone().add(new THREE.Vector3(u, 0, 0)).addScaledVector(U, v).addScaledVector(N, lift);
  const CH = 8;
  const surf = canvasTex(1024, 740, (c, Wt, Ht) => {
    c.fillStyle = '#26282b';
    c.fillRect(0, 0, Wt, Ht);
    speck(c, Wt, Ht, 2500, () => `rgba(255,255,255,${Math.random() * 0.025})`, 2);
    const cw = (Wt - 140) / CH;
    for (let i = 0; i < CH; i++) {
      const x = 20 + i * cw;
      c.strokeStyle = 'rgba(0,0,0,0.6)';
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(x + cw, 10);
      c.lineTo(x + cw, Ht - 10);
      c.stroke();
      ['GAIN', 'HI', 'MID', 'LOW', 'PAN'].forEach((t, k) => label(c, t, x + cw / 2, 30 + k * 82, 15, '#bfc2bd'));
      c.fillStyle = '#060606';
      c.fillRect(x + cw / 2 - 4, 470, 8, 230);
      for (let k = 0; k <= 10; k++) {
        c.fillStyle = '#9a9d98';
        c.fillRect(x + cw / 2 + 10, 475 + k * 22, k % 5 ? 6 : 12, 2);
      }
      label(c, String(i + 1), x + cw / 2, 720, 22, '#e8e4d8');
    }
    label(c, 'MASTER', Wt - 60, 30, 18, '#e0b25a');
    c.fillStyle = '#060606';
    c.fillRect(Wt - 64, 470, 8, 230);
    label(c, 'PHONES', Wt - 60, 230, 15, '#bfc2bd');
  });
  const top = part(g, new THREE.PlaneGeometry(W, D / Math.cos(a)), M('#ffffff', 0.45, 0.2, { map: surf }), C.x, C.y - 0.0035 + 0.0005, C.z, -Math.PI / 2 + a);
  top.castShadow = false;
  // knobs: the channel strips' five, colour-capped; the faders in their slots
  const cw = (W - (140 / 1024) * W) / CH;
  const capCol = ['#c9c3b2', '#b23a2a', '#d0a040', '#3a6fb0', '#c9c3b2'];
  const v0 = (D / Math.cos(a)) / 2;
  const vAt = (px: number) => v0 - (px / 740) * (D / Math.cos(a));
  for (let i = 0; i < CH; i++) {
    const u = -W / 2 + (20 / 1024) * W + cw * (i + 0.5);
    for (let k = 0; k < 5; k++) {
      const p = at(u, vAt(56 + k * 82));
      const kn = knob(g, p.x, p.y, p.z, 0.0078, 0.011, Math.sin(i * 7 + k) * 1.8);
      kn.rotation.x = a;
      const cap = part(g, new THREE.CylinderGeometry(0.0045, 0.0045, 0.0012, 16), M(capCol[k], 0.45), 0, 0, 0);
      cap.position.copy(at(u, vAt(56 + k * 82), 0.0138));
      cap.rotation.x = a;
    }
    const f = part(g, rbox(0.014, 0.012, 0.009, 0.002), M('#0b0b0b', 0.4), 0, 0, 0);
    f.position.copy(at(u, vAt(520 + ((i * 53) % 150)), 0.006));
    f.rotation.x = a;
    const fl = part(g, new THREE.BoxGeometry(0.012, 0.0012, 0.002), pointerMat, 0, 0, 0);
    fl.position.copy(at(u, vAt(520 + ((i * 53) % 150)), 0.0122));
    fl.rotation.x = a;
  }
  // the meter bridge at the back
  part(g, rbox(W * 0.55, 0.05, 0.03, 0.004), M('#18191b', 0.4, 0.2), 0.04, hB + 0.025, -D / 2 + 0.02);
  meter(g, 'L', 0.06, 0.036, -0.005, hB + 0.026, -D / 2 + 0.0365, 0);
  meter(g, 'R', 0.06, 0.036, 0.085, hB + 0.026, -D / 2 + 0.0365, 0);
  // the jacks along the back edge
  for (let i = 0; i < 8; i++) part(g, new THREE.CylinderGeometry(0.0045, 0.0045, 0.008, 12), skirtMat, -W / 2 + 0.04 + i * 0.05, hB * 0.5, -D / 2 - 0.004, Math.PI / 2);
  // her headphones, put down across it
  const hp = new THREE.Group();
  const band = new THREE.CatmullRomCurve3(Array.from({ length: 13 }, (_, i) => {
    const t = (i / 12) * Math.PI;
    return new THREE.Vector3(Math.cos(t) * 0.085, Math.sin(t) * 0.095, 0);
  }));
  part(hp, new THREE.TubeGeometry(band, 40, 0.0055, 10), M('#1a1a1a', 0.55));
  const pad = new THREE.CatmullRomCurve3(Array.from({ length: 9 }, (_, i) => {
    const t = (0.3 + (i / 8) * 0.4) * Math.PI;
    return new THREE.Vector3(Math.cos(t) * 0.08, Math.sin(t) * 0.09, 0);
  }));
  part(hp, new THREE.TubeGeometry(pad, 24, 0.009, 10), M('#2a1c14', 0.7));
  for (const s of [-1, 1]) {
    part(hp, new THREE.CylinderGeometry(0.042, 0.04, 0.026, 28), M('#151515', 0.35, 0.3), s * 0.09, 0.005, 0, 0, 0, Math.PI / 2);
    part(hp, new THREE.TorusGeometry(0.031, 0.011, 10, 28), M('#1e1612', 0.75), s * 0.075, 0.005, 0, 0, Math.PI / 2, 0);
    part(hp, new THREE.CylinderGeometry(0.03, 0.03, 0.002, 24), M('#7d8085', 0.3, 0.9), s * 0.104, 0.005, 0, 0, 0, Math.PI / 2);
  }
  hp.rotation.set(-1.2, 0.35, 0.15);
  hp.position.copy(at(0.06, -0.02, 0.06));
  g.add(hp);
  g.add(cable([at(0.15, -0.02, 0.05), at(0.2, 0.0, 0.03), new THREE.Vector3(W / 2 - 0.01, hB * 0.6, 0.02), new THREE.Vector3(W / 2 - 0.05, hB * 0.7, -0.05), new THREE.Vector3(W / 2 - 0.06, hB, -D / 2 + 0.02)], 0.0022));
  g.userData.ports = Array.from({ length: 3 }, (_, i) => new THREE.Vector3(-W / 2 + 0.04 + i * 0.05, hB * 0.5, -D / 2 - 0.012));
  return g;
}

/* ───────────────────────────── the microphone on its boom ───────────────────────────── */

/** on the floor at the origin; the boom reaches toward -z, the microphone hangs in its shock mount there */
export function microphone() {
  const g = new THREE.Group();
  const black = M('#141516', 0.45, 0.4);
  const chrome = M('#c4c7ca', 0.2, 1);
  // three folding legs from a hub, rubber feet
  const hub = new THREE.Vector3(0, 0.16, 0);
  part(g, new THREE.CylinderGeometry(0.022, 0.026, 0.08, 16), black, 0, 0.16, 0);
  for (let k = 0; k < 3; k++) {
    const t = (k / 3) * Math.PI * 2 + Math.PI / 2;
    const foot = new THREE.Vector3(Math.cos(t) * 0.3, 0.012, Math.sin(t) * 0.3);
    rod(g, hub.clone().add(new THREE.Vector3(Math.cos(t) * 0.02, -0.02, Math.sin(t) * 0.02)), foot, 0.007, black);
    part(g, new THREE.SphereGeometry(0.014, 12, 8), M('#080808', 0.9), foot.x, 0.01, foot.z);
    // the brace from the leg to the tube
    rod(g, new THREE.Vector3(Math.cos(t) * 0.15, 0.09, Math.sin(t) * 0.15), new THREE.Vector3(0, 0.32, 0), 0.004, black);
  }
  // the tube: the lower, the clutch, the upper
  part(g, new THREE.CylinderGeometry(0.013, 0.013, 0.86, 16), black, 0, 0.6, 0);
  part(g, new THREE.CylinderGeometry(0.02, 0.02, 0.05, 20), M('#2a2b2c', 0.5, 0.3), 0, 1.03, 0);
  part(g, new THREE.CylinderGeometry(0.01, 0.01, 0.4, 14), chrome, 0, 1.25, 0);
  // the boom's clutch: a block, its wing knob
  const clutch = new THREE.Vector3(0, 1.45, 0);
  part(g, rbox(0.05, 0.045, 0.045, 0.006), black, clutch.x, clutch.y, clutch.z);
  part(g, new THREE.CylinderGeometry(0.012, 0.012, 0.03, 14), black, 0.035, clutch.y, 0, 0, 0, Math.PI / 2);
  part(g, rbox(0.006, 0.05, 0.018, 0.002), black, 0.052, clutch.y, 0);
  // the boom: a counterweight behind, the arm out to the microphone
  const back = new THREE.Vector3(0, 1.4, 0.26);
  const front = new THREE.Vector3(0, 1.53, -0.52);
  rod(g, back, front, 0.0085, black);
  const cw = rod(g, back.clone().lerp(front, -0.02), back.clone().lerp(front, 0.07), 0.026, M('#202122', 0.4, 0.5), 20);
  cw.castShadow = true;
  // the shock mount at the boom's end: its yoke, two rings, the elastic between them and the microphone
  const mic = new THREE.Vector3(front.x, front.y - 0.06, front.z - 0.02);
  part(g, new THREE.CylinderGeometry(0.008, 0.008, 0.03, 12), chrome, front.x, front.y - 0.012, front.z);
  const yoke = new THREE.CatmullRomCurve3([
    new THREE.Vector3(front.x, front.y - 0.025, front.z),
    new THREE.Vector3(front.x + 0.05, front.y - 0.04, front.z - 0.01),
    new THREE.Vector3(mic.x + 0.056, mic.y + 0.03, mic.z),
  ]);
  part(g, new THREE.TubeGeometry(yoke, 20, 0.004, 8), black);
  const ringM = M('#1b1c1d', 0.4, 0.5);
  for (const dy of [-0.035, 0.035]) part(g, new THREE.TorusGeometry(0.056, 0.0045, 10, 40), ringM, mic.x, mic.y + dy, mic.z, Math.PI / 2);
  rod(g, new THREE.Vector3(mic.x + 0.056, mic.y - 0.035, mic.z), new THREE.Vector3(mic.x + 0.056, mic.y + 0.035, mic.z), 0.004, ringM);
  const elastic = M('#5a3b22', 0.8);
  for (let k = 0; k < 4; k++) {
    const t = (k / 4) * Math.PI * 2 + Math.PI / 4;
    for (const dy of [-0.035, 0.035]) rod(g, new THREE.Vector3(mic.x + Math.cos(t) * 0.056, mic.y + dy, mic.z + Math.sin(t) * 0.056), new THREE.Vector3(mic.x + Math.cos(t) * 0.028, mic.y - dy * 0.3, mic.z + Math.sin(t) * 0.028), 0.0012, elastic, 6);
  }
  // the microphone: a large-diaphragm condenser, upright; satin body, a mesh head, a chrome band
  const grille = canvasTex(256, 256, (c, W, H) => {
    c.fillStyle = '#4a4d50';
    c.fillRect(0, 0, W, H);
    c.strokeStyle = '#c9ccce';
    c.lineWidth = 1.4;
    for (let i = -H; i < W; i += 7) {
      c.beginPath();
      c.moveTo(i, 0);
      c.lineTo(i + H, H);
      c.stroke();
      c.beginPath();
      c.moveTo(i + H, 0);
      c.lineTo(i, H);
      c.stroke();
    }
  });
  grille.wrapS = grille.wrapT = THREE.RepeatWrapping;
  grille.repeat.set(4, 1.2);
  const meshM = M('#ffffff', 0.4, 0.45, { map: grille });
  part(g, new THREE.CylinderGeometry(0.026, 0.022, 0.11, 32), M('#2a2622', 0.32, 0.6), mic.x, mic.y - 0.03, mic.z);
  part(g, new THREE.CylinderGeometry(0.0285, 0.0285, 0.007, 32), chrome, mic.x, mic.y + 0.028, mic.z);
  part(g, new THREE.CylinderGeometry(0.028, 0.028, 0.06, 32, 1, true), meshM, mic.x, mic.y + 0.061, mic.z);
  part(g, new THREE.SphereGeometry(0.028, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), meshM, mic.x, mic.y + 0.091, mic.z);
  part(g, new THREE.CylinderGeometry(0.0265, 0.0265, 0.058, 24), M('#060606', 0.9), mic.x, mic.y + 0.061, mic.z);
  part(g, new THREE.SphereGeometry(0.003, 10, 8), M('#d8b860', 0.3, 1), mic.x, mic.y + 0.005, mic.z - 0.026);
  part(g, new THREE.CylinderGeometry(0.01, 0.012, 0.02, 14), chrome, mic.x, mic.y - 0.095, mic.z);
  // the pop filter: a ring and its stretched mesh, on a gooseneck clamped to the boom
  const pf = new THREE.Vector3(mic.x, mic.y + 0.06, mic.z - 0.085);
  part(g, new THREE.TorusGeometry(0.068, 0.0045, 10, 48), black, pf.x, pf.y, pf.z);
  const gauze = canvasTex(256, 256, (c, W, H) => {
    c.fillStyle = 'rgba(12,12,14,0.42)';
    c.fillRect(0, 0, W, H);
    c.strokeStyle = 'rgba(10,10,10,0.95)';
    c.lineWidth = 1;
    for (let i = 0; i < W; i += 4) {
      c.beginPath();
      c.moveTo(i, 0);
      c.lineTo(i, H);
      c.stroke();
      c.beginPath();
      c.moveTo(0, i);
      c.lineTo(W, i);
      c.stroke();
    }
  });
  part(g, new THREE.CircleGeometry(0.066, 40), new THREE.MeshStandardMaterial({ map: gauze, color: '#ffffff', transparent: true, opacity: 0.85, roughness: 0.9, side: THREE.DoubleSide, depthWrite: false }), pf.x, pf.y, pf.z).castShadow = false;
  // its clamp on the boom, the gooseneck, the clip on the ring's rim
  const clampAt = back.clone().lerp(front, 0.55);
  part(g, rbox(0.03, 0.03, 0.03, 0.004), black, clampAt.x + 0.012, clampAt.y, clampAt.z);
  part(g, new THREE.CylinderGeometry(0.007, 0.007, 0.03, 10), black, clampAt.x + 0.035, clampAt.y, clampAt.z, 0, 0, Math.PI / 2);
  const rim = new THREE.Vector3(pf.x + 0.0685, pf.y, pf.z);
  const goose = new THREE.CatmullRomCurve3([
    new THREE.Vector3(clampAt.x + 0.022, clampAt.y - 0.01, clampAt.z),
    new THREE.Vector3(clampAt.x + 0.07, clampAt.y - 0.03, clampAt.z - 0.08),
    new THREE.Vector3(rim.x + 0.04, rim.y - 0.01, rim.z + 0.12),
    new THREE.Vector3(rim.x + 0.012, rim.y, rim.z + 0.02),
    rim,
  ]);
  part(g, new THREE.TubeGeometry(goose, 60, 0.0045, 8), M('#1d1e1f', 0.55, 0.4));
  part(g, rbox(0.012, 0.022, 0.016, 0.003), black, rim.x, rim.y, rim.z);
  // the lead: out of the microphone's base, along the boom, down the stand, away across the floor
  g.add(
    cable([
      new THREE.Vector3(mic.x, mic.y - 0.105, mic.z),
      new THREE.Vector3(mic.x + 0.01, mic.y - 0.14, mic.z + 0.06),
      front.clone().lerp(back, 0.3).add(new THREE.Vector3(0.012, -0.015, 0)),
      front.clone().lerp(back, 0.75).add(new THREE.Vector3(0.012, -0.015, 0)),
      new THREE.Vector3(0.02, 1.36, 0.03),
      new THREE.Vector3(0.022, 0.9, 0.022),
      new THREE.Vector3(0.022, 0.4, 0.022),
      new THREE.Vector3(0.05, 0.03, 0.05),
      new THREE.Vector3(0.25, 0.006, -0.1),
      new THREE.Vector3(0.1, 0.006, -0.7),
      new THREE.Vector3(-0.35, 0.006, -1.2),
    ]),
  );
  g.userData.head = mic.clone().add(new THREE.Vector3(0, 0.05, 0));
  return g;
}

/* ───────────────────────────── the briefcase ───────────────────────────── */

function leatherTex() {
  const grain = (c: CanvasRenderingContext2D, W: number, H: number, dark: string, light: string) => {
    for (let i = 0; i < 26000; i++) {
      c.fillStyle = Math.random() < 0.55 ? dark : light;
      const x = Math.random() * W;
      const y = Math.random() * H;
      c.fillRect(x, y, 1 + Math.random() * 2.5, 1 + Math.random() * 1.5);
    }
  };
  const map = canvasTex(1024, 1024, (c, W, H) => {
    c.fillStyle = '#3c2417';
    c.fillRect(0, 0, W, H);
    for (let i = 0; i < 40; i++) {
      const r = 60 + Math.random() * 200;
      const x = Math.random() * W;
      const y = Math.random() * H;
      const gr = c.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, Math.random() < 0.5 ? 'rgba(20,10,4,0.25)' : 'rgba(110,70,40,0.16)');
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = gr;
      c.fillRect(x - r, y - r, 2 * r, 2 * r);
    }
    grain(c, W, H, 'rgba(15,8,4,0.25)', 'rgba(120,80,50,0.12)');
    // rubbed pale at the edges, where hands and doorframes wore it
    const e = c.createLinearGradient(0, 0, W, 0);
    e.addColorStop(0, 'rgba(150,105,70,0.35)');
    e.addColorStop(0.07, 'rgba(150,105,70,0)');
    e.addColorStop(0.93, 'rgba(150,105,70,0)');
    e.addColorStop(1, 'rgba(150,105,70,0.35)');
    c.fillStyle = e;
    c.fillRect(0, 0, W, H);
    for (let i = 0; i < 30; i++) {
      c.strokeStyle = `rgba(170,125,90,${0.08 + Math.random() * 0.15})`;
      c.lineWidth = 1 + Math.random() * 2;
      const x = Math.random() * W;
      const y = Math.random() * H;
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x + (Math.random() - 0.5) * 120, y + (Math.random() - 0.5) * 30);
      c.stroke();
    }
    // the stitching: a saddle stitch round every panel
    const inset = 34;
    c.setLineDash([16, 10]);
    c.lineWidth = 5;
    c.strokeStyle = 'rgba(0,0,0,0.45)';
    c.strokeRect(inset + 2, inset + 2, W - 2 * inset, H - 2 * inset);
    c.strokeStyle = '#b89a6c';
    c.lineWidth = 4;
    c.strokeRect(inset, inset, W - 2 * inset, H - 2 * inset);
    c.setLineDash([]);
  });
  const bump = canvasTex(
    512,
    512,
    (c, W, H) => {
      c.fillStyle = '#808080';
      c.fillRect(0, 0, W, H);
      grain(c, W, H, 'rgba(40,40,40,0.35)', 'rgba(220,220,220,0.25)');
    },
    false,
  );
  bump.wrapS = bump.wrapT = THREE.RepeatWrapping;
  bump.repeat.set(2, 2);
  return M('#ffffff', 0.58, 0, { map, bumpMap: bump, bumpScale: 1.2 });
}

/** the case, lying flat, its locks and handle to +z; the lid on `lid` (hinged along the back edge) */
export function briefcase() {
  const g = new THREE.Group();
  const W = 0.46;
  const D = 0.34;
  const h = 0.055;
  const leather = leatherTex();
  const brass = M('#a8894f', 0.32, 1);
  const steel = M('#b9bcbf', 0.26, 1);
  part(g, rbox(W, h, D, 0.01), leather, 0, h / 2, 0);
  const lid = new THREE.Group();
  lid.position.set(0, h, -D / 2);
  part(lid, rbox(W, h, D, 0.01), leather, 0, h / 2, D / 2);
  g.add(lid);
  // inside: a lining under the lid and over the base, seen once it opens
  const lining = canvasTex(256, 256, (c, Wt, Ht) => {
    c.fillStyle = '#4a1d18';
    c.fillRect(0, 0, Wt, Ht);
    for (let y = 0; y < Ht; y += 3) {
      c.fillStyle = `rgba(0,0,0,${0.12 + Math.random() * 0.1})`;
      c.fillRect(0, y, Wt, 1);
    }
  });
  part(g, new THREE.PlaneGeometry(W - 0.03, D - 0.03), M('#ffffff', 0.95, 0, { map: lining }), 0, h + 0.0004, 0, -Math.PI / 2).castShadow = false;
  part(lid, new THREE.PlaneGeometry(W - 0.03, D - 0.03), M('#ffffff', 0.95, 0, { map: lining }), 0, -0.0004, D / 2, Math.PI / 2).castShadow = false;
  // the metal frame along the closing edge (two strips, base and lid)
  for (const [o, y] of [[g, h - 0.004], [lid, 0.004]] as const) {
    const zc = o === lid ? D / 2 : 0;
    part(o, new THREE.BoxGeometry(W - 0.012, 0.007, 0.004), steel, 0, y, zc + D / 2 + 0.0005);
    part(o, new THREE.BoxGeometry(W - 0.012, 0.007, 0.004), steel, 0, y, zc - D / 2 - 0.0005);
    for (const s of [-1, 1]) part(o, new THREE.BoxGeometry(0.004, 0.007, D - 0.012), steel, s * (W / 2 + 0.0005), y, zc);
  }
  // brass corner caps, eight
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      part(g, rbox(0.028, 0.03, 0.028, 0.006), brass, sx * (W / 2 - 0.011), 0.013, sz * (D / 2 - 0.011));
      part(lid, rbox(0.028, 0.03, 0.028, 0.006), brass, sx * (W / 2 - 0.011), h - 0.013, D / 2 + sz * (D / 2 - 0.011));
    }
  // the two combination locks: a plate, a window, four ridged wheels showing 0, the slide above
  const digits = canvasTex(640, 96, (c, Wt, Ht) => {
    c.fillStyle = '#d8d3c4';
    c.fillRect(0, 0, Wt, Ht);
    // (the wheel turns about x: a digit stands upright on it drawn a quarter turn round)
    for (let k = 0; k < 10; k++) {
      c.save();
      c.translate(k * 64 + 32, Ht / 2);
      c.rotate(Math.PI / 2);
      label(c, String(k), 0, 2, 52, '#1b1b1b', 'center', 700);
      c.restore();
    }
    for (let x = 0; x < Wt; x += 64) {
      c.fillStyle = 'rgba(0,0,0,0.35)';
      c.fillRect(x, 0, 2, Ht);
    }
  });
  digits.wrapS = THREE.RepeatWrapping;
  digits.offset.x = 0.05; // '0' to the front
  const wheelM = M('#ffffff', 0.4, 0.2, { map: digits });
  for (const x of [-0.14, 0.14]) {
    const lk = new THREE.Group();
    part(lk, rbox(0.1, 0.038, 0.01, 0.004), brass, 0, 0, 0);
    part(lk, new THREE.BoxGeometry(0.066, 0.016, 0.004), M('#0b0b0b', 0.8), 0, -0.002, 0.004);
    for (let k = 0; k < 4; k++) part(lk, new THREE.CylinderGeometry(0.0085, 0.0085, 0.013, 24), wheelM, -0.0225 + k * 0.015, -0.002, 0.0015, 0, 0, Math.PI / 2);
    part(lk, rbox(0.03, 0.009, 0.008, 0.002), steel, 0, 0.0135, 0.006);
    for (let k = 0; k < 4; k++) part(lk, new THREE.BoxGeometry(0.02, 0.0008, 0.001), M('#5a5d60', 0.4, 1), 0, 0.011 + k * 0.0015, 0.0102);
    lk.position.set(x, h, D / 2 + 0.006);
    g.add(lk);
  }
  // the handle: leather round a steel core, on two brass loops and plates
  const hc = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.062, 0, 0),
    new THREE.Vector3(-0.058, 0.002, 0.022),
    new THREE.Vector3(-0.03, 0.004, 0.036),
    new THREE.Vector3(0.03, 0.004, 0.036),
    new THREE.Vector3(0.058, 0.002, 0.022),
    new THREE.Vector3(0.062, 0, 0),
  ]);
  const handle = new THREE.Group();
  part(handle, new THREE.TubeGeometry(hc, 40, 0.0095, 14), M('#2c1910', 0.5));
  for (const s of [-1, 1]) {
    part(handle, new THREE.TorusGeometry(0.008, 0.0028, 8, 18), brass, s * 0.066, 0, -0.002, 0, Math.PI / 2, 0);
    part(handle, rbox(0.024, 0.026, 0.006, 0.002), brass, s * 0.066, 0, -0.008);
  }
  handle.position.set(0, h - 0.004, D / 2 + 0.012);
  g.add(handle);
  // hinges along the back
  for (const x of [-0.13, 0.13]) part(g, new THREE.CylinderGeometry(0.0045, 0.0045, 0.05, 14), steel, x, h, -D / 2 - 0.003, 0, 0, Math.PI / 2);
  return { group: g, lid };
}

/* ───────────────────────────── the research wall ───────────────────────────── */

const HAND = '"Segoe Print", "Bradley Hand", "Comic Sans MS", cursive';
function paper(c: CanvasRenderingContext2D, W: number, H: number, tone = '#ece4cf', age = 0.25) {
  c.fillStyle = tone;
  c.fillRect(0, 0, W, H);
  const g = c.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.2, W / 2, H / 2, Math.max(W, H) * 0.75);
  g.addColorStop(0, 'rgba(120,90,40,0)');
  g.addColorStop(1, `rgba(120,90,40,${age})`);
  c.fillStyle = g;
  c.fillRect(0, 0, W, H);
  speck(c, W, H, 220, () => `rgba(110,80,40,${Math.random() * 0.12})`, 4);
}
function hand(c: CanvasRenderingContext2D, lines: string[], x: number, y: number, size: number, color = '#1d2a6e', lead = 1.35, align: CanvasTextAlign = 'left') {
  c.fillStyle = color;
  c.font = `${size}px ${HAND}`;
  c.textAlign = align;
  c.textBaseline = 'alphabetic';
  lines.forEach((l, i) => {
    c.save();
    c.translate(x, y + i * size * lead);
    c.rotate((Math.random() - 0.5) * 0.03);
    c.fillText(l, 0, 0);
    c.restore();
  });
}
function circle(c: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, col = '#b3201a', w = 4) {
  c.strokeStyle = col;
  c.lineWidth = w;
  c.beginPath();
  c.ellipse(x, y, rx, ry, -0.05, 0, Math.PI * 2);
  c.stroke();
}
function fakeText(c: CanvasRenderingContext2D, x: number, y: number, w: number, rows: number, lh: number, col = 'rgba(30,28,24,0.55)') {
  for (let r = 0; r < rows; r++) {
    let at = x;
    while (at < x + w - 10) {
      const ww = 8 + Math.random() * 36;
      if (at + ww > x + w) break;
      c.fillStyle = col;
      c.fillRect(at, y + r * lh, ww, lh * 0.42);
      at += ww + 5;
    }
  }
}
function newspaper(head: string[], date: string, sub: string) {
  return (c: CanvasRenderingContext2D, W: number, H: number) => {
    paper(c, W, H, '#ddd4bc', 0.35);
    c.fillStyle = '#1d1b18';
    c.font = 'bold 30px Georgia, serif';
    c.textAlign = 'left';
    c.fillText('THE EVENING DISPATCH', 20, 42);
    c.fillRect(20, 52, W - 40, 3);
    c.font = '15px Georgia, serif';
    c.fillText(`CALCUTTA, ${date}`, 20, 74);
    c.font = 'bold 34px Georgia, serif';
    head.forEach((l, i) => c.fillText(l, 20, 118 + i * 38));
    const y0 = 118 + head.length * 38;
    c.font = 'italic 17px Georgia, serif';
    c.fillText(sub, 20, y0);
    // a photograph block, the columns
    c.fillStyle = '#5b5750';
    c.fillRect(20, y0 + 16, W * 0.45, H * 0.3);
    for (let i = 0; i < 900; i++) {
      c.fillStyle = `rgba(${Math.random() < 0.5 ? '20,20,20' : '160,155,145'},0.5)`;
      c.fillRect(20 + Math.random() * W * 0.45, y0 + 16 + Math.random() * H * 0.3, 2, 2);
    }
    fakeText(c, 30 + W * 0.45, y0 + 22, W * 0.5 - 40, 14, 15);
    fakeText(c, 20, y0 + 28 + H * 0.3, W - 40, 12, 15);
  };
}
function stationPhoto(caption: string, seed: number) {
  return (c: CanvasRenderingContext2D, W: number, H: number) => {
    c.fillStyle = '#efece4';
    c.fillRect(0, 0, W, H);
    const pw = W - 30;
    const ph = H - 80;
    const g = c.createLinearGradient(0, 15, 0, 15 + ph);
    g.addColorStop(0, '#15171a');
    g.addColorStop(1, '#3a3d40');
    c.fillStyle = g;
    c.fillRect(15, 15, pw, ph);
    // a platform's edge running away, a lamp, and someone at its far end
    c.fillStyle = '#8e8c84';
    c.beginPath();
    c.moveTo(15, 15 + ph);
    c.lineTo(15 + pw * (0.45 + seed * 0.05), 15 + ph * 0.55);
    c.lineTo(15 + pw * (0.5 + seed * 0.05), 15 + ph * 0.55);
    c.lineTo(15 + pw * 0.75, 15 + ph);
    c.fill();
    const lx = 15 + pw * (0.3 + seed * 0.12);
    const lg = c.createRadialGradient(lx, 15 + ph * 0.3, 2, lx, 15 + ph * 0.3, 60);
    lg.addColorStop(0, 'rgba(255,240,200,0.95)');
    lg.addColorStop(1, 'rgba(255,240,200,0)');
    c.fillStyle = lg;
    c.fillRect(15, 15, pw, ph);
    c.fillStyle = 'rgba(5,5,5,0.85)';
    const fx = 15 + pw * (0.48 + seed * 0.05);
    c.fillRect(fx, 15 + ph * 0.46, 6, 22);
    c.beginPath();
    c.arc(fx + 3, 15 + ph * 0.45, 4, 0, Math.PI * 2);
    c.fill();
    for (let i = 0; i < 1500; i++) {
      c.fillStyle = `rgba(255,255,255,${Math.random() * 0.06})`;
      c.fillRect(15 + Math.random() * pw, 15 + Math.random() * ph, 2, 2);
    }
    hand(c, [caption], W / 2, H - 28, 22, '#2a2a2a', 1, 'center');
  };
}
function spectrogram(i: number) {
  return (c: CanvasRenderingContext2D, W: number, H: number) => {
    c.fillStyle = '#eeeadf';
    c.fillRect(0, 0, W, H);
    for (let px = 30; px < W - 10; px += 2)
      for (let y = 20; y < H - 40; y += 3) {
        const f = 1 - (y - 20) / (H - 60);
        const v = Math.random() * 0.5 * f + (Math.abs(y - (110 + i * 12) - Math.sin(px * 0.05) * 14) < 8 && px > 140 && px < 300 ? 0.6 : 0);
        c.fillStyle = `rgba(20,20,40,${Math.min(0.85, v)})`;
        c.fillRect(px, y, 2, 3);
      }
    circle(c, 220, 112 + i * 12, 96, 26);
    c.fillStyle = '#b3201a';
    c.font = `italic 26px ${HAND}`;
    c.textAlign = 'left';
    c.fillText(['not us', '3:14 — again', 'whose voice?'][i], 150, H - 12);
  };
}
function waveform(note: string) {
  return (c: CanvasRenderingContext2D, W: number, H: number) => {
    c.fillStyle = '#f1efe6';
    c.fillRect(0, 0, W, H);
    c.strokeStyle = 'rgba(200,80,60,0.25)';
    c.lineWidth = 1;
    for (let x = 0; x < W; x += 12) (c.beginPath(), c.moveTo(x, 0), c.lineTo(x, H), c.stroke());
    for (let y = 0; y < H; y += 12) (c.beginPath(), c.moveTo(0, y), c.lineTo(W, y), c.stroke());
    c.strokeStyle = '#1b1b1b';
    c.lineWidth = 2;
    c.beginPath();
    for (let x = 10; x < W - 10; x++) {
      const t = x / W;
      const burst = Math.exp(-(((t - 0.62) / 0.06) ** 2));
      c.lineTo(x, H * 0.45 + Math.sin(x * 0.9) * (4 + 46 * burst) * Math.sin(x * 0.05) + (Math.random() - 0.5) * 5);
    }
    c.stroke();
    circle(c, W * 0.62, H * 0.45, W * 0.1, H * 0.3);
    hand(c, [note], 18, H - 18, 24, '#b3201a');
  };
}
function timetable(c: CanvasRenderingContext2D, W: number, H: number) {
  paper(c, W, H, '#e6dfc9', 0.3);
  c.fillStyle = '#1d1b18';
  c.textAlign = 'center';
  c.font = 'bold 22px Georgia, serif';
  c.fillText('EASTERN RAILWAY', W / 2, 36);
  c.font = '17px Georgia, serif';
  c.fillText('WORKING TIME TABLE No. 41 · 1975 · NIGHT SERVICES', W / 2, 60);
  c.fillRect(20, 72, W - 40, 2);
  const rows = [
    ['01:40', 'SEALDAH', '4'],
    ['02:05', 'BALLYGUNGE JN', '2'],
    ['02:38', 'HOWRAH', '9'],
    ['02:58', 'ESPLANADE (GOODS)', '—'],
    ['03:14', 'NISHIPUR JN', '0'],
    ['03:40', 'BANDEL JN', '3'],
    ['04:05', 'NAIHATI JN', '1'],
  ];
  c.font = '17px "Courier New", monospace';
  c.textAlign = 'left';
  c.fillText('TIME     STATION                PF', 30, 100);
  rows.forEach(([t, s, p], i) => {
    const y = 132 + i * 30;
    c.fillStyle = '#1d1b18';
    c.fillText(`${t}    ${s.padEnd(22, ' ')} ${p}`, 30, y);
    c.fillStyle = 'rgba(0,0,0,0.25)';
    c.fillRect(24, y + 9, W - 48, 1);
  });
  circle(c, 200, 244, 190, 20);
  hand(c, ['struck from the 1976 edition.', 'WHY?'], 40, H - 62, 24, '#b3201a');
}
function ticket(c: CanvasRenderingContext2D, W: number, H: number) {
  c.fillStyle = '#c9b47a';
  c.fillRect(0, 0, W, H);
  speck(c, W, H, 300, () => `rgba(80,60,20,${Math.random() * 0.2})`, 3);
  c.fillStyle = '#2a2418';
  c.textAlign = 'center';
  c.font = 'bold 20px "Courier New", monospace';
  c.fillText('E. RLY.', W / 2, 32);
  c.font = 'bold 26px "Courier New", monospace';
  c.fillText('NISHIPUR JN', W / 2, 76);
  c.font = '17px "Courier New", monospace';
  c.fillText('THIRD CLASS · SINGLE', W / 2, 108);
  c.fillText('No. 0314', W / 2, 136);
  c.fillText('FARE: —', W / 2, 162);
  c.strokeStyle = '#2a2418';
  c.setLineDash([6, 5]);
  c.strokeRect(8, 8, W - 16, H - 16);
  c.setLineDash([]);
}
function trackSketch(c: CanvasRenderingContext2D, W: number, H: number) {
  paper(c, W, H, '#f0ead8', 0.2);
  c.strokeStyle = '#1d2a6e';
  c.lineWidth = 3;
  // rails from Sealdah and from Howrah, meeting where there should be nothing
  const rails = (x0: number, y0: number) => {
    for (const o of [-6, 6]) {
      c.beginPath();
      c.moveTo(x0, y0 + o);
      c.quadraticCurveTo(W * 0.5, H * 0.55 + o * 0.5, W * 0.62, H * 0.5 + o * 0.6);
      c.stroke();
    }
  };
  rails(20, 60);
  rails(20, H - 60);
  c.beginPath();
  c.moveTo(W * 0.62, H * 0.47);
  c.lineTo(W - 30, H * 0.47);
  c.moveTo(W * 0.62, H * 0.53);
  c.lineTo(W - 30, H * 0.53);
  c.stroke();
  hand(c, ['Sealdah'], 30, 44, 22);
  hand(c, ['Howrah'], 30, H - 24, 22);
  hand(c, ['PF 0'], W * 0.7, H * 0.4, 26, '#b3201a');
  circle(c, W * 0.62, H * 0.5, 44, 34);
  hand(c, ['?'], W - 48, H * 0.44, 40, '#b3201a');
  hand(c, ['under the clock'], W * 0.4, H * 0.83, 22, '#b3201a');
}
function header(c: CanvasRenderingContext2D, W: number, H: number) {
  paper(c, W, H, '#efe8d3', 0.18);
  c.fillStyle = '#9e1b13';
  c.textAlign = 'center';
  c.font = 'bold 72px Georgia, serif';
  c.fillText('NISHIPUR JUNCTION', W / 2, 92, W - 60);
  c.font = '600 58px "Vrinda", "Nirmala UI", "Shonar Bangla", sans-serif';
  c.fillText('নিশিপুর জংশন', W / 2, 166, W - 60);
  c.fillStyle = '#2a2418';
  c.font = `28px ${HAND}`;
  c.fillText('platform 0  ·  3:14  ·  it is not on any map', W / 2, 218, W - 60);
  c.strokeStyle = '#9e1b13';
  c.lineWidth = 3;
  c.beginPath();
  c.moveTo(70, 112);
  c.lineTo(W - 70, 108);
  c.stroke();
}
const sticky = (lines: string[], tone = '#f3e7a6', ink = '#1d2a6e', size = 30) => (c: CanvasRenderingContext2D, W: number, H: number) => {
  paper(c, W, H, tone, 0.12);
  hand(c, lines, 18, 48, size, ink);
};
const card = (lines: string[], ink = '#1d2a6e', size = 26) => (c: CanvasRenderingContext2D, W: number, H: number) => {
  paper(c, W, H, '#f2efe4', 0.14);
  c.strokeStyle = 'rgba(70,100,170,0.35)';
  c.lineWidth = 2;
  for (let y = 70; y < H; y += 34) (c.beginPath(), c.moveTo(10, y), c.lineTo(W - 10, y), c.stroke());
  c.strokeStyle = 'rgba(200,60,60,0.45)';
  c.beginPath();
  c.moveTo(10, 50);
  c.lineTo(W - 10, 50);
  c.stroke();
  hand(c, lines, 18, 40, size, ink, 1.3);
};

type Item = { x: number; y: number; w: number; h: number; r: number; draw: Draw; pin?: boolean; px?: number };
/**
 * the wall: items in wall coordinates (x along it, y up from the floor, out of the wall to +z), pinned,
 * red thread pin to pin; `spectro` is where the three spectrograms are
 */
export function researchWall() {
  const g = new THREE.Group();
  const S = 900; // canvas px per metre
  const items: Item[] = [
    { x: -0.02, y: 2.42, w: 0.92, h: 0.26, r: 0.005, draw: header },
    // the spectrograms, as they were
    { x: -0.6, y: 1.72, w: 0.42, h: 0.3, r: -0.02, draw: spectrogram(0) },
    { x: 0.02, y: 1.8, w: 0.42, h: 0.3, r: 0.015, draw: spectrogram(1) },
    { x: 0.64, y: 1.7, w: 0.42, h: 0.3, r: -0.01, draw: spectrogram(2) },
    // clippings
    { x: -1.25, y: 2.2, w: 0.36, h: 0.46, r: -0.035, draw: newspaper(['FOUR PASSENGERS', 'NEVER ARRIVED'], '9 MARCH 1975', 'Night local “ran on time”, says railway') },
    { x: 1.32, y: 2.22, w: 0.34, h: 0.44, r: 0.03, draw: newspaper(['“PLATFORM ZERO”', 'A RUMOUR: RLY'], '2 NOVEMBER 1988', 'Officials deny night announcements') },
    { x: -1.3, y: 1.6, w: 0.3, h: 0.38, r: 0.025, draw: newspaper(['WHISTLE HEARD', 'NEAR NEW MARKET'], '14 MARCH 1962', 'No train scheduled, say residents') },
    // the railway papers
    { x: 0.82, y: 2.2, w: 0.44, h: 0.4, r: -0.015, draw: timetable },
    { x: -0.62, y: 2.18, w: 0.2, h: 0.12, r: 0.08, draw: ticket },
    { x: 1.4, y: 1.62, w: 0.36, h: 0.3, r: -0.02, draw: trackSketch },
    // photographs she took, at 3 a.m.
    { x: -0.98, y: 1.34, w: 0.16, h: 0.19, r: 0.06, draw: stationPhoto('Howrah PF 9 · 2:58', 0) },
    { x: -0.76, y: 1.33, w: 0.16, h: 0.19, r: -0.04, draw: stationPhoto('Sealdah · 3:14', 1) },
    { x: 1.0, y: 1.36, w: 0.16, h: 0.19, r: 0.05, draw: stationPhoto('??? · 3:14', 2) },
    // her waveforms, her notes
    { x: -0.3, y: 1.33, w: 0.3, h: 0.17, r: 0.02, draw: waveform('the same four seconds') },
    { x: 0.3, y: 1.35, w: 0.3, h: 0.17, r: -0.03, draw: waveform('it answered') },
    { x: -0.98, y: 1.96, w: 0.16, h: 0.16, r: -0.06, draw: sticky(['3:14', 'always']) },
    { x: 0.4, y: 2.18, w: 0.17, h: 0.16, r: 0.07, draw: sticky(['14·03', '→ 3:14 ?'], '#f3e7a6', '#b3201a') },
    { x: 1.17, y: 1.92, w: 0.17, h: 0.16, r: -0.05, draw: sticky(['count the', 'platforms:', '0']) },
    { x: -0.36, y: 2.12, w: 0.24, h: 0.15, r: -0.03, draw: card(['1962 · 1975 · 1988', '→ ?']) },
    { x: 0.66, y: 1.36, w: 0.24, h: 0.15, r: 0.04, draw: card(['the voices answer', 'when you play them', 'back at 3:14'], '#5a1410', 22) },
  ];
  const pinM = M('#b3201a', 0.35, 0.1);
  const pins: THREE.Vector3[] = [];
  items.forEach((it, i) => {
    const tx = canvasTex(Math.round(it.w * S), Math.round(it.h * S), it.draw);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(it.w, it.h), M('#ffffff', 0.85, 0, { map: tx }));
    m.position.set(it.x, it.y, 0.002 + i * 0.0006);
    m.rotation.z = it.r;
    m.receiveShadow = true;
    g.add(m);
    const pin = new THREE.Vector3(it.x - Math.sin(it.r) * (it.h / 2 - 0.02), it.y + Math.cos(it.r) * (it.h / 2 - 0.02), 0.012 + i * 0.0006);
    part(g, new THREE.SphereGeometry(0.0055, 10, 8), pinM, pin.x, pin.y, pin.z);
    pins.push(pin);
  });
  // the red thread: from the station's name to everything that points to it
  const threadM = M('#a3150e', 0.7);
  for (const k of [1, 4, 5, 6, 7, 8, 9, 12, 16, 18]) rod(g, pins[0], pins[k], 0.0011, threadM, 5).castShadow = false;
  for (const [a, b] of [[4, 6], [7, 9], [11, 12], [13, 14], [10, 11]]) rod(g, pins[a], pins[b], 0.0011, threadM, 5).castShadow = false;
  g.userData.spectro = new THREE.Vector3(0.02, 1.76, 0);
  g.userData.center = new THREE.Vector3(0, 1.9, 0);
  return g;
}
