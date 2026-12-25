import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { NO_MIRROR, tarmac, type RoadCtx } from './road';

/**
 * The road through the Maidan (the district's build has only its grass): the tarmac itself laid along the route,
 * worn stone kerbs, the low white posts and iron pipe that hold the car to it, wet grass running off into the dark,
 * and a football ground with nobody on it.
 */
type V2 = THREE.Vector2;
export type ParkCtx = RoadCtx & {
  s0: number;
  s1: number;
  /** another road comes in here: no posts, no kerb */
  open: (p: V2) => boolean;
  addRail: (a: V2, b: V2) => void;
  weather: (m: THREE.MeshStandardMaterial, k: number) => void;
  grass: THREE.Material;
};

let z = 4021;
const r = (a = 0, b = 1) => a + (b - a) * ((z = (z * 16807) % 2147483647) / 2147483647);
const quat = (a: number) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), a);

/** a strip of ground along the route between two offsets (lat: metres to the left), `y` high */
function strip(ctx: ParkCtx, s0: number, s1: number, l0: number, l1: number, y: number, wob = 0) {
  const pos: number[] = [];
  const idx: number[] = [];
  const n = Math.ceil((s1 - s0) / 1.5);
  for (let i = 0; i <= n; i++) {
    const s = s0 + ((s1 - s0) * i) / n;
    const w = wob * (Math.sin(s * 0.7) + Math.sin(s * 1.9 + 2)) * 0.5;
    for (const l of [l0 - w, l1 + w]) {
      const p = ctx.sideAt(s, l, new THREE.Vector2(), 3);
      pos.push(p.x, y, p.y);
    }
    if (i) idx.push(i * 2 - 2, i * 2, i * 2 - 1, i * 2 - 1, i * 2, i * 2 + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array((pos.length / 3) * 2).fill(0), 2));
  g.setIndex(idx);
  return g;
}

export function parkRoad(ctx: ParkCtx) {
  const { s0, s1, scene } = ctx;
  const half = ctx.halfAt((s0 + s1) / 2);
  // the verge: beaten earth and wet grass, over whatever the build has there
  const earth = new THREE.MeshStandardMaterial({ color: '#12170f', roughness: 0.95, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  const verge = new THREE.Mesh(strip(ctx, s0 + 14, s1 - 14, -half - 7, half + 7, 0.004), earth);
  const road = new THREE.MeshStandardMaterial({ color: '#4a4d50', side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  tarmac(road, 'Asphalt');
  const way = new THREE.Mesh(strip(ctx, s0, s1, -half, half, 0.008, 0.1), road);
  for (const m of [verge, way]) {
    m.receiveShadow = true;
    m.layers.set(NO_MIRROR);
    m.renderOrder = -2;
    scene.add(m);
  }

  // kerb stones, a white post every other metre and a half with an iron pipe through them, waist-high to a dog
  const paint = (g: THREE.BufferGeometry, c: string) => {
    const k = new THREE.Color(c);
    const n = g.getAttribute('position').count;
    g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [k.r, k.g, k.b]).flat(), 3));
    return g;
  };
  const bay = mergeGeometries([
    paint(new THREE.BoxGeometry(0.16, 0.14, 1.47).translate(0, 0.05, 1.5), '#8b8c86'),
    paint(new THREE.BoxGeometry(0.16, 0.14, 1.47).translate(0, 0.05, 0), '#191a1b'),
    paint(new THREE.CylinderGeometry(0.07, 0.085, 0.72, 8).translate(0.34, 0.36, 0), '#b9bbb4'),
    paint(new THREE.CylinderGeometry(0.071, 0.071, 0.12, 8, 1, true).translate(0.34, 0.6, 0), '#7a1712'),
    paint(new THREE.CylinderGeometry(0.022, 0.022, 3, 6, 1, true).rotateX(Math.PI / 2).translate(0.34, 0.52, 1.5), '#2a2f31'),
  ])!;
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 });
  ctx.weather(mat, 0.7);
  const at: THREE.Matrix4[] = [];
  for (const side of [-1, 1])
    for (let s = s0 + 12; s < s1 - 12; s += 3) {
      const p = ctx.sideAt(s, side * (half + 0.12), new THREE.Vector2(), 3);
      const q = ctx.sideAt(s + 3, side * (half + 0.12), new THREE.Vector2(), 3);
      if (ctx.open(p) || ctx.open(q)) continue;
      const d = q.clone().sub(p);
      // (the bay's posts stand on its +x: turned about for the right-hand kerb, so they are always outside)
      const a = side > 0 ? p : q;
      const yaw = Math.atan2(d.x, d.y) + (side > 0 ? 0 : Math.PI);
      at.push(new THREE.Matrix4().compose(new THREE.Vector3(a.x, 0, a.y), quat(yaw), new THREE.Vector3(1, 1, d.length() / 3)));
      const out = new THREE.Vector2(d.y, -d.x).normalize().multiplyScalar(side * 0.34);
      ctx.addRail(p.add(out), q.add(out));
    }
  const im = new THREE.InstancedMesh(bay, mat, at.length);
  at.forEach((m, i) => im.setMatrixAt(i, m));
  im.computeBoundingSphere();
  scene.add(im);

  // grass: tufts thick at the kerb, thinning into the dark
  const blade = mergeGeometries([0, 1].map((k) => new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0).rotateY((k * Math.PI) / 2)))!;
  blade.getAttribute('normal').array.forEach((_, i, a) => ((a as Float32Array)[i] = i % 3 === 1 ? 1 : 0));
  const tufts: THREE.Matrix4[] = [];
  for (const side of [-1, 1])
    for (let s = s0 + 14; s < s1 - 14; s += 0.55) {
      const p = ctx.sideAt(s, side * (half + 0.55 + r() * r() * 11), new THREE.Vector2(), 3);
      if (ctx.open(p)) continue;
      const k = r(0.35, 0.95);
      tufts.push(new THREE.Matrix4().compose(new THREE.Vector3(p.x, 0, p.y), quat(r(0, 6.28)), new THREE.Vector3(k * 1.3, k * r(0.5, 0.9), k * 1.3)));
    }
  const gm = new THREE.InstancedMesh(blade, ctx.grass, tufts.length);
  tufts.forEach((m, i) => gm.setMatrixAt(i, m));
  gm.computeBoundingSphere();
  scene.add(gm);

  // the ground: two goals, no nets
  const pipe = (len: number) => new THREE.CylinderGeometry(0.055, 0.055, len, 8);
  const goal = mergeGeometries([pipe(2.4).translate(-3.6, 1.2, 0), pipe(2.4).translate(3.6, 1.2, 0), pipe(7.3).rotateZ(Math.PI / 2).translate(0, 2.4, 0)])!;
  const white = new THREE.MeshStandardMaterial({ color: '#a9aca6', roughness: 0.6 });
  ctx.weather(white, 0.9);
  for (const [f, lat, turn] of [[0.36, 15, 0.5], [0.72, -14, -0.3]]) {
    const s = s0 + (s1 - s0) * f;
    const p = ctx.sideAt(s, lat);
    const d = ctx.routeDir(s);
    const m = new THREE.Mesh(goal, white);
    m.position.set(p.x, 0, p.y);
    m.rotation.y = Math.atan2(d.x, d.y) + turn;
    scene.add(m);
  }
}
