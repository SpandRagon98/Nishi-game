/**
 * What the drive's pavements hold at three in the morning: traffic signals still working through their cycle for
 * nobody (black heads on blue-and-white poles, the countdown in red or green), row after row of shut shops (rolling
 * shutters, painted boards, tin awnings, a tube light left on), paan stalls locked up under tarpaulin, and the
 * day's rubbish: polythene bags, cartons, green coconut shells, the corporation's bins with their lids up.
 *
 * Its own random numbers: nothing else in the street moves when this changes.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { sacks } from './vehicles';

type V2 = THREE.Vector2;
const V3 = THREE.Vector3;
type Geo = THREE.BufferGeometry;
let z = 60606;
const r = (a = 0, b = 1) => a + (b - a) * ((z = (z * 16807) % 2147483647) / 2147483647);
const pick = <T>(a: T[]) => a[Math.floor(r(0, a.length))];
const BN = '"Nirmala UI", "Noto Sans Bengali", "Vrinda", sans-serif';

export type PropCtx = {
  scene: THREE.Object3D;
  len: number;
  roads: { s0: number; s1: number; half: number; names: string[] }[];
  sideAt: (s: number, lat: number, out?: V2, w?: number) => V2;
  routeAt: (s: number, out?: V2) => V2;
  routeDir: (s: number, out?: V2, w?: number) => V2;
  wallHit: (from: V2, dir: V2, max: number) => { p: V2; n: V2 } | null;
  wallPush: (p: V2, r: number) => V2 | null;
  nearOtherRoad: (p: V2, names: string[]) => number;
  /** something the car bumps into */
  block: (p: V2, r: number) => void;
  keep: { p: V2; r: number }[];
  weather: (m: THREE.MeshStandardMaterial, k: number) => void;
  blob: THREE.Texture;
  /** 0..1: how much of the rubbish */
  litter: number;
};

const leftOf = (d: V2) => new THREE.Vector2(d.y, -d.x);
const yawOf = (d: V2) => Math.atan2(d.x, d.y);
const flat = (g: Geo, uv = false) => {
  const n = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(n.attributes)) if (!['position', 'normal', ...(uv ? ['uv'] : [])].includes(k)) n.deleteAttribute(k);
  return n;
};
const merge = (gs: Geo[], uv = false) => mergeGeometries(gs.map((g) => flat(g, uv)))!;
const box = (w: number, h: number, d: number, x = 0, y = 0, zz = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, zz);
const canvasTex = (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
};
const add = (scene: THREE.Object3D, g: Geo, m: THREE.Material, shadow = true) => {
  const mesh = new THREE.Mesh(g, m);
  mesh.castShadow = shadow;
  mesh.receiveShadow = true;
  scene.add(mesh);
  return mesh;
};

/* ───────────────────────────── traffic signals ───────────────────────────── */

const RED = new THREE.Color('#ff2414');
const AMBER = new THREE.Color('#ff9a12');
const GREEN = new THREE.Color('#1dff8a');
type Signal = { off: number; at: THREE.Vector3[]; lens: THREE.MeshBasicMaterial[]; halo: THREE.SpriteMaterial; halos: THREE.Sprite[]; count: { g: CanvasRenderingContext2D; t: THREE.CanvasTexture; n: string }; now: THREE.Color };
export type Signals = { tick: (T: number, eye: THREE.Vector3) => void; glows: () => { p: THREE.Vector3; c: THREE.Color }[] };

