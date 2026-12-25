/**
 * The drive's city, filled in: where the district's footprints leave the road open (no building within reach of
 * the pavement), old Kolkata terraces go up (three to six storeys of faded plaster, green louvred shutters,
 * balconies with iron rails and washing, shuttered shops with painted boards at street level), and a few of their
 * windows are lit at three in the morning. Along the Maidan side of Chowringhee, which really is open ground, the
 * gap is trees instead. Every new building is a wall the car hits; every tree a trunk it hits (main.ts).
 *
 * The district's own buildings get lit windows too: some of their panes glow (warm bulbs, tube lights, a TV),
 * chosen per window, not per building.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

type V2 = THREE.Vector2;
type Road = { from: number; to: number; names: string[]; half: number; park?: boolean };
export type FillCtx = {
  scene: THREE.Scene;
  RS: number[];
  ROADS: Road[];
  sideAt: (s: number, lat: number, out?: V2, w?: number) => V2;
  routeDir: (s: number, out?: V2, w?: number) => V2;
  project: (p: V2) => { s: number; d: number };
  wallPush: (p: V2, r: number) => V2 | null;
  nearOtherRoad: (p: V2, names: string[]) => number;
  addWall: (ring: V2[]) => void;
  /** the district's parks: trees there, never buildings */
  inPark: (p: V2) => boolean;
  weather: (m: THREE.MeshStandardMaterial, k: number) => void;
  /** 0..1: how much of the relief (balconies, ledges) */
  detail: number;
  /** places nothing may go (the fallen tree, her corners), with a radius */
  keep: { p: V2; r: number }[];
  /** the map's edge */
  bounds: { x0: number; x1: number; z0: number; z1: number };
  /** trees to plant (main.ts grows them with the street's own trees, and gives them trunks the car hits) */
  trees: THREE.Matrix4[];
};

// its own random numbers: nothing else in the street moves when this changes
let z = 4242;
const r = (a = 0, b = 1) => a + (b - a) * ((z = (z * 16807) % 2147483647) / 2147483647);
const pick = <T>(a: T[]) => a[Math.floor(r(0, a.length))];

const BAY = 3.2; // a window's width of wall
const FLOOR = 3.3;
const SHOP = 3.6; // the shop floor at the street
const CELLS = 8; // the facade texture: 8 bays × 8 floors, so lit windows do not repeat building to building
const SHOPS = 4; // the shop texture: 4 shopfronts of 2 bays each

const BN = '"Nirmala UI", "Noto Sans Bengali", "Vrinda", sans-serif';

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!] as const;
}
function texOf(c: HTMLCanvasElement) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

