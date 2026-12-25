import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { DRACOLoader, DRACO_GLTF_CONFIG } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { audio } from '../../audio/engine';
import maUrl from '../notalone/cast/ma.glb?url';
import { sound } from '../story/sound';
import { makeSky } from './sky';
import { chapterCard } from '../titlecard';
import { leave, warmUp } from '../handoff';
import { IOS, touchpad } from '../touchpad';
import { loadSettings, storyQuality } from '../../state/settings';
import { fillCity, litWindows } from './fill';
import { makeCabin } from './cabin';
import { nightAir, revs } from './air';
import { her, makeWoman } from './woman';
import { humpAt, makeMirror, NO_MIRROR, NOISE, paintRoad, speedBumps, tarmac, tramTracks, uNoise, WORLD_VARYING, type Hump } from './road';
import carUrl from '../story/road/assets/car.glb?url';
import plan from './assets/map.json';
import lamps from './assets/route.json';
import routeUrl from './assets/route.glb?url';
import maidan from './assets/park.json';
import esplanadeUrl from './assets/esplanade.glb?url';
import { makeField } from './field';
import { governor } from '../govern';
import { makeSkyline } from './skyline';
import { makeLandmarks } from './landmarks';
import * as VEH from './vehicles';
import { kiosks, rubbish, shutShops, signals, type PropCtx, type Shop, type Signals } from './props';

/**
 * THE DRIVE TO HOGG MARKET, playable (preview/kolkata-drive): third person, Kabir's old saloon with Aditi
 * beside him, through the Esplanade district (the Blender build of central Kolkata, cut to the route by
 * scripts/drive/route_export.py) at five past three in the morning, after rain, in the mist.
 *
 * The way (about 1.8 km): west along Sudder Street, right up Chowringhee under the flyover. The mouth of
 * Lindsay Street is shut (a tree down, police barricades), so on up Chowringhee, left and round
 * through the Maidan (no lamps there tonight), out at Esplanade, S. N. Banerjee Road, right down Bertram Street, left into Lindsay Street to the clock tower. A circular map turns
 * with the car; the next turn and its distance sit at the top; painted signs on the walls point the way.
 *
 * The street: broken wet tarmac (potholes that jolt the car, puddles holding the lamps), leaves and litter in
 * the gutters, blue-and-white railings and kerbs the whole way, sodium and white lamps (some dead, one dying),
 * old trees, posters, a few cars at this hour (yellow taxis among them).
 *
 * Kabir keeps seeing a woman in the mist: under a dead lamp, crossing in the headlights, waiting at a corner,
 * under the clock. Aditi never sees her. (Her mother's figure, ma.glb, as a shadow.)
 *
 * World: Blender's district frame, three x = east, z = south (Blender y = −z). Car space: +z forward.
 * `?mute` keeps everything silent (test mode).
 */

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>('view');
const subs = $('subs');
const mini = $<HTMLCanvasElement>('mini');
const navEl = $('nav');
const navArrow = $('navArrow');
const navText = $('navText');
const navDist = $('navDist');
const kmhEl = $('kmh');
const clockEl = $('clock');
const objEl = $('objective');
const objText = $('objText');
const hintEl = $('hint');
const viewEl = $<HTMLButtonElement>('viewBtn');

const V2 = THREE.Vector2;
const V3 = THREE.Vector3;
const clamp = THREE.MathUtils.clamp;
const lerp = THREE.MathUtils.lerp;
const damp = (a: number, b: number, k: number, dt: number) => lerp(a, b, 1 - Math.exp(-k * dt));
let seed = 11;
const rnd = (a = 0, b = 1) => a + (b - a) * ((seed = (seed * 16807) % 2147483647) / 2147483647);

/* ───────────────────────────── the route ───────────────────────────── */

/** Blender (x east, y north) → plan (three x, three z) */
const B = (x: number, y: number) => new V2(x, -y);
/** the way over the Maidan's grass (shared with route_export.py): south towards the city's lights, round, up past Shaheed Minar, out at Esplanade */
const PARK = maidan.way;
/** the field itself: no road, no kerb, no cars in here */
const FIELD = (maidan.field as [number, number][]).map(([x, y]) => B(x, y));
// (OSM centrelines) Sudder Street west → Chowringhee north (the east carriageway) past the shut mouth of Lindsay
// Street → left, round through the Maidan → Esplanade, S. N. Banerjee Road east → Bertram Street south → Lindsay
// Street east → in front of the clock tower
const R = [
  [192, -256.3], [127.0, -246.2], [118.5, -244.1], [73.2, -236.7], [23.0, -228.4], [-15.4, -222.1], [-30.5, -219.8],
  [-174.1, -196.1], [-176.5, -190.0], [-170.5, -123.3], [-168.7, -107.3], [-165.7, -81.1], [-163.9, -66.8],
  [-157.0, -10.1], ...PARK, [52.8, 292.0], [13.0, 187.0], [12.0, 182.0], [-5.0, 81.0], [-13.7, 26.7], [-26.2, -89.6],
  [46.1, -101.2], [86.3, -107.6], [105.0, -110.6],
].map(([x, y]) => B(x, y));
const RS = R.map(() => 0);
for (let i = 1; i < R.length; i++) RS[i] = RS[i - 1] + R[i].distanceTo(R[i - 1]);
const RLEN = RS[RS.length - 1];
/** where the legs meet (indices into R) */
const PARK_IN = 14 + 4;
const PARK_OUT = 14 + PARK.length - 8;
const BERTRAM = 14 + PARK.length;
const LINDSAY = BERTRAM + 5;
/** the road each stretch is on (its OSM names: railings and lamps break where another road comes in) */
type Road = { from: number; to: number; names: string[]; half: number; oneWay: boolean; sign: number; park?: boolean };
const ROADS: Road[] = [
  { from: 0, to: 7, names: ['Sudder Street'], half: 3.9, oneWay: false, sign: 14 },
  { from: 7, to: PARK_IN, names: ['Chowringhee Road', 'Park Street Flyover', 'Jawaharlal Nehru Road', ''], half: 4.8, oneWay: true, sign: 15 },
  { from: PARK_IN, to: PARK_OUT, names: ['Dufferin Road', 'Jawaharlal Nehru Road', 'Chowringhee Road', 'Rani Rashmoni Avenue', ''], half: 4.4, oneWay: false, sign: 16, park: true },
  { from: PARK_OUT, to: BERTRAM, names: ['Surendra Nath Banerjee Road'], half: 4.8, oneWay: false, sign: 16 },
  { from: BERTRAM, to: LINDSAY, names: ['Bertram Street'], half: 3.9, oneWay: false, sign: 17 },
  { from: LINDSAY, to: R.length - 1, names: ['Lindsay Street / Nellie Sengupta Sarani'], half: 3.9, oneWay: false, sign: 18 },
];
const roadAt = (s: number) => ROADS.find((r) => s >= RS[r.from] && s <= RS[r.to]) ?? ROADS[ROADS.length - 1];
type Turn = { s: number; dir: 1 | -1; text: string; closed?: boolean; /** the road itself bends: no junction */ bend?: boolean };
const TURNS: Turn[] = [
  { s: RS[7] + 4, dir: 1, text: 'Turn right onto Chowringhee Road' },
  { s: RS[12], dir: 1, text: 'Turn right onto Lindsay Street', closed: true },
  { s: RS[PARK_IN + 3], dir: -1, text: 'Bear left, off the road, into the Maidan', bend: true },
  { s: RS[PARK_OUT + 1], dir: 1, text: 'Out at Esplanade, onto S. N. Banerjee Road', bend: true },
  { s: RS[BERTRAM], dir: 1, text: 'Turn right onto Bertram Street' },
  { s: RS[LINDSAY], dir: -1, text: 'Turn left onto Lindsay Street' },
];
// the way the map first offers: straight into Lindsay Street (until the tree)
const PLAN_A = [...R.slice(0, 13), B(-69.6, -81.8), ...R.slice(LINDSAY)];
const LANE = 2.0;

function seg(s: number) {
  let i = 0;
  while (i < R.length - 2 && RS[i + 1] < s) i++;
  return i;
}
function routeAt(s: number, out = new V2()) {
  s = clamp(s, 0, RLEN);
  const i = seg(s);
  return out.copy(R[i]).lerp(R[i + 1], (s - RS[i]) / (RS[i + 1] - RS[i]));
}
/** the route's direction at s, smoothed over a few metres either side (so corners turn, not snap) */
const _a = new V2();
const _b = new V2();
function routeDir(s: number, out = new V2(), w = 5) {
  return out.copy(routeAt(s + w, _a)).sub(routeAt(s - w, _b)).normalize();
}
/** the left of a direction (car space: +x is left of +z) */
const leftOf = (d: THREE.Vector2, out = new V2()) => out.set(d.y, -d.x);
/** a point `lat` metres to the left of the route at s (negative: to the right) */
function sideAt(s: number, lat: number, out = new V2(), w = 5) {
  const d = routeDir(s, new V2(), w);
  return routeAt(s, out).addScaledVector(leftOf(d), lat);
}
const laneAt = (s: number, side: number, out = new V2()) => sideAt(s, side * LANE, out);
/** nearest point of the route: its distance along, and how far off */
function project(p: THREE.Vector2) {
  let best = { s: 0, d: Infinity };
  for (let i = 0; i < R.length - 1; i++) {
    const a = R[i];
    const ab = _b.copy(R[i + 1]).sub(a);
    const t = clamp(_a.copy(p).sub(a).dot(ab) / ab.lengthSq(), 0, 1);
    const d = _a.copy(a).addScaledVector(ab, t).distanceTo(p);
    if (d < best.d) best = { s: RS[i] + t * (RS[i + 1] - RS[i]), d };
  }
  return best;
}
const yawOf = (d: THREE.Vector2) => Math.atan2(d.x, d.y);
const fwd = (yaw: number, out = new V2()) => out.set(Math.sin(yaw), Math.cos(yaw));

/* ───────────────────────────── walls (the district's footprints) ───────────────────────────── */

type Poly = { p: THREE.Vector2[]; x0: number; x1: number; z0: number; z1: number };
const inField = (p: THREE.Vector2) => inside(p, FIELD);
const polys: Poly[] = (plan.blds as number[][][]).filter((ring) => !inField(B(ring[0][0], ring[0][1]))).map((ring) => {
  const p = ring.map(([x, y]) => B(x, y));
  return { p, x0: Math.min(...p.map((v) => v.x)), x1: Math.max(...p.map((v) => v.x)), z0: Math.min(...p.map((v) => v.y)), z1: Math.max(...p.map((v) => v.y)) };
});
const GRID = 25;
const grid = new Map<string, Poly[]>();
for (const q of polys)
  for (let gx = Math.floor(q.x0 / GRID); gx <= Math.floor(q.x1 / GRID); gx++)
    for (let gz = Math.floor(q.z0 / GRID); gz <= Math.floor(q.z1 / GRID); gz++) {
      const k = `${gx},${gz}`;
      (grid.get(k) ?? grid.set(k, []).get(k)!).push(q);
    }
function inside(p: THREE.Vector2, poly: THREE.Vector2[]) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) c = !c;
  }
  return c;
}
/** a wall put up after the district's (fill.ts): into the grid the car hits, and onto the plan */
function addWall(ring: THREE.Vector2[]) {
  const q: Poly = { p: ring.map((v) => v.clone()), x0: Math.min(...ring.map((v) => v.x)), x1: Math.max(...ring.map((v) => v.x)), z0: Math.min(...ring.map((v) => v.y)), z1: Math.max(...ring.map((v) => v.y)) };
  polys.push(q);
  for (let gx = Math.floor(q.x0 / GRID); gx <= Math.floor(q.x1 / GRID); gx++)
    for (let gz = Math.floor(q.z0 / GRID); gz <= Math.floor(q.z1 / GRID); gz++) {
      const k = `${gx},${gz}`;
      (grid.get(k) ?? grid.set(k, []).get(k)!).push(q);
    }
  planPoly(ring.map((v) => [v.x, -v.y]));
}
const parkRings = (plan.parks as number[][][]).map((ring) => ring.map(([x, y]) => B(x, y)));
const inPark = (p: THREE.Vector2) => parkRings.some((ring) => inside(p, ring));
const _q = new V2();
const _e = new V2();
/** how far to move a circle at p (radius r) out of the walls: null when it is clear */
function wallPush(p: THREE.Vector2, r: number) {
  const list = grid.get(`${Math.floor(p.x / GRID)},${Math.floor(p.y / GRID)}`);
  if (!list) return null;
  const out = new V2();
  let hit = false;
  for (const q of list) {
    if (p.x < q.x0 - r || p.x > q.x1 + r || p.y < q.z0 - r || p.y > q.z1 + r) continue;
    let dmin = Infinity;
    const near = new V2();
    for (let i = 0, j = q.p.length - 1; i < q.p.length; j = i++) {
      const a = q.p[j];
      _e.copy(q.p[i]).sub(a);
      const t = clamp(_q.copy(p).sub(a).dot(_e) / Math.max(_e.lengthSq(), 1e-6), 0, 1);
      _q.copy(a).addScaledVector(_e, t);
      const d = _q.distanceTo(p);
      if (d < dmin) (dmin = d), near.copy(_q);
    }
    if (inside(p, q.p)) {
      out.add(near.sub(p).normalize().multiplyScalar(dmin + r));
      hit = true;
    } else if (dmin < r) {
      out.add(_q.copy(p).sub(near).normalize().multiplyScalar(r - dmin));
      hit = true;
    }
  }
  return hit ? out : null;
}
/** the first wall along a ray from p (up to `max` m): where, and the wall's face (pointing back at the ray) */
function wallHit(from: THREE.Vector2, dir: THREE.Vector2, max: number) {
  const p = new V2();
  for (let t = 0; t < max; t += 0.2) {
    p.copy(from).addScaledVector(dir, t);
    const list = grid.get(`${Math.floor(p.x / GRID)},${Math.floor(p.y / GRID)}`);
    const q = list?.find((q) => p.x >= q.x0 && p.x <= q.x1 && p.y >= q.z0 && p.y <= q.z1 && inside(p, q.p));
    if (!q) continue;
    let best = Infinity;
    const at = new V2();
    const n = new V2();
    for (let i = 0, j = q.p.length - 1; i < q.p.length; j = i++) {
      const a = q.p[j];
      const e = q.p[i].clone().sub(a);
      const c = a.clone().addScaledVector(e, clamp(p.clone().sub(a).dot(e) / Math.max(e.lengthSq(), 1e-6), 0, 1));
      const d = c.distanceTo(p);
      if (d < best) (best = d), at.copy(c), n.set(e.y, -e.x).normalize();
    }
    if (n.dot(dir) > 0) n.negate();
    return { p: at, n, t };
  }
  return null;
}
/** distance from p to the nearest centreline of a road not in `names` (junctions: no railings there) */
const otherRoads = (plan.roads as { p: number[][]; w: number; n: string }[]).map((r) => ({ ...r, q: r.p.map(([x, y]) => B(x, y)) }));
function nearOtherRoad(p: THREE.Vector2, names: string[]) {
  let best = Infinity;
  for (const r of otherRoads) {
    if (names.includes(r.n)) continue;
    for (let i = 0; i < r.q.length - 1; i++) {
      const a = r.q[i];
      _e.copy(r.q[i + 1]).sub(a);
      const t = clamp(_q.copy(p).sub(a).dot(_e) / Math.max(_e.lengthSq(), 1e-6), 0, 1);
      best = Math.min(best, _q.copy(a).addScaledVector(_e, t).distanceTo(p) - r.w / 2);
    }
  }
  return best;
}
/** things on the road the car cannot pass through (the barricade, the fallen tree, handcarts, tree trunks) */
const blocks: { p: THREE.Vector2; r: number }[] = [];
/** trees fill.ts plants, grown with the street's own */
const extraTrees: THREE.Matrix4[] = [];
/** the railings, as 2 m segments in the walls' grid: the car hits them like a wall */
const rails = new Map<string, [THREE.Vector2, THREE.Vector2][]>();
function addRail(a: THREE.Vector2, b: THREE.Vector2) {
  const seg: [THREE.Vector2, THREE.Vector2] = [a.clone(), b.clone()];
  const keys = new Set<string>();
  for (const p of [a, b]) for (const ox of [-2, 2]) for (const oz of [-2, 2]) keys.add(`${Math.floor((p.x + ox) / GRID)},${Math.floor((p.y + oz) / GRID)}`);
  for (const k of keys) (rails.get(k) ?? rails.set(k, []).get(k)!).push(seg);
}
/** how far to move a circle at p (radius r) off the railings: null when clear */
function railPush(p: THREE.Vector2, r: number) {
  const list = rails.get(`${Math.floor(p.x / GRID)},${Math.floor(p.y / GRID)}`);
  if (!list) return null;
  let out: THREE.Vector2 | null = null;
  for (const [a, b] of list) {
    if (Math.abs(a.x - p.x) > 3.5 || Math.abs(a.y - p.y) > 3.5) continue;
    _e.copy(b).sub(a);
    const t = clamp(_q.copy(p).sub(a).dot(_e) / _e.lengthSq(), 0, 1);
    _q.copy(a).addScaledVector(_e, t);
    const d = _q.distanceTo(p);
    if (d >= r || d < 1e-4) continue;
    (out ??= new V2()).add(p.clone().sub(_q).multiplyScalar((r - d) / d));
  }
  return out;
}

/* ───────────────────────────── the renderer ───────────────────────────── */

/** what each graphics level draws (Settings; Auto picks by the device, then trims the resolution to keep it smooth) */
const quality = storyQuality();
const Q = {
  low: { tex: 512, blades: 5000, aniso: 2, lights: 2, mist: 160, litter: 0.45, bloom: false, smaa: false, taps: 4, mirror: 0, every: 1, shadow: 0 },
  medium: { tex: 1024, blades: 13000, aniso: 4, lights: 3, mist: 280, litter: 0.8, bloom: true, smaa: true, taps: 6, mirror: 0.3, every: 2, shadow: 0 },
  high: { tex: 1024, blades: 26000, aniso: 8, lights: 5, mist: 420, litter: 1, bloom: true, smaa: true, taps: 8, mirror: 0.45, every: 1, shadow: 1024 },
  ultra: { tex: 2048, blades: 42000, aniso: 16, lights: 7, mist: 420, litter: 1, bloom: true, smaa: true, taps: 12, mirror: 0.75, every: 1, shadow: 2048 },
}[quality.grade];

const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
renderer.setPixelRatio(quality.dpr);
renderer.shadowMap.enabled = Q.shadow > 0;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.95;
const scene = new THREE.Scene();
const FOG = new THREE.Color('#18242c');
const FOG_D = 0.029;
scene.background = FOG;
const fogD = new THREE.FogExp2(FOG, FOG_D);
scene.fog = fogD;
const fogAt = (d: number) => Math.exp(-((fogD.density * d) ** 2));
/** where the mist is thin and the eye goes further: 1 out on the Maidan and at the Esplanade crossing */
const CROSSING = B(-112, 350);
let open = 0;
/** how deep the ground mist lies: 1 out on the Maidan */
let low = 0;
const uFogD = { value: FOG_D };
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.14;
const camera = new THREE.PerspectiveCamera(58, 1, 0.1, 80); // past ~70 m the mist is total: cull it
camera.layers.enable(NO_MIRROR);
const mirror = Q.mirror ? makeMirror(Q.mirror, Q.every) : null;
const hemi = new THREE.HemisphereLight('#3d5568', '#0a0c0d', 0.34);
scene.add(hemi);
const moon = new THREE.DirectionalLight('#9bb8de', 0.2);
moon.position.set(-60, 80, -30);
scene.add(moon);
// the ground under and round the corridor, so the mist has something to sit on
const ground = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400), new THREE.MeshStandardMaterial({ color: '#0d1214', roughness: 0.92 }));
ground.receiveShadow = true;
ground.rotation.x = -Math.PI / 2;
ground.position.set(-75, -0.06, -140);
ground.layers.set(NO_MIRROR);
scene.add(ground);