/** a set at each of these junctions: one on the near left kerb, one across the way; `arm`: hung over a wide road */
export function signals(ctx: PropCtx, at: { s: number; arm: boolean; off: number }[]): Signals {
  const stripes = canvasTex(64, 256, (g) => {
    for (let i = 0; i < 8; i++) (g.fillStyle = i % 2 ? '#c9cdc9' : '#1f58a8'), g.fillRect(0, i * 32, 64, 32);
    for (let i = 0; i < 700; i++) (g.fillStyle = `rgba(35,28,20,${r(0.05, 0.3)})`), g.fillRect(r(0, 64), r(0, 256), r(1, 6), r(1, 14));
  });
  const poleM = new THREE.MeshStandardMaterial({ map: stripes, roughness: 0.45, metalness: 0.15 });
  const black = new THREE.MeshStandardMaterial({ color: '#0b0c0c', roughness: 0.5 });
  const cabinetM = new THREE.MeshStandardMaterial({ color: '#8d9491', roughness: 0.6, metalness: 0.3 });
  ctx.weather(cabinetM, 1);
  // the lens: a grid of LEDs
  const led = canvasTex(64, 64, (g) => {
    g.fillStyle = '#000';
    g.fillRect(0, 0, 64, 64);
    for (let y = 0; y < 9; y++)
      for (let x = 0; x < 9; x++) {
        const [px, py] = [4 + x * 7 + (y % 2) * 3.5, 4 + y * 7];
        if (Math.hypot(px - 32, py - 32) > 29) continue;
        const gr = g.createRadialGradient(px, py, 0, px, py, 4.4);
        gr.addColorStop(0, '#fff');
        gr.addColorStop(1, 'rgba(255,255,255,0.12)');
        g.fillStyle = gr;
        g.beginPath();
        g.arc(px, py, 4.4, 0, 7);
        g.fill();
      }
  });
  const discG = new THREE.CircleGeometry(0.1, 20);
  // one head: a back board, three hooded lenses, the countdown box above
  const headG = merge([
    box(0.3, 0.92, 0.16, 0, 0, 0), box(0.44, 1.06, 0.02, 0, 0, -0.06), box(0.36, 0.3, 0.14, 0, 0.66, 0),
    ...[0.29, 0, -0.29].map((y) => new THREE.CylinderGeometry(0.115, 0.115, 0.17, 16, 1, true, Math.PI * 0.4, Math.PI * 1.2).rotateX(Math.PI / 2).rotateZ(Math.PI).translate(0, y, 0.15)),
  ]);
  black.side = THREE.DoubleSide;
  const list: Signal[] = [];
  for (const j of at) {
    const road = ctx.roads.find((q) => j.s >= q.s0 && j.s <= q.s1) ?? ctx.roads[0];
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    const sg: Signal = {
      off: j.off,
      at: [],
      lens: [0, 1, 2].map(() => new THREE.MeshBasicMaterial({ map: led, toneMapped: false })),
      halo: new THREE.SpriteMaterial({ map: ctx.blob, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }),
      halos: [],
      count: { g: c.getContext('2d')!, t, n: '' },
      now: RED.clone(),
    };
    const countM = new THREE.MeshBasicMaterial({ map: t, toneMapped: false });
    const d = ctx.routeDir(j.s - 8, new THREE.Vector2(), 2);
    const n = leftOf(d);
    const head = (g: THREE.Group, x: number, y: number, zz = 0.12) => {
      const h = new THREE.Group();
      h.position.set(x, y, zz);
      add(h, headG, black);
      sg.lens.forEach((m, i) => {
        const e = new THREE.Mesh(discG, m);
        e.position.set(0, 0.29 - i * 0.29, 0.085);
        h.add(e);
      });
      const cd = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.24), countM);
      cd.position.set(0, 0.66, 0.075);
      h.add(cd);
      const halo = new THREE.Sprite(sg.halo);
      halo.scale.setScalar(1.7);
      halo.position.z = 0.3;
      h.add(halo);
      sg.halos.push(halo);
      g.add(h);
      return h;
    };
    const post = (p: V2, arm: number) => {
      const g = new THREE.Group();
      g.position.set(p.x, 0, p.y);
      g.rotation.y = yawOf(d) + Math.PI; // facing the traffic
      const H = arm ? 5.9 : 3.5;
      const pg = new THREE.CylinderGeometry(0.055, 0.07, H, 12, 1).translate(0, H / 2, 0);
      add(g, pg, poleM);
      const parts: Geo[] = [new THREE.CylinderGeometry(0.16, 0.2, 0.18, 12).translate(0, 0.09, 0)];
      if (arm) {
        // facing us, the road is to the arm's −x or +x: `arm` carries the sign
        const a = new THREE.CylinderGeometry(0.04, 0.05, Math.abs(arm), 10).rotateZ(Math.PI / 2).translate(arm / 2, H - 0.25, 0);
        parts.push(a);
        const s0 = new V3(0, H - 1.1, 0);
        const s1 = new V3(arm * 0.4, H - 0.28, 0);
        parts.push(new THREE.TubeGeometry(new THREE.LineCurve3(s0, s1), 1, 0.022, 6));
      }
      add(g, merge(parts), cabinetM);
      const heads = [head(g, 0, arm ? 3.0 : 2.95)];
      if (arm) heads.push(head(g, arm * 0.92, H - 0.85), head(g, arm * 0.45, H - 0.85));
      ctx.scene.add(g);
      g.updateMatrixWorld(true);
      for (const h of heads) sg.at.push(h.getWorldPosition(new V3()));
      ctx.block(p, 0.18);
    };
    const ok = (p: V2) => !ctx.wallPush(p, 0.35);
    const near = ctx.routeAt(j.s - 8, new THREE.Vector2()).addScaledVector(n, road.half + 0.75);
    if (ok(near)) post(near, j.arm ? 4.6 : 0);
    const far = ctx.routeAt(j.s - 8, new THREE.Vector2()).addScaledVector(n, -(road.half + 0.75));
    if (ok(far)) {
      post(far, 0);
      // the control cabinet beside it
      const q = far.clone().addScaledVector(d, -0.9).addScaledVector(n, -0.25);
      if (ok(q)) add(ctx.scene, merge([box(0.55, 1.15, 0.4, 0, 0.72, 0), box(0.62, 0.05, 0.48, 0, 1.31, 0), box(0.5, 0.16, 0.36, 0, 0.08, 0)]).rotateY(yawOf(d)).translate(q.x, 0, q.y), cabinetM);
    }
    list.push(sg);
  }
  const DIM = 0.035;
  return {
    tick(T, eye) {
      for (const s of list) {
        if (!s.at.length) continue;
        const near = s.at[0].distanceToSquared(eye) < 80 * 80;
        for (const h of s.halos) h.visible = near;
        if (!near) continue;
        // green 11 s, amber 2.5, red 14
        const t = (T + s.off) % 27.5;
        const k = t < 11 ? 2 : t < 13.5 ? 1 : 0;
        const left = Math.ceil(k === 2 ? 11 - t : k === 0 ? 27.5 - t : 0);
        const col = [RED, AMBER, GREEN][k];
        s.lens.forEach((m, i) => m.color.copy([RED, AMBER, GREEN][i]).multiplyScalar(i === k ? 2.2 : DIM));
        s.now.copy(col);
        s.halo.color.copy(col);
        for (const h of s.halos) h.position.y = 0.29 - k * 0.29;
        const label = `${k}${left}`;
        if (label !== s.count.n) {
          s.count.n = label;
          const g = s.count.g;
          g.fillStyle = '#050505';
          g.fillRect(0, 0, 64, 64);
          if (left) {
            g.fillStyle = k === 2 ? '#2dff96' : '#ff3a26';
            g.font = '700 46px "IBM Plex Mono", monospace';
            g.textAlign = 'center';
            g.textBaseline = 'middle';
            g.fillText(String(left).padStart(2, '0'), 32, 35);
          }
          s.count.t.needsUpdate = true;
        }
      }
    },
    glows: () => list.flatMap((s) => s.at.map((p) => ({ p, c: s.now }))),
  };
}