/** upper floors: plaster (white here: each building tints it), windows, shutters, balconies; lit ones in `emit` */
function facade() {
  const N = 1024;
  const C = N / CELLS;
  const [c, g] = canvas(N, N);
  const [e, ge] = canvas(N, N);
  ge.fillStyle = '#000';
  ge.fillRect(0, 0, N, N);
  g.fillStyle = '#ddd7cb';
  g.fillRect(0, 0, N, N);
  // the plaster's age: blotches of damp and of fresh patching
  for (let i = 0; i < 3200; i++) {
    g.fillStyle = r() < 0.6 ? `rgba(40,34,28,${r(0.02, 0.08)})` : `rgba(255,250,240,${r(0.02, 0.06)})`;
    g.beginPath();
    g.arc(r(0, N), r(0, N), r(2, 34), 0, 7);
    g.fill();
  }
  for (let j = 0; j < CELLS; j++)
    for (let i = 0; i < CELLS; i++) {
      const x0 = i * C;
      const y0 = j * C;
      // the floor's cornice under its windows
      g.fillStyle = 'rgba(30,26,22,0.35)';
      g.fillRect(x0, y0 + C - 9, C, 4);
      g.fillStyle = 'rgba(255,255,255,0.22)';
      g.fillRect(x0, y0 + C - 12, C, 3);
      const ww = C * r(0.36, 0.46);
      const wh = C * r(0.5, 0.6);
      const wx = x0 + (C - ww) / 2;
      const wy = y0 + C * 0.17;
      const arch = r() < 0.35;
      // the surround, lighter
      g.fillStyle = 'rgba(255,252,244,0.35)';
      g.fillRect(wx - 6, wy - 6, ww + 12, wh + 12);
      if (arch) {
        g.beginPath();
        g.arc(wx + ww / 2, wy, ww / 2 + 6, Math.PI, 0);
        g.fill();
      }
      // the dark room behind the glass
      // three in the morning: one window in eleven still lit, nearly all of them a bulb
      const lit = r() < 0.09;
      const hue = r();
      const glow = hue < 0.75 ? ['#ffb565', '#8a4614'] : hue < 0.95 ? ['#d8f5e6', '#4f8072'] : ['#7f97e6', '#1e2a66'];
      g.fillStyle = lit ? '#3a2e22' : '#121316';
      g.fillRect(wx, wy, ww, wh);
      if (arch) {
        g.beginPath();
        g.arc(wx + ww / 2, wy, ww / 2, Math.PI, 0);
        g.fill();
      }
      if (lit) {
        const gr = ge.createLinearGradient(0, wy, 0, wy + wh);
        gr.addColorStop(0, glow[0]);
        gr.addColorStop(1, glow[1]);
        ge.fillStyle = gr;
        ge.fillRect(wx, wy, ww, wh);
        if (arch) {
          ge.beginPath();
          ge.arc(wx + ww / 2, wy, ww / 2, Math.PI, 0);
          ge.fill();
        }
        // a curtain half drawn, a shape inside
        ge.fillStyle = 'rgba(0,0,0,0.55)';
        ge.fillRect(wx + (r() < 0.5 ? 0 : ww * 0.55), wy, ww * 0.45, wh);
      }
      // the window bars (every Kolkata window has them)
      g.strokeStyle = 'rgba(20,20,20,0.8)';
      g.lineWidth = 1.5;
      for (let k = 1; k < 5; k++) {
        g.beginPath();
        g.moveTo(wx + (ww * k) / 5, wy);
        g.lineTo(wx + (ww * k) / 5, wy + wh);
        g.stroke();
      }
      // louvred shutters: shut, open, or one of each
      const st = r();
      const col = pick(['#3d6a4c', '#36615f', '#4b6b3a', '#5a4231', '#2f5560']);
      const leaf = (x: number, w: number) => {
        g.fillStyle = col;
        g.fillRect(x, wy, w, wh);
        g.fillStyle = 'rgba(0,0,0,0.35)';
        for (let y = wy + 3; y < wy + wh; y += 5) g.fillRect(x + 2, y, w - 4, 1.5);
        g.fillStyle = 'rgba(255,255,255,0.08)';
        g.fillRect(x, wy, 2, wh);
      };
      if (st < 0.3) {
        leaf(wx, ww / 2);
        leaf(wx + ww / 2, ww / 2);
        // a lit room behind shut shutters: light through the slats
        if (lit) {
          ge.fillStyle = glow[0];
          for (let y = wy + 4; y < wy + wh; y += 5) ge.fillRect(wx + 3, y, ww - 6, 1);
        }
      } else if (st < 0.75) {
        leaf(wx - ww / 2 - 4, ww / 2);
        leaf(wx + ww + 4, ww / 2);
      } else if (st < 0.9) leaf(wx + ww / 2, ww / 2);
      // a balcony: slab and iron rail, sometimes washing on it
      if (r() < 0.32) {
        const by = wy + wh - C * 0.18;
        g.fillStyle = 'rgba(25,22,20,0.85)';
        g.fillRect(x0 + C * 0.1, by + C * 0.2, C * 0.8, 5);
        g.strokeStyle = 'rgba(18,18,18,0.9)';
        g.lineWidth = 2;
        g.strokeRect(x0 + C * 0.1, by, C * 0.8, C * 0.2);
        for (let x = x0 + C * 0.1; x < x0 + C * 0.9; x += 6) {
          g.beginPath();
          g.moveTo(x, by);
          g.lineTo(x, by + C * 0.2);
          g.stroke();
        }
        if (r() < 0.5) {
          g.fillStyle = pick(['#8c2f2a', '#c9b37a', '#2f4f7a', '#d8d2c4', '#6b3b6b']);
          g.fillRect(x0 + C * r(0.15, 0.5), by - C * 0.02, C * r(0.12, 0.25), C * 0.18);
        }
      }
      // an AC box beside it, or a meter board
      if (r() < 0.18) {
        g.fillStyle = '#9a9a92';
        g.fillRect(wx + ww + 8, wy + wh * 0.55, C * 0.18, C * 0.14);
        g.fillStyle = 'rgba(0,0,0,0.4)';
        for (let y = 0; y < 4; y++) g.fillRect(wx + ww + 10, wy + wh * 0.55 + 3 + y * 4, C * 0.18 - 4, 1);
      }
      // rain run off the sill
      const sg = g.createLinearGradient(0, wy + wh, 0, wy + wh + C * 0.5);
      sg.addColorStop(0, 'rgba(20,18,15,0.35)');
      sg.addColorStop(1, 'rgba(20,18,15,0)');
      g.fillStyle = sg;
      g.fillRect(wx + r(0, ww * 0.6), wy + wh, r(6, 16), C * 0.5);
    }
  // soot down from the roofline in long streaks
  for (let i = 0; i < 90; i++) {
    const x = r(0, N);
    const sg = g.createLinearGradient(0, 0, 0, N);
    sg.addColorStop(0, `rgba(20,18,16,${r(0.05, 0.16)})`);
    sg.addColorStop(1, 'rgba(20,18,16,0)');
    g.fillStyle = sg;
    g.fillRect(x, r(0, N * 0.6), r(3, 22), r(N * 0.2, N * 0.7));
  }
  return { map: texOf(c), emit: texOf(e) };
}