const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType }));
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new V2(512, 512), 0.2, 0.5, 0.95);
if (Q.bloom) composer.addPass(bloom);
const grade = new ShaderPass({
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uHit: { value: 0 },
    uFear: { value: 0 },
    uBlur: { value: 0 },
    uTurn: { value: 0 },
    uFocus: { value: new V2(0.5, 0.5) },
    uCar: { value: new V2(0.5, 0.3) },
    uRes: { value: new V2(1, 1) },
  },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform float uTime, uHit, uFear, uBlur, uTurn; uniform vec2 uRes, uFocus, uCar; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main(){
      vec2 uv = vUv; vec2 c = uv - 0.5;
      // motion blur: the street streams out of the point the car is heading for, smears sideways in the turns;
      // the car itself (and the middle of the frame) stays sharp
      vec2 r = uv - uFocus;
      float keep = smoothstep(0.05, 0.22, length((uv - uCar) * vec2(1.0, 1.5)));
      vec2 dir = (r * uBlur * 0.066 * smoothstep(0.06, 0.55, length(r * vec2(1.0, 1.4))) + vec2(uTurn * 0.012, 0.0)) * keep;
      vec3 col = vec3(0.0);
      for (int i = 0; i < ${Q.taps}; i++) col += texture2D(tDiffuse, uv + dir * ((float(i) + 0.5) / ${Q.taps}.0 - 0.5)).rgb;
      col /= ${Q.taps}.0;
      float ca = 0.001 + 0.004 * uHit;
      col.r = mix(col.r, texture2D(tDiffuse, uv + c * ca).r, 0.5);
      col.b = mix(col.b, texture2D(tDiffuse, uv - c * ca).b, 0.5);
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(l), col, 0.86 - 0.4 * uFear);   // a little colour drained out; more when she is there
      col *= vec3(0.94, 0.98, 1.03);                  // cool, but the sodium lamps keep their orange
      col += vec3(0.003, 0.007, 0.011);               // lifted, cold blacks
      float v = smoothstep(0.98, 0.28, length(c * vec2(1.05, 1.0)));
      col *= mix(0.48 - 0.18 * uFear, 1.0, v);
      col += (h(uv * uRes + fract(uTime * 7.13) * 91.0) - 0.5) * (0.03 + 0.02 * uFear) * (0.35 + l);
      gl_FragColor = vec4(col, 1.0);
    }`,
});
composer.addPass(grade);
composer.addPass(new OutputPass());
if (Q.smaa) composer.addPass(new SMAAPass()); // smooth edges: railings, wires, poles (MSAA on the half-float targets draws black here)
function resize() {
  const w = innerWidth;
  const h = innerHeight;
  renderer.setSize(w, h, false);
  composer.setSize(w, h);
  bloom.resolution.set(w / 2, h / 2);
  mirror?.size(w * renderer.getPixelRatio(), h * renderer.getPixelRatio());
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  grade.uniforms.uRes.value.set(w, h);
}
addEventListener('resize', resize);
resize();

/* ───────────────────────────── textures drawn here ───────────────────────────── */

function tex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, srgb = true) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
/** a soft round dot (lamp halos, mist) */
const blob = tex(64, 64, (g) => {
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,1)');
  r.addColorStop(0.25, 'rgba(255,255,255,0.45)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
});
const BN = '"Nirmala UI", "Noto Sans Bengali", "Vrinda", sans-serif';
const hsl = (h: number, s: number, l: number, a = 1) => `hsla(${h},${s}%,${l}%,${a})`;
/** eat away at what is drawn: flaking paint, torn paper */
function erode(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, n: number, r: number) {
  g.save();
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < n; i++) {
    g.globalAlpha = rnd(0.3, 1);
    g.beginPath();
    g.arc(x + rnd(0, w), y + rnd(0, h), rnd(0.5, r), 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
}
/** a ragged-edged rectangle (a poster stuck up and half torn down) */
function ragged(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  g.beginPath();
  const pts: [number, number][] = [];
  for (let i = 0; i <= 10; i++) pts.push([x + (w * i) / 10, y + rnd(-4, 5)]);
  for (let i = 0; i <= 6; i++) pts.push([x + w + rnd(-5, 3), y + (h * i) / 6]);
  for (let i = 10; i >= 0; i--) pts.push([x + (w * i) / 10, y + h + rnd(-9, 3)]);
  for (let i = 6; i >= 0; i--) pts.push([x + rnd(-3, 5), y + (h * i) / 6]);
  pts.forEach(([a, b], i) => (i ? g.lineTo(a, b) : g.moveTo(a, b)));
  g.closePath();
}
function grime(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, k: number) {
  for (let i = 0; i < 260 * k; i++) {
    g.fillStyle = `rgba(${rnd() < 0.5 ? '30,24,18' : '80,70,55'},${rnd(0.02, 0.12)})`;
    g.fillRect(x + rnd(0, w), y + rnd(0, h), rnd(1, 18), rnd(1, 30));
  }
  const gr = g.createLinearGradient(0, y, 0, y + h);
  gr.addColorStop(0, 'rgba(20,16,10,0)');
  gr.addColorStop(1, `rgba(20,16,10,${0.35 * k})`);
  g.fillStyle = gr;
  g.fillRect(x, y, w, h);
}

/** the wall things: painted signs, posters, notices, stains, street plates (4 × 8 cells of 512 × 256) */
const WALL = {
  hoggR: 0, hoggL: 1, durga: 2, coaching: 3, jatra: 4, rent: 5, stencil: 6, torn: 7, mobile: 8, kmc: 9,
  closed: 10, moss: 11, drip: 12, nishi: 13, tuition: 19,
};
const wallAtlas = tex(2048, 2048, (g) => {
  const cell = (i: number, fn: (w: number, h: number) => void) => {
    g.save();
    g.translate((i % 4) * 512, Math.floor(i / 4) * 256);
    g.beginPath();
    g.rect(0, 0, 512, 256);
    g.clip();
    fn(512, 256);
    g.restore();
  };
  // the painted way to the market, straight on the plaster (one each way)
  for (const [i, right] of [[WALL.hoggR, true], [WALL.hoggL, false]] as const)
    cell(i, (w, h) => {
      g.fillStyle = '#8e2a1c';
      g.textAlign = 'center';
      g.font = `bold 78px ${BN}`;
      g.fillText('হগ মার্কেট', w / 2 - (right ? 40 : -40), 100);
      g.font = 'bold 64px Impact, "Arial Black", sans-serif';
      g.fillText('HOGG MARKET', w / 2 - (right ? 40 : -40), 182);
      g.lineWidth = 16;
      g.strokeStyle = '#8e2a1c';
      const x0 = right ? w - 120 : 120;
      const s = right ? 1 : -1;
      g.beginPath();
      g.moveTo(x0 - 50 * s, 214);
      g.lineTo(x0 + 40 * s, 214);
      g.stroke();
      g.beginPath();
      g.moveTo(x0 + 62 * s, 214);
      g.lineTo(x0 + 22 * s, 188);
      g.lineTo(x0 + 22 * s, 240);
      g.fill();
      erode(g, 0, 0, w, h, 700, 3);
    });
  cell(WALL.durga, (w, h) => {
    ragged(g, 60, 8, 390, 240);
    g.fillStyle = '#c23b22';
    g.fill();
    g.save();
    g.clip();
    // the goddess's eyes, the third between them
    g.strokeStyle = '#1a0d08';
    g.fillStyle = '#f3e3c4';
    g.lineWidth = 6;
    for (const x of [185, 325]) {
      g.beginPath();
      g.ellipse(x, 92, 52, 22, 0, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      g.fillStyle = '#1a0d08';
      g.beginPath();
      g.arc(x, 92, 14, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#f3e3c4';
    }
    g.beginPath();
    g.ellipse(255, 48, 12, 22, 0, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = '#ffe9a8';
    g.textAlign = 'center';
    g.font = `bold 52px ${BN}`;
    g.fillText('দুর্গা পূজা', 255, 178);
    g.font = `30px ${BN}`;
    g.fillStyle = '#ffd25a';
    g.fillText('সর্বজনীন · কলকাতা', 255, 222);
    grime(g, 0, 0, w, h, 1.2);
    g.restore();
    erode(g, 60, 150, 390, 100, 180, 7);
  });
  cell(WALL.coaching, (w, h) => {
    ragged(g, 70, 20, 370, 216);
    g.fillStyle = '#f1d23b';
    g.fill();
    g.save();
    g.clip();
    g.fillStyle = '#b8261b';
    g.fillRect(70, 20, 370, 46);
    g.fillStyle = '#fff6d5';
    g.textAlign = 'center';
    g.font = `bold 32px ${BN}`;
    g.fillText('সাফল্য কোচিং সেন্টার', 255, 54);
    g.fillStyle = '#1a1a1a';
    g.font = `bold 30px ${BN}`;
    g.fillText('মাধ্যমিক · উচ্চমাধ্যমিক', 255, 112);
    g.font = `26px ${BN}`;
    g.fillText('ভর্তি চলছে', 255, 156);
    g.font = `bold 30px ${BN}`;
    g.fillText('৯৮৩০০ ৪৫২১৭', 255, 206);
    grime(g, 0, 0, w, h, 1);
    g.restore();
  });
  cell(WALL.jatra, (w, h) => {
    ragged(g, 90, 6, 330, 244);
    g.fillStyle = '#111';
    g.fill();
    g.save();
    g.clip();
    g.fillStyle = '#d8231d';
    g.textAlign = 'center';
    g.font = `bold 62px ${BN}`;
    g.fillText('রক্তের ডাক', 255, 96);
    g.fillStyle = '#efe6d2';
    g.font = `28px ${BN}`;
    g.fillText('সামাজিক যাত্রাপালা', 255, 146);
    g.fillStyle = '#e8b33a';
    g.font = `24px ${BN}`;
    g.fillText('রবিবার · রাত ৯টা', 255, 196);
    grime(g, 0, 0, w, h, 0.8);
    g.restore();
    erode(g, 90, 0, 330, 90, 120, 9);
  });
  cell(WALL.rent, (w, h) => {
    g.save();
    g.translate(w / 2, h / 2);
    g.rotate(-0.05);
    g.fillStyle = '#e9e4d6';
    g.fillRect(-120, -95, 240, 190);
    g.fillStyle = '#23305e';
    g.textAlign = 'center';
    g.font = `bold 30px ${BN}`;
    g.fillText('বাড়ি ভাড়া', 0, -40);
    g.font = `22px ${BN}`;
    g.fillText('দেওয়া হইবে', 0, -6);
    g.fillText('২ ঘর · জল ২৪ ঘণ্টা', 0, 30);
    g.fillText('৯৪৩৩১ ২০৮৮৬', 0, 66);
    grime(g, -120, -95, 240, 190, 1);
    g.restore();
  });
  cell(WALL.stencil, (w, h) => {
    g.fillStyle = 'rgba(14,14,14,0.85)';
    g.textAlign = 'center';
    g.font = `bold 46px ${BN}`;
    g.fillText('এখানে প্রস্রাব', w / 2, 110);
    g.fillText('করিবেন না', w / 2, 172);
    erode(g, 0, 0, w, h, 500, 2.5);
  });
  cell(WALL.torn, (w, h) => {
    for (let i = 0; i < 5; i++) {
      ragged(g, rnd(10, 160), rnd(5, 70), rnd(170, 300), rnd(120, 180));
      g.fillStyle = [hsl(10, 60, 45), hsl(48, 70, 55), hsl(200, 40, 40), '#ddd6c4', hsl(120, 25, 35)][i];
      g.fill();
    }
    grime(g, 0, 0, w, h, 1.6);
    erode(g, 0, 0, w, h, 260, 14);
  });
  cell(WALL.mobile, (w, h) => {
    ragged(g, 80, 30, 350, 190);
    g.fillStyle = '#1f4f9a';
    g.fill();
    g.save();
    g.clip();
    g.fillStyle = '#fff';
    g.textAlign = 'center';
    g.font = `bold 38px ${BN}`;
    g.fillText('মোবাইল রিপেয়ারিং', 255, 100);
    g.font = `24px ${BN}`;
    g.fillText('সব রকম ফোন · সস্তায়', 255, 146);
    g.fillStyle = '#ffd34a';
    g.font = `bold 28px ${BN}`;
    g.fillText('সদর স্ট্রিট মোড়', 255, 192);
    grime(g, 0, 0, w, h, 1);
    g.restore();
  });
  cell(WALL.kmc, () => {
    g.fillStyle = '#cfe0c8';
    g.fillRect(96, 40, 320, 176);
    g.strokeStyle = '#2f5d34';
    g.lineWidth = 6;
    g.strokeRect(104, 48, 304, 160);
    g.fillStyle = '#20402a';
    g.textAlign = 'center';
    g.font = `bold 28px ${BN}`;
    g.fillText('কলকাতা পৌরসংস্থা', 256, 96);
    g.font = `24px ${BN}`;
    g.fillText('রাস্তায় আবর্জনা', 256, 140);
    g.fillText('ফেলবেন না', 256, 176);
    grime(g, 96, 40, 320, 176, 1.4);
    erode(g, 96, 40, 320, 176, 160, 4);
  });
  cell(WALL.closed, (w, h) => {
    g.fillStyle = '#f0c419';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#111';
    for (let i = -4; i < 20; i++) {
      g.beginPath();
      g.moveTo(i * 40, 0);
      g.lineTo(i * 40 + 20, 0);
      g.lineTo(i * 40 - 30, 40);
      g.lineTo(i * 40 - 50, 40);
      g.fill();
      g.beginPath();
      g.moveTo(i * 40, 216);
      g.lineTo(i * 40 + 20, 216);
      g.lineTo(i * 40 - 30, 256);
      g.lineTo(i * 40 - 50, 256);
      g.fill();
    }
    g.textAlign = 'center';
    g.font = `bold 58px ${BN}`;
    g.fillText('রাস্তা বন্ধ', w / 2, 112);
    g.font = 'bold 44px Impact, "Arial Black", sans-serif';
    g.fillText('ROAD CLOSED', w / 2, 162);
    g.font = 'bold 22px Arial, sans-serif';
    g.fillText('KOLKATA POLICE', w / 2, 200);
    grime(g, 0, 0, w, h, 0.8);
  });
  // damp: moss coming up from the foot of a wall, and rain stains down from the top
  cell(WALL.moss, (w, h) => {
    for (let i = 0; i < 90; i++) {
      const x = rnd(0, w);
      const y = h - rnd(0, 1) ** 2 * h;
      const r = g.createRadialGradient(x, y, 0, x, y, rnd(12, 60));
      r.addColorStop(0, `rgba(${rnd() < 0.5 ? '24,40,18' : '12,16,10'},${rnd(0.25, 0.6)})`);
      r.addColorStop(1, 'rgba(12,16,10,0)');
      g.fillStyle = r;
      g.fillRect(0, 0, w, h);
    }
  });
  cell(WALL.drip, (w, h) => {
    for (let i = 0; i < 70; i++) {
      const x = rnd(0, w);
      const len = rnd(40, h);
      const gr = g.createLinearGradient(0, 0, 0, len);
      gr.addColorStop(0, `rgba(14,16,14,${rnd(0.3, 0.6)})`);
      gr.addColorStop(1, 'rgba(14,16,14,0)');
      g.fillStyle = gr;
      g.fillRect(x, 0, rnd(3, 22), len);
    }
  });
  // scrawled on a wall in chalk: if the Nishi calls, don't answer
  cell(WALL.nishi, (w, h) => {
    g.fillStyle = 'rgba(225,225,215,0.75)';
    g.textAlign = 'center';
    g.font = `italic 40px ${BN}`;
    g.save();
    g.translate(w / 2, h / 2);
    g.rotate(-0.06);
    g.fillText('নিশি ডাকলে', 0, -20);
    g.fillText('সাড়া দিও না', 10, 34);
    g.restore();
    erode(g, 0, 0, w, h, 900, 2);
  });
  cell(WALL.tuition, () => {
    ragged(g, 120, 40, 280, 170);
    g.fillStyle = '#7fbf6a';
    g.fill();
    g.fillStyle = '#10240c';
    g.textAlign = 'center';
    g.font = `bold 30px ${BN}`;
    g.fillText('ইংরেজি পড়ানো হয়', 260, 106);
    g.font = `24px ${BN}`;
    g.fillText('ক্লাস ৫ – ১০', 260, 146);
    g.fillText('৮৯১০২ ৬৬৪০৩', 260, 184);
    grime(g, 120, 40, 280, 170, 1);
  });
  // the blue enamel street plates (Bengali over English)
  const plates: [string, string][] = [['সদর স্ট্রিট', 'SUDDER STREET'], ['জওহরলাল নেহরু রোড', 'CHOWRINGHEE'], ['এস. এন. ব্যানার্জি রোড', 'S. N. BANERJEE ROAD'], ['বার্ট্রাম স্ট্রিট', 'BERTRAM STREET'], ['লিন্ডসে স্ট্রিট', 'LINDSAY STREET']];
  plates.forEach(([bn, en], k) =>
    cell(14 + k, (w) => {
      g.fillStyle = '#1d3f8a';
      g.fillRect(56, 50, 400, 156);
      g.strokeStyle = '#e8ecef';
      g.lineWidth = 6;
      g.strokeRect(66, 60, 380, 136);
      g.fillStyle = '#f2f4f2';
      g.textAlign = 'center';
      g.font = `bold 46px ${BN}`;
      g.fillText(bn, w / 2, 124, 360);
      g.font = 'bold 32px Arial, sans-serif';
      g.fillText(en, w / 2, 172, 360);
      grime(g, 56, 50, 400, 156, 0.9);
      erode(g, 56, 50, 400, 156, 60, 5);
    }),
  );
});
const cellUV = (i: number) => [(i % 4) / 4, 1 - (Math.floor(i / 4) + 1) / 8, 0.25, 0.125] as const;

/** a clump of leaves (alpha cards on the trees and the creepers) */
const leafTex = tex(256, 256, (g) => {
  for (let i = 0; i < 26; i++) {
    g.strokeStyle = hsl(30, 25, 14, 0.9);
    g.lineWidth = rnd(1, 3);
    g.beginPath();
    g.moveTo(128, 128);
    g.lineTo(rnd(10, 246), rnd(10, 246));
    g.stroke();
  }
  for (let i = 0; i < 520; i++) {
    const a = rnd(0, Math.PI * 2);
    const r = Math.sqrt(rnd()) * 118;
    g.save();
    g.translate(128 + Math.cos(a) * r, 128 + Math.sin(a) * r);
    g.rotate(rnd(0, Math.PI * 2));
    g.fillStyle = hsl(rnd(80, 125), rnd(25, 50), rnd(12, 30));
    g.beginPath();
    g.ellipse(0, 0, rnd(5, 11), rnd(2.5, 5), 0, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }
});
/** a creeper hanging down a wall */
const ivyTex = tex(256, 512, (g) => {
  for (let v = 0; v < 14; v++) {
    let x = rnd(10, 246);
    const len = rnd(120, 500);
    for (let y = 0; y < len; y += 3) {
      x += rnd(-1.5, 1.5);
      if (rnd() < 0.5) {
        g.save();
        g.translate(x + rnd(-8, 8), y);
        g.rotate(rnd(0, Math.PI * 2));
        g.fillStyle = hsl(rnd(85, 120), rnd(25, 45), rnd(10, 24));
        g.beginPath();
        g.ellipse(0, 0, rnd(4, 8), rnd(3, 6), 0, 0, Math.PI * 2);
        g.fill();
        g.restore();
      }
    }
  }
});
const grassTex = tex(128, 128, (g) => {
  for (let i = 0; i < 46; i++) {
    const x = rnd(20, 108);
    g.strokeStyle = hsl(rnd(62, 104), rnd(25, 45), rnd(30, 58));
    g.lineWidth = rnd(1.2, 2.6);
    g.beginPath();
    g.moveTo(x, 128);
    g.quadraticCurveTo(x + rnd(-10, 10), 70, x + rnd(-30, 30), rnd(10, 70));
    g.stroke();
  }
});
/** what lies in a Kolkata gutter (4 × 4): dry and wet leaves, chips packets, paper, broken clay tea cups, a bag */
const litterTex = tex(512, 512, (g) => {
  const cell = (i: number, fn: () => void) => {
    g.save();
    g.translate((i % 4) * 128 + 64, Math.floor(i / 4) * 128 + 64);
    fn();
    g.restore();
  };
  const leaf = (h: number, l: number, wet: boolean) => () => {
    g.rotate(rnd(0, 6));
    g.fillStyle = wet ? hsl(h, 30, l * 0.5) : hsl(h, 55, l);
    g.beginPath();
    g.ellipse(0, 0, 50, 22, 0, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = 'rgba(30,20,10,0.6)';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(-50, 0);
    g.lineTo(58, 0);
    g.stroke();
    erode(g, -50, -22, 100, 44, 30, 6);
  };
  cell(0, leaf(32, 34, false));
  cell(1, leaf(42, 42, false));
  cell(2, leaf(22, 28, false));
  cell(3, leaf(55, 30, false));
  cell(4, leaf(30, 30, true));
  cell(5, leaf(80, 26, true));
  for (const [i, c1, c2] of [[6, '#c2261d', '#f2c33b'], [7, '#1f5fb8', '#e9e9e9'], [8, '#2d8f3a', '#f5d64a']] as const)
    cell(i, () => {
      g.rotate(rnd(0, 6));
      ragged(g, -48, -30, 96, 60);
      g.fillStyle = c1;
      g.fill();
      g.fillStyle = c2;
      g.fillRect(-20, -26, 22, 52);
      g.fillStyle = 'rgba(255,255,255,0.35)';
      g.fillRect(-48, -8, 96, 5);
      grime(g, -48, -30, 96, 60, 1);
    });
  for (const i of [9, 10])
    cell(i, () => {
      g.rotate(rnd(0, 6));
      ragged(g, -45, -35, 90, 70);
      g.fillStyle = '#d8d2c0';
      g.fill();
      g.fillStyle = 'rgba(40,40,40,0.5)';
      for (let k = 0; k < 7; k++) g.fillRect(-38, -26 + k * 8, rnd(40, 76), 3);
      grime(g, -45, -35, 90, 70, 1.5);
    });
  // the bhaar: tea in a clay cup, then the cup smashed in the gutter
  for (const i of [11, 12])
    cell(i, () => {
      for (let k = 0; k < (i === 11 ? 1 : 4); k++) {
        g.save();
        g.translate(rnd(-24, 24) * (i === 11 ? 0 : 1), rnd(-24, 24) * (i === 11 ? 0 : 1));
        g.fillStyle = '#9a4a28';
        g.beginPath();
        if (i === 11) g.arc(0, 0, 34, 0, Math.PI * 2);
        else g.arc(0, 0, 30, rnd(0, 6), rnd(0, 6) + 1.4);
        g.lineTo(0, 0);
        g.fill();
        g.fillStyle = '#5e2a14';
        g.beginPath();
        g.arc(0, 0, i === 11 ? 24 : 18, 0, Math.PI * 2);
        g.fill();
        g.restore();
      }
    });
  cell(13, () => {
    g.fillStyle = 'rgba(230,232,235,0.85)';
    ragged(g, -50, -40, 100, 80);
    g.fill();
    g.strokeStyle = 'rgba(150,155,160,0.6)';
    for (let k = 0; k < 9; k++) {
      g.beginPath();
      g.moveTo(rnd(-45, 45), rnd(-35, 35));
      g.lineTo(rnd(-45, 45), rnd(-35, 35));
      g.stroke();
    }
  });
  cell(14, () => {
    g.rotate(rnd(0, 6));
    g.fillStyle = '#e8e2d8';
    g.fillRect(-26, -40, 52, 80);
    g.fillStyle = '#b3201b';
    g.fillRect(-26, -40, 52, 30);
    grime(g, -26, -40, 52, 80, 1.2);
  });
  cell(15, () => {
    for (let k = 0; k < 9; k++) {
      g.save();
      g.translate(rnd(-30, 30), rnd(-30, 30));
      g.rotate(rnd(0, 6));
      g.fillStyle = hsl(rnd(25, 50), 45, rnd(18, 32));
      g.beginPath();
      g.ellipse(0, 0, 22, 9, 0, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }
  });
});
/** potholes (2 × 2): the broken rim, the hole, rainwater standing in it */
const holeTex = tex(512, 512, (g) => {
  for (let i = 0; i < 4; i++) {
    g.save();
    g.translate((i % 2) * 256 + 128, Math.floor(i / 2) * 256 + 128);
    const pts: [number, number][] = [];
    const N = 22;
    for (let k = 0; k < N; k++) {
      const a = (k / N) * Math.PI * 2;
      const r = 92 + rnd(-22, 18) + Math.sin(a * 3 + i) * 10;
      pts.push([Math.cos(a) * r, Math.sin(a) * r * rnd(0.75, 0.95)]);
    }
    const path = (k: number) => {
      g.beginPath();
      pts.forEach(([x, y], j) => (j ? g.lineTo(x * k, y * k) : g.moveTo(x * k, y * k)));
      g.closePath();
    };
    // crumbled rim: loose grit round the edge
    path(1.18);
    g.fillStyle = 'rgba(70,72,74,0.55)';
    g.fill();
    for (let k = 0; k < 160; k++) {
      const a = rnd(0, 6.28);
      const r = rnd(80, 120);
      g.fillStyle = `rgba(${rnd() < 0.5 ? '120,122,124' : '30,32,34'},${rnd(0.4, 0.9)})`;
      g.fillRect(Math.cos(a) * r, Math.sin(a) * r * 0.85, rnd(2, 7), rnd(2, 6));
    }
    path(1);
    g.fillStyle = '#16181a';
    g.fill();
    // the water: dark, a cold sheen across it
    path(0.82);
    const w = g.createLinearGradient(-80, -60, 80, 60);
    w.addColorStop(0, '#0b1116');
    w.addColorStop(0.55, '#1c2a33');
    w.addColorStop(1, '#0a0f13');
    g.fillStyle = w;
    g.fill();
    g.restore();
  }
});

/* ───────────────────────────── loading ───────────────────────────── */

const loader = new GLTFLoader().setDRACOLoader(new DRACOLoader().setDecoderPath(DRACO_GLTF_CONFIG));
const load = (url: string) => loader.loadAsync(url).then((g) => g.scene);

/** the district's flat colours, weathered: grime, rain streaks down the walls, soot at the foot */
function weather(m: THREE.MeshStandardMaterial, k: number) {
  m.onBeforeCompile = (sh) => {
    WORLD_VARYING(sh);
    sh.uniforms.uWeather = { value: k };
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vWW; varying vec3 vWN; uniform float uWeather;
${NOISE}`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        {
          vec3 p = vWW;
          float big = n3(p * 0.21) * 0.6 + n3(p * 0.93) * 0.3 + n3(p * 3.7) * 0.1;
          float wall = 1.0 - abs(vWN.y);
          float streak = n3(vec3(p.x * 2.3 + p.z * 2.3, p.y * 0.18, 0.0)) * n3(vec3(p.x * 0.7 - p.z * 0.7, p.y * 0.05, 3.0));
          float foot = 1.0 - smoothstep(0.0, 2.2, p.y);
          // green damp creeping up from the pavement
          float moss = foot * smoothstep(0.45, 0.75, n3(p * 1.3)) * wall;
          float g = mix(1.0, 0.55 + 0.6 * big, 0.75) * (1.0 - wall * smoothstep(0.25, 0.6, streak) * 0.5) * (1.0 - foot * 0.4);
          diffuseColor.rgb = mix(diffuseColor.rgb, mix(diffuseColor.rgb * g, vec3(0.05, 0.08, 0.04), moss * 0.6), uWeather);
        }`,
      );
  };
  m.customProgramCacheKey = () => 'weather';
}

/** the kerbs painted blue and white, the paint gone grey with grime */
function kerbPaint(m: THREE.MeshStandardMaterial) {
  m.roughness = 0.6;
  m.metalness = 0;
  m.onBeforeCompile = (sh) => {
    WORLD_VARYING(sh);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWW; varying vec3 vWN;\n${NOISE}`)
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        {
          float s = step(0.5, fract((vWW.x + vWW.z) * 0.45));
          vec3 paint = mix(vec3(0.78, 0.8, 0.78), vec3(0.08, 0.22, 0.5), s);
          float dirt = 0.5 + 0.5 * n2(vWW.xz * 2.3 + vWW.y * 3.0);
          diffuseColor.rgb = paint * dirt * (0.7 + 0.3 * n2(vWW.xz * 17.0));
        }`,
      );
  };
  m.customProgramCacheKey = () => 'kerb';
}

const ROADWAY = /^(Asphalt|Wet asphalt|Patch|Puddle|Paint stripe)(\.\d+)?$/;
function dressCity(root: THREE.Object3D) {
  const glow: Record<string, [string, number]> = { 'Lamp cream': ['#ffb066', 4], 'Warm window': ['#ff9a4a', 0.9], 'Tail red': ['#ff2010', 0.6] };
  const done = new Set<THREE.Material>();
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    m.matrixAutoUpdate = false;
    m.updateMatrix();
    for (const mat of (Array.isArray(m.material) ? m.material : [m.material]) as THREE.MeshStandardMaterial[]) {
      // the build's own haze is a box: the mist here is ours
      if (/Monsoon haze/.test(mat.name)) m.visible = false;
      if (done.has(mat)) continue;
      done.add(mat);
      const name = mat.name.replace(/\.\d+$/, '');
      mat.envMapIntensity = 0.5;
      if (glow[name]) {
        mat.emissive.set(glow[name][0]);
        mat.emissiveIntensity = glow[name][1];
        mat.toneMapped = false;
        continue;
      }
      if (ROADWAY.test(name)) {
        tarmac(mat, name);
        continue;
      }
      if (name === 'Curb') {
        kerbPaint(mat);
        continue;
      }
      if (/^Ground|^Walk|^Pave/.test(name)) mat.roughness = Math.min(mat.roughness, 0.55);
      if (/glass/i.test(name)) Object.assign(mat, { roughness: 0.12, metalness: 0.6, color: mat.color.multiplyScalar(0.6) });
      if (/^Sign/.test(name)) {
        mat.emissive.set('#ffffff');
        mat.emissiveMap = mat.map;
        mat.emissiveIntensity = 0.06;
        continue;
      }
      weather(mat, /Leaf|Bark|Moss|Fabric|Skin|Hair/.test(name) ? 0.4 : 1);
    }
  });
}

// the city as a few hundred draws, not two thousand: one mesh per material per 60 m cell (cells keep the culling)
function batchCity(root: THREE.Object3D) {
  root.updateMatrixWorld(true);
  const groups = new Map<string, { mat: THREE.Material; geos: THREE.BufferGeometry[] }>();
  const gone: THREE.Mesh[] = [];
  const c = new V3();
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || (m as THREE.InstancedMesh).isInstancedMesh || Array.isArray(m.material) || m.renderOrder) return;
    gone.push(m);
    if (!m.visible) return;
    const g = m.geometry;
    g.computeBoundingBox();
    g.boundingBox!.getCenter(c).applyMatrix4(m.matrixWorld);
    const sig = Object.keys(g.attributes).sort().join() + (g.index ? '|i' : '');
    const key = `${m.material.uuid}|${Math.floor(c.x / 60)},${Math.floor(c.z / 60)}|${sig}`;
    let e = groups.get(key);
    if (!e) groups.set(key, (e = { mat: m.material, geos: [] }));
    e.geos.push(g.clone().applyMatrix4(m.matrixWorld));
  });
  for (const m of gone) m.removeFromParent();
  const out = new THREE.Group();
  for (const { mat, geos } of groups.values()) {
    const merged = geos.length > 1 ? mergeGeometries(geos) : geos[0];
    // (a group that will not merge goes in piece by piece)
    for (const g of merged ? [merged] : geos) {
      const mesh = new THREE.Mesh(g, mat);
      mesh.matrixAutoUpdate = false;
      if (ROADWAY.test(mat.name)) mesh.layers.set(NO_MIRROR);
      else mesh.castShadow = !/glass|leaf|sign|window/i.test(mat.name);
      mesh.receiveShadow = true;
      out.add(mesh);
    }
  }
  console.info('[drive] city batched', gone.length, 'meshes into', out.children.length);
  return out;
}

/** whatever stands still in the street (parked cars, carts, stalls, signals): put here, then batched like the city */
const still = new THREE.Group();
/** an instanced mesh as long as the whole route is never out of view: cut it into 45 m pieces that can be */
function chunkInstances() {
  const all: THREE.InstancedMesh[] = [];
  scene.traverse((o) => {
    const m = o as THREE.InstancedMesh;
    if (!m.isInstancedMesh || !(m.material as THREE.MeshStandardMaterial).isMeshStandardMaterial) return;
    if (m.boundingSphere && m.boundingSphere.radius > 60 && !Object.values(m.geometry.attributes).some((a) => (a as THREE.InstancedBufferAttribute).isInstancedBufferAttribute)) all.push(m);
  });
  const m4 = new THREE.Matrix4();
  const c = new THREE.Color();
  for (const im of all) {
    const cells = new Map<string, number[]>();
    for (let i = 0; i < im.count; i++) {
      im.getMatrixAt(i, m4);
      const k = `${Math.floor(m4.elements[12] / 45)},${Math.floor(m4.elements[14] / 45)}`;
      (cells.get(k) ?? cells.set(k, []).get(k)!).push(i);
    }
    for (const ids of cells.values()) {
      const part = new THREE.InstancedMesh(im.geometry, im.material, ids.length);
      ids.forEach((id, i) => {
        im.getMatrixAt(id, m4);
        part.setMatrixAt(i, m4);
        if (im.instanceColor) im.getColorAt(id, c), part.setColorAt(i, c);
      });
      part.computeBoundingSphere();
      part.layers.mask = im.layers.mask;
      part.castShadow = im.castShadow;
      part.receiveShadow = im.receiveShadow;
      im.parent!.add(part);
    }
    im.removeFromParent();
    im.dispose();
  }
}

/* ───────────────────────────── Kabir's car ───────────────────────────── */

const car = {
  root: new THREE.Group(),
  body: new THREE.Group(),
  p: laneAt(6, 1),
  yaw: yawOf(routeDir(6)),
  vel: new V2(),
  steer: 0,
  vf: 0,
  yawRate: 0,
  pitch: 0,
  roll: 0,
  d: 0,
  spin: 0,
  by: 0, // the body's bounce over the potholes
  bv: 0,
  hf: 0, // how high a hump lifts the front axle, the rear
  g: 0, // the ground under it: its height, and how it tips the car (nose up, left up)
  gp: 0,
  gl: 0,
  wh: [0, 0, 0, 0], // each wheel's own rise or drop from that: front left, front right, rear left, rear right
  bp: 0, // the body on its springs, still nodding and rocking after the ground has moved on
  bpv: 0,
  br: 0,
  brv: 0,
  hr: 0,
  rough: 0, // how broken the road under it is (0..1)
  wheels: [] as THREE.Object3D[],
  tail: [] as THREE.MeshStandardMaterial[],
  reverse: [] as THREE.MeshStandardMaterial[],
};
scene.add(car.root);
car.root.add(car.body);
const beamMat = new THREE.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  side: THREE.DoubleSide,
  uniforms: { uK: { value: 1 }, uC: { value: new THREE.Color(1, 0.94, 0.82) } },
  // soft at the silhouette and where it sinks into the road: only light hanging in the mist
  vertexShader:
    'varying vec2 vUv; varying float vY; varying float vFace; void main(){ vUv = uv; vec4 wp = modelMatrix * vec4(position,1.0); vY = wp.y; vec3 n = normalize(mat3(modelMatrix) * normal); vFace = abs(dot(n, normalize(cameraPosition - wp.xyz))); gl_Position = projectionMatrix * viewMatrix * wp; }',
  fragmentShader:
    'uniform float uK; uniform vec3 uC; varying vec2 vUv; varying float vY; varying float vFace; void main(){ float a = pow(clamp(vUv.y, 0.0, 1.0), 2.4) * smoothstep(1.0, 0.9, vUv.y) * 0.18 * uK * vFace * vFace * smoothstep(0.0, 0.6, vY); gl_FragColor = vec4(uC * a, a); }',
});
const heads: { l: THREE.SpotLight; k: number }[] = [];
function headlamps(parent: THREE.Object3D, xs: number[], y: number, z: number, intensity: number, beamLen: number) {
  // Low: one lamp does for both. High: the first throws the shadows, the other only softens them. Ultra: both do
  const g = quality.grade;
  xs.forEach((x, i) => {
    const k = g === 'low' ? (i ? 0 : 2) : g === 'high' ? (i ? 0.45 : 1.55) : 1;
    if (k) {
      const aim = new THREE.Object3D();
      aim.position.set(g === 'low' ? 0 : x * 1.8, 0, z + 22);
      parent.add(aim);
      const l = new THREE.SpotLight('#fff0d2', intensity * k, 70, 0.42, 0.45, 1);
      l.position.set(g === 'low' ? 0 : x, y, z);
      l.target = aim;
      if (Q.shadow && k >= 1) {
        l.castShadow = true;
        l.shadow.mapSize.setScalar(Q.shadow);
        l.shadow.camera.near = 0.4;
        l.shadow.camera.far = 48;
        l.shadow.bias = -0.0012;
        l.shadow.normalBias = 0.03;
      }
      parent.add(l);
      heads.push({ l, k: l.intensity });
    }
    const cone = new THREE.Mesh(new THREE.ConeGeometry(2.6, beamLen, 20, 1, true), beamMat);
    cone.position.set(x, y - 0.1, z + beamLen / 2);
    cone.rotation.x = -Math.PI / 2 - 0.035;
    cone.renderOrder = 5;
    parent.add(cone);
  });
}
const carGlass: THREE.MeshStandardMaterial[] = [];
const dash = new THREE.PointLight('#8fe3c2', 0.5, 1.4, 2);
dash.position.set(-0.36, 0.95, 0.35);
let cabin: ReturnType<typeof makeCabin> | null = null;
function dressCar(root: THREE.Object3D) {
  root.scale.setScalar(1.05);
  root.traverse((o) => {
    if (/^Wheel/.test(o.name)) {
      o.rotation.order = 'YXZ';
      car.wheels.push(o);
    }
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    for (const mat of (Array.isArray(m.material) ? m.material : [m.material]) as THREE.MeshStandardMaterial[]) {
      const n = mat.name;
      if (/glass/i.test(n)) {
        Object.assign(mat, { transparent: true, opacity: 0.22, roughness: 0.05, metalness: 0.1, depthWrite: false, envMapIntensity: 0.6, transmission: 0 }); // (transmission draws the whole street a second time: 16 ms)
        mat.color.set('#0b1012');
        carGlass.push(mat);
        m.renderOrder = 3;
      } else if (/TailLights/.test(n)) {
        mat.emissive.set('#ff1a0a');
        mat.emissiveIntensity = 1.6;
        mat.toneMapped = false;
        car.tail.push(mat);
      } else if (/Reverse/.test(n)) {
        mat.emissive.set('#ffffff');
        mat.emissiveIntensity = 0;
        car.reverse.push(mat);
      } else if (/^Lights_front/.test(n)) {
        mat.emissive.set('#fff2da');
        mat.emissiveIntensity = 3;
        mat.toneMapped = false;
      } else mat.envMapIntensity = 0.8;
    }
  });
  car.body.add(root);
  cabin = makeCabin(car.body, root);
  // the instruments' glow
  car.body.add(dash);
  headlamps(car.body, [-0.55, 0.55], 0.72, 2.25, 30, 16);
}

/* ───────────────────────────── traffic: hardly any at this hour ───────────────────────────── */

type Veh = {
  root: THREE.Group;
  wheels: THREE.Object3D[];
  s: number;
  dir: 1 | -1;
  side: number;
  swerve: number;
  v: number;
  vmax: number;
  stopT: number;
  p: THREE.Vector2;
  yaw: number;
  parked: boolean;
  honked: number;
};
const traffic: Veh[] = [];
const darkLamps = new Map<THREE.Material, THREE.Material>();
/** the dark under a car: what the lamps overhead cannot reach */
const underGeo = new THREE.PlaneGeometry(2.7, 5.4).rotateX(-Math.PI / 2);
const underM = new THREE.MeshBasicMaterial({
  color: '#000',
  transparent: true,
  depthWrite: false,
  polygonOffset: true,
  polygonOffsetFactor: -4,
  polygonOffsetUnits: -4,
  map: tex(64, 128, (g) => {
    // (a soft edge from stacked shapes: iPhones have no canvas blur)
    g.fillStyle = 'rgba(0,0,0,0.13)';
    for (let i = 0; i < 18; i++) {
      g.beginPath();
      g.roundRect(4 + i, 5 + i, 56 - i * 2, 118 - i * 2, 14);
      g.fill();
    }
  }),
});
function shadowUnder(parent: THREE.Object3D, sx = 1, sz = 1) {
  const m = new THREE.Mesh(underGeo, underM);
  m.position.y = 0.026;
  m.scale.set(sx, 1, sz);
  m.layers.set(NO_MIRROR);
  m.renderOrder = -1; // before the mist, or it floats on it
  parent.add(m);
}
const headHalo = new THREE.SpriteMaterial({ map: blob, color: '#ffe4b8', transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending });
function makeVeh(src: THREE.Object3D, s: number, dir: 1 | -1, side: number, vmax: number, parked = false): Veh {
  const root = new THREE.Group();
  const inner = src.clone(true);
  root.add(inner);
  shadowUnder(root);
  const wheels: THREE.Object3D[] = [];
  inner.traverse((o) => {
    if (o.name === 'Wheel') wheels.push(o);
    // parked for the night: lamps off, the sign on the roof dark
    const m = o as THREE.Mesh;
    if (parked && m.isMesh && !Array.isArray(m.material) && /lamp|sign/.test(m.material.name)) {
      let d = darkLamps.get(m.material);
      if (!d) {
        d = (m.material as THREE.MeshStandardMaterial).clone();
        (d as THREE.MeshStandardMaterial).emissiveIntensity = 0.02;
        darkLamps.set(m.material, d);
      }
      m.material = d;
    }
  });
  if (!parked)
    for (const x of [-0.6, 0.6]) {
      const h = new THREE.Sprite(headHalo);
      h.position.set(x, 0.735, 2.2);
      h.scale.setScalar(1.5);
      root.add(h);
    }
  scene.add(root);
  const v: Veh = { root, wheels, s, dir, side, swerve: 0, v: parked ? 0 : vmax, vmax, stopT: 0, p: new V2(), yaw: 0, parked, honked: 0 };
  placeVeh(v);
  return v;
}
function placeVeh(v: Veh) {
  laneAt(v.s, v.side + v.swerve, v.p);
  const d = routeDir(v.s, new V2());
  v.yaw = yawOf(v.dir > 0 ? d : d.negate());
  v.root.position.set(v.p.x, 0, v.p.y);
  v.root.rotation.y = v.yaw;
}
/** a parked slot at the kerb: lanes to the left of the route (negative: the right kerb) */
const kerbSide = (s: number, side: 1 | -1) => (side * (roadAt(s).half - 1.05)) / LANE;
function spawnTraffic() {
  // the chrome and the wet paint mirror a street at night: dark, a row of lamps down each side
  {
    const room = new THREE.Scene();
    room.background = new THREE.Color('#0a1016');
    const glow = (c: string, k: number) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide });
    room.add(new THREE.Mesh(new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2).translate(0, -1, 0), glow('#0c0d0f', 1)));
    for (const x of [-7, 7]) {
      room.add(new THREE.Mesh(new THREE.BoxGeometry(1, 9, 60).translate(x * 1.5, 3, 0), glow('#1b1c1e', 1)));
      for (let k = -2; k <= 2; k++) room.add(new THREE.Mesh(new THREE.SphereGeometry(0.5, 10, 8).translate(x * 0.75, 6, k * 9), glow((k + 2) % 2 ? '#ffa04a' : '#dbe7ff', 26)));
    }
    room.add(new THREE.Mesh(new THREE.PlaneGeometry(60, 60).rotateX(Math.PI / 2).translate(0, 14, 0), glow('#18222e', 1.4)));
    VEH.setEnv(pmrem.fromScene(room, 0.02).texture);
  }
  const big = quality.grade === 'high' || quality.grade === 'ultra';
  const taxi = VEH.taxi(big).root;
  const amb = VEH.ambassador(big).root;
  const pad = VEH.padmini(big).root;
  // two on the move in the whole city: a yellow taxi down Sudder towards them, another past Esplanade
  traffic.push(makeVeh(taxi, 230, -1, -1, 8.5));
  traffic.push(makeVeh(taxi, RS[BERTRAM] - 20, -1, -1, 8));
  // parked for the night at the kerbs (some of them half across the car's lane: steer round)
  const P: [number, 1 | -1, THREE.Object3D][] = [
    [96, 1, taxi], [298, -1, VEH.auto()], [RS[PARK_OUT] + 74, 1, amb], [RS[BERTRAM] + 110, -1, pad], [RS[LINDSAY + 1] + 12, -1, taxi],
  ];
  const park = (v: Veh, off: number) => {
    v.yaw += off;
    v.root.rotation.y = v.yaw;
    if (wallPush(v.p, 1.0)) scene.remove(v.root);
    else traffic.push(v), still.add(v.root);
  };
  for (const [s, side, src] of P) park(makeVeh(src, s, 1, kerbSide(s, side), 0, true), rnd(-0.06, 0.06));
}

/* ───────────────────────────── the street ───────────────────────────── */

type Lamp = { p: THREE.Vector3; c: THREE.Color; k: number; on: boolean; flick: 0 | 1 | 2; dimUntil: number };
const lampList: Lamp[] = [];
const SODIUM = new THREE.Color('#ff8a2a');
const WARM = new THREE.Color('#ffc27a');
const WHITE = new THREE.Color('#d9e6ff');
const TUBE = new THREE.Color('#c9ffe8');
function addLamp(p: THREE.Vector3, c: THREE.Color, on = true, flick: 0 | 1 | 2 = 0) {
  const l: Lamp = { p, c: c.clone(), k: 1, on, flick, dimUntil: 0 };
  lampList.push(l);
  return l;
}
/** the lamp's light this moment (flickering, dying, blinking) */
function lampK(l: Lamp) {
  if (!l.on || T < l.dimUntil) return 0;
  if (l.flick === 1) return Math.sin(T * 31) * Math.sin(T * 7.3) > 0.55 || Math.sin(T * 1.7) > 0.93 ? 0.08 : 1; // a dying tube
  if (l.flick === 2) return Math.sin(T * 5.2) > 0 ? 1 : 0.05; // the barricade's amber blinker
  return 1;
}

// the set pieces: where she stands, where Lindsay Street is shut
const SIGHT = {
  g1: 200, // Sudder Street: under a dead lamp on the left pavement
  g2: RS[8] + 30, // Chowringhee: across the road in the headlamps
  pace: RS[PARK_IN] + 350, // the Maidan: out on the grass, keeping pace
  glass: RS[PARK_IN] + 520, // deeper in: in front of them, and nearer each time the lamps fail
  g3: RS[BERTRAM] - 5, // the corner of Bertram Street, waiting
  g4: RLEN - 2, // under the clock
};
const TOWER = B(...((lamps as { tower: number[] }).tower.slice(0, 2) as [number, number]));
const mouth = (() => {
  const d = B(-69.6, -81.8).sub(R[12]).normalize();
  return { p: R[12].clone().addScaledVector(d, 9), d, n: leftOf(d) };
})();

/** the market's clock, lit from behind: milky glass, the hands at fourteen minutes past three */
const CLOCK = { p: new V3(110.32, 12.92, 80.36), yaw: -0.111 };
function marketClock() {
  const map = tex(512, 512, (g) => {
    const gr = g.createRadialGradient(256, 230, 20, 256, 256, 256);
    gr.addColorStop(0, '#ffe9bd');
    gr.addColorStop(0.75, '#f0c98a');
    gr.addColorStop(1, '#a97a45');
    g.fillStyle = gr;
    g.beginPath();
    g.arc(256, 256, 252, 0, 7);
    g.fill();
    g.strokeStyle = g.fillStyle = '#17120c';
    g.lineWidth = 9;
    g.beginPath();
    g.arc(256, 256, 247, 0, 7);
    g.stroke();
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = '600 52px "Cormorant Garamond", serif';
    ['XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'].forEach((n, i) => {
      g.save();
      g.translate(256, 256);
      g.rotate((i * Math.PI) / 6);
      g.fillText(n, 0, -190);
      g.restore();
    });
    for (let i = 0; i < 60; i++) {
      g.save();
      g.translate(256, 256);
      g.rotate((i * Math.PI) / 30);
      g.fillRect(i % 5 ? -1.5 : -4, -240, i % 5 ? 3 : 8, 14);
      g.restore();
    }
    const hand = (a: number, l: number, w: number) => {
      g.save();
      g.translate(256, 256);
      g.rotate(a);
      g.beginPath();
      g.moveTo(-w, 34);
      g.lineTo(-w * 0.6, -l * 0.8);
      g.lineTo(0, -l);
      g.lineTo(w * 0.6, -l * 0.8);
      g.lineTo(w, 34);
      g.fill();
      g.restore();
    };
    hand(((3 + 14 / 60) * Math.PI) / 6, 118, 11);
    hand((14 * Math.PI) / 30, 196, 7);
    g.beginPath();
    g.arc(256, 256, 16, 0, 7);
    g.fill();
    grime(g, 0, 0, 512, 512, 0.5);
  });
  const dial = new THREE.Mesh(new THREE.CircleGeometry(1.55, 48), new THREE.MeshBasicMaterial({ map, color: new THREE.Color(1.05, 1, 0.92), toneMapped: false }));
  dial.position.set(CLOCK.p.x + Math.sin(CLOCK.yaw) * 0.22, CLOCK.p.y, CLOCK.p.z + Math.cos(CLOCK.yaw) * 0.22);
  dial.rotation.y = CLOCK.yaw;
  scene.add(dial);
}

const humps: Hump[] = [];
/** the speed breakers on the side streets, the tram's two tracks up Chowringhee */
function roadworks() {
  const ctx = { scene, sideAt, routeDir, halfAt: (s: number) => roadAt(s).half };
  humps.push(...speedBumps(ctx, [44, 138, 244, 338, RS[BERTRAM] + 40, RS[BERTRAM] + 142, RS[BERTRAM] + 262, RS[LINDSAY + 1] + 18]));
  tramTracks(ctx, RS[7] + 12, RS[14], [-1.75, 1.75]);
}

function dressStreet() {
  // the district's own lamps: sodium and white about half and half, a third of them dead at this hour
  const district: THREE.Vector3[] = [];
  for (const [x, y, z] of lamps.bulbs as number[][])
    if (y > 2.2) {
      district.push(new V3(x, y, z));
      if (rnd() > 0.3) addLamp(new V3(x, y, z), rnd() < 0.45 ? SODIUM : rnd() < 0.25 ? WARM : WHITE);
    }

  // the tall mast over the Esplanade crossing
  addLamp(new V3(-121, 28.6, -374), WHITE);

  // lamp posts: swan necks on the side streets, tridents on Chowringhee; sodium or white, some dead, one dying
  type Post = { p: THREE.Vector2; yaw: number; trident: boolean; arm: THREE.Vector2 };
  const posts: Post[] = [];
  const special = [
    { s: SIGHT.g1, lat: 1, on: false }, // the dead one over her
    { s: SIGHT.g1 + 14, lat: 1, on: true }, // and the one behind her, lit, so she stands against it
  ];
  for (const road of ROADS)
    for (const side of [-1, 1] as const)
      for (let s = RS[road.from] + 10 + (side > 0 ? 0 : 15); s < RS[road.to] - 6; s += rnd(26, 34)) {
        if (road.park) break; // (not a lamp out on the grass)
        if (special.some((q) => Math.abs(q.s - s) < 12 && q.lat === side)) continue;
        const d = routeDir(s, new V2(), 1.5);
        const n = leftOf(d).multiplyScalar(side);
        const at = routeAt(s, new V2()).addScaledVector(n, road.half + 0.8);
        if (nearOtherRoad(at, road.names) < 3 || wallPush(at, 0.4)) continue;
        if (district.some((b) => Math.hypot(b.x - at.x, b.z - at.y) < 11)) continue;
        if (at.distanceTo(mouth.p) < 14) continue;
        posts.push({ p: at, yaw: Math.atan2(n.y, -n.x), trident: road.oneWay, arm: n.clone().negate() });
      }
  for (const q of special) {
    const road = roadAt(q.s);
    const n = leftOf(routeDir(q.s, new V2(), 1.5)).multiplyScalar(q.lat);
    const at = routeAt(q.s, new V2()).addScaledVector(n, road.half + 0.8);
    posts.push({ p: at, yaw: Math.atan2(n.y, -n.x), trident: false, arm: n.clone().negate() });
    const b = at.clone().addScaledVector(n, -1.55);
    addLamp(new V3(b.x, 6.82, b.y), WARM, q.on);
  }
  let dying = 0;
  for (const q of posts.slice(0, posts.length - special.length)) {
    const warm = q.trident ? rnd() < 0.5 : rnd() < 0.65;
    const on = rnd() > 0.15;
    const flick: 0 | 1 = on && !warm && dying < 2 && rnd() < 0.08 ? 1 : 0;
    if (flick) dying++;
    const c = flick ? TUBE : warm ? SODIUM : WHITE;
    if (q.trident) addLamp(new V3(q.p.x, 7.3, q.p.y), c, on, flick);
    else {
      const b = q.p.clone().addScaledVector(q.arm, 1.55);
      addLamp(new V3(b.x, 6.82, b.y), c, on, flick);
    }
  }
  const poleM = new THREE.MeshStandardMaterial({ color: '#b9c1c3', roughness: 0.55, metalness: 0.45 });
  weather(poleM, 0.8);
  const trident = mergeGeometries([
    new THREE.CylinderGeometry(0.06, 0.09, 7.2, 8).translate(0, 3.6, 0),
    new THREE.BoxGeometry(1.5, 0.05, 0.05).translate(0, 7.0, 0),
    new THREE.CylinderGeometry(0.025, 0.025, 0.7, 6).translate(0, 7.35, 0),
    ...[-0.72, 0.72].map((x) => new THREE.SphereGeometry(0.13, 10, 8).translate(x, 6.92, 0)),
    new THREE.SphereGeometry(0.13, 10, 8).translate(0, 7.75, 0),
  ]);
  const arm = new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(new V3(0, 6.3, 0), new V3(0, 7.05, 0), new V3(1.5, 6.98, 0)), 8, 0.045, 6);
  const swan = mergeGeometries(
    [new THREE.CylinderGeometry(0.07, 0.11, 6.4, 8).translate(0, 3.2, 0), arm, new THREE.BoxGeometry(0.55, 0.11, 0.24).translate(1.58, 6.92, 0)].map((g) => {
      const n = g.index ? g.toNonIndexed() : g;
      n.deleteAttribute('uv');
      return n;
    }),
  );
  const m4 = new THREE.Matrix4();
  const qy = new THREE.Quaternion();
  for (const [geo, list] of [[trident, posts.filter((q) => q.trident)], [swan, posts.filter((q) => !q.trident)]] as const) {
    const im = new THREE.InstancedMesh(geo, poleM, list.length);
    list.forEach((q, i) => im.setMatrixAt(i, m4.compose(new V3(q.p.x, 0, q.p.y), qy.setFromAxisAngle(new V3(0, 1, 0), q.yaw), new V3(1, 1, 1))));
    im.computeBoundingSphere();
    scene.add(im);
  }
  barricade();
  // the bulbs themselves, glowing (one instanced lot: on in their colour, dead ones grey)
  const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.16, 10, 8), new THREE.MeshBasicMaterial({ toneMapped: false }), lampList.length);
  lampList.forEach((l, i) => {
    bulbs.setMatrixAt(i, m4.makeTranslation(l.p.x, l.p.y - 0.05, l.p.z));
    bulbs.setColorAt(i, l.on ? l.c.clone().multiplyScalar(1.7) : new THREE.Color('#2a2c2c'));
  });
  scene.add(bulbs);
  street.bulbs = bulbs;

  // halos in the mist, cones of light under the lamps, the pools they leave on the wet road
  const all = lampList;
  const halo = new THREE.BufferGeometry();
  halo.setAttribute('position', new THREE.Float32BufferAttribute(all.flatMap((l) => [l.p.x, l.p.y, l.p.z]), 3));
  halo.setAttribute('color', new THREE.Float32BufferAttribute(all.flatMap((l) => (l.on ? [l.c.r, l.c.g, l.c.b] : [0, 0, 0])), 3));
  street.halo = new THREE.Points(halo, new THREE.PointsMaterial({ map: blob, size: 3.6, sizeAttenuation: true, vertexColors: true, transparent: true, opacity: 0.4, depthWrite: false, blending: THREE.AdditiveBlending }));
  scene.add(street.halo);
  const coneM = new THREE.ShaderMaterial({
    uniforms: { uFogD },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      varying float vA; varying vec3 vC; uniform float uFogD;
      void main(){
        vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
        vec3 n = normalize(mat3(modelMatrix * instanceMatrix) * normal);
        float face = abs(dot(n, normalize(cameraPosition - wp.xyz)));
        float down = -position.y;
        float d = distance(cameraPosition, wp.xyz);
        vA = face * face * (1.0 - down) * exp(-pow(uFogD * d * 0.85, 2.0));
        vC = instanceColor;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: 'varying float vA; varying vec3 vC; void main(){ gl_FragColor = vec4(vC * vA * 0.05, 1.0); }',
  });
  const poolM = new THREE.ShaderMaterial({
    uniforms: { uFogD },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    vertexShader: /* glsl */ `
      varying vec2 vUv; varying vec3 vC; varying float vF; uniform float uFogD;
      void main(){ vUv = uv; vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0); vC = instanceColor;
        vF = exp(-pow(uFogD * distance(cameraPosition, wp.xyz), 2.0)); gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: 'varying vec2 vUv; varying vec3 vC; varying float vF; void main(){ float r = length(vUv - 0.5) * 2.0; float a = pow(max(0.0, 1.0 - r), 2.2); gl_FragColor = vec4(vC * a * 0.09 * vF, 1.0); }',
  });
  const cones = new THREE.InstancedMesh(new THREE.ConeGeometry(1, 1, 18, 1, true).translate(0, -0.5, 0), coneM, all.length);
  const pools = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), poolM, all.length);
  all.forEach((l, i) => {
    const h = l.p.y - 0.1;
    cones.setMatrixAt(i, m4.compose(new V3(l.p.x, l.p.y - 0.08, l.p.z), new THREE.Quaternion(), new V3(h * 0.55, h, h * 0.55)));
    pools.setMatrixAt(i, m4.compose(new V3(l.p.x, 0.03, l.p.z), new THREE.Quaternion(), new V3(h * 1.5, 1, h * 1.5)));
    cones.setColorAt(i, l.on ? l.c : new THREE.Color(0, 0, 0));
    pools.setColorAt(i, l.on ? l.c : new THREE.Color(0, 0, 0));
  });
  cones.frustumCulled = pools.frustumCulled = false;
  pools.layers.set(NO_MIRROR);
  scene.add(cones, pools);
  street.cones = cones;
  street.pools = pools;

  // overhead: the city's cables slung pole to pole, and across the road here and there
  const wire: number[] = [];
  const sag = (a: THREE.Vector3, b: THREE.Vector3, k: number) => {
    for (let i = 0; i < 8; i++) {
      const t0 = i / 8;
      const t1 = (i + 1) / 8;
      const p0 = a.clone().lerp(b, t0);
      const p1 = a.clone().lerp(b, t1);
      p0.y -= Math.sin(t0 * Math.PI) * k;
      p1.y -= Math.sin(t1 * Math.PI) * k;
      wire.push(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z);
    }
  };
  const swans = posts.filter((q) => !q.trident);
  for (let i = 1; i < swans.length; i++) {
    const a = swans[i - 1].p;
    const b = swans[i].p;
    if (a.distanceTo(b) > 40) continue;
    for (let k = 0; k < 3; k++) sag(new V3(a.x, 5.9 - k * 0.25, a.y), new V3(b.x, 5.9 - k * 0.25, b.y), rnd(0.5, 1.3));
  }
  for (let s = 20; s < RLEN; s += rnd(30, 60)) {
    const r = roadAt(s);
    if (r.oneWay || r.park) continue;
    const a = sideAt(s, r.half + 1.2);
    const b = sideAt(s + rnd(-6, 6), -(r.half + 1.2));
    for (let k = 0; k < 2; k++) sag(new V3(a.x, rnd(5.6, 6.6), a.y), new V3(b.x, rnd(5.6, 6.6), b.y), rnd(0.6, 1.4));
  }
  const wg = new THREE.BufferGeometry();
  wg.setAttribute('position', new THREE.Float32BufferAttribute(wire, 3));
  scene.add(new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: '#070909' })));

  railings();
  trees();
  groundClutter();
  const ctx: PropCtx = {
    scene: still,
    len: RLEN,
    roads: ROADS.filter((q) => !q.park).map((q) => ({ s0: RS[q.from], s1: RS[q.to], half: q.half, names: q.names })),
    sideAt, routeAt, routeDir, wallHit, wallPush, nearOtherRoad, weather, blob,
    block: (p, r) => blocks.push({ p, r }),
    keep: [{ p: mouth.p, r: 13 }, { p: TOWER, r: 30 }, ...[SIGHT.g1, SIGHT.g3].map((s) => ({ p: sideAt(s, roadAt(s).half + 1), r: 4 }))],
    litter: Q.litter,
  };
  const tubes: THREE.Vector3[] = [];
  street.shops = shutShops(ctx, (p) => tubes.push(p));
  street.signals = signals(ctx, TURNS.filter((t) => !t.bend).map((t, i) => ({ s: t.s, arm: roadAt(t.s - 9).oneWay, off: i * 8.3 })));
  const taken = [...blocks.map((b) => b.p), ...posts.map((q) => q.p), ...traffic.filter((v) => v.parked).map((v) => v.p)];
  const stalls = kiosks(ctx, taken);
  const heaps = rubbish(ctx, [...taken, ...blocks.slice(taken.length).map((b) => b.p)]);
  console.info('[drive] shut shops', street.shops.length, 'stalls', stalls, 'heaps', heaps);
  wallDressing();
  console.info('[drive] lamps', lampList.length, 'posts', posts.length);
}
const street = {
  bulbs: null as THREE.InstancedMesh | null,
  halo: null as THREE.Points | null,
  cones: null as THREE.InstancedMesh | null,
  pools: null as THREE.InstancedMesh | null,
  leafM: null as THREE.MeshStandardMaterial | null,
  windT: { value: 0 },
  shops: [] as Shop[],
  signals: null as Signals | null,
};