/* ───────────────────────────── shut shops ───────────────────────────── */

const BOARDS: [string, string, string, string][] = [
  ['মা তারা স্টোর্স', 'MAA TARA STORES', '#7a1f1a', '#f6e7b6'],
  ['নিউ দিলরুবা টেলার্স', 'NEW DILRUBA TAILORS', '#e6dfc8', '#8a1c18'],
  ['লক্ষ্মী মেডিক্যাল হল', 'LAXMI MEDICAL HALL', '#f0efe8', '#1a6a3c'],
  ['সাহা হার্ডওয়্যার', 'SAHA HARDWARE & PAINTS', '#1f4a7a', '#f4f0df'],
  ['কালী মিষ্টান্ন ভাণ্ডার', 'KALI SWEETS', '#c9961f', '#6d1410'],
  ['বীণাপাণি বুক স্টল', 'BINAPANI BOOK STALL', '#27563a', '#f1e7c4'],
  ['রয়্যাল ঘড়ি ঘর', 'ROYAL WATCH CO.', '#20262c', '#d9b45a'],
  ['দাস ইলেকট্রিক', 'DAS ELECTRICALS', '#b7401f', '#fbf3da'],
  ['কোহিনূর শু হাউস', 'KOHINOOR SHOE HOUSE', '#4a1d4f', '#f3e4c8'],
  ['আদি কাবাব কর্নার', 'ADI KABAB CORNER', '#8f1d14', '#ffd35c'],
  ['জনতা জেরক্স', 'JANATA XEROX • LAMINATION', '#f2d13c', '#16284a'],
  ['সোনালী জুয়েলার্স', 'SONALI JEWELLERS', '#5d0f1c', '#e9c25e'],
];
const ROWS = 6; // the boards' picture: 2 × 6
function boardTex() {
  const W = 1024;
  const H = 170;
  return canvasTex(W * 2, H * ROWS, (g) => {
    BOARDS.forEach(([bn, en, bg, fg], i) => {
      g.save();
      g.translate((i % 2) * W, Math.floor(i / 2) * H);
      g.beginPath();
      g.rect(0, 0, W, H);
      g.clip();
      g.fillStyle = bg;
      g.fillRect(0, 0, W, H);
      g.strokeStyle = fg;
      g.lineWidth = 5;
      g.strokeRect(9, 9, W - 18, H - 18);
      g.fillStyle = fg;
      g.textAlign = 'center';
      g.font = `700 84px ${BN}`;
      g.fillText(bn, W / 2, 92, W - 80);
      g.font = '700 38px "IBM Plex Sans", Arial, sans-serif';
      g.fillText(en, W / 2, 144, W - 100);
      for (let k = 0; k < 260; k++) (g.fillStyle = `rgba(${r() < 0.7 ? '25,20,14' : '210,200,180'},${r(0.03, 0.16)})`), g.fillRect(r(0, W), r(0, H), r(2, 26), r(1, 18));
      // rain has run down from the top edge
      for (let k = 0; k < 14; k++) {
        const x = r(0, W);
        const gr = g.createLinearGradient(0, 0, 0, H);
        gr.addColorStop(0, 'rgba(20,16,10,0.4)');
        gr.addColorStop(1, 'rgba(20,16,10,0)');
        g.fillStyle = gr;
        g.fillRect(x, 0, r(3, 14), H);
      }
      g.restore();
    });
  });
}
/** rolling shutters, eight of them (4 × 2): rust, posters, somebody's spray paint, the lock */
function shutterTex() {
  const S = 512;
  return canvasTex(S * 4, S * 2, (g) => {
    for (let i = 0; i < 8; i++) {
      g.save();
      g.translate((i % 4) * S, Math.floor(i / 4) * S);
      g.beginPath();
      g.rect(0, 0, S, S);
      g.clip();
      g.fillStyle = ['#7d8685', '#4f6f68', '#6d7680', '#8a7b62', '#3f5c7a', '#7a8278', '#6a3a2c', '#98988e'][i];
      g.fillRect(0, 0, S, S);
      for (let y = 0; y < S; y += 14) {
        const gr = g.createLinearGradient(0, y, 0, y + 14);
        gr.addColorStop(0, 'rgba(0,0,0,0.55)');
        gr.addColorStop(0.25, 'rgba(0,0,0,0.05)');
        gr.addColorStop(0.55, 'rgba(255,255,255,0.22)');
        gr.addColorStop(1, 'rgba(0,0,0,0.12)');
        g.fillStyle = gr;
        g.fillRect(0, y, S, 14);
      }
      for (let k = 0; k < 420; k++) {
        const y = S - r() * r() * S;
        g.fillStyle = `rgba(${Math.floor(r(85, 130))},${Math.floor(r(42, 62))},20,${r(0.08, 0.5)})`;
        g.fillRect(r(0, S), y, r(2, 22), r(2, 9));
      }
      const gr = g.createLinearGradient(0, S * 0.6, 0, S);
      gr.addColorStop(0, 'rgba(24,18,12,0)');
      gr.addColorStop(1, 'rgba(24,18,12,0.7)');
      g.fillStyle = gr;
      g.fillRect(0, 0, S, S);
      if (i === 1 || i === 4 || i === 7) {
        // painted on the shutter: the shop's own notice, half gone
        g.fillStyle = 'rgba(235,228,200,0.6)';
        g.textAlign = 'center';
        g.font = `600 44px ${BN}`;
        g.fillText(['দোকান বন্ধ', 'এখানে গাড়ি রাখবেন না', 'ভাড়া দেওয়া হবে'][i % 3], S / 2, 210, S - 60);
      }
      for (let k = 0; k < (i % 3) + 1; k++) {
        // bills pasted over it and torn
        const [x, y, w, h] = [r(20, S - 130), r(120, 330), r(70, 110), r(90, 130)];
        g.save();
        g.translate(x, y);
        g.rotate(r(-0.08, 0.08));
        g.fillStyle = pick(['#d8cfae', '#d6b23a', '#b5402a', '#cfd6d4']);
        g.fillRect(0, 0, w, h);
        g.fillStyle = 'rgba(30,20,20,0.75)';
        for (let l = 0; l < 6; l++) g.fillRect(8, 12 + l * 15, w * r(0.4, 0.85), l ? 4 : 11);
        g.restore();
      }
      if (i === 2 || i === 6) {
        g.strokeStyle = i === 2 ? 'rgba(20,20,24,0.75)' : 'rgba(200,205,210,0.6)';
        g.lineWidth = 9;
        g.lineCap = 'round';
        g.beginPath();
        g.moveTo(90, 300);
        g.bezierCurveTo(160, 160, 210, 420, 280, 260);
        g.bezierCurveTo(330, 170, 360, 380, 430, 240);
        g.stroke();
      }
      g.fillStyle = '#1a1512';
      g.fillRect(S / 2 - 34, S - 40, 68, 9);
      g.fillStyle = '#c29a35';
      g.fillRect(S / 2 - 11, S - 38, 22, 24);
      g.restore();
    }
  });
}