const BOARDS = [
  ['মা তারা স্টোর্স', 'MAA TARA STORES'],
  ['কালী মিষ্টান্ন ভাণ্ডার', 'SWEETS'],
  ['লক্ষ্মী মেডিক্যাল', 'MEDICAL'],
  ['নিউ বেঙ্গল টেলার্স', 'TAILORS'],
  ['জেরক্স • ফটোকপি', 'XEROX'],
  ['সাহা হার্ডওয়্যার', 'HARDWARE'],
  ['বীণাপাণি বুক স্টল', 'BOOKS'],
  ['দাস ইলেকট্রিক', 'ELECTRICALS'],
];

/** the street floor: shopfronts, shut for the night (rolling shutters, padlocks), a tube light left on in some */
function shops() {
  const W = 1024;
  const H = 256;
  const S = W / SHOPS;
  const [c, g] = canvas(W, H);
  const [e, ge] = canvas(W, H);
  ge.fillStyle = '#000';
  ge.fillRect(0, 0, W, H);
  g.fillStyle = '#5c564d';
  g.fillRect(0, 0, W, H);
  for (let i = 0; i < SHOPS; i++) {
    const x0 = i * S;
    const [bn, en] = pick(BOARDS);
    const lit = r() < 0.45;
    // the painted board
    const bc = pick(['#7a1f1a', '#1f4a7a', '#2f6a3a', '#c9a12a', '#e8e2d0']);
    g.fillStyle = bc;
    g.fillRect(x0 + 10, 12, S - 20, 58);
    const dark = bc === '#e8e2d0' || bc === '#c9a12a';
    g.fillStyle = dark ? '#7a1f1a' : '#f3ecd6';
    g.textAlign = 'center';
    g.font = `600 26px ${BN}`;
    g.fillText(bn, x0 + S / 2, 40, S - 30);
    g.font = '600 15px "IBM Plex Mono", monospace';
    g.fillText(en, x0 + S / 2, 62, S - 30);
    // the shutter, corrugated, rusting at the foot
    g.fillStyle = pick(['#8b8f8e', '#7d8580', '#6f7a84', '#8a7f6f']);
    g.fillRect(x0 + 14, 86, S - 28, H - 96);
    for (let y = 88; y < H - 10; y += 5) {
      g.fillStyle = 'rgba(0,0,0,0.28)';
      g.fillRect(x0 + 14, y, S - 28, 1.5);
      g.fillStyle = 'rgba(255,255,255,0.1)';
      g.fillRect(x0 + 14, y + 2, S - 28, 1);
    }
    const rg = g.createLinearGradient(0, H - 60, 0, H - 10);
    rg.addColorStop(0, 'rgba(110,50,20,0)');
    rg.addColorStop(1, 'rgba(110,50,20,0.55)');
    g.fillStyle = rg;
    g.fillRect(x0 + 14, H - 60, S - 28, 50);
    // a padlock, a poster or two, chalked numbers
    g.fillStyle = '#c9a12a';
    g.fillRect(x0 + S / 2 - 5, H - 22, 10, 9);
    for (let k = 0; k < 2; k++)
      if (r() < 0.6) {
        g.fillStyle = pick(['#d8d0b0', '#e0c050', '#c0402a', '#f0ece0']);
        g.fillRect(x0 + r(20, S - 70), r(100, 170), r(30, 46), r(36, 54));
      }
    // the tube light over the board left on, its light on the board and the shutter
    if (lit) {
      ge.fillStyle = '#e8fff4';
      ge.fillRect(x0 + 30, 74, S - 60, 5);
      const lg = ge.createLinearGradient(0, 74, 0, H);
      lg.addColorStop(0, 'rgba(150,200,180,0.35)');
      lg.addColorStop(1, 'rgba(150,200,180,0)');
      ge.fillStyle = lg;
      ge.fillRect(x0 + 14, 80, S - 28, H - 90);
      ge.fillStyle = 'rgba(140,170,160,0.22)';
      ge.fillRect(x0 + 10, 12, S - 20, 58);
      g.fillStyle = '#f4fff8';
      g.fillRect(x0 + 30, 74, S - 60, 5);
    }
    // pillars between the shops
    g.fillStyle = '#3e3a34';
    g.fillRect(x0, 0, 10, H);
  }
  return { map: texOf(c), emit: texOf(e) };
}