/** Kolkata's railings, the whole way on both sides: flat bars bent into hoops, blue and white, a white post every bay */
function railings() {
  const blue = new THREE.Color('#2f6fb6');
  const white = new THREE.Color('#bfc4c2');
  const parts: THREE.BufferGeometry[] = [];
  const paint = (g: THREE.BufferGeometry, c: THREE.Color) => {
    const n = g.getAttribute('position').count;
    g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [c.r, c.g, c.b]).flat(), 3));
    if (g.getAttribute('uv')) g.deleteAttribute('uv');
    return g.index ? g.toNonIndexed() : g;
  };
  // one 2 m bay along +z: a round white post with a cap, round top rail, flat foot rail, hairpin hoops between
  const along = (g: THREE.BufferGeometry) => g.rotateX(Math.PI / 2);
  parts.push(paint(new THREE.CylinderGeometry(0.034, 0.042, 1.08, 7, 1, true).translate(0, 0.54, 0), white));
  parts.push(paint(new THREE.SphereGeometry(0.05, 7, 5).translate(0, 1.1, 0), white));
  parts.push(paint(new THREE.BoxGeometry(0.12, 0.05, 0.12).translate(0, 0.025, 0), white));
  parts.push(paint(along(new THREE.CylinderGeometry(0.024, 0.024, 2.0, 6, 1, true)).translate(0, 1.0, 1), blue));
  parts.push(paint(new THREE.BoxGeometry(0.03, 0.05, 2.0).translate(0, 0.16, 1), blue));
  parts.push(paint(new THREE.BoxGeometry(0.03, 0.035, 2.0).translate(0, 0.42, 1), blue));
  for (let k = 0; k < 6; k++) {
    const z = 0.18 + k * 0.33;
    const c = k % 2 ? white : blue;
    for (const dz of [-0.08, 0.08]) parts.push(paint(new THREE.CylinderGeometry(0.011, 0.011, 0.66, 4, 1, true).translate(0, 0.52, z + dz), c));
    parts.push(paint(new THREE.TorusGeometry(0.08, 0.011, 4, 6, Math.PI).rotateY(Math.PI / 2).translate(0, 0.85, z), c));
  }
  const bay = mergeGeometries(parts)!;
  bay.computeVertexNormals();
  // enamel paint, wet: glossier than the poles
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.34, metalness: 0.12 });
  weather(mat, 0.55);
  const qy = new THREE.Quaternion();
  let total = 0;
  for (const road of ROADS.filter((q) => !q.park))
    for (const side of [-1, 1] as const) {
      let run: THREE.Matrix4[] = [];
      const flush = () => {
        if (!run.length) return;
        const im = new THREE.InstancedMesh(bay, mat, run.length);
        run.forEach((m, i) => im.setMatrixAt(i, m));
        im.computeBoundingSphere();
        scene.add(im);
        total += run.length;
        run = [];
      };
      for (let s = RS[road.from] + 7; s < RS[road.to] - 7; s += 2) {
        const d = routeDir(s + 1, new V2(), 1.5);
        const n = leftOf(d).multiplyScalar(side);
        const at = routeAt(s, new V2()).addScaledVector(n, road.half + 0.35);
        // gaps: where another road comes in, a doorway in a wall, the shut mouth of Lindsay Street
        if (nearOtherRoad(at, road.names) < 3.5 || wallPush(at, 0.25) || at.distanceTo(mouth.p) < 11) {
          flush();
          continue;
        }
        run.push(new THREE.Matrix4().compose(new V3(at.x, 0, at.y), qy.setFromAxisAngle(new V3(0, 1, 0), yawOf(d)), new V3(1, 1, 1)));
        addRail(at, at.clone().addScaledVector(d, 2));
        if (run.length >= 25) flush();
      }
      flush();
    }
  console.info('[drive] railing bays', total);
}