export type Shop = { p: V2; n: V2 };
/** shops along every wall that faces the road, shut; returns where they went, so nothing is pasted over them */
export function shutShops(ctx: PropCtx, tubes: (p: THREE.Vector3) => void): Shop[] {
  const W = 3.3;
  const out: Shop[] = [];
  const parts = { shut: [] as Geo[], board: [] as Geo[], frame: [] as Geo[], tin: [] as Geo[], tube: [] as Geo[] };
  const cell = (g: Geo, i: number, cols: number, rows: number) => {
    const uv = g.getAttribute('uv');
    for (let k = 0; k < uv.count; k++) uv.setXY(k, ((i % cols) + 0.004 + uv.getX(k) * 0.992) / cols, 1 - (Math.floor(i / cols) + 1 - 0.004 - uv.getY(k) * 0.992) / rows);
    return g;
  };
  let lastBoard = -1;
  for (const road of ctx.roads)
    for (const side of [-1, 1]) {
      let s = road.s0 + 7;
      while (s < Math.min(road.s1 - 6, ctx.len - 34)) {
        const d = ctx.routeDir(s, new THREE.Vector2(), 2);
        const o = leftOf(d).multiplyScalar(side);
        const probe = (ds: number) => ctx.wallHit(ctx.routeAt(s, new THREE.Vector2()).addScaledVector(d, ds).addScaledVector(o, road.half), o, 8.5);
        const a = probe(0);
        const b = probe(-W / 2 - 0.1);
        const c = probe(W / 2 + 0.1);
        const good =
          a && b && c && -a.n.dot(o) > 0.86 && b.n.dot(a.n) > 0.995 && c.n.dot(a.n) > 0.995 &&
          Math.abs(b.p.clone().sub(a.p).dot(a.n)) < 0.06 && Math.abs(c.p.clone().sub(a.p).dot(a.n)) < 0.06 &&
          !ctx.keep.some((k) => k.p.distanceTo(a.p) < k.r) && ctx.nearOtherRoad(a.p, road.names) > 3.5;
        if (!good || r() < 0.22) {
          s += good ? r(2.5, 5) : 1.6;
          continue;
        }
        const g = (parts0: [Geo, Geo[]][]) => {
          const yaw = yawOf(a.n);
          for (const [geo, list] of parts0) list.push(flat(geo.rotateY(yaw).translate(a.p.x, 0, a.p.y), true));
        };
        const h = r(2.5, 2.75);
        const tilt = r(0.05, 0.2);
        let bi = Math.floor(r(0, BOARDS.length));
        if (bi === lastBoard) bi = (bi + 5) % BOARDS.length;
        lastBoard = bi;
        g([
          [cell(new THREE.PlaneGeometry(W - 0.36, h), Math.floor(r(0, 8)), 4, 2).translate(0, 0.22 + h / 2, 0.09), parts.shut],
          // jambs, the box the shutter rolls into, the step with its broken edge
          [box(0.2, h + 0.35, 0.24, -W / 2 + 0.1, (h + 0.35) / 2, 0.08), parts.frame],
          [box(0.2, h + 0.35, 0.24, W / 2 - 0.1, (h + 0.35) / 2, 0.08), parts.frame],
          [box(W, 0.3, 0.34, 0, h + 0.36, 0.14), parts.frame],
          [box(W, 0.2, 0.62, 0, 0.1, 0.26), parts.frame],
          [cell(new THREE.PlaneGeometry(W - 0.05, 0.62), bi, 2, ROWS).rotateX(tilt).translate(0, h + 0.86, 0.36), parts.board],
          [box(W, 0.66, 0.05).rotateX(tilt).translate(0, h + 0.86, 0.325), parts.frame],
        ]);
        if (r() < 0.45) {
          // a corrugated tin awning on two struts, sagging at one end
          const t = new THREE.PlaneGeometry(W + 0.2, 1.25, 44, 1).rotateX(-Math.PI / 2);
          const p = t.getAttribute('position');
          for (let i = 0; i < p.count; i++) p.setY(i, 0.022 * (i % 2 ? 1 : -1) + 0.03 * Math.sin(p.getX(i) * 1.3));
          t.computeVertexNormals();
          const sag = r(-0.02, 0.02);
          g([[t.rotateX(0.24).rotateZ(sag).translate(0, h + 0.42, 0.85), parts.tin], ...[-1, 1].map((k) => [box(0.025, 0.025, 1.15).rotateX(-0.42).translate(k * (W / 2 - 0.12), h + 0.05, 0.62), parts.frame] as [Geo, Geo[]])]);
        }
        if (r() < 0.3) {
          g([[box(1.2, 0.04, 0.05, 0, h + 0.5, 0.42), parts.tube]]);
          tubes(new V3(a.p.x + a.n.x * 0.6, h + 0.45, a.p.y + a.n.y * 0.6));
        }
        out.push({ p: a.p.clone(), n: a.n.clone() });
        s += W + (r() < 0.6 ? 0.05 : r(1, 5));
      }
    }
  const std = (o: THREE.MeshStandardMaterialParameters, k: number) => {
    const m = new THREE.MeshStandardMaterial(o);
    ctx.weather(m, k);
    return m;
  };
  const put = (list: Geo[], m: THREE.Material, cast = true) => list.length && add(ctx.scene, mergeGeometries(list)!, m, cast);
  put(parts.shut, std({ map: shutterTex(), roughness: 0.48, metalness: 0.35 }, 0.35), false);
  const boards = boardTex();
  put(parts.board, new THREE.MeshStandardMaterial({ map: boards, emissiveMap: boards, emissive: '#ffffff', emissiveIntensity: 0.05, roughness: 0.6 }), false);
  put(parts.frame, std({ color: '#6b655b', roughness: 0.85 }, 1));
  put(parts.tin, std({ color: '#75706a', roughness: 0.5, metalness: 0.5, side: THREE.DoubleSide }, 1));
  put(parts.tube, new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 1.9, 1.75), toneMapped: false }), false);
  return out;
}