const PLASTER = ['#c9a25e', '#d8c58a', '#c99189', '#8fb5a2', '#9fb3c4', '#aaa59a', '#d9cfb5', '#a0533d', '#b7c2a0', '#c7b8d2'].map(
  (h) => new THREE.Color(h),
);

/** the geometry of all the new buildings, one buffer per material */
class Build {
  pos: number[] = [];
  nor: number[] = [];
  uv: number[] = [];
  col: number[] = [];
  /** a wall quad from (a, y0) to (b, y1); u runs a→b in metres/uScale */
  wall(a: V2, b: V2, y0: number, y1: number, n: V2, c: THREE.Color, u0: number, uScale: number, v0: number, vScale: number) {
    const L = a.distanceTo(b);
    const u1 = u0 + L / uScale;
    const va = v0;
    const vb = v0 + (y1 - y0) / vScale;
    const P = [
      [a.x, y0, a.y, u0, va],
      [b.x, y0, b.y, u1, va],
      [b.x, y1, b.y, u1, vb],
      [a.x, y0, a.y, u0, va],
      [b.x, y1, b.y, u1, vb],
      [a.x, y1, a.y, u0, vb],
    ];
    for (const [x, y, zz, u, v] of P) {
      this.pos.push(x, y, zz);
      this.nor.push(n.x, 0, n.y);
      this.uv.push(u, v);
      this.col.push(c.r, c.g, c.b);
    }
  }
  roof(ring: V2[], y: number, c: THREE.Color) {
    for (let i = 1; i < ring.length - 1; i++)
      for (const p of [ring[0], ring[i + 1], ring[i]]) {
        this.pos.push(p.x, y, p.y);
        this.nor.push(0, 1, 0);
        this.uv.push(p.x * 0.2, p.y * 0.2);
        this.col.push(c.r, c.g, c.b);
      }
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.computeBoundingSphere();
    return g;
  }
}

/** what stands proud of a building's face: ledges at every floor, sunshades, balconies with their rails, a parapet;
 *  black water tanks and stair-heads on the roof */