/** street trees (rain trees, neem: an old trunk, a few heavy limbs, the canopy over the road) */
function treeGeo(fallen = false) {
  const wood: THREE.BufferGeometry[] = [];
  const leaf: THREE.BufferGeometry[] = [];
  const up = new V3(0, 1, 0);
  const limb = (a: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number) => {
    const len = a.distanceTo(b);
    const g = new THREE.CylinderGeometry(r1, r0, len, 7, 1, true).translate(0, len / 2, 0);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, b.clone().sub(a).normalize()));
    wood.push(g.translate(a.x, a.y, a.z));
  };
  const clump = (c: THREE.Vector3, R: number, n: number) => {
    for (let i = 0; i < n; i++) {
      const s = rnd(0.8, 1.35);
      const g = new THREE.PlaneGeometry(s, s).rotateX(rnd(0, Math.PI)).rotateY(rnd(0, Math.PI * 2)).rotateZ(rnd(-0.6, 0.6));
      const o = new V3(rnd(-1, 1), rnd(-0.5, 0.6), rnd(-1, 1)).normalize().multiplyScalar(R * Math.cbrt(rnd(0.15, 1)));
      o.y *= 0.6; // canopies spread wider than they stand tall
      g.translate(c.x + o.x, c.y + o.y, c.z + o.z);
      // shaded as a mass, not as cards: every card's normal out from the clump's middle
      const nn = o.clone().normalize().add(new V3(0, 0.7, 0)).normalize();
      const na = g.getAttribute('normal');
      for (let k = 0; k < na.count; k++) na.setXYZ(k, nn.x, nn.y, nn.z);
      leaf.push(g);
    }
  };
  const H = rnd(2.8, 4.2);
  const top = new V3(rnd(-0.5, 0.5), H, rnd(-0.5, 0.5));
  limb(new V3(0, -0.3, 0), top, rnd(0.24, 0.36), 0.17);
  const nb = 3 + Math.floor(rnd(0, 3));
  for (let i = 0; i < nb; i++) {
    const a = (i / nb) * Math.PI * 2 + rnd(-0.4, 0.4);
    const spread = rnd(1.8, 3.4);
    const mid = top.clone().add(new V3(Math.cos(a) * spread * 0.5, rnd(1.0, 1.8), Math.sin(a) * spread * 0.5));
    const end = top.clone().add(new V3(Math.cos(a) * spread, rnd(2.2, 3.6), Math.sin(a) * spread));
    limb(top, mid, 0.15, 0.1);
    limb(mid, end, 0.1, 0.05);
    clump(end, rnd(1.6, 2.4), fallen ? 20 : 36);
    if (rnd() < 0.7) {
      const e2 = mid.clone().add(new V3(Math.cos(a + 1) * 1.4, rnd(1.2, 2.0), Math.sin(a + 1) * 1.4));
      limb(mid, e2, 0.08, 0.04);
      clump(e2, rnd(1.2, 1.8), 22);
    }
  }
  clump(top.clone().add(new V3(0, 3.4, 0)), 2.3, 34);
  return { wood: mergeGeometries(wood)!, leaf: mergeGeometries(leaf)! };
}
function leafMaterial(map: THREE.Texture, sway: number) {
  const m = new THREE.MeshStandardMaterial({ map, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.85, color: '#6f8063' });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uT = street.windT;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uT;').replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      {
        #ifdef USE_INSTANCING
          vec3 o = instanceMatrix[3].xyz;
        #else
          vec3 o = vec3(0.0);
        #endif
        float k = smoothstep(1.5, 6.0, position.y) * ${sway.toFixed(3)};
        transformed.x += sin(uT * 1.3 + position.y * 0.7 + o.x * 0.31) * k;
        transformed.z += cos(uT * 1.1 + position.x * 0.6 + o.z * 0.27) * k;
      }`,
    );
  };
  m.customProgramCacheKey = () => 'leaf' + sway;
  return m;
}
function trees() {
  const barkM = new THREE.MeshStandardMaterial({ color: '#3a3128', roughness: 0.95 });
  weather(barkM, 1);
  const leafM = leafMaterial(leafTex, 0.07);
  street.leafM = leafM;
  const kinds = [treeGeo(), treeGeo(), treeGeo()];
  const at: THREE.Matrix4[][] = [[], [], []];
  const m4 = new THREE.Matrix4();
  for (const road of ROADS.filter((q) => !q.park))
    for (const side of [-1, 1] as const)
      for (let s = RS[road.from] + 6 + rnd(0, 8); s < RS[road.to] - 4; s += rnd(9, 19)) {
        const n = leftOf(routeDir(s, new V2(), 1.5)).multiplyScalar(side);
        let p = routeAt(s, new V2()).addScaledVector(n, road.half + rnd(1.5, 2.6));
        if (wallPush(p, 0.9)) p = routeAt(s, new V2()).addScaledVector(n, road.half + 1.0);
        if (wallPush(p, 0.6) || nearOtherRoad(p, road.names) < 4 || p.distanceTo(mouth.p) < 12) continue;
        if (lampList.some((l) => Math.hypot(l.p.x - p.x, l.p.z - p.y) < 2.5)) continue;
        const k = Math.floor(rnd(0, 3));
        const sc = rnd(0.85, 1.35);
        at[k].push(m4.clone().compose(new V3(p.x, 0, p.y), new THREE.Quaternion().setFromAxisAngle(new V3(0, 1, 0), rnd(0, 6.28)), new V3(sc, sc * rnd(0.9, 1.15), sc)));
      }
  // the start of Sudder Street has open lots on its sides: old trees and overgrown scrub fill them
  // (its own random numbers, so nothing else in the street moves)
  let z = 97;
  const r2 = (a = 0, b = 1) => a + (b - a) * ((z = (z * 16807) % 2147483647) / 2147483647);
  const scrub: THREE.Matrix4[] = [];
  const half0 = ROADS[0].half;
  for (let s = 0; s < 175; s += r2(3.5, 6))
    for (const side of [-1, 1] as const)
      for (let lat = r2(2.4, 4); lat < 24; lat += r2(2.5, 5.5)) {
        const p = sideAt(s + r2(-1.5, 1.5), side * (half0 + lat));
        if (wallPush(p, 1.3) || nearOtherRoad(p, ROADS[0].names) < 4) continue;
        if (lampList.some((l) => Math.hypot(l.p.x - p.x, l.p.z - p.y) < 2.5)) continue;
        const yaw = new THREE.Quaternion().setFromAxisAngle(new V3(0, 1, 0), r2(0, 6.28));
        if (lat > 3.5 && r2() < 0.42) {
          const sc = r2(0.8, 1.4);
          at[Math.floor(r2(0, 3))].push(new THREE.Matrix4().compose(new V3(p.x, 0, p.y), yaw, new V3(sc, sc * r2(0.9, 1.2), sc)));
        }
        for (let k = 0; k < 2; k++) {
          const q = p.clone().add(new V2(r2(-1.5, 1.5), r2(-1.5, 1.5)));
          const sc = r2(0.9, 2.2);
          scrub.push(new THREE.Matrix4().compose(new V3(q.x, 0, q.y), yaw, new V3(sc * r2(1, 1.6), sc, sc * r2(1, 1.6))));
        }
      }
  {
    const g = mergeGeometries([0, 1, 2].map((k) => new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0).rotateY((k * Math.PI) / 3)))!;
    const im = new THREE.InstancedMesh(g, leafMaterial(leafTex, 0.05), scrub.length);
    scrub.forEach((m, i) => im.setMatrixAt(i, m));
    im.computeBoundingSphere();
    scene.add(im);
    console.info('[drive] start scrub', scrub.length);
  }
  // the one that came down across the mouth of Lindsay Street: roots on the north pavement, crown on the road
  {
    const lie = new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), new V3(-mouth.n.x, 0.06, -mouth.n.y).normalize());
    const base = mouth.p.clone().addScaledVector(mouth.d, 5).addScaledVector(mouth.n, 5.5);
    at[0].push(new THREE.Matrix4().compose(new V3(base.x, 0.35, base.y), lie, new V3(1.1, 1.1, 1.1)));
    for (let k = -2; k <= 12; k++) blocks.push({ p: base.clone().addScaledVector(mouth.n, -k * 0.9), r: 1.1 });
  }
  // the ones fill.ts planted (the Maidan, the gaps between the terraces)
  for (const m of extraTrees) at[Math.floor(rnd(0, 3))].push(m);
  // every standing tree has a trunk the car hits (the fallen one has its own blocks)
  const pp = new V3();
  const sc = new V3();
  for (const list of at)
    for (const m of list) {
      m.decompose(pp, new THREE.Quaternion(), sc);
      if (pp.y < 0.1) blocks.push({ p: new V2(pp.x, pp.z), r: 0.3 * sc.x });
    }
  kinds.forEach((g, k) => {
    for (const [geo, mat] of [[g.wood, barkM], [g.leaf, leafM]] as const) {
      const im = new THREE.InstancedMesh(geo, mat, at[k].length);
      at[k].forEach((m, i) => im.setMatrixAt(i, m));
      im.computeBoundingSphere();
      scene.add(im);
    }
  });
  console.info('[drive] trees', at.reduce((a, b) => a + b.length, 0));
}

/** an instanced flat card with a cell of an atlas (litter, potholes) */
function atlasCards(map: THREE.Texture, cols: number, items: { m: THREE.Matrix4; cell: number }[], o: THREE.MeshStandardMaterialParameters) {
  const g = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  g.setAttribute('aCell', new THREE.InstancedBufferAttribute(new Float32Array(items.map((i) => i.cell)), 1));
  const mat = new THREE.MeshStandardMaterial({ map, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, ...o });
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aCell;')
      .replace('#include <uv_vertex>', `#include <uv_vertex>\nvMapUv = (vec2(uv.x, uv.y) + vec2(mod(aCell, ${cols}.0), ${cols - 1}.0 - floor(aCell / ${cols}.0))) / ${cols}.0;`);
  };
  mat.customProgramCacheKey = () => 'atlas' + cols;
  const im = new THREE.InstancedMesh(g, mat, items.length);
  items.forEach((it, i) => im.setMatrixAt(i, it.m));
  im.computeBoundingSphere();
  scene.add(im);
  return im;
}
/** potholes the car bangs through */
const holes: { p: THREE.Vector2; r: number; hitT: number }[] = [];
/** the road's floor: potholes, leaves and litter in the gutters, weeds at the kerbs */
function groundClutter() {
  const near = (s: number) => TURNS.some((t) => Math.abs(t.s - s) < 12) || s > RLEN - 25 || s < 18;
  const holeItems: { m: THREE.Matrix4; cell: number }[] = [];
  for (let s = 26; s < RLEN - 20; ) {
    const road = roadAt(s);
    if (!near(s) && !road.park) {
      // mostly in the lanes, where the wheels go
      const lat = (rnd() < 0.7 ? 1 : -1) * rnd(0.4, road.half - 1.1);
      const p = sideAt(s, lat);
      const r = rnd(0.35, 0.75);
      holes.push({ p, r, hitT: -9 });
      holeItems.push({ m: new THREE.Matrix4().compose(new V3(p.x, 0.012, p.y), new THREE.Quaternion().setFromAxisAngle(new V3(0, 1, 0), rnd(0, 6.28)), new V3(r * 2.6, 1, r * 2.6)), cell: Math.floor(rnd(0, 4)) });
      // they come in families
      if (rnd() < 0.4) {
        const p2 = p.clone().add(new V2(rnd(-2, 2), rnd(-2, 2)));
        const r2 = r * rnd(0.5, 0.8);
        holes.push({ p: p2, r: r2, hitT: -9 });
        holeItems.push({ m: new THREE.Matrix4().compose(new V3(p2.x, 0.013, p2.y), new THREE.Quaternion().setFromAxisAngle(new V3(0, 1, 0), rnd(0, 6.28)), new V3(r2 * 2.6, 1, r2 * 2.6)), cell: Math.floor(rnd(0, 4)) });
      }
    }
    s += road.half < 4 && s > RS[BERTRAM] ? rnd(14, 26) : rnd(24, 42);
  }
  atlasCards(holeTex, 2, holeItems, { transparent: true, depthWrite: false, roughness: 0.1, metalness: 0 });

  const bits: { m: THREE.Matrix4; cell: number }[] = [];
  const put = (p: THREE.Vector2, y: number, size: number, cell: number) =>
    bits.push({ m: new THREE.Matrix4().compose(new V3(p.x, y, p.y), new THREE.Quaternion().setFromAxisAngle(new V3(0, 1, 0), rnd(0, 6.28)), new V3(size, 1, size)), cell });
  const leafCell = () => (rnd() < 0.7 ? Math.floor(rnd(0, 6)) : 15);
  const junkCell = () => [6, 7, 8, 9, 10, 11, 12, 13, 14][Math.floor(rnd(0, 9))];
  for (const road of ROADS.filter((q) => !q.park))
    for (let s = RS[road.from] + 2; s < RS[road.to] - 2; s += 0.6) {
      for (const side of [-1, 1]) {
        // the gutters fill in drifts
        const drift = 0.5 + 0.5 * Math.sin(s * 0.13 + side * 2) * Math.sin(s * 0.051 + side);
        if (rnd() < 0.55 * drift) put(sideAt(s, side * (road.half - rnd(0.12, 0.7))), 0.014 + rnd(0, 0.004), rnd(0.12, 0.26), leafCell());
        if (rnd() < 0.12 * drift) put(sideAt(s, side * (road.half - rnd(0.15, 0.8))), 0.016, rnd(0.18, 0.34), junkCell());
      }
      // and the wind has scattered some across the road
      if (rnd() < 0.18) put(sideAt(s, rnd(-road.half, road.half)), 0.015, rnd(0.1, 0.2), leafCell());
    }
  // the fallen tree has shed half its leaves across the junction
  for (let i = 0; i < 260; i++) put(mouth.p.clone().add(new V2(rnd(-9, 9), rnd(-9, 9))), 0.016, rnd(0.12, 0.25), leafCell());
  atlasCards(litterTex, 4, bits.filter((_, i) => i % 10 < Q.litter * 10), { alphaTest: 0.35, roughness: 0.6, side: THREE.DoubleSide });

  // weeds where the kerb meets the road and round the railing posts
  const weedG = mergeGeometries([new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0), new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0).rotateY(Math.PI / 2)])!;
  // (lit from above like the ground it grows out of, not like a wall)
  weedG.getAttribute('normal').array.forEach((_, i, a) => ((a as Float32Array)[i] = i % 3 === 1 ? 1 : 0));
  const weeds: THREE.Matrix4[] = [];
  for (const road of ROADS.filter((q) => !q.park))
    for (const side of [-1, 1])
      for (let s = RS[road.from] + 3; s < RS[road.to] - 3; s += rnd(0.8, 4.5)) {
        if (Math.sin(s * 0.09 + side) < -0.3) continue;
        const p = sideAt(s, side * (road.half + rnd(-0.05, 0.4)));
        const sc = rnd(0.25, 0.65);
        if (nearOtherRoad(p, road.names) < 2) continue; // (no kerb across a junction)
        weeds.push(new THREE.Matrix4().compose(new V3(p.x, 0, p.y), new THREE.Quaternion().setFromAxisAngle(new V3(0, 1, 0), rnd(0, 6.28)), new V3(sc, sc * rnd(0.8, 1.4), sc)));
      }
  const im = new THREE.InstancedMesh(weedG, leafMaterial(grassTex, 0.04), weeds.length);
  weeds.forEach((m, i) => im.setMatrixAt(i, m));
  im.computeBoundingSphere();
  scene.add(im);
  console.info('[drive] potholes', holes.length, 'litter', bits.length, 'weeds', weeds.length);
}