/** paan and tea stalls on the pavement, shut: a painted tin box on legs, its flap down, polythene lashed over */
export function kiosks(ctx: PropCtx, avoid: V2[]) {
  const tins = ['#2c6a4e', '#2a5a8c', '#8a3a24', '#b48a2a'].map((c) => {
    const m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.5, metalness: 0.2 });
    ctx.weather(m, 1);
    return m;
  });
  const sheet = ['#1f4a86', '#20211f', '#a86f1c'].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.35, side: THREE.DoubleSide }));
  const dark = new THREE.MeshStandardMaterial({ color: '#181512', roughness: 0.9 });
  let n = 0;
  for (const road of ctx.roads)
    for (const side of [-1, 1])
      for (let s = road.s0 + r(14, 30); s < Math.min(road.s1 - 10, ctx.len - 30); s += r(24, 46)) {
        const p = ctx.sideAt(s, side * (road.half + 1.35));
        if (ctx.wallPush(p, 0.95) || ctx.nearOtherRoad(p, road.names) < 5 || avoid.some((q) => q.distanceTo(p) < 2) || ctx.keep.some((k) => k.p.distanceTo(p) < k.r)) continue;
        const g = new THREE.Group();
        g.position.set(p.x, 0, p.y);
        g.rotation.y = yawOf(leftOf(ctx.routeDir(s)).multiplyScalar(-side)) + r(-0.06, 0.06); // its counter to the road
        const [w, h] = [r(1.35, 1.7), r(1.35, 1.6)];
        add(g, merge([box(w, h, 0.95, 0, 0.38 + h / 2, 0), box(w + 0.06, 0.05, 1.02, 0, 0.4 + h * 0.42, 0), ...[-1, 1].flatMap((x) => [-1, 1].map((y) => box(0.06, 0.4, 0.06, (x * w) / 2.2, 0.2, y * 0.4)))]), pick(tins));
        add(g, merge([box(w - 0.16, h * 0.5, 0.03, 0, 0.42 + h * 0.7, 0.49), box(0.1, 0.09, 0.05, 0, 0.42 + h * 0.47, 0.5)]), dark);
        // the sheet over it, held down with rope and half-bricks
        const t = new THREE.PlaneGeometry(w + 0.7, 1.9, 16, 18).rotateX(-Math.PI / 2);
        const q = t.getAttribute('position');
        for (let i = 0; i < q.count; i++) {
          const [x, y] = [q.getX(i), q.getZ(i)];
          const e = Math.max(Math.abs(x) - w / 2, Math.abs(y) - 0.52, 0);
          q.setXYZ(i, x * (e > 0 ? 0.93 : 1), 0.43 + h - e * 1.25 - 0.03 * Math.sin(x * 8 + y * 3) * (e > 0 ? 1.4 : 0.6), y * (e > 0 ? 0.88 : 1) + 0.02 * Math.sin(x * 15));
        }
        t.computeVertexNormals();
        add(g, t, pick(sheet));
        add(g, merge([box(0.22, 0.09, 0.11, -0.3, 0.48 + h, 0.1), box(0.22, 0.09, 0.11, 0.35, 0.48 + h, -0.2)]), dark);
        ctx.scene.add(g);
        ctx.block(p, 0.8);
        n++;
      }
  return n;
}