class Relief {
  boxes: THREE.BufferGeometry[] = [];
  tanks: THREE.Matrix4[] = [];
  box(w: number, h: number, d: number, x: number, y: number, zz: number, f: THREE.Matrix4, c: THREE.Color) {
    const g = new THREE.BoxGeometry(w, h, d).translate(x, y, zz).applyMatrix4(f);
    g.deleteAttribute('uv');
    const n = g.getAttribute('position').count;
    g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [c.r, c.g, c.b]).flat(), 3));
    this.boxes.push(g);
  }
  /** a front from p to q (its outward normal n), floors above the shop floor */
  front(p: V2, q: V2, n: V2, H: number, floors: number, c: THREE.Color, detail: number) {
    const L = p.distanceTo(q);
    const f = new THREE.Matrix4().compose(new THREE.Vector3((p.x + q.x) / 2, 0, (p.y + q.y) / 2), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(n.x, n.y)), new THREE.Vector3(1, 1, 1));
    const pale = c.clone().multiplyScalar(0.85);
    const iron = new THREE.Color('#15171a');
    for (let i = 0; i <= floors; i++) this.box(L, i === floors ? 0.3 : 0.16, i === floors ? 0.42 : 0.26, 0, SHOP + i * FLOOR - 0.06, 0.12, f, pale);
    this.box(L, 0.75, 0.16, 0, H + 0.36, -0.08, f, pale);
    if (detail < 0.5) return;
    for (let i = 0; i < floors; i++) {
      const bays = Math.floor(L / BAY);
      for (let b = 0; b < bays; b++) {
        const x = -L / 2 + (b + 0.5) * (L / bays);
        const y = SHOP + i * FLOOR;
        if (r() < 0.24) {
          this.box(2.3, 0.12, 0.95, x, y + 0.02, 0.5, f, pale);
          this.box(2.3, 0.05, 0.04, x, y + 0.98, 0.95, f, iron);
          this.box(2.3, 0.04, 0.04, x, y + 0.2, 0.95, f, iron);
          for (const s of [-1, 1]) this.box(0.04, 0.05, 0.92, x + s * 1.13, y + 0.98, 0.5, f, iron), this.box(0.12, 0.35, 0.6, x + s * 0.8, y - 0.2, 0.3, f, pale);
          for (let k = 0; k <= 9; k++) this.box(0.025, 0.95, 0.025, x - 1.12 + k * 0.249, y + 0.55, 0.95, f, iron);
          // washing left out in the wet
          if (r() < 0.5) for (let k = 0; k < 3; k++) this.box(r(0.3, 0.6), r(0.5, 0.8), 0.02, x - 0.7 + k * 0.68, y + 0.66, 1.0, f, pick(LAUNDRY));
        } else if (r() < 0.5) this.box(1.7, 0.07, 0.5, x, y + FLOOR * 0.86, 0.24, f, pale);
        // the air-conditioner, dripping
        else if (r() < 0.3) this.box(0.8, 0.52, 0.34, x + 0.7, y + 0.85, 0.2, f, AC);
      }
    }
  }
  roof(mid: V2, H: number) {
    for (let k = 0; k < 1 + Math.floor(r(0, 2.5)); k++) {
      const sc = r(0.8, 1.25);
      this.tanks.push(new THREE.Matrix4().compose(new THREE.Vector3(mid.x + r(-2.5, 2.5), H + 1.3, mid.y + r(-2.5, 2.5)), new THREE.Quaternion(), new THREE.Vector3(sc, sc, sc)));
    }
  }
}
const LAUNDRY = ['#8c2f2a', '#c9b37a', '#2f4f7a', '#cfc9bb', '#6b3b6b', '#3d6a4c'].map((c) => new THREE.Color(c));
const AC = new THREE.Color('#a5a69e');