/** on the walls along the way: posters, notices, the painted way to the market, damp, creepers, street plates */
function wallDressing() {
  const posters: THREE.BufferGeometry[] = [];
  const ivy: THREE.BufferGeometry[] = [];
  const decal = (list: THREE.BufferGeometry[], at: THREE.Vector2, n: THREE.Vector2, y: number, w: number, h: number, uv?: readonly number[], off = 0.05) => {
    const g = new THREE.PlaneGeometry(w, h);
    if (uv) {
      const a = g.getAttribute('uv');
      for (let i = 0; i < a.count; i++) a.setXY(i, uv[0] + a.getX(i) * uv[2], uv[1] + a.getY(i) * uv[3]);
    }
    g.rotateY(yawOf(n));
    g.translate(at.x + n.x * off, y, at.y + n.y * off);
    list.push(g);
  };
  const POSTERS = [WALL.durga, WALL.coaching, WALL.jatra, WALL.rent, WALL.torn, WALL.mobile, WALL.kmc, WALL.tuition, WALL.torn, WALL.stencil];
  let n = 0;
  for (const road of ROADS.filter((q) => !q.park))
    for (const side of [-1, 1] as const) {
      let plate = false;
      for (let s = RS[road.from] + 4; s < RS[road.to] - 3; s += rnd(5, 11)) {
        const d = routeDir(s, new V2(), 2);
        const out = leftOf(d).multiplyScalar(side);
        const hit = wallHit(routeAt(s, new V2()).addScaledVector(out, road.half), out, 9);
        if (!hit) continue;
        // a wall facing the road (not one end-on to it)
        if (-hit.n.dot(out) < 0.8) continue;
        // nor over a shop
        if (street.shops.some((q) => q.p.distanceTo(hit.p) < 2.6)) continue;
        const along = new V2(hit.n.y, -hit.n.x); // the plane's +x as the street sees it
        const r = rnd();
        if (!plate && s < RS[road.from] + 40) {
          decal(posters, hit.p, hit.n, 2.7, 0.9, 0.45, cellUV(road.sign));
          plate = true;
        } else if (r < 0.42) decal(posters, hit.p, hit.n, rnd(1.3, 2.3), rnd(0.9, 1.3), rnd(0.55, 0.75), cellUV(POSTERS[Math.floor(rnd(0, POSTERS.length))]));
        else if (r < 0.62) decal(ivy, hit.p, hit.n, rnd(3.2, 4.6), rnd(1.6, 3.2), rnd(2.8, 4.4), undefined, 0.08);
        else if (r < 0.82) decal(posters, hit.p, hit.n, 0.9, rnd(2.5, 4.5), 1.6, cellUV(WALL.moss), 0.03);
        else decal(posters, hit.p, hit.n, rnd(4.5, 6.5), rnd(2, 4), 3, cellUV(WALL.drip), 0.03);
        // the painted way to the market, near the start and before each real turn
        if ((s < 60 || TURNS.some((t) => !t.closed && t.s - s > 15 && t.s - s < 60)) && rnd() < 0.5) {
          const next = TURNS.find((t) => t.s > s && !t.closed);
          const way = next ? routeDir(next.s + 10, new V2()) : d;
          decal(posters, hit.p.clone().addScaledVector(along, 2.2), hit.n, 2.0, 2.2, 1.1, cellUV(along.dot(way) >= 0 ? WALL.hoggR : WALL.hoggL), 0.06);
        }
        n++;
      }
    }
  // in chalk, near where she first stands
  {
    const s = SIGHT.g1 - 14;
    const out = leftOf(routeDir(s)).multiplyScalar(1);
    const hit = wallHit(routeAt(s, new V2()).addScaledVector(out, 3.9), out, 9);
    if (hit) decal(posters, hit.p, hit.n, 1.6, 1.4, 0.7, cellUV(WALL.nishi), 0.07);
  }
  const pm = new THREE.MeshStandardMaterial({ map: wallAtlas, transparent: true, alphaTest: 0.03, depthWrite: false, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  scene.add(new THREE.Mesh(mergeGeometries(posters)!, pm));
  if (ivy.length) scene.add(new THREE.Mesh(mergeGeometries(ivy)!, leafMaterial(ivyTex, 0.02)));
  console.info('[drive] wall decals', n, 'posters', posters.length, 'creepers', ivy.length);
}

/** police barricades across the mouth of Lindsay Street, the amber lamp blinking, the tree behind */
function barricade() {
  const stripes = tex(256, 32, (g) => {
    for (let i = 0; i < 16; i++) (g.fillStyle = i % 2 ? '#111' : '#f0c419'), g.fillRect(i * 16, 0, 16, 32);
  });
  const M = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ roughness: 0.6, ...o });
  const board = M({ map: stripes });
  const leg = M({ color: '#2a2a2a', metalness: 0.4 });
  const sign = new THREE.PlaneGeometry(1.5, 0.75);
  const su = sign.getAttribute('uv');
  const [u0, v0, du, dv] = cellUV(WALL.closed);
  for (let i = 0; i < su.count; i++) su.setXY(i, u0 + su.getX(i) * du, v0 + su.getY(i) * dv);
  const signM = M({ map: wallAtlas });
  const g = new THREE.Group();
  for (const k of [-3.2, -0.6, 2.0]) {
    const b = new THREE.Group();
    const top = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.28, 0.05), board);
    top.position.y = 0.95;
    const low = top.clone();
    low.position.y = 0.45;
    b.add(top, low);
    for (const x of [-1.0, 1.0])
      for (const z of [-0.25, 0.25]) {
        const l = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.15, 0.05), leg);
        l.position.set(x, 0.55, z * 0.6);
        l.rotation.x = z > 0 ? -0.22 : 0.22;
        b.add(l);
      }
    b.position.set(k + rnd(-0.2, 0.2), 0, rnd(-0.4, 0.4));
    b.rotation.y = rnd(-0.12, 0.12);
    g.add(b);
  }
  const s = new THREE.Mesh(sign, signM);
  s.position.set(-0.6, 1.55, 0.05);
  g.add(s);
  const amber = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), new THREE.MeshBasicMaterial({ color: '#ffae2e', toneMapped: false }));
  amber.position.set(2.0, 1.2, 0);
  g.add(amber);
  barrier.amber = amber;
  // facing back towards Chowringhee
  g.position.set(mouth.p.x, 0, mouth.p.y);
  g.rotation.y = yawOf(mouth.d) + Math.PI;
  scene.add(g);
  g.updateMatrixWorld(true);
  const wp = amber.getWorldPosition(new V3());
  barrier.lamp = addLamp(wp, new THREE.Color('#ffae2e'), true, 2);
  for (let k = -6; k <= 6; k++) blocks.push({ p: mouth.p.clone().addScaledVector(mouth.n, k * 0.8), r: 0.6 });
}
const barrier = { amber: null as THREE.Mesh | null, lamp: null as Lamp | null };

/** the street's own carriers, asleep at the kerb: hand-pulled rickshaws on their shafts, cycle vans, handcarts */
function carts() {
  const place = (o: THREE.Object3D, s: number, side: 1 | -1) => {
    const r = roadAt(s);
    const p = sideAt(s, side * (r.half - 0.75));
    if (wallPush(p, 0.8)) return;
    o.position.set(p.x, 0, p.y);
    o.rotation.y = yawOf(routeDir(s)) + rnd(-0.2, 0.2) + (rnd() < 0.5 ? Math.PI : 0);
    shadowUnder(o, 0.62, 0.55);
    still.add(o);
    blocks.push({ p, r: 0.95 }, { p: p.clone().addScaledVector(routeDir(s), 1.0), r: 0.8 }, { p: p.clone().addScaledVector(routeDir(s), -1.0), r: 0.8 });
  };
  place(VEH.handcart(true), 252, 1);
  place(VEH.handcart(false), RS[BERTRAM] + 24, 1);
  place(VEH.handcart(true), RS[LINDSAY] - 30, -1);
  place(VEH.rickshaw(true), RLEN - 16, 1);
  place(VEH.rickshaw(false), 120, -1);
  place(VEH.rickshaw(true), 125, -1);
  place(VEH.rickshaw(false), RLEN - 21, 1);
  place(VEH.cycleVan(true), 326, 1);
  place(VEH.cycleVan(false), RS[PARK_OUT] + 96, 1);
  place(VEH.cycleVan(true), RS[BERTRAM] + 200, -1);
}

// the real light: the few lamps nearest the car
const lit = Array.from({ length: Q.lights }, () => {
  const l = new THREE.PointLight('#ffa552', 0, 28, 1.7);
  scene.add(l);
  return l;
});