/* ───────────────────────────── rubbish ───────────────────────────── */

/** a knotted polythene bag, slumped */
function bagGeo(k: number) {
  const g = new THREE.SphereGeometry(0.5, 14, 10);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const v = new V3().fromBufferAttribute(p, i);
    const a = Math.atan2(v.z, v.x);
    const crease = 1 + 0.1 * Math.sin(a * 7 + k) * (0.4 + v.y) + 0.07 * Math.sin(a * 13 + v.y * 9 + k * 2) + 0.06 * Math.sin(v.y * 17 + a * 3);
    const neck = v.y > 0.3 ? 1 - (v.y - 0.3) * 3.4 : 1;
    p.setXYZ(i, v.x * crease * Math.max(0.12, neck), Math.max(-0.33, v.y * 0.9 + (v.y > 0.42 ? 0.12 : 0)), v.z * crease * Math.max(0.12, neck));
  }
  g.computeVertexNormals();
  return g.translate(0, 0.33, 0);
}
export function rubbish(ctx: PropCtx, avoid: V2[]) {
  const bags: { m: THREE.Matrix4; c: THREE.Color; k: number }[] = [];
  const shells: THREE.Matrix4[] = [];
  const cards: Geo[] = [];
  const gunny: Geo[] = [];
  const bins: Geo[] = [];
  const lids: Geo[] = [];
  const M = (x: number, y: number, zz: number, yaw: number, sx: number, sy = sx, sz = sx, tilt = 0) =>
    new THREE.Matrix4().compose(new V3(x, y, zz), new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt, yaw, tilt * 0.6)), new V3(sx, sy, sz));
  const tint = () => new THREE.Color(pick(['#0c0c0d', '#0c0c0d', '#101214', '#c9ccca', '#9fb7bd', '#27486e', '#6d1f1c', '#3c5a37'])).multiplyScalar(r(0.7, 1.1));
  let heaps = 0;
  for (const road of ctx.roads)
    for (const side of [-1, 1])
      for (let s = road.s0 + r(9, 22); s < Math.min(road.s1 - 8, ctx.len - 24); s += r(15, 34) / Math.max(0.35, ctx.litter)) {
        const gutter = r() < 0.4;
        const at = ctx.sideAt(s, side * (road.half + (gutter ? -0.42 : 1.15)));
        if (ctx.wallPush(at, 0.5) || ctx.nearOtherRoad(at, road.names) < 4 || avoid.some((q) => q.distanceTo(at) < 2.2) || ctx.keep.some((k) => k.p.distanceTo(at) < k.r * 0.6)) continue;
        heaps++;
        const d = ctx.routeDir(s);
        const n = leftOf(d);
        const spot = (a: number, b: number) => at.clone().addScaledVector(d, a).addScaledVector(n, b);
        // now and then the corporation's bin, lid thrown back, more beside it than in it
        const bin = !gutter && r() < 0.35;
        if (bin) {
          const yaw = yawOf(n) + (side > 0 ? Math.PI : 0);
          const B = (g: Geo) => flat(g.rotateY(yaw).translate(at.x, 0, at.y));
          bins.push(B(merge([box(1.25, 0.06, 0.85, 0, 0.22, 0), box(1.25, 0.85, 0.04, 0, 0.64, 0.42).rotateX(0.03), box(1.25, 0.98, 0.04, 0, 0.7, -0.42), box(0.04, 0.9, 0.84, 0.62, 0.66, 0), box(0.04, 0.9, 0.84, -0.62, 0.66, 0), ...[-1, 1].map((x) => box(0.05, 0.05, 0.9, x * 0.65, 0.92, 0)), ...[-1, 0, 1].map((x) => box(0.05, 0.8, 0.03, x * 0.4, 0.64, 0.45))])));
          lids.push(B(merge([box(1.28, 0.04, 0.88).rotateX(-1.95).translate(0, 1.55, -0.62), ...[-1, 1].flatMap((x) => [-1, 1].map((y) => new THREE.CylinderGeometry(0.08, 0.08, 0.05, 10).rotateZ(Math.PI / 2).translate(x * 0.52, 0.08, y * 0.32)))])));
          for (let i = 0; i < 4; i++) {
            const q = spot(r(-0.4, 0.4), r(-0.2, 0.2));
            bags.push({ m: M(q.x, r(0.75, 0.95), q.y, r(0, 6), r(0.45, 0.62), r(0.4, 0.5)), c: tint(), k: i % 2 });
          }
          ctx.block(at, 0.6);
        }
        const N = Math.round(r(3, 9));
        for (let i = 0; i < N; i++) {
          const w = gutter ? 0.28 : 0.55;
          const q = spot(r(-1, 1) * r(0.2, 1.2) + (bin ? (r() < 0.5 ? -1.1 : 1.1) : 0), r(-w, w));
          const sz = r(0.3, 0.62) * (gutter ? 0.75 : 1);
          bags.push({ m: M(q.x, i > 5 ? 0.22 : 0, q.y, r(0, 6), sz, sz * r(0.7, 1.05), sz * r(0.85, 1.15), r(-0.3, 0.3)), c: tint(), k: i % 2 });
        }
        for (let i = 0; i < r(0, 7); i++) {
          const q = spot(r(-1.4, 1.4), r(-0.4, 0.4));
          shells.push(M(q.x, 0.07, q.y, r(0, 6), r(0.14, 0.19), r(0.12, 0.17), r(0.14, 0.18), r(-1, 1)));
        }
        if (r() < 0.7)
          for (let i = 0; i < r(1, 3); i++) {
            // a carton, its flaps open
            const q = spot(r(-1.3, 1.3), r(-0.3, 0.3));
            const [w, h, dd] = [r(0.3, 0.55), r(0.2, 0.4), r(0.25, 0.42)];
            const yaw = r(0, 3);
            const tip = r() < 0.4 ? 1.57 : r(-0.05, 0.05);
            cards.push(flat(merge([box(w, 0.012, dd, 0, 0.01, 0), box(w, h, 0.012, 0, h / 2, dd / 2), box(w, h, 0.012, 0, h / 2, -dd / 2), box(0.012, h, dd, w / 2, h / 2, 0), box(0.012, h, dd, -w / 2, h / 2, 0), box(w, 0.01, dd * 0.5).rotateX(-0.7).translate(0, h + 0.07, dd * 0.68), box(dd * 0.5, 0.01, dd).rotateZ(-0.9).translate(w * 0.5 + 0.06, h - 0.08, 0)]).rotateX(tip).rotateY(yaw).translate(q.x, tip > 1 ? dd / 2 : 0, q.y)));
          }
        if (r() < 0.25) gunny.push(flat(sacks(3, 0.9, 1.0).rotateY(r(0, 6)).translate(spot(r(-1.2, 1.2), 0).x, 0, spot(0, 0).y)));
      }
  // wet polythene shines
  const bagM = new THREE.MeshStandardMaterial({ roughness: 0.22, envMapIntensity: 1.6 });
  for (const k of [0, 1]) {
    const L = bags.filter((b) => b.k === k);
    const im = new THREE.InstancedMesh(bagGeo(k * 2.3), bagM, L.length);
    L.forEach((b, i) => (im.setMatrixAt(i, b.m), im.setColorAt(i, b.c)));
    im.castShadow = true;
    im.computeBoundingSphere();
    ctx.scene.add(im);
  }
  const im = new THREE.InstancedMesh(new THREE.SphereGeometry(0.5, 10, 7), new THREE.MeshStandardMaterial({ color: '#5a6e2c', roughness: 0.6 }), shells.length);
  shells.forEach((m, i) => im.setMatrixAt(i, m));
  im.computeBoundingSphere();
  ctx.scene.add(im);
  const put = (l: Geo[], c: string, rough: number, metal = 0) => {
    if (!l.length) return;
    const m = new THREE.MeshStandardMaterial({ color: c, roughness: rough, metalness: metal, side: THREE.DoubleSide });
    ctx.weather(m, 1);
    add(ctx.scene, mergeGeometries(l)!, m);
  };
  put(cards, '#8a6a44', 0.9);
  put(gunny, '#83724f', 0.95);
  put(bins, '#1f6a45', 0.5, 0.2);
  put(lids, '#174d33', 0.5, 0.2);
  return heaps;
}