/** put up the terraces and plant the trees; returns how many of each */
export function fillCity(ctx: FillCtx) {
  const { ROADS, sideAt, routeDir, project, wallPush, nearOtherRoad } = ctx;
  const upper = new Build();
  const street = new Build();
  const roofs = new Build();
  const relief = new Relief();
  const V = THREE.Vector2;
  let built = 0;
  let planted = 0;
  // why a spot was refused (logged: how the gaps were filled)
  const why: Record<string, number> = { edge: 0, wall: 0, road: 0, route: 0, keep: 0, park: 0 };
  const no = (k: string) => (why[k]++, false);
  const free = (p: V2, road: Road, clear = 0.6) =>
    (p.x > ctx.bounds.x0 - 40 && p.x < ctx.bounds.x1 + 40 && p.y > ctx.bounds.z0 - 40 && p.y < ctx.bounds.z1 + 40 ? true : no('edge')) &&
    (!wallPush(p, clear) || no('wall')) &&
    (nearOtherRoad(p, road.names) > 2.5 || no('road')) &&
    (project(p).d > road.half + 2.8 || no('route')) &&
    (!ctx.keep.some((k) => k.p.distanceTo(p) < k.r) || no('keep'));
  const plant = (p: V2, sc = r(0.9, 1.45)) => {
    ctx.trees.push(
      new THREE.Matrix4().compose(
        new THREE.Vector3(p.x, 0, p.y),
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), r(0, 6.28)),
        new THREE.Vector3(sc, sc * r(0.9, 1.15), sc),
      ),
    );
    planted++;
  };
  const tooClose = (p: V2, d: number) => ctx.trees.some((m) => Math.hypot(m.elements[12] - p.x, m.elements[14] - p.y) < d);

  ROADS.forEach((road, ri) => {
    const s0r = ctx.RS[road.from];
    const s1r = ctx.RS[road.to];
    for (const side of [-1, 1] as const) {
      // Chowringhee's west side is the Maidan: open ground and old trees, as it really is
      if (road.park || (ri === 1 && side === 1)) {
        // (the road through it: glades between the trees, so the bends open and close)
        for (let s = s0r + 4; s < s1r - 4; s += road.park ? r(7, 12) : r(5, 8))
          for (let lat = road.half + r(3.2, 4.5); lat < road.half + (road.park ? 26 : 34); lat += road.park ? r(6, 11) : r(5, 8.5)) {
            if (road.park && Math.sin(s * 0.045 + side * 1.3) > 0.55 && lat < 18) continue;
            const p = sideAt(s + r(-1.5, 1.5), side * lat);
            if (free(p, road, 1.4) && nearOtherRoad(p, road.names) > 4 && !tooClose(p, 4.2)) plant(p, r(1.0, 1.6));
          }
        continue;
      }
      let s = s0r + 5;
      while (s < s1r - 6) {
        const w = r(7, 13);
        const a = s;
        const b = s + w;
        if (b > s1r - 4) break;
        // only along a straight run of the road (corners would twist the footprint)
        if (routeDir(a, new V(), 1).dot(routeDir(b, new V(), 1)) < 0.995) {
          s += 3;
          continue;
        }
        const lat0 = road.half + r(3.8, 4.6);
        let ok = false;
        for (const depth of [r(10, 15), 8, 6]) {
          const ring = [sideAt(a, side * lat0, new V(), 1), sideAt(b, side * lat0, new V(), 1), sideAt(b, side * (lat0 + depth), new V(), 1), sideAt(a, side * (lat0 + depth), new V(), 1)];
          // every corner, every edge's middle and the inside must be clear of the district, the other roads, the route
          const samples: V2[] = [];
          for (let i = 0; i <= 4; i++) for (let j = 0; j <= 3; j++) samples.push(sideAt(a + (w * i) / 4, side * (lat0 + (depth * j) / 3), new V(), 1));
          if (!samples.every((p) => free(p, road) && (!ctx.inPark(p) || no('park')))) continue;
          // outward normals, whichever way the ring winds
          const mid = ring.reduce((m, p) => m.add(p), new V()).multiplyScalar(0.25);
          const floors = 2 + Math.floor(r(0, 3)); // three to five storeys, as the old city builds
          const H = SHOP + floors * FLOOR;
          const tint = pick(PLASTER).clone().multiplyScalar(r(0.75, 1.0));
          const offU = Math.floor(r(0, CELLS));
          const offV = Math.floor(r(0, CELLS - floors));
          const shopU = Math.floor(r(0, SHOPS));
          for (let i = 0; i < 4; i++) {
            const p = ring[i];
            const q = ring[(i + 1) % 4];
            const e = q.clone().sub(p);
            const n = new V(e.y, -e.x).normalize();
            if (n.dot(p.clone().add(q).multiplyScalar(0.5).sub(mid)) < 0) n.negate();
            // the front (along the road): shops below; sides and back: windows from the ground up
            if (i === 0) street.wall(p, q, 0, SHOP, n, tint, shopU / SHOPS, 2 * BAY * SHOPS, 0, SHOP);
            else upper.wall(p, q, 0, SHOP, n, tint, offU / CELLS, BAY * CELLS, (offV - SHOP / FLOOR) / CELLS, FLOOR * CELLS);
            upper.wall(p, q, SHOP, H, n, tint, offU / CELLS, BAY * CELLS, offV / CELLS, FLOOR * CELLS);
          }
          roofs.roof(ring, H, new THREE.Color('#2b2826'));
          {
            const n = ring[0].clone().add(ring[1]).multiplyScalar(0.5).sub(mid);
            const e = ring[1].clone().sub(ring[0]);
            const out = new V(e.y, -e.x).normalize();
            if (out.dot(n) < 0) out.negate();
            relief.front(ring[0], ring[1], out, H, floors, tint, ctx.detail);
          }
          relief.roof(mid, H);
          ctx.addWall(ring);
          built++;
          ok = true;
          break;
        }
        if (ok) s = b + (r() < 0.75 ? 0 : r(1.2, 3)); // terraces share their walls; an alley now and then
        else {
          // no room for a building here: a tree, if there is room for that
          const p = sideAt(a + w / 2, side * (road.half + r(4, 7)));
          if (r() < (ctx.inPark(p) ? 0.95 : 0.6) && free(p, road, 1.2) && !tooClose(p, 5)) plant(p);
          // a park behind it: a second row
          const p2 = sideAt(a + w / 2 + r(-2, 2), side * (road.half + r(10, 16)));
          if (ctx.inPark(p2) && free(p2, road, 1.2) && !tooClose(p2, 5)) plant(p2);
          s += 3;
        }
      }
    }
  });

  // behind the front row: the taller, newer blocks of the back lanes, seen over the roofs when the sky lights up
  ROADS.forEach((road, ri) => {
    for (const side of [-1, 1] as const) {
      if (road.park || (ri === 1 && side === 1)) continue;
      for (let s = ctx.RS[road.from] + 8; s < ctx.RS[road.to] - 14; ) {
        const w = r(11, 17);
        const lat0 = road.half + r(19, 25);
        const depth = r(9, 13);
        const ring = [[0, 0], [w, 0], [w, depth], [0, depth]].map(([a, b]) => sideAt(s + a, side * (lat0 + b), new V(), 1));
        const samples = [0, 0.33, 0.66, 1].flatMap((a) => [0, 0.5, 1].map((b) => sideAt(s + w * a, side * (lat0 + depth * b), new V(), 1)));
        if (routeDir(s, new V(), 1).dot(routeDir(s + w, new V(), 1)) > 0.995 && samples.every((p) => free(p, road, 0.4) && !ctx.inPark(p))) {
          const mid = ring.reduce((m, p) => m.add(p), new V()).multiplyScalar(0.25);
          const floors = 5 + Math.floor(r(0, 4));
          const H = SHOP + floors * FLOOR;
          const tint = pick(PLASTER).clone().multiplyScalar(r(0.55, 0.8));
          const [ou, ov] = [Math.floor(r(0, CELLS)), Math.floor(r(0, CELLS))];
          ring.forEach((p, i) => {
            const q = ring[(i + 1) % 4];
            const e = q.clone().sub(p);
            const n = new V(e.y, -e.x).normalize();
            if (n.dot(p.clone().add(q).multiplyScalar(0.5).sub(mid)) < 0) n.negate();
            upper.wall(p, q, 0, H, n, tint, ou / CELLS, BAY * CELLS, ov / CELLS, FLOOR * CELLS);
          });
          roofs.roof(ring, H, new THREE.Color('#262423'));
          relief.roof(mid, H);
          ctx.addWall(ring);
          built++;
          s += w + r(1, 7);
        } else s += 5;
      }
    }
  });
  if (relief.boxes.length) {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
    ctx.weather(m, 0.8);
    const mesh = new THREE.Mesh(mergeGeometries(relief.boxes)!, m);
    mesh.castShadow = mesh.receiveShadow = true;
    ctx.scene.add(mesh);
    // the black plastic tank on every roof in the city
    const tank = mergeGeometries([new THREE.CylinderGeometry(0.62, 0.65, 1.3, 14), new THREE.CylinderGeometry(0.2, 0.62, 0.28, 14).translate(0, 0.79, 0), ...[-0.35, 0, 0.35].map((y) => new THREE.CylinderGeometry(0.67, 0.67, 0.06, 14, 1, true).translate(0, y, 0)), new THREE.BoxGeometry(1.5, 0.1, 1.5).translate(0, -0.7, 0), ...[-1, 1].flatMap((a) => [-1, 1].map((b) => new THREE.BoxGeometry(0.1, 0.6, 0.1).translate(a * 0.6, -1.0, b * 0.6)))])!;
    const im = new THREE.InstancedMesh(tank, new THREE.MeshStandardMaterial({ color: '#0b0c0d', roughness: 0.5 }), relief.tanks.length);
    relief.tanks.forEach((t, i) => im.setMatrixAt(i, t));
    im.computeBoundingSphere();
    ctx.scene.add(im);
  }

  const f = facade();
  const sh = shops();
  const mats: [Build, THREE.MeshStandardMaterial][] = [
    [upper, new THREE.MeshStandardMaterial({ map: f.map, emissiveMap: f.emit, emissive: '#ffffff', emissiveIntensity: 1.6, vertexColors: true, roughness: 0.92 })],
    [street, new THREE.MeshStandardMaterial({ map: sh.map, emissiveMap: sh.emit, emissive: '#ffffff', emissiveIntensity: 1.4, vertexColors: true, roughness: 0.85 })],
    [roofs, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 })],
  ];
  for (const [b, m] of mats) {
    if (!b.pos.length) continue;
    m.envMapIntensity = 0.4;
    ctx.weather(m, 0.7);
    const mesh = new THREE.Mesh(b.geometry(), m);
    mesh.matrixAutoUpdate = false;
    mesh.castShadow = mesh.receiveShadow = true;
    ctx.scene.add(mesh);
  }
  console.info('[drive] filled in', built, 'buildings,', planted, 'trees; refused', why);
  Object.assign(window, { __fill: { built, planted, why } });
  return { built, planted };
}