/** reflections in the wet road: a streak down from every bright thing to the camera (lamps, tail-lamps) */
const streaks = (() => {
  const N = 30;
  const m = new THREE.ShaderMaterial({
    uniforms: { uNoise },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    vertexShader: /* glsl */ `
      varying vec2 vQ; varying vec2 vW; varying vec3 vC;
      void main(){ vQ = vec2(position.x + 0.5, position.z + 0.5); vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
        vW = wp.xz; vC = instanceColor; gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: /* glsl */ `
      varying vec2 vQ; varying vec2 vW; varying vec3 vC;
      ${NOISE}
      void main(){
        float x = (vQ.x - 0.5) * 2.0;
        float t = vQ.y - 0.3;
        float along = exp(-t * t / (t > 0.0 ? 0.12 : 0.02));
        float across = exp(-x * x * 5.0);
        float wet = 0.25 + 0.75 * wetAt(vW);
        float shimmer = 0.6 + 0.8 * n2(vW * vec2(6.0, 2.0));
        gl_FragColor = vec4(vC * along * across * wet * shimmer * 0.32, 1.0);
      }`,
  });
  const g = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const im = new THREE.InstancedMesh(g, m, N);
  im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(N * 3), 3);
  im.frustumCulled = false;
  im.count = 0;
  im.layers.set(NO_MIRROR);
  scene.add(im);
  return { im, N };
})();

/** slow banks of mist drifting across the road round the car */
const mist = (() => {
  const N = Q.mist;
  // (always the same draw of random numbers, so the street is the same street at every graphics level)
  const base = Array.from({ length: 420 }, () => [rnd(-40, 40), 0.3 + rnd() * rnd() * 5.5, rnd(-40, 80), rnd()]).slice(0, N);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(N * 3), 3));
  const m = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uColor: { value: new THREE.Color('#8496a0') }, uScale: { value: 400 }, uK: { value: 1 } },
    vertexShader: `uniform float uScale; varying float vA;
      void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); float d = -mv.z;
        vA = smoothstep(2.5, 9.0, d) * (1.0 - smoothstep(45.0, 80.0, d));
        gl_PointSize = 13.0 * uScale / max(d, 0.1); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform vec3 uColor; uniform float uK; varying float vA;
      void main(){ float r = length(gl_PointCoord - 0.5) * 2.0; float a = 1.0 - smoothstep(0.0, 1.0, r); a = a * a * 0.1 * vA * uK;
        if (a < 0.002) discard; gl_FragColor = vec4(uColor, a); }`,
  });
  const pts = new THREE.Points(g, m);
  pts.frustumCulled = false;
  pts.layers.set(NO_MIRROR);
  scene.add(pts);
  return { base, pts, m };
})();

/* ───────────────────────────── her ───────────────────────────── */

const ghost = {
  root: new THREE.Group(),
  a: 0, // how much of her there is (0: gone)
  want: 0,
  fadeK: 2,
  now: '' as '' | 'g1' | 'g2' | 'pace' | 'glass' | 'g3' | 'g4' | 'back',
  step: 0,
  done: new Set<string>(),
  p: new V2(),
  t: 0,
};
let woman: ReturnType<typeof makeWoman>;
/** the headlamps: 1 lit, 0 dead */
let headK = 1;
const smooth01 = (x: number) => ((x = clamp(x, 0, 1)), x * x * (3 - 2 * x));
/** how high the ground is there: only the Maidan is not level */
const groundAt = (p: THREE.Vector2) => field?.ground(p.x, p.y) ?? 0;
/** the middle of the Maidan's track, s metres along the way */
const trackAt = (s: number) => field.track[clamp(Math.round(s - RS[PARK_IN] + 6), 0, field.track.length - 1)];
function showGhost(id: typeof ghost.now, p: THREE.Vector2, yaw: number) {
  ghost.now = id;
  ghost.done.add(id);
  ghost.p.copy(p);
  ghost.root.position.set(p.x, groundAt(p) + 0.12, p.y);
  ghost.root.rotation.y = yaw;
  woman.st.reach = 0;
  woman.st.mouth = 0;
  woman.st.cut = -9;
  woman.st.fury = 0;
  woman.st.close = 0;
  ghost.root.visible = true;
  ghost.want = 1;
  ghost.t = 0;
  ghost.fadeK = 2;
}
function hideGhost(k = 2.2) {
  ghost.want = 0;
  ghost.fadeK = k;
}
const seen = (p: THREE.Vector2) => {
  const v = new V3(p.x, 1.2, p.y).project(camera);
  return v.z < 1 && Math.abs(v.x) < 0.95 && Math.abs(v.y) < 0.95;
};
function haunt(dt: number) {
  ghost.t += dt;
  ghost.a = damp(ghost.a, ghost.want, ghost.want > ghost.a ? 3 : ghost.fadeK, dt);
  if (ghost.a < 0.01 && ghost.want === 0) (ghost.root.visible = false), (ghost.now = '');
  const dist = car.p.distanceTo(ghost.p);
  const eye = camera.position.distanceTo(ghost.root.position);
  woman.tick(dt, T, ghost.a, 0.45 + 0.55 * fogAt(eye * 0.6), ghost.want === 0, eye, camera.position, innerHeight * renderer.getPixelRatio());
  // she looks at him: at the lens, wherever it is
  woman.st.look.copy(camera.position);
  const prog = st.prog;
  if (st.phase !== 'drive' && st.phase !== 'arrive') return;
  // she comes apart as the car reaches her, without a sound
  const gone = () => {
    if (ghost.want) woman.burst();
    hideGhost(5);
    ghost.now = '';
  };
  // the closer, the wider the mouth
  if (ghost.now && ghost.now !== 'glass') woman.st.mouth = damp(woman.st.mouth, clamp((24 - dist) / 14, 0, 1), 4, dt);
  // 1: under the lamp on Sudder Street: there, and then not
  if (!ghost.done.has('g1') && prog > SIGHT.g1 - 48) {
    const p = sideAt(SIGHT.g1, roadAt(SIGHT.g1).half - 0.75); // in the gutter, in front of the railing
    showGhost('g1', p, yawOf(routeDir(SIGHT.g1).negate()));
  }
  if (ghost.now === 'g1') {
    if (dist < 32 && seen(ghost.p) && !said.has('dv_k_alone')) (talkNow('dv_k_alone'), her.seen(0.7));
    if (dist < 9 || prog > SIGHT.g1 + 2) {
      // the lamp over her dies and catches as she goes
      const l = lampList.find((l) => Math.hypot(l.p.x - ghost.p.x, l.p.z - ghost.p.y) < 9 && l.on);
      if (l) l.dimUntil = T + 0.9;
      gone();
      if (said.has('dv_k_alone')) cue(1.2, () => talk('dv_a_who', 'dv_k_noone'));
    }
  }
  // 2: across Chowringhee in the headlamps; halfway over, she stops and turns her face to them
  if (!ghost.done.has('g2') && prog > SIGHT.g2 - 30) {
    const d = routeDir(SIGHT.g2);
    showGhost('g2', sideAt(SIGHT.g2, -4.6), yawOf(leftOf(d)));
    talkNow('dv_k_look');
    talk('dv_a_what', 'dv_k_crossing', 'dv_a_empty');
    her.seen();
    st.fear = 1;
  }
  if (ghost.now === 'g2') {
    const d = routeDir(SIGHT.g2);
    // (in lurches: a yard at once, and then nothing)
    const go = ghost.t < 2.6 ? (Math.sin(ghost.t * 7) > 0.2 ? 3.4 : 0.3) : 0;
    ghost.p.addScaledVector(leftOf(d), go * dt);
    ghost.root.position.set(ghost.p.x, 0, ghost.p.y);
    ghost.root.rotation.y = yawOf(leftOf(d)) + smooth01((ghost.t - 2.2) / 0.5) * (Math.PI / 2);
    if (dist < 7 || prog > SIGHT.g2 - 4 || ghost.t > 8) {
      gone();
      st.shake = Math.max(st.shake, 0.35);
    }
  }
  // 3: in the Maidan, out on the open grass on Aditi's side, keeping pace with the car
  if (!ghost.done.has('pace') && prog > SIGHT.pace) {
    showGhost('pace', sideAt(prog + 20, 7.6), 0);
    her.seen(0.8);
    her.radio(1.4);
    cue(1.6, () => talkNow('dv_k_again'));
    cue(2, () => talk('dv_a_cold'));
  }
  if (ghost.now === 'pace') {
    // ahead of the window, then level with it, then nowhere
    const s = Math.min(prog + lerp(20, 7, smooth01(ghost.t / 5)), RS[PARK_OUT]);
    ghost.p.copy(sideAt(s, 7.6 - 2.2 * smooth01(ghost.t / 5)));
    ghost.root.position.set(ghost.p.x, groundAt(ghost.p) + 0.12, ghost.p.y);
    ghost.root.rotation.y = yawOf(routeDir(s));
    if (ghost.t > 6.5 || prog > SIGHT.glass - 60) gone();
  }
  // 4: further in, where there is no light at all: she stands in the road. The headlamps fail, and she is nearer.
  // They fail again. The last time she is at the glass
  if (!ghost.done.has('glass') && prog > SIGHT.glass && car.vf > 1.5) {
    showGhost('glass', trackAt(prog + 40), 0);
    ghost.step = 0;
    woman.st.mouth = 0;
    her.seen();
    her.radio(3.4, 0.8);
  }
  if (ghost.now === 'glass') {
    const DARK = [1.1, 1.9, 2.6, 3.2]; // when the lamps go
    const FAR = [40, 27, 16, 8];
    const last = ghost.t > DARK[3];
    const n = DARK.filter((d) => ghost.t > d + 0.1).length;
    if (n > ghost.step) ghost.step = n;
    headK = last ? (ghost.t < DARK[3] + 0.42 ? 0 : 1) : DARK.some((d) => ghost.t > d && ghost.t < d + 0.2) ? 0 : Math.random() < 0.08 ? 0.5 : 1;
    const f = fwd(car.yaw, new V2());
    if (last && ghost.t > DARK[3] + 0.42) {
      // at the glass: in front of whoever is looking, inside or out
      if (ghost.step < 5) {
        ghost.step = 5;
        her.scream(0.8);
        st.shake = 0.9;
        st.hit = 0.6;
        st.fear = 1;
      }
      const u = ghost.t - DARK[3] - 0.42;
      const inside = view && !st.look;
      // over the bonnet, coming to the glass; from outside, up over the car's roof into the lens
      if (inside) ghost.p.copy(car.p).addScaledVector(f, 1.9 - 0.9 * smooth01(u / 0.35));
      else ghost.p.set(camera.position.x, camera.position.z).addScaledVector(f, (st.look ? -1 : 1) * (2.6 - 1.6 * smooth01(u / 0.35)));
      ghost.root.position.set(ghost.p.x, inside ? car.g - (view === 2 ? 0.2 : 0.29) : camera.position.y - 1.56, ghost.p.y);
      // (straight in front of the lens, clear of the mirror)
      const side = !inside ? 0 : view === 2 ? 0.36 : 0.27;
      ghost.root.position.x -= Math.cos(car.yaw) * side;
      ghost.root.position.z += Math.sin(car.yaw) * side;
      ghost.root.rotation.y = car.yaw + (st.look ? 0 : Math.PI);
      ghost.a = 1;
      woman.st.mouth = 1;
      woman.st.reach = 1;
      woman.st.fury = 1;
      woman.st.close = inside ? 1 : 0;
      woman.st.cut = inside ? car.g + 1.09 : -9;
      if (u > 0.95) {
        headK = 1;
        gone();
        woman.st.reach = 0;
        cue(1.5, () => (her.roof(), (st.shake = Math.max(st.shake, 0.5))));
        cue(3.2, () => talkNow('dv_k_stare'));
      }
    } else {
      const s = Math.min(prog + FAR[Math.min(n, 3)], RLEN);
      if (n < 4) ghost.p.copy(trackAt(s));
      ghost.root.position.set(ghost.p.x, groundAt(ghost.p) + 0.12, ghost.p.y);
      ghost.root.rotation.y = yawOf(routeDir(s).negate());
      woman.st.reach = damp(woman.st.reach, n / 4, 6, dt);
      woman.st.mouth = n / 5;
      if (n === 4) ghost.a = 0;
    }
  }
  // 5: at the corner of Bertram Street, as if waiting for them, her face following the car round
  if (!ghost.done.has('g3') && prog > SIGHT.g3 - 46) {
    const p = sideAt(SIGHT.g3, -(roadAt(SIGHT.g3).half - 0.5));
    showGhost('g3', p, yawOf(routeDir(RS[BERTRAM] + 10)));
  }
  if (ghost.now === 'g3' && (dist < 8.5 || prog > SIGHT.g3 + 1)) {
    gone();
    cue(0.8, () => talk('dv_a_quiet', 'dv_k_sleep', 'dv_a_seeing', 'dv_k_road'));
  }
  // between them: looking back (C), she is in the road behind the car, once
  if (st.look && !ghost.done.has('back') && ghost.done.has('g2') && !ghost.done.has('g3') && !ghost.now && st.lookT > 0.5) {
    const s = clamp(prog - 15, 0, RLEN);
    showGhost('back', laneAt(s, 0.3), yawOf(routeDir(s)));
    ghost.a = 0.9;
    her.seen(0.8);
    st.fear = 1;
  }
  if (ghost.now === 'back' && st.look) {
    // the car drives on and she is no further off: nearer, each time the eye blinks
    const near = Math.min(3, Math.floor(ghost.t / 0.55));
    const f = new V2(Math.sin(car.yaw), Math.cos(car.yaw));
    ghost.p.copy(car.p).addScaledVector(f, -[10, 7.5, 5.4, 3.9][near]);
    ghost.root.position.set(ghost.p.x, groundAt(ghost.p), ghost.p.y);
    ghost.root.rotation.y = car.yaw;
    woman.st.reach = near / 3;
  }
  if (ghost.now === 'back' && !st.look) {
    woman.st.reach = 0;
    ghost.a = 0;
    hideGhost(20);
  }
  // 6: under the clock, at the market's arch, facing the road; Kabir asks on the way in, and she is gone before they stop
  if (!ghost.done.has('g4') && prog > RLEN - 110) {
    const p = sideAt(SIGHT.g4, 1.6); // in the road itself, where they must stop
    showGhost('g4', p, yawOf(routeDir(SIGHT.g4).negate()));
  }
  if (ghost.now === 'g4') {
    if ((dist < 50 && seen(ghost.p)) || prog > RLEN - 45) {
      if (!said.has('dv_k_hair')) {
        if (queue.includes('dv_a_tower')) queue.splice(queue.indexOf('dv_a_tower'), 1);
        talkNow('dv_k_hair');
        queue.splice(1, 0, 'dv_a_how');
        st.fear = 1;
      }
    }
    if (dist < 17) gone();
  }
  if (ghost.now && ghost.now !== 'back' && ghost.a > 0.3 && dist < 40) {
    st.fear = Math.max(st.fear, 0.6);
  }
}

/* ───────────────────────────── the way: arrows at the turns, the light at the market ───────────────────────────── */

const arrowTex = tex(256, 128, (x) => {
  x.fillStyle = '#f2c45a';
  for (let i = 0; i < 3; i++) {
    x.beginPath();
    const o = 28 + i * 70;
    x.moveTo(o, 18);
    x.lineTo(o + 46, 64);
    x.lineTo(o, 110);
    x.lineTo(o + 18, 110);
    x.lineTo(o + 64, 64);
    x.lineTo(o + 18, 18);
    x.fill();
  }
});
const arrows = TURNS.filter((t) => !t.closed).map((t) => {
  const m = new THREE.MeshBasicMaterial({ map: arrowTex, transparent: true, opacity: 0, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, fog: false });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.6), m);
  if (t.dir < 0) mesh.scale.x = -1;
  // over the far side of the junction, facing the car as it comes
  const din = routeDir(t.s - 14, new V2(), 1);
  const at = routeAt(t.s, new V2()).addScaledVector(din, 7);
  mesh.position.set(at.x, 3.4, at.y);
  mesh.rotation.y = yawOf(din) + Math.PI;
  scene.add(mesh);
  return { mesh, m, t };
});
/** where the drive ends: in front of the clock tower */
const beacon = { end: routeAt(RLEN) };

/* ───────────────────────────── the minimap ───────────────────────────── */

const [BX0, BY0, BX1, BY1] = plan.bounds as number[];
const PX = 2; // pixels a metre, on the big plan
let planPolyFn: ((ring: number[][]) => void) | null = null;
function planPoly(ring: number[][]) {
  planPolyFn?.(ring);
}
const planCanvas = (() => {
  const c = document.createElement('canvas');
  c.width = (BX1 - BX0) * PX;
  c.height = (BY1 - BY0) * PX;
  const x = c.getContext('2d')!;
  const to = (bx: number, by: number): [number, number] => [(bx - BX0) * PX, (BY1 - by) * PX];
  x.fillStyle = '#0c1417';
  x.fillRect(0, 0, c.width, c.height);
  const poly = (ring: number[][], fill: string, stroke?: string) => {
    x.beginPath();
    ring.forEach(([a, b], i) => (i ? x.lineTo(...to(a, b)) : x.moveTo(...to(a, b))));
    x.closePath();
    x.fillStyle = fill;
    x.fill();
    if (stroke) (x.strokeStyle = stroke), (x.lineWidth = 1.5), x.stroke();
  };
  for (const p of plan.parks as number[][][]) poly(p, '#16271f');
  x.lineCap = 'round';
  x.lineJoin = 'round';
  for (const r of plan.roads as { p: number[][]; w: number }[]) {
    x.beginPath();
    r.p.forEach(([a, b], i) => (i ? x.lineTo(...to(a, b)) : x.moveTo(...to(a, b))));
    x.strokeStyle = '#46565d';
    x.lineWidth = Math.max(3, r.w * PX);
    x.stroke();
  }
  // the Maidan as it is tonight: grass from edge to edge
  poly(maidan.field, '#16271f');
  for (const b of plan.blds as number[][][]) if (!inField(B(b[0][0], b[0][1]))) poly(b, '#1b252a', '#2a383e');
  planPolyFn = (ring) => poly(ring, '#1b252a', '#2a383e');
  return c;
})();
const mctx = mini.getContext('2d')!;
function drawMini() {
  const W = mini.width;
  const S = 2.1; // screen pixels a metre
  mctx.save();
  mctx.clearRect(0, 0, W, W);
  mctx.beginPath();
  mctx.arc(W / 2, W / 2, W / 2, 0, Math.PI * 2);
  mctx.clip();
  mctx.fillStyle = '#0c1417';
  mctx.fillRect(0, 0, W, W);
  mctx.translate(W / 2, W / 2 + W * 0.12);
  // heading up: the car's direction on the plan is (sin yaw, cos yaw) in pixels (x right, y down = south)
  const f = fwd(car.yaw);
  mctx.rotate(-Math.PI / 2 - Math.atan2(f.y, f.x));
  mctx.scale(S / PX, S / PX);
  mctx.translate(-(car.p.x - BX0) * PX, -(BY1 + car.p.y) * PX);
  mctx.drawImage(planCanvas, 0, 0);
  // the way, from here to the market (straight into Lindsay Street, until the map learns it is shut)
  const here = project(car.p);
  const P = (v: THREE.Vector2) => [(v.x - BX0) * PX, (BY1 + v.y) * PX] as const;
  const way = st.reroute < 0 ? PLAN_A : R;
  mctx.beginPath();
  if (here.d > 10) mctx.moveTo(...P(car.p)), mctx.lineTo(...P(routeAt(here.s)));
  else mctx.moveTo(...P(routeAt(here.s)));
  const i0 = seg(here.s) + 1;
  for (let i = i0; i < way.length; i++) mctx.lineTo(...P(way[i]));
  mctx.strokeStyle = '#f2c45a';
  mctx.lineWidth = 7;
  mctx.lineCap = 'round';
  mctx.lineJoin = 'round';
  mctx.stroke();
  // the shut junction: a red bar once the map knows
  if (st.reroute >= 0) {
    mctx.strokeStyle = '#e0503c';
    mctx.lineWidth = 9;
    mctx.beginPath();
    mctx.moveTo(...P(mouth.p.clone().addScaledVector(mouth.n, 5)));
    mctx.lineTo(...P(mouth.p.clone().addScaledVector(mouth.n, -5)));
    mctx.stroke();
  }
  mctx.restore();
  // the market: a marker (clamped to the rim when it is off the map)
  {
    const rel = new V2(beacon.end.x - car.p.x, beacon.end.y - car.p.y);
    const ang = -Math.PI / 2 - Math.atan2(f.y, f.x);
    let mx = W / 2 + (rel.x * Math.cos(ang) - rel.y * Math.sin(ang)) * S;
    let my = W / 2 + W * 0.12 + (rel.x * Math.sin(ang) + rel.y * Math.cos(ang)) * S;
    const dd = Math.hypot(mx - W / 2, my - W / 2);
    const rim = W / 2 - 22;
    if (dd > rim) (mx = W / 2 + ((mx - W / 2) * rim) / dd), (my = W / 2 + ((my - W / 2) * rim) / dd);
    mctx.fillStyle = '#f2c45a';
    mctx.strokeStyle = '#0c1417';
    mctx.lineWidth = 3;
    mctx.beginPath();
    mctx.arc(mx, my, 15, 0, Math.PI * 2);
    mctx.fill();
    mctx.stroke();
    mctx.lineWidth = 2.5;
    mctx.beginPath();
    mctx.moveTo(mx, my);
    mctx.lineTo(mx, my - 9);
    mctx.moveTo(mx, my);
    mctx.lineTo(mx + 6, my + 2);
    mctx.stroke();
  }
  // the car: an arrow in the middle
  mctx.save();
  mctx.translate(W / 2, W / 2 + W * 0.12);
  mctx.fillStyle = '#eef6f6';
  mctx.strokeStyle = '#0c1417';
  mctx.lineWidth = 3;
  mctx.beginPath();
  mctx.moveTo(0, -16);
  mctx.lineTo(11, 12);
  mctx.lineTo(0, 6);
  mctx.lineTo(-11, 12);
  mctx.closePath();
  mctx.fill();
  mctx.stroke();
  mctx.restore();
  // north
  const na = -Math.PI / 2 - Math.atan2(f.y, f.x);
  mctx.font = '500 20px "IBM Plex Mono", monospace';
  mctx.fillStyle = '#cfe3e4';
  mctx.textAlign = 'center';
  mctx.textBaseline = 'middle';
  mctx.fillText('N', W / 2 + Math.sin(na) * (W / 2 - 16), W / 2 - Math.cos(na) * (W / 2 - 16));
}

/* ───────────────────────────── sound ───────────────────────────── */

function horn(f1: number, f2: number, dur: number, gain: number) {
  const ctx = audio.ctx;
  if (!ctx) return;
  const t = ctx.currentTime;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(gain, t + 0.04);
  g.gain.setValueAtTime(gain, t + dur);
  g.gain.linearRampToValueAtTime(0, t + dur + 0.15);
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 2300;
  lp.connect(g).connect(audio.buses.effects);
  for (const f of [f1, f2, f1 * 1.006]) {
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = f;
    o.connect(lp);
    o.start(t);
    o.stop(t + dur + 0.25);
  }
}
const carHorn = () => horn(415, 523, 0.32, 0.09);
function crash(k: number) {
  const ctx = audio.ctx;
  if (!ctx) return;
  const t = ctx.currentTime;
  audio.burst(t, 0.3, 0.55 * k, { type: 'lowpass', f: 380 }, audio.buses.effects, true);
  audio.burst(t + 0.01, 0.14, 0.35 * k, { type: 'bandpass', f: 1600, q: 2 }, audio.buses.effects);
  for (let i = 0; i < 5; i++) audio.tone(2400 + Math.random() * 2600, 'triangle', t + 0.05 + i * 0.04, 0.002, 0.03 * k, 0.15, audio.buses.effects);
}
/** a wheel down a pothole: the thump through the body, water slapping up */
function thud(k: number) {
  const ctx = audio.ctx;
  if (!ctx) return;
  const t = ctx.currentTime;
  audio.burst(t, 0.18, 0.5 * k, { type: 'lowpass', f: 160 }, audio.buses.effects, true);
  audio.burst(t + 0.02, 0.22, 0.12 * k, { type: 'bandpass', f: 900, q: 1.2 }, audio.buses.effects);
}

/** the storm over the river: a crack if it is near, then the long roll */
function thunder(near: number, delay: number) {
  const ctx = audio.ctx;
  if (!ctx || st.phase === 'title') return;
  const t = ctx.currentTime + delay;
  const out = audio.buses.effects;
  if (near > 0.7) audio.burst(t, 0.35, 0.3 * near, { type: 'lowpass', f: 1400 }, out);
  for (let k = 0, at = 0; k < 6; k++, at += 0.25 + Math.random() * 0.6) audio.burst(t + 0.08 + at, 1.3 + Math.random(), (0.6 * near * (1 - k * 0.13)) as number, { type: 'lowpass', f: 90 + 130 * near * Math.random() }, out, true);
}

// the moon hangs behind the market's tower, off its shoulder, as the lens finds it on arriving
const sky = (() => {
  const end = routeAt(RLEN - 10);
  const away = end.clone().sub(TOWER).normalize();
  const eye = new V3(end.x + away.x * 7, 4.2, end.y + away.y * 7);
  const at = new V3(TOWER.x - away.y * 2.7, 23.2, TOWER.y + away.x * 2.7);
  return makeSky({ scene, fog: FOG, hemi, light: moon, moon: at.sub(eye), gentle: loadSettings().reducedFlashing, detail: { low: 3, medium: 4, high: 5, ultra: 6 }[quality.grade], thunder });
})();

const skyline = makeSkyline(scene, FOG);
let field: ReturnType<typeof makeField>;
let marks: ReturnType<typeof makeLandmarks>;

/* ───────────────────────────── words ───────────────────────────── */

let subUntil = 0;
function say(who: string, said: string, en: string, secs: number) {
  subs.innerHTML = '';
  for (const [cls, text] of [['who', who], ['said', said], ['en', en]]) {
    const d = document.createElement('div');
    d.className = cls;
    d.textContent = text;
    subs.appendChild(d);
  }
  subs.classList.add('on');
  subUntil = T + secs;
}
const K = 'KABIR';
const A = 'ADITI';
const LINES: Record<string, [string, string, string]> = {
  dv_a_sudder: [A, 'সদর স্ট্রিট ধরে সোজা চল, তারপর চৌরঙ্গী।', 'Straight down Sudder Street, then Chowringhee.'],
  dv_k_day: [K, 'দিনের বেলা এই রাস্তায় পা ফেলার জায়গা থাকে না।', "In the daytime you can't find room to put your foot down on this street."],
  dv_a_city: [A, 'মা বলত, রাত তিনটের পর শহরটা আর আমাদের থাকে না।', 'Ma used to say after three at night, the city stops being ours.'],
  dv_k_alone: [K, 'এত রাতে... ও একা দাঁড়িয়ে কী করছে?', "At this hour... what's she doing, standing there alone?"],
  dv_a_who: [A, 'কে? কোথায়?', 'Who? Where?'],
  dv_k_noone: [K, 'না... কেউ না। ভুল দেখলাম।', 'No... nobody. I saw wrong.'],
  dv_a_right: [A, 'এখান থেকে ডানদিকে।', 'Right, here.'],
  dv_k_look: [K, 'সামনে!', 'Look out!'],
  dv_a_what: [A, 'কী হলো?', 'What is it?'],
  dv_k_crossing: [K, 'একজন মহিলা... রাস্তা পার হচ্ছিল।', 'A woman... she was crossing the road.'],
  dv_a_empty: [A, 'কবীর... রাস্তায় কেউ নেই।', "Kabir... there's no one on the road."],
  dv_k_tree: [K, 'যাহ্... গাছ পড়ে রাস্তা বন্ধ।', "Damn... a tree's come down. It's shut."],
  dv_a_maidan: [A, 'সোজা চল। তারপর বাঁদিকে, ময়দানের ভেতর দিয়ে ঘুরে যাব।', "Keep going. Then left; we'll go round through the Maidan."],
  dv_a_bend: [A, 'আস্তে... সামনে বাঁক আছে।', "Slow... there's a bend ahead."],
  dv_k_dark: [K, 'ময়দানে আজ একটাও আলো নেই কেন?', "Why isn't there a single light in the Maidan tonight?"],
  dv_a_cold: [A, 'গাড়ির ভেতরটা হঠাৎ এত ঠান্ডা হয়ে গেল কেন?', 'Why has it gone so cold in the car?'],
  dv_k_again: [K, 'আবার ও... সেই একই মহিলা।', 'Her again... the same woman.'],
  dv_k_stare: [K, 'ও সোজা আমার দিকে তাকিয়ে ছিল।', 'She was looking straight at me.'],
  dv_a_espl: [A, 'এসপ্ল্যানেড। এবার ডানদিকে।', 'Esplanade. Right, now.'],
  dv_a_bertram: [A, 'ডানদিকে... তারপর বার্ট্রাম স্ট্রিট দিয়ে নিচে।', 'Right... then down Bertram Street.'],
  dv_a_quiet: [A, 'তুই হঠাৎ চুপ করে গেলি কেন?', 'Why have you gone so quiet?'],
  dv_k_sleep: [K, 'ঘুম হয়নি, তাই।', "Haven't slept, that's all."],
  dv_a_seeing: [A, 'তুই কিছু দেখছিস, তাই না?', "You're seeing something, aren't you?"],
  dv_k_road: [K, 'রাস্তা দেখছি, অদিতি।', "I'm watching the road, Aditi."],
  dv_a_left: [A, 'বাঁদিকে। ওটাই হগ মার্কেট।', "Left. That's Hogg Market."],
  dv_a_tower: [A, 'ওই যে... ঘড়িটা।', 'There... the clock.'],
  dv_k_time: [K, 'তিনটে চোদ্দ।', 'Three fourteen.'],
  dv_k_hair: [K, 'অদিতি... তোর মায়ের চুল কি খুব লম্বা ছিল?', "Aditi... did your mother have very long hair?"],
  dv_a_how: [A, 'তুই কী করে জানলি?', 'How do you know that?'],
  dv_a_easy: [A, 'আস্তে, কবীর!', 'Easy, Kabir!'],
  dv_k_roads: [K, 'এই রাস্তা কোনোদিন সারাবে না।', "They'll never fix this road."],
  dv_a_wrong: [A, 'ভুল রাস্তা, কবীর। ঘুরিয়ে নে।', 'Wrong way, Kabir. Turn round.'],
};
/** how long a line holds the screen: the take's length (the takes run about 5.3 Bengali letters a second, signs not counted) */
const secsOf = (id: string) => sound.dur(id) ?? Math.max(1.3, [...LINES[id][1]].filter((c) => /\p{L}/u.test(c)).length / 6.6 + 0.6);
const said = new Set<string>();
const queue: string[] = [];
let busyUntil = 0;
/** lines, in order, each when the one before has finished */
function talk(...ids: string[]) {
  for (const id of ids) if (!said.has(id) && !queue.includes(id)) queue.push(id);
}
/** a line now, cutting in */
function talkNow(id: string) {
  if (said.has(id)) return;
  const i = queue.indexOf(id);
  if (i >= 0) queue.splice(i, 1);
  queue.unshift(id);
  busyUntil = 0;
}
function line(id: string) {
  said.add(id);
  const [who, bn, en] = LINES[id];
  const secs = secsOf(id);
  sound.voice(id, { gain: 1.4 });
  say(who, bn, en, secs);
  busyUntil = T + secs + 0.45;
}
const cues: { at: number; fn: () => void }[] = [];
const cue = (delay: number, fn: () => void) => cues.push({ at: T + delay, fn });
let objNow = '';
function objective(text: string) {
  if (text === objNow) return;
  objNow = text;
  objText.textContent = text;
  objEl.classList.remove('new');
  void objEl.offsetWidth;
  objEl.classList.add('new');
}

/* ───────────────────────────── input ───────────────────────────── */

const held = new Set<string>();
addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  held.add(e.code);
  if (st.phase !== 'drive') return;
  if (e.code === 'KeyH') carHorn();
  if (e.code === 'KeyR') resetToRoad();
  if (e.code === 'KeyV') nextView();
});
addEventListener('keyup', (e) => held.delete(e.code));
addEventListener('blur', () => held.clear());
const key = (...c: string[]) => c.some((k) => held.has(k));
// phones: the left thumb steers; the pedals and the rest are buttons on the right
touchpad({
  stick: 'steer',
  buttons: [
    { label: 'HAND', code: 'Space' },
    { label: 'BRAKE', code: 'KeyS' },
    { label: 'GAS', code: 'KeyW', big: true },
    { label: 'HORN', code: 'KeyH' },
    { label: 'ROAD', code: 'KeyR' },
    { label: 'BACK', code: 'KeyC' },
    { label: 'VIEW', code: 'KeyV' },
  ],
  help: 'LEFT THUMB — STEER · GAS — DRIVE · BRAKE — BRAKE, REVERSE<br />HAND — HANDBRAKE · BACK — LOOK BACK · VIEW — CHANGE THE CAMERA<br />HORN · ROAD — BACK ON THE ROAD',
  text: { hint: 'LEFT THUMB — STEER · GAS · BRAKE · HAND — HANDBRAKE · VIEW — CHANGE THE CAMERA' },
  active: () => st.phase === 'drive',
});

/* ───────────────────────────── state ───────────────────────────── */

let T = 0;
const st = {
  phase: 'title' as 'title' | 'drive' | 'arrive' | 'end',
  prog: 0,
  off: 0,
  offT: 0,
  shake: 0,
  hit: 0,
  fear: 0,
  easyAt: -99,
  slamAt: -99,
  holes: 0,
  arriveAt: -1,
  reroute: -1,
  look: false,
  lookT: 0,
};

function resetToRoad() {
  const h = project(car.p);
  const s = clamp(h.s, 4, RLEN - 4);
  laneAt(s, 1, car.p);
  car.yaw = yawOf(routeDir(s));
  car.vel.set(0, 0);
  car.vf = 0;
}

/* ───────────────────────────── the car, driven ───────────────────────────── */

/** how broken the road is here, 0 (smooth) to 1 (rutted, patched): value noise on the ground, like the tarmac's */
const h2 = (x: number, y: number) => {
  const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return v - Math.floor(v);
};
function n2(x: number, y: number) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  let fx = x - ix;
  let fy = y - iy;
  fx = fx * fx * (3 - 2 * fx);
  fy = fy * fy * (3 - 2 * fy);
  return lerp(lerp(h2(ix, iy), h2(ix + 1, iy), fx), lerp(h2(ix, iy + 1), h2(ix + 1, iy + 1), fx), fy);
}
const roughAt = (p: THREE.Vector2) => clamp(n2(p.x * 0.06, p.y * 0.06) * 1.6 - 0.35, 0, 1);
const L = 2.5;
const VMAX = 13.6; // ~48 km/h flat out: an old saloon on wet city streets
const _f = new V2();
const _l = new V2();
const CIRCLES = [-1.45, 0, 1.45];
/** where the wheels are: ahead, to the left */
const WHEELS = [[1.25, 0.72], [1.25, -0.72], [-1.2, 0.72], [-1.2, -0.72]] as const;
function drive(dt: number) {
  const auto = st.phase !== 'drive';
  const thr = auto ? 0 : key('KeyW', 'ArrowUp') ? 1 : 0;
  const brk = auto ? 1 : key('KeyS', 'ArrowDown') ? 1 : 0;
  const hb = !auto && key('Space');
  const grass = inField(car.p);
  const steerIn = auto ? 0 : (key('KeyA', 'ArrowLeft') ? 1 : 0) - (key('KeyD', 'ArrowRight') ? 1 : 0);
  fwd(car.yaw, _f);
  let vf = car.vel.dot(_f);
  _l.copy(car.vel).addScaledVector(_f, -vf);
  const a0 = vf;
  if (thr) vf += vf < -0.3 ? 16 * dt : 6.4 * (1 - Math.max(0, vf) / (grass ? VMAX * 0.84 : VMAX)) * dt;
  if (brk) vf = vf > 0.3 ? vf - (auto ? 7 : 15) * dt : Math.max(vf - 4.5 * dt, auto ? 0 : -6);
  if (!thr && !brk) vf -= Math.sign(vf) * Math.min(Math.abs(vf), 1.1 * dt);
  vf -= vf * 0.04 * dt;
  if (hb) vf -= Math.sign(vf) * Math.min(Math.abs(vf), 5 * dt);
  // the road is wet: the tail lets go a little more than it would dry
  _l.multiplyScalar(Math.exp(-(hb ? 1.1 : grass ? 4 : 6.5) * dt));
  const maxSteer = lerp(0.62, 0.15, clamp(Math.abs(vf) / 24, 0, 1));
  car.steer = damp(car.steer, steerIn * maxSteer, 7, dt);
  const yaw0 = car.yaw;
  car.yaw += (vf / L) * Math.tan(car.steer) * (hb ? 1.45 : 1) * dt;
  car.yawRate = damp(car.yawRate, (car.yaw - yaw0) / Math.max(dt, 1e-4), 8, dt);
  fwd(car.yaw, _f);
  car.vel.copy(_f).multiplyScalar(vf).add(_l);
  car.p.addScaledVector(car.vel, dt);
  car.vf = vf;
  // walls: three circles down the car's length
  for (const k of CIRCLES) {
    const c = new V2().copy(car.p).addScaledVector(_f, k);
    const push = wallPush(c, 0.98);
    if (push) bump(push);
    const rp = railPush(c, 0.95);
    if (rp) bump(rp);
    // the barricade, the fallen tree, carts
    for (const b of blocks) {
      if (Math.abs(b.p.x - c.x) > 3 || Math.abs(b.p.y - c.y) > 3) continue;
      const d = c.distanceTo(b.p);
      if (d < b.r + 0.95 && d > 1e-3) bump(c.clone().sub(b.p).normalize().multiplyScalar(b.r + 0.95 - d));
    }
  }
  // other cars
  for (const v of traffic) {
    if (Math.abs(v.p.x - car.p.x) > 8 || Math.abs(v.p.y - car.p.y) > 8) continue;
    const vfw = fwd(v.yaw, new V2());
    for (const k of CIRCLES)
      for (const j of [-1.2, 1.2]) {
        const a = new V2().copy(car.p).addScaledVector(_f, k);
        const b = new V2().copy(v.p).addScaledVector(vfw, j);
        const d = a.distanceTo(b);
        if (d < 2.0 && d > 1e-3) {
          bump(a.sub(b).normalize().multiplyScalar(2.0 - d));
          if (v.dir < 0) v.stopT = 2.5;
        }
      }
  }
  // potholes: any wheel through one
  const lft = leftOf(_f, new V2());
  for (const h of holes) {
    if (Math.abs(h.p.x - car.p.x) > 4 || Math.abs(h.p.y - car.p.y) > 4 || T - h.hitT < 0.5) continue;
    for (const [a, b] of WHEELS) {
      const w = new V2().copy(car.p).addScaledVector(_f, a).addScaledVector(lft, b);
      if (w.distanceTo(h.p) > h.r * 0.85) continue;
      h.hitT = T;
      const k = clamp(Math.abs(vf) / 12, 0.15, 1);
      car.bv -= 1.3 * k;
      car.pitch += (a > 0 ? 0.035 : -0.025) * k;
      car.vel.multiplyScalar(1 - 0.07 * k);
      st.shake = Math.max(st.shake, 0.32 * k);
      st.hit = Math.max(st.hit, 0.3 * k);
      thud(k);
      st.holes++;
      if (st.phase === 'drive') {
        if (k > 0.7 && T - st.easyAt > 25) {
          st.easyAt = T;
          said.delete('dv_a_easy');
          talkNow('dv_a_easy');
        } else if (st.holes >= 2) talk('dv_k_roads');
      }
      break;
    }
  }
  // the speed breakers: each axle climbs and drops; taken fast, it leaves its springs
  {
    const hf = humpAt(humps, car.p.x + _f.x * 1.25, car.p.y + _f.y * 1.25);
    const hr = humpAt(humps, car.p.x - _f.x * 1.2, car.p.y - _f.y * 1.2);
    const rise = (hf + hr - car.hf - car.hr) / Math.max(dt, 1e-3);
    const hit = (hf > 0 && car.hf === 0) || (hr > 0 && car.hr === 0);
    if (hit && Math.abs(vf) > 2) {
      const k = clamp(Math.abs(vf) / 11, 0.15, 1);
      thud(0.9 * k);
      st.shake = Math.max(st.shake, 0.5 * k * k);
      car.vel.multiplyScalar(1 - 0.12 * k);
      if (k > 0.75 && T - st.easyAt > 25 && st.phase === 'drive') {
        st.easyAt = T;
        said.delete('dv_a_easy');
        talkNow('dv_a_easy');
      }
    }
    car.bv += clamp(rise * 0.09, -0.5, 0.5) * clamp(Math.abs(vf) / 8, 0, 1);
    car.hf = hf;
    car.hr = hr;
  }
  // broken stretches: the odd jolt through the wheels (and a knock you hear)
  car.rough = damp(car.rough, grass ? 0.5 : roughAt(car.p), 3, dt);
  const sk = clamp(Math.abs(vf) / 10, 0, 1);
  if (!grass && car.rough > 0.45 && Math.random() < dt * 2.2 * sk * car.rough) {
    car.bv -= (0.25 + 0.35 * Math.random()) * sk;
    car.pitch += (Math.random() - 0.5) * 0.012 * sk;
    if (sk > 0.5 && Math.random() < 0.4) thud(0.2 * sk);
  }
  // the Maidan: every wheel finds its own ground. The car tips with it at once; the body follows on its springs,
  // late, and goes on nodding
  {
    const L2 = leftOf(_f, new V2());
    const h = grass || car.g ? WHEELS.map(([a, b]) => field.ground(car.p.x + _f.x * a + L2.x * b, car.p.y + _f.y * a + L2.y * b)) : [0, 0, 0, 0];
    const g = (h[0] + h[1] + h[2] + h[3]) / 4;
    const gp = Math.atan2((h[0] + h[1] - h[2] - h[3]) / 2, 2.45);
    const gl = Math.atan2((h[0] + h[2] - h[1] - h[3]) / 2, 1.44);
    const by = clamp(g - car.g, -0.1, 0.1);
    car.by -= by * 0.9;
    car.bp -= clamp(gp - car.gp, -0.08, 0.08) * 0.6;
    car.br -= clamp(gl - car.gl, -0.08, 0.08) * 0.6;
    car.g = g;
    car.gp = gp;
    car.gl = gl;
    WHEELS.forEach(([a, b], i) => (car.wh[i] = h[i] - g - Math.tan(gp) * a - Math.tan(gl) * b));
    if (grass) {
      // uphill it labours, down it runs; off the track the tussocks hold it back
      car.vel.addScaledVector(_f, -9.8 * Math.sin(gp) * 0.35 * dt);
      car.vel.multiplyScalar(1 - 0.35 * smooth01((field.offTrack(car.p) - 1.6) / 2) * dt);
      // the springs come to their stops
      const slam = Math.abs(by) / Math.max(dt, 1e-3);
      if (slam > 0.95 && T - st.slamAt > 0.35) {
        st.slamAt = T;
        const k = clamp((slam - 0.6) / 1.4, 0.2, 1);
        thud(0.55 * k);
        st.shake = Math.max(st.shake, 0.3 * k);
      }
    }
  }
  // the map's edge
  car.p.x = clamp(car.p.x, BX0 + 5, BX1 - 5);
  car.p.y = clamp(car.p.y, -BY1 + 5, -BY0 - 5);
  // the body leans with the turn, dips under the brakes, bounces on its springs
  const acc = (vf - a0) / Math.max(dt, 1e-3);
  car.pitch = damp(car.pitch, clamp(-acc * 0.004, -0.05, 0.05), 6, dt);
  car.roll = damp(car.roll, clamp(-((vf * vf) / L) * Math.tan(car.steer) * 0.0035, -0.07, 0.07), 5, dt);
  car.bv += (-car.by * 170 - car.bv * 11) * dt;
  car.by = clamp(car.by + car.bv * dt, -0.13, 0.13);
  car.bpv += (-car.bp * 120 - car.bpv * 7) * dt;
  car.bp = clamp(car.bp + car.bpv * dt, -0.075, 0.075);
  car.brv += (-car.br * 105 - car.brv * 6.5) * dt;
  car.br = clamp(car.br + car.brv * dt, -0.085, 0.085);
  car.spin += (vf * dt) / 0.3;
  car.d += car.vel.length() * dt;
}
/** pushed out of something: lose the speed into it, and feel it if it was hard */
function bump(push: THREE.Vector2) {
  car.p.add(push);
  const n = push.clone().normalize();
  const vn = car.vel.dot(n);
  if (vn >= 0) return;
  car.vel.addScaledVector(n, -vn * 1.25);
  const k = -vn;
  if (k > 3) {
    st.shake = Math.max(st.shake, Math.min(1, k / 12));
    crash(Math.min(1, k / 14));
    if (k > 6 && T - st.easyAt > 14 && st.phase === 'drive') {
      st.easyAt = T;
      said.delete('dv_a_easy');
      talkNow('dv_a_easy');
    }
  }
}

/* ───────────────────────────── one frame ───────────────────────────── */

const camPos = new V3();
const camLook = new V3();
let camInit = false;
/** the camera: 0 behind the car, 1 over the dashboard, 2 from the driver's seat. Nobody is ever seen in the car, from any of them */
let view: 0 | 1 | 2 = 0;
let viewWas = 0;
/** the ground's height as the camera behind takes it */
let camG = 0;
let bounce = 0;
const VIEWS = ['THIRD PERSON', 'INSIDE THE CAR', 'FIRST PERSON'];
const viewName = viewEl.querySelector('b')!;
// (not kept in focus: SPACE is the handbrake, not a click)
viewEl.addEventListener('click', () => (viewEl.blur(), st.phase === 'drive' && nextView()));
function nextView() {
  view = ((view + 1) % 3) as 0 | 1 | 2;
  viewName.textContent = VIEWS[view];
}
const _eul = new THREE.Euler(0, 0, 0, 'YXZ');
let lookWas = false;
const _m4 = new THREE.Matrix4();
const _qq = new THREE.Quaternion();
const _c = new THREE.Color();
function tick(dt: number) {
  T += dt;
  street.windT.value = T;
  for (let i = cues.length - 1; i >= 0; i--)
    if (T >= cues[i].at) {
      const c = cues[i];
      cues.splice(i, 1);
      c.fn();
    }
  if (queue.length && T >= busyUntil && st.phase !== 'end') line(queue.shift()!);
  if (T > subUntil) subs.classList.remove('on');
  drive(dt);
  const here = project(car.p);
  st.off = here.d;
  if (here.d < (routePark(here.s) ? 45 : 25)) st.prog = Math.max(st.prog, Math.min(here.s, st.prog + 30));
  // traffic
  for (const v of traffic) {
    if (v.parked) continue;
    const vf2 = fwd(v.yaw, new V2());
    const rel = new V2().copy(car.p).sub(v.p);
    const ahead = rel.dot(vf2);
    let want = ahead > 0 && ahead < 15 && Math.abs(rel.cross(vf2)) < 2.6 ? 0 : v.vmax;
    // nothing drives on the grass: what comes down S. N. Banerjee Road waits at the crossing
    if (v.s < RS[PARK_OUT] + 34 && v.s > RS[PARK_IN]) want = 0;
    // queue behind the car in front in its own lane; ease out round a parked one
    let swerve = 0;
    for (const u of traffic) {
      if (u === v) continue;
      const gap = (u.s - v.s) * v.dir;
      if (gap <= 0 || gap > 14) continue;
      if (u.parked && Math.sign(u.side) === Math.sign(v.side)) swerve = -Math.sign(v.side) * 0.6;
      else if (!u.parked && u.dir === v.dir && u.side === v.side && gap < 9) want = Math.min(want, u.v);
    }
    v.swerve = damp(v.swerve, swerve, 1.5, dt);
    if (want === 0 && T - v.honked > 9 && ahead < 10) (v.honked = T), horn(392, 494, 0.25, 0.05);
    v.stopT = Math.max(0, v.stopT - dt);
    v.v = damp(v.v, v.stopT > 0 ? 0 : want, want < v.v ? 5 : 1.2, dt);
    v.s += v.dir * v.v * dt;
    // out of sight behind them, and gone for the night: each is met once (and the city is emptier for it)
    if (v.s - st.prog < -60 || v.s < 3) {
      v.root.visible = false;
      v.parked = true;
      v.p.set(1e5, 1e5); // and out of the way of the car
      continue;
    }
    placeVeh(v);
    for (const w of v.wheels) w.rotation.x += (v.v * dt) / 0.33;
  }
  haunt(dt);
  // the car on the road
  fwd(car.yaw, _f);
  car.root.position.set(car.p.x, car.g, car.p.y);
  car.root.rotation.set(-car.gp, car.yaw, car.gl, 'YXZ');
  // the body trembles on the road surface: always a little at speed, more on the broken stretches
  const vib = clamp(Math.abs(car.vf) / 9, 0, 1) * (0.35 + 0.9 * car.rough);
  const buzz = Math.sin(car.d * 9.1) * Math.sin(car.d * 3.7 + 1.3) + (Math.random() - 0.5) * 0.6;
  car.body.rotation.set(car.pitch - car.bp - Math.atan2(car.hf - car.hr, 2.45) + vib * 0.0035 * Math.sin(car.d * 7.3), 0, car.roll + car.br + vib * 0.005 * Math.sin(car.d * 5.9 + 1));
  car.body.position.y = (car.hf + car.hr) / 2 + car.by + 0.008 * Math.sin(car.d * 2.3) * clamp(Math.abs(car.vf) / 10, 0, 1) + vib * 0.011 * buzz;
  for (const w of car.wheels) {
    w.rotation.x = car.spin;
    if (/F[LR]$/.test(w.name)) w.rotation.y = car.steer * 0.9;
    // on the grass the wheels stay on the ground while the body moves over them
    const i = (/F[LR]$/.test(w.name) ? 0 : 2) + (/L$/.test(w.name) ? 0 : 1);
    const [a, b] = WHEELS[i];
    w.userData.y ??= w.position.y;
    w.position.y = w.userData.y + (car.g ? clamp(car.wh[i] - car.by - car.bp * a - car.br * b, -0.13, 0.13) / 1.05 : 0);
  }
  for (const h of heads) h.l.intensity = h.k * headK;
  beamMat.uniforms.uK.value = headK;
  const braking = (key('KeyS', 'ArrowDown') && car.vf > 0.5) || st.phase === 'arrive';
  for (const m of car.tail) m.emissiveIntensity = braking ? 5 : 1.6;
  for (const m of car.reverse) m.emissiveIntensity = car.vf < -0.3 ? 3 : 0;
  street.signals?.tick(T, camPos);
  // the lamps: flickering, dying, the barricade blinking; the nearest give real light
  lampList.forEach((l, i) => {
    if (!l.flick && T >= l.dimUntil && l.k === 1) return;
    const k = lampK(l);
    if (k === l.k) return;
    l.k = k;
    _c.copy(l.c).multiplyScalar(k);
    street.cones?.setColorAt(i, _c);
    street.pools?.setColorAt(i, _c);
    street.bulbs?.setColorAt(i, l.on ? _c.clone().multiplyScalar(1.7).addScalar(0.05) : new THREE.Color('#2a2c2c'));
    const hc = street.halo?.geometry.getAttribute('color') as THREE.BufferAttribute | undefined;
    hc?.setXYZ(i, _c.r, _c.g, _c.b);
    if (hc) hc.needsUpdate = true;
    if (street.cones?.instanceColor) street.cones.instanceColor.needsUpdate = true;
    if (street.pools?.instanceColor) street.pools.instanceColor.needsUpdate = true;
    if (street.bulbs?.instanceColor) street.bulbs.instanceColor.needsUpdate = true;
  });
  const near = lampList
    .filter((l) => l.on)
    .map((l) => ({ l, d: (l.p.x - car.p.x - _f.x * 10) ** 2 + (l.p.z - car.p.y - _f.y * 10) ** 2 }))
    .sort((a, b) => a.d - b.d)
    .slice(0, lit.length);
  near.forEach(({ l }, i) => {
    lit[i].position.copy(l.p);
    lit[i].color.copy(l.c);
    const warm = l.c.r > l.c.b * 1.3;
    lit[i].intensity = (warm ? 46 : 30) * l.k;
  });
  // arriving: two of them are the floodlights at the foot of the tower, on the old red brick
  if (st.phase === 'arrive' || st.phase === 'end') {
    const k = clamp((T - st.arriveAt) / 2.2, 0, 1);
    [-1, 1].forEach((side, i) => {
      if (!lit[i]) return;
      lit[i].position.set(CLOCK.p.x + Math.sin(CLOCK.yaw) * 5 + side * 6.5, 3.2 + i, CLOCK.p.z + Math.cos(CLOCK.yaw) * 5);
      lit[i].color.copy(SODIUM).lerp(WARM, 0.5);
      lit[i].intensity = 150 * k;
    });
  }
  // the mist drifts with the car
  {
    const pos = mist.pts.geometry.getAttribute('position') as THREE.BufferAttribute;
    mist.base.forEach(([x, y, z, r], i) => {
      const lx = x + Math.sin(T * 0.07 + r * 9) * 3 + T * 0.4 * (r - 0.5);
      const lz = ((((z - car.d * 0.92 + T * (0.5 + r)) % 120) + 120) % 120) - 40;
      pos.setXYZ(i, car.p.x + _f.x * lz + _f.y * lx, y * (1 - 0.5 * low) + car.g, car.p.y + _f.y * lz - _f.x * lx);
    });
    pos.needsUpdate = true;
    mist.m.uniforms.uScale.value = innerHeight * 0.9;
  }
  // the way
  for (const a of arrows) {
    const d = a.t.s - st.prog;
    a.m.opacity = damp(a.m.opacity, d > -6 && d < 90 ? 0.9 * (0.75 + 0.25 * Math.sin(T * 5)) : 0, 4, dt);
    a.mesh.visible = a.m.opacity > 0.01;
  }
  // story beats on the road
  if (st.phase === 'drive') {
    if (st.prog > 25) talk('dv_k_day');
    if (st.prog > 65) talk('dv_a_city');
    if (TURNS[0].s - st.prog < 55 && TURNS[0].s - st.prog > 0) talk('dv_a_right');
    if (st.reroute < 0 && st.prog > TURNS[1].s - 42) {
      st.reroute = T;
      talkNow('dv_k_tree');
      talk('dv_a_maidan');
      objective('Lindsay Street is shut. Go round');
    }
    const to = (i: number) => TURNS[i].s - st.prog;
    if (st.reroute >= 0 && T - st.reroute > 3 && to(2) < 60) objective('Drive Aditi to Hogg Market');
    if (st.prog > RS[PARK_IN] + 26) talk('dv_k_dark');
    if (st.reroute >= 0 && to(2) < 42 && to(2) > 0) talk('dv_a_bend');
    if (to(3) < 55 && to(3) > 0) talk('dv_a_espl');
    if (to(4) < 60 && to(4) > 0) talk('dv_a_bertram');
    if (to(5) < 50 && to(5) > 0) talk('dv_a_left');
    if (st.prog > RLEN - 90) talk('dv_a_tower');
    // driving off somewhere else
    st.offT = st.off > (routePark(st.prog) ? 42 : 22) ? st.offT + dt : 0;
    if (st.offT > 3) talk('dv_a_wrong');
    if (st.prog > RLEN - 12 && car.p.distanceTo(beacon.end) < 12) arrive();
  }
  // the camera: behind and above, swinging after the car (C: over the boot, looking back)
  st.look = key('KeyC') && st.phase === 'drive';
  st.lookT = st.look ? st.lookT + dt : 0;
  const sp = Math.abs(car.vf);
  const dist = 6.2 + sp * 0.06;
  const want = st.look ? new V3(car.p.x + _f.x * 1.2, 2.0, car.p.y + _f.y * 1.2) : new V3(car.p.x - _f.x * dist, 3.05 + sp * 0.02, car.p.y - _f.y * dist);
  let look = st.look ? new V3(car.p.x - _f.x * 10, 1.4, car.p.y - _f.y * 10) : new V3(car.p.x + _f.x * 10, 1.0, car.p.y + _f.y * 10);
  // (over the ground as it rises, and never into a bank)
  // (it follows late, so the car is seen to climb and drop)
  camG = camInit ? damp(camG, car.g, 1.7, dt) : car.g;
  want.y = Math.max(want.y + camG + (st.look ? 0 : 0.55 * low), groundAt(new V2(want.x, want.z)) + 1.5);
  look.y += camG;
  // arriving: the lens rises and turns up to the clock tower over the red market
  {
    const k = routePark(st.prog) ? smooth01((st.prog - RS[PARK_IN]) / 45) : 0;
    const c = smooth01((230 - car.p.distanceTo(CROSSING)) / 110) * (st.prog > RS[PARK_IN] ? 1 : 0);
    open = damp(open, Math.max(k, c), 1.2, dt);
    // out on the grass there is nothing to stop the mist: it lies thicker there, low down, in banks
    low = damp(low, k * (1 - 0.75 * c), 0.9, dt);
    fogD.density = uFogD.value = lerp(lerp(FOG_D, 0.0125, open), 0.023, low);
    camera.far = lerp(80, 165, open);
    mist.m.uniforms.uK.value = lerp(1 - 0.55 * open, 1.5, low);
    skyline.tick(T, k * smooth01((RS[PARK_OUT] - st.prog) / 90), innerHeight);
  }
  if (st.phase === 'arrive' || st.phase === 'end') {
    let k = clamp((T - st.arriveAt) / 2.2, 0, 1);
    k = k * k * (3 - 2 * k);
    const away = new V2(car.p.x - TOWER.x, car.p.y - TOWER.y).normalize();
    want.lerp(new V3(car.p.x + away.x * 7, 4.2, car.p.y + away.y * 7), k);
    look = look.lerp(new V3(TOWER.x, 12.5, TOWER.y), k);
    // the mist thins over the forecourt: the market, and the moon behind it
    fogD.density = uFogD.value = lerp(FOG_D, 0.0125, k);
    camera.far = lerp(80, 180, k);
    sky.uni.uClear.value = k;
  }
  // inside the car (outside again to look back, and for the arrival)
  const inside = st.look || st.phase !== 'drive' ? 0 : view;
  cabin?.tick(T, car.steer, Math.abs(car.vf));
  // (from inside, the glass is only a breath of dust, and the dials barely light the cabin)
  dash.intensity = inside ? 0.1 : 0.5;
  for (const g of carGlass) (g.opacity = inside ? 0.05 : 0.86), (g.roughness = inside ? 0.7 : 0.05);
  // keep the lens out of the buildings
  const push = wallPush(new V2(want.x, want.z), 0.4);
  if (push) (want.x += push.x), (want.z += push.y);
  if (!camInit || st.look !== lookWas || inside !== viewWas) {
    camPos.copy(want);
    camLook.copy(look);
    camInit = true;
    lookWas = st.look;
    viewWas = inside;
    if (!inside) camera.fov = 56 + sp * 0.45;
  }
  camPos.x = damp(camPos.x, want.x, 7, dt);
  camPos.y = damp(camPos.y, want.y, 7, dt);
  camPos.z = damp(camPos.z, want.z, 7, dt);
  camLook.lerp(look, 1 - Math.exp(-10 * dt));
  camera.position.copy(camPos);
  st.shake = Math.max(0, st.shake - dt * 1.6);
  const sh = st.shake * st.shake * 0.35;
  camera.position.x += (Math.random() - 0.5) * sh;
  camera.position.y += (Math.random() - 0.5) * sh;
  // the lens rides the car: a faint tremor from the road (not over the boot, not on arrival)
  if (!st.look && st.phase === 'drive') camera.position.y += vib * 0.014 * (Math.sin(T * 41) * 0.6 + (Math.random() - 0.5) * 0.8);
  if (inside && cabin) {
    // riding in it: the lens goes where the body goes, the neck taking up half of the pitch and roll,
    // and the eyes run ahead into a bend
    car.body.updateWorldMatrix(true, false);
    bounce = damp(bounce, car.body.position.y, 14, dt);
    if (inside === 2) camera.position.copy(cabin.eye);
    else camera.position.set(0.0, 1.2, -0.3); // (past the seats: nothing to show that they are empty)
    camera.position.y += (bounce - car.body.position.y) * 0.5;
    car.body.localToWorld(camera.position);
    camera.position.y += (Math.random() - 0.5) * sh * 0.3;
    _eul.set(-(car.root.rotation.x + car.body.rotation.x) * 0.55 - (inside === 2 ? 0.13 : 0.09), car.yaw + Math.PI + clamp(car.steer * 0.5, -0.28, 0.28), -(car.root.rotation.z + car.body.rotation.z) * 0.55);
    camera.quaternion.setFromEuler(_eul);
    camPos.copy(camera.position);
    camLook.set(0, 0, -10).applyQuaternion(camera.quaternion).add(camera.position);
    camera.fov = damp(camera.fov, (inside === 2 ? 66 : 56) + sp * 0.2, 6, dt);
  } else {
    camera.lookAt(camLook);
    camera.fov = damp(camera.fov, 56 + sp * 0.45, 3, dt);
  }
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  field.tick(T, camera.position, camera.getWorldDirection(new V3()), open > 0.02 || routePark(st.prog), low);
  marks.tick(camera.position, 100 + 190 * open);
  sky.tick(dt, camera.position, Math.atan2(camLook.x - camera.position.x, camLook.z - camera.position.z), st.phase === 'drive');
  reflect();
  // the grade: the jolt, her, the blur of speed
  st.hit = Math.max(0, st.hit - dt * 1.5);
  st.fear = Math.max(0, st.fear - dt * 0.18);
  grade.uniforms.uHit.value = st.hit;
  grade.uniforms.uFear.value = st.fear;
  grade.uniforms.uTime.value = T;
  grade.uniforms.uBlur.value = st.look || inside ? 0 : clamp((sp - 2) / 10.5, 0, 1);
  grade.uniforms.uTurn.value = inside ? 0 : clamp(Math.abs(car.yawRate), 0, 1.2);
  const fp = camLook.clone().project(camera);
  grade.uniforms.uFocus.value.set(fp.x * 0.5 + 0.5, fp.y * 0.5 + 0.5);
  const cp = new V3(car.p.x, 0.8, car.p.y).project(camera);
  grade.uniforms.uCar.value.set(cp.x * 0.5 + 0.5, cp.y * 0.5 + 0.5);
  // sound
  if (st.phase !== 'title') {
    const thr = key('KeyW', 'ArrowUp') ? 1 : 0;
    // from the seats: the engine through the bulkhead, the tyres underneath, the wind shut out. While she stands
    // in the road everything falls away but the car's own breath
    const inn = inside ? 1 : 0;
    const hush = ghost.now === 'glass' || ghost.now === 'back' ? 0.3 : 1;
    const park = !!routePark(st.prog);
    sound.bed('engine', (0.45 + 0.4 * thr) * (inn ? 0.72 : 1) * hush * (headK < 0.3 ? 0.35 : 1), revs(sp, thr, dt));
    sound.bed('road', clamp(sp / 16, 0, 1) * (inn ? 0.95 : 0.8) * hush);
    sound.bed('wind', (0.25 + clamp(sp / 25, 0, 1) * 0.3) * (inn ? 0.4 : 1) * hush);
    sound.bed('drone', 0.12 + st.fear * 0.65);
    nightAir(T, park, !!ghost.now || st.fear > 0.5, inn ? 0.45 : 1);
    // the dashboard's rattle over a broken stretch
    if (inn && car.rough > 0.3 && sp > 2 && Math.random() < 0.12 && audio.ctx)
      audio.burst(audio.ctx.currentTime, 0.025, 0.05 + 0.05 * Math.random(), { type: 'bandpass', f: 1500 + Math.random() * 1400, q: 5 }, audio.buses.effects);
    if (_l.length() > 3.5 && Math.random() < 0.3 && audio.ctx) audio.burst(audio.ctx.currentTime, 0.06, 0.05, { type: 'bandpass', f: 2600, q: 8 }, audio.buses.effects);
  }
  if (st.phase !== 'title') hud();
}

const routePark = (s: number) => s > RS[PARK_IN] && s < RS[PARK_OUT];
/** each frame: the wet road's reflections of the nearest bright things, from where the camera is */
function reflect() {
  const cam = camera.position;
  const cf = camera.getWorldDirection(new V3());
  const src: { x: number; y: number; z: number; c: THREE.Color }[] = [];
  for (const l of lampList) {
    if (!l.on || l.k < 0.2) continue;
    const dx = l.p.x - cam.x;
    const dz = l.p.z - cam.z;
    if (dx * dx + dz * dz > 60 * 60 || dx * cf.x + dz * cf.z < 0) continue;
    src.push({ x: l.p.x, y: l.p.y, z: l.p.z, c: _c.copy(l.c).multiplyScalar(l.k).clone() });
  }
  for (const g of street.signals?.glows() ?? []) if ((g.p.x - cam.x) * cf.x + (g.p.z - cam.z) * cf.z > 0 && Math.hypot(g.p.x - cam.x, g.p.z - cam.z) < 55) src.push({ x: g.p.x, y: g.p.y, z: g.p.z, c: g.c.clone().multiplyScalar(0.7) });
  // the car's own tail-lamps, and the lamps of the cars on the move
  const back = car.p.clone().addScaledVector(fwd(car.yaw), -2.1);
  const braking = key('KeyS', 'ArrowDown') || st.phase === 'arrive';
  const lft = leftOf(fwd(car.yaw));
  for (const s of [-0.6, 0.6]) src.push({ x: back.x + lft.x * s, y: 0.8, z: back.y + lft.y * s, c: new THREE.Color(braking ? 1.4 : 0.45, 0.03, 0.02) });
  for (const v of traffic) {
    if (v.parked) continue;
    const f = fwd(v.yaw);
    const front = v.p.clone().addScaledVector(f, 2.1);
    if ((cam.x - front.x) * f.x + (cam.z - front.y) * f.y > 0) src.push({ x: front.x, y: 0.75, z: front.y, c: new THREE.Color(0.9, 0.85, 0.7) });
  }
  src.sort((a, b) => (a.x - cam.x) ** 2 + (a.z - cam.z) ** 2 - ((b.x - cam.x) ** 2 + (b.z - cam.z) ** 2));
  const n = Math.min(src.length, streaks.N);
  const up = new V3(0, 1, 0);
  for (let i = 0; i < n; i++) {
    const s = src[i];
    // the reflection point: where the ray from the lens to the lamp's mirror image meets the road
    const t = cam.y / (cam.y + s.y);
    const px = cam.x + (s.x - cam.x) * t;
    const pz = cam.z + (s.z - cam.z) * t;
    const dir = new V2(cam.x - s.x, cam.z - s.z).normalize();
    const len = clamp(3 + s.y * 2.4, 4, 18);
    const w = 0.35 + s.y * 0.07;
    const cx = px + dir.x * len * 0.2;
    const cz = pz + dir.y * len * 0.2;
    _qq.setFromAxisAngle(up, yawOf(dir));
    streaks.im.setMatrixAt(i, _m4.compose(new V3(cx, 0.022, cz), _qq, new V3(w, 1, len)));
    const dp = Math.hypot(px - cam.x, pz - cam.z);
    const f = fogAt(dp) * fogAt(Math.hypot(s.x - px, s.z - pz) * 0.5) * clamp((dp - 9) / 10, 0, 1);
    streaks.im.setColorAt(i, s.c.clone().multiplyScalar(f));
  }
  streaks.im.count = n;
  streaks.im.instanceMatrix.needsUpdate = true;
  if (streaks.im.instanceColor) streaks.im.instanceColor.needsUpdate = true;
}

function arrive() {
  st.phase = 'arrive';
  st.arriveAt = T;
  // only the question and its answer may still be said; then it ends, there
  const left = ['dv_k_hair', 'dv_a_how'].filter((id) => !said.has(id));
  queue.length = 0;
  queue.push(...left);
  objective('');
  objEl.style.opacity = '0';
  navEl.style.opacity = '0';
  hideGhost(1.5);
  const busy = Math.max(0, busyUntil - T) + left.reduce((a, id) => a + secsOf(id) + 0.45, 0);
  cue(Math.max(2.4, busy + 1.2), () => {
    st.phase = 'end';
    document.body.classList.remove('playing');
    $('end').classList.add('on');
    sound.hush();
  });
}

function hud() {
  kmhEl.firstChild!.textContent = String(Math.round(Math.abs(car.vf) * 3.6));
  // the time: 3:05 at her door, 3:14 at the market
  const m = st.phase === 'arrive' || st.phase === 'end' ? 14 : Math.min(13, 5 + Math.floor((9 * st.prog) / RLEN));
  clockEl.textContent = `3:${String(m).padStart(2, '0')} AM`;
  if (st.reroute >= 0 && T - st.reroute < 3.2) {
    navEl.classList.add('warn');
    navText.textContent = 'Road closed ahead. Rerouting…';
    navDist.textContent = 'LINDSAY STREET';
    navArrow.style.transform = 'rotate(0deg)';
  } else if (st.off > (routePark(st.prog) ? 38 : 18)) {
    navEl.classList.add('warn');
    navText.textContent = 'Off the route. Get back to the yellow line';
    navDist.textContent = `${Math.round(st.off)} M`;
    navArrow.style.transform = 'rotate(0deg)';
  } else {
    navEl.classList.remove('warn');
    const next = TURNS.find((t) => t.s > st.prog - 3 && !(t.closed && st.reroute >= 0));
    if (next) {
      const d = next.s - st.prog;
      // a long way to the next turn: just keep on this road
      navText.textContent = d > 160 ? (roadAt(st.prog).park ? 'Across the Maidan, past Shaheed Minar' : `Continue on ${roadAt(st.prog).names[0].split(' / ')[0]}`) : next.text;
      navDist.textContent = `${Math.max(0, Math.round(d / 5) * 5)} M`;
      navArrow.style.transform = d > 160 ? 'rotate(0deg)' : `rotate(${next.dir * (next.bend ? 45 : 90)}deg)`;
    } else {
      navText.textContent = 'Hogg Market, on your left';
      navDist.textContent = `${Math.max(0, Math.round((RLEN - st.prog) / 5) * 5)} M`;
      navArrow.style.transform = 'rotate(0deg)';
    }
  }
  // (turn about with the mirror, so no one frame has both to do)
  if (++miniN % 2) drawMini();
}
let miniN = 0;

let last = performance.now();
function frame() {
  requestAnimationFrame(frame);
  const t = performance.now();
  const dt = Math.min(0.05, (t - last) / 1000);
  last = t;
  if (st.phase !== 'title' && st.phase !== 'end') {
    tick(dt);
    govern(t);
  }
  draw();
}
function draw() {
  mirror?.render(renderer, scene, camera);
  composer.render();
}
/** Auto only: what this machine is spared if it cannot keep up */
const soften = (k: number) => {
  renderer.setPixelRatio(clamp(renderer.getPixelRatio() * k, 0.6, quality.dpr));
  composer.setPixelRatio(renderer.getPixelRatio());
  resize();
};
const smaaPass = composer.passes.find((p) => p instanceof SMAAPass);
const govern = governor('drive', quality.auto, [
  ['softer', () => soften(0.85), () => soften(1 / 0.85)],
  ['the wet road mirrors every third frame', () => mirror?.pace(3), () => mirror?.pace(Q.every)],
  ['thinner grass', () => field?.thin(0.55), () => field?.thin(1)],
  ['no bloom', () => (bloom.enabled = false), () => (bloom.enabled = true)],
  ['softer', () => soften(0.85), () => soften(1 / 0.85)],
  ['no mirror', () => mirror?.pace(0), () => mirror?.pace(Q.every)],
  ['no edge smoothing', () => smaaPass && (smaaPass.enabled = false), () => smaaPass && (smaaPass.enabled = true)],
  ['least grass', () => field?.thin(0.3), () => field?.thin(1)],
  ['softest', () => soften(0.85), () => soften(1 / 0.85)],
]);

/* ───────────────────────────── start ───────────────────────────── */

const loaded = Promise.all([load(routeUrl), load(carUrl), load(maUrl), load(esplanadeUrl)])
  .then(([city, carRoot, ma, espl]) => {
    dressCity(city);
    litWindows(city);
    scene.add(batchCity(city));
    fillCity({
      scene,
      RS,
      ROADS,
      sideAt,
      routeDir,
      project,
      wallPush,
      nearOtherRoad,
      addWall,
      inPark,
      weather,
      detail: quality.grade === 'low' ? 0 : 1,
      keep: [
        { p: mouth.p, r: 20 },
        { p: TOWER, r: 28 },
        // Esplanade: the landmarks' own fronts
        { p: B(-84, 356), r: 26 },
        { p: B(-52, 340), r: 14 },
        { p: B(-26, 330), r: 14 },
        { p: B(-5, 323), r: 14 },
        { p: B(-83, 398), r: 24 },
        { p: B(-92, 326), r: 12 },
      ],
      bounds: { x0: BX0, x1: BX1, z0: -BY1, z1: -BY0 },
      trees: extraTrees,
    });
    const minar = { p: B(-309, 281), r: 8.4 };
    field = makeField({ scene, ring: FIELD, s0: RS[PARK_IN], s1: RS[PARK_OUT], sideAt, project, inside: inField, weather, blades: Q.blades, res: Q.tex > 512 ? 3 : 2, trees: extraTrees, keep: [{ p: minar.p, r: 26 }] });
    blocks.push(minar);
    marks = makeLandmarks(espl);
    scene.add(marks.root);
    dressCar(carRoot);
    shadowUnder(car.root);
    // of the car itself the wet road gives back only the lamps
    car.root.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | undefined;
      if (m && !/Light|Reverse|Blink/.test(m.name)) o.layers.set(NO_MIRROR);
    });
    spawnTraffic();
    paintRoad(Q);
    dressStreet();
    roadworks();
    marketClock();
    carts();
    scene.add(still, batchCity(still));
    chunkInstances();
    woman = makeWoman(ma, scene);
    ghost.root = woman.root;
    // a first frame behind the car under the title, and every shader compiled before PLAY (her too)
    tick(0.016);
    return IOS ? undefined : warmUp(renderer, composer.readBuffer, scene, camera);
  })
  .then(() => void requestAnimationFrame(frame));
chapterCard(loaded, () => {
  sound.start();
  document.body.classList.add('playing');
  // the pointer is wanted for the view button: let it go if the last scene held it
  document.exitPointerLock?.();
  st.phase = 'drive';
  T = 0;
  cues.length = 0;
  queue.length = 0;
  subUntil = 0;
  busyUntil = 0;
  objective('Drive Aditi to Hogg Market');
  hintEl.classList.add('on');
  cue(9, () => hintEl.classList.remove('on'));
  cue(1.2, () => talk('dv_a_sudder'));
});
// started from the game's menu (?story): back to the menu (Chapter 1 stays apart for now)
const story = new URLSearchParams(location.search).has('story');
if (story) $('again').textContent = '◂ BACK TO THE MENU';
$('again').addEventListener('click', () => (story ? leave(`../../${location.search.replace('?story', '').replace(/^&/, '?')}`) : location.reload()));

// QA (dev): step the world without rAF (a hidden pane throttles it), read the state, jump along the route
Object.assign(window, {
  __drive: {
    st,
    car,
    traffic,
    ghost,
    held,
    holes,
    renderer,
    scene,
    composer,
    camera,
    step: (dt = 1 / 60) => (tick(dt), draw()),
    draw,
    sky,
    cabin: () => cabin,
    woman: () => woman,
    field: () => field,
    showGhost,
    Q,
    jump: (s: number) => {
      laneAt(s, 1, car.p);
      car.yaw = yawOf(routeDir(s));
      car.vel.set(0, 0);
      st.prog = s;
      camInit = false;
    },
    R,
    RS,
    RLEN,
    sideAt,
    project,
    wallPush,
    nearOtherRoad,
    polys,
    blocks,
    said,
    queue,
    lampList,
    TURNS,
    SIGHT,
  },
});