/**
 * the district's own windows lit at random, window by window: each pane (a triangle pair of the glass) gets a lamp
 * colour or none, kept in a vertex attribute that survives the batching; call after dressCity, before batchCity
 */
export function litWindows(root: THREE.Object3D) {
  const glass = /^(Old glass|Glass blue)$/;
  const mats = new Set<THREE.MeshStandardMaterial>();
  const v = new THREE.Vector3();
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || Array.isArray(m.material)) return;
    const mat = m.material as THREE.MeshStandardMaterial;
    if (!glass.test(mat.name.replace(/\.\d+$/, ''))) return;
    mats.add(mat);
    const g = m.geometry;
    const pos = g.getAttribute('position');
    const lit = new Float32Array(pos.count);
    const idx = g.index;
    const tri = (idx ? idx.count : pos.count) / 3;
    const at = (k: number) => (idx ? idx.getX(k) : k);
    for (let t = 0; t < tri; t++) {
      // the window this triangle is part of: its middle, in cells about a window's size
      v.set(0, 0, 0);
      for (let k = 0; k < 3; k++) v.add(new THREE.Vector3().fromBufferAttribute(pos, at(t * 3 + k)));
      v.multiplyScalar(1 / 3).applyMatrix4(m.matrixWorld);
      if (v.y < 2.6) continue; // shop glass at the street stays dark: shut for the night
      const h = Math.abs(Math.sin(Math.floor(v.x / 2.4) * 127.1 + Math.floor(v.y / 3.0) * 311.7 + Math.floor(v.z / 2.4) * 74.7) * 43758.5453) % 1;
      const kind = h < 0.11 ? 1 : h < 0.15 ? 2 : h < 0.17 ? 3 : 0;
      if (kind) for (let k = 0; k < 3; k++) lit[at(t * 3 + k)] = kind;
    }
    g.setAttribute('aLit', new THREE.BufferAttribute(lit, 1));
  });
  for (const mat of mats) {
    const prev = mat.onBeforeCompile;
    mat.onBeforeCompile = (sh, rr) => {
      prev.call(mat, sh, rr);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aLit;\nvarying float vLit;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLit = aLit;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vLit;').replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        {
          vec3 lamp = vLit > 2.5 ? vec3(0.35, 0.45, 1.0) * 0.8 : vLit > 1.5 ? vec3(0.8, 1.0, 0.92) * 1.3 : vec3(1.0, 0.62, 0.3) * 1.6;
          totalEmissiveRadiance += lamp * step(0.5, vLit);
        }`,
      );
    };
    mat.customProgramCacheKey = () => 'weather-lit';
  }
  console.info('[drive] lit windows on', mats.size, 'glass materials');
}
