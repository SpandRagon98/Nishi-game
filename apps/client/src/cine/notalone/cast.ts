import * as THREE from 'three';
import { DRACOLoader, DRACO_GLTF_CONFIG } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { AXIS, type Rig } from './avatar';
import aditiUrl from './cast/aditi.glb?url';
import childUrl from './cast/child.glb?url';
import maUrl from './cast/ma.glb?url';
import { surface } from './surface';
import { blendPose, type HandPose } from './hand';

/**
 * The cutscene's people: Aditi (a college student in a black kurti), her mother (in a maroon saree)
 * and the child (Aditi at seven, two braids, a teal kurta). Rigged characters built on MakeHuman's
 * CC0 base assets (see cast/README.md), converted for the web: one skinned mesh each, Draco
 * geometry, WebP textures, the main bones renamed for avatar.ts's `Rig`.
 *
 * Their faces: `faceRig` turns ARKit-style shape names into moves of the lid, brow, lip and jaw
 * bones; the smile and the frown are blendshapes made here on load (`mouthShapes`), smooth fields
 * round the corners of the mouth. Hands are posed from hand.ts's grips by `Hands`.
 */
export type Kind = 'aditi' | 'ma' | 'child';
const URLS: Record<Kind, string> = { aditi: aditiUrl, ma: maUrl, child: childUrl };

let loader: GLTFLoader | null = null;
function gltf() {
  if (!loader) {
    // three bundles the decoder with the loader; the glTF-only build is the small one
    const draco = new DRACOLoader().setDecoderPath(DRACO_GLTF_CONFIG);
    loader = new GLTFLoader().setDRACOLoader(draco);
  }
  return loader;
}

const cache = new Map<Kind, THREE.Object3D>();
const pending = new Map<Kind, Promise<THREE.Object3D>>();

/** fetch one person (every call for the same person shares the one load) */
export function loadPerson(kind: Kind): Promise<THREE.Object3D> {
  let p = pending.get(kind);
  if (!p) {
    p = gltf()
      .loadAsync(URLS[kind])
      .then((g) => {
        prepare(g.scene);
        cache.set(kind, g.scene);
        return g.scene;
      });
    pending.set(kind, p);
  }
  return p;
}

/** for render: the person if loaded, otherwise suspends until they are */
export function person(kind: Kind): THREE.Object3D {
  const g = cache.get(kind);
  if (g) return g;
  throw loadPerson(kind);
}

/** the materials as the exporter left them, set up for this night: alpha cards, soft skin */
export function prepare(root: THREE.Object3D) {
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    const m = o as THREE.SkinnedMesh;
    if (!m.isMesh) return;
    const mat = m.material as THREE.MeshStandardMaterial;
    const n = mat.name;
    if (/Lashes|Brows/.test(n)) {
      // fine alpha: blended over the skin, never written to depth
      Object.assign(mat, { transparent: true, depthWrite: false, alphaTest: 0.02, side: THREE.DoubleSide });
      m.renderOrder = 2;
    } else if (/Eyes/.test(n)) {
      Object.assign(mat, { transparent: false, alphaTest: 0.5 });
    } else {
      // (the hair too: it is a solid sculpted mesh, not alpha cards)
      mat.transparent = false;
      mat.depthWrite = true;
    }
    m.material = surface(mat);
    m.castShadow = !/Lashes|Brows|Eyes/.test(n);
    m.receiveShadow = true;
    if (/Skin/.test(n)) mouthShapes(root, m);
  });
}

/**
 * the smile and the frown as blendshapes on the skin: each corner of the mouth (between the lip
 * bones' rest places) drawn up, out and back with a smooth fall-off, the cheek above it lifting
 * and filling; the lips' middle stays, so the mouth curves
 */
function mouthShapes(root: THREE.Object3D, mesh: THREE.Mesh) {
  const at = (n: string) => root.getObjectByName(n)?.getWorldPosition(new THREE.Vector3());
  // the lip bones start near the middle of each half-lip; the corner is most of the way out to the
  // levator bone at the side of the mouth
  const corner = (s: 'L' | 'R') => {
    const a = at(`oris03_${s}`);
    const b = at(`oris07_${s}`);
    const c = at(`levator05_${s}`);
    return a && b && c ? a.add(b).multiplyScalar(0.5).lerp(c, 0.6) : null;
  };
  const cL = corner('L');
  const cR = corner('R');
  if (!cL || !cR) return;
  // (the mesh sits at the model's origin, so bone places are mesh places)
  const inv = new THREE.Matrix4().copy(mesh.matrixWorld).invert();
  cL.applyMatrix4(inv);
  cR.applyMatrix4(inv);
  const w = cL.distanceTo(cR);
  const pos = mesh.geometry.getAttribute('position');
  const n = pos.count;
  const p = new THREE.Vector3();
  const field = (c: THREE.Vector3, sx: number, lift: number) => {
    const out = new Float32Array(n * 3);
    const sig = 0.42 * w;
    const cheek = c.clone().add(new THREE.Vector3(sx * 0.25 * w, 0.85 * w, -0.15 * w));
    for (let i = 0; i < n; i++) {
      p.fromBufferAttribute(pos, i);
      // only the face in front of the mouth, and fading out past the middle of the lips
      if (p.z < c.z - 0.6 * w) continue;
      const side = THREE.MathUtils.clamp(0.5 + (p.x * sx) / (0.45 * w), 0, 1);
      const g = Math.exp(-p.distanceToSquared(c) / (2 * sig * sig)) * side;
      const gc = Math.exp(-p.distanceToSquared(cheek) / (2 * (0.6 * w) ** 2)) * side;
      const k = 0.46 * w;
      out[i * 3] = sx * (0.3 * g + 0.05 * gc) * k * Math.abs(lift);
      out[i * 3 + 1] = (0.62 * g + 0.22 * gc) * k * lift;
      out[i * 3 + 2] = (-0.32 * g + (lift > 0 ? 0.25 : 0) * gc) * k * Math.abs(lift);
    }
    return new THREE.BufferAttribute(out, 3);
  };
  const g = mesh.geometry;
  g.morphAttributes.position = [field(cL, 1, 1), field(cR, -1, 1), field(cL, 1, -0.7), field(cR, -1, -0.7)];
  g.morphTargetsRelative = true;
  mesh.morphTargetDictionary = { mouthSmileLeft: 0, mouthSmileRight: 1, mouthFrownLeft: 2, mouthFrownRight: 3 };
  mesh.morphTargetInfluences = [0, 0, 0, 0];
}

// ───────────────────────────── faces ─────────────────────────────

type FaceMove = [bone: string, kind: 'turn', axis: THREE.Vector3, angle: number] | [bone: string, kind: 'shift', by: THREE.Vector3];
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const sides = (f: (s: 'L' | 'R', x: 1 | -1) => FaceMove[]) => ({ L: f('L', 1), R: f('R', -1) });

/** per shape (at 1): bone turns about the body's axes and shifts in metres (body space) */
const FACE: Record<string, FaceMove[]> = (() => {
  const t: Record<string, FaceMove[]> = {};
  const both = (base: string, f: (s: 'L' | 'R', x: 1 | -1) => FaceMove[]) => {
    const { L, R } = sides(f);
    t[`${base}Left`] = L;
    t[`${base}Right`] = R;
  };
  // the upper lid rolls down over the eye; the lower one rises to meet it
  both('eyeBlink', (s) => [[`orbicularis03_${s}`, 'turn', AXIS.X, 0.62], [`orbicularis04_${s}`, 'turn', AXIS.X, -0.16]]);
  both('eyeWide', (s) => [[`orbicularis03_${s}`, 'turn', AXIS.X, -0.22], [`orbicularis04_${s}`, 'turn', AXIS.X, 0.08]]);
  both('browDown', (s, x) => [[`oculi01_${s}`, 'shift', V(-x * 0.002, -0.004, 0.001)]]);
  both('cheekSquint', (s) => [[`risorius03_${s}`, 'shift', V(0, 0.003, 0.001)], [`orbicularis04_${s}`, 'turn', AXIS.X, -0.1]]);
  // (the smile and the frown are blendshapes: mouthShapes) the corners of the mouth pulled out, a grimace
  both('mouthStretch', (s, x) => [[`oris03_${s}`, 'shift', V(x * 0.004, -0.002, -0.001)], [`oris07_${s}`, 'shift', V(x * 0.004, -0.003, -0.001)]]);
  both('mouthPress', (s, x) => [[`oris03_${s}`, 'shift', V(-x * 0.001, -0.001, 0)], [`oris07_${s}`, 'shift', V(-x * 0.001, 0.0015, 0)]]);
  t.browInnerUp = [['oculi01_L', 'shift', V(0, 0.005, 0)], ['oculi01_R', 'shift', V(0, 0.005, 0)]];
  t.jawOpen = [['jaw', 'turn', AXIS.X, 0.32]];
  t.mouthFunnel = [['oris01', 'shift', V(0, 0, 0.004)], ['oris05', 'shift', V(0, 0, 0.004)]];
  return t;
})();
if (import.meta.env.DEV) (window as unknown as { __face: typeof FACE }).__face = FACE;

const tmpV = new THREE.Vector3();
/** a `Rig.morph` for these models: the named shape as bone moves (call after `rig.reset()`) */
export function faceRig(rig: Rig) {
  return (name: string, v: number) => {
    const moves = FACE[name];
    if (!moves || !v) return;
    for (const mv of moves) {
      if (!rig.bones[mv[0]]) continue;
      if (mv[1] === 'turn') rig.turn(mv[0], mv[2], mv[3] * v);
      else rig.shift(mv[0], tmpV.copy(mv[2]).multiplyScalar(v));
    }
  };
}

// ───────────────────────────── hands ─────────────────────────────

type Side = 'Left' | 'Right';
interface Finger {
  bones: [string, string, string];
  /** curl axis (body space): turning about it bends the finger towards the palm */
  curl: THREE.Vector3;
  rest: [number, number, number];
  /** sign that spreads it towards the thumb */
  spread: number;
}
interface HandInfo {
  /** body-space directions at rest: wrist to middle knuckle, out of the palm */
  fingers: THREE.Vector3;
  palm: THREE.Vector3;
  digits: Finger[];
  thumb: { bones: [string, string, string]; bend: THREE.Vector3; swing: number };
}

/** the signed angle from u to w about axis k */
const angleAbout = (u: THREE.Vector3, w: THREE.Vector3, k: THREE.Vector3) => Math.atan2(new THREE.Vector3().crossVectors(u, w).dot(k), u.dot(w));

/**
 * Hands for these rigs (MakeHuman: finger1 is the thumb, finger2..5 index to little, each knuckle
 * on its metacarpal): the grips in hand.ts on their finger bones, and a hand turned to a frame
 * with its forearm sharing the twist.
 */
export class Hands {
  private info: Record<Side, HandInfo>;
  constructor(private rig: Rig) {
    this.info = { Left: this.measure('Left'), Right: this.measure('Right') };
  }

  private measure(side: Side): HandInfo {
    const r = this.rig;
    const s = side === 'Left' ? 'L' : 'R';
    const P = (n: string) => r.restAt(n);
    const wrist = P(`${side}Hand`);
    const knuckle = (i: number) => P(`finger${i}_1_${s}`);
    const fingers = knuckle(3).clone().sub(wrist).normalize();
    // index minus little is towards the thumb; the palm is on the side the thumb folds to
    const across = knuckle(2).clone().sub(knuckle(5));
    const palm = (side === 'Right' ? across.clone().cross(fingers) : fingers.clone().cross(across)).normalize();
    const digits: Finger[] = [2, 3, 4, 5].map((i) => {
      const M = P(`metacarpal${i - 1}_${s}`);
      const K = knuckle(i);
      const B = P(`finger${i}_2_${s}`);
      const C = P(`finger${i}_3_${s}`);
      const dir = C.clone().sub(K).normalize();
      const curl = dir.clone().cross(palm).normalize();
      const u0 = K.clone().sub(M).normalize();
      const u1 = B.clone().sub(K).normalize();
      const u2 = C.clone().sub(B).normalize();
      const toThumb = knuckle(2).clone().sub(knuckle(5));
      return {
        bones: [`finger${i}_1_${s}`, `finger${i}_2_${s}`, `finger${i}_3_${s}`],
        curl,
        rest: [angleAbout(u0, u1, curl), angleAbout(u1, u2, curl), 0],
        spread: Math.sign(palm.clone().cross(dir).dot(toThumb)) || 1,
      };
    });
    const T0 = P(`finger1_1_${s}`);
    const tDir = P(`finger1_3_${s}`).sub(T0).normalize();
    const bend = tDir.clone().cross(palm).normalize();
    const swing = Math.sign(palm.clone().cross(tDir).dot(knuckle(3).sub(T0))) || 1;
    return { fingers, palm, digits, thumb: { bones: [`finger1_1_${s}`, `finger1_2_${s}`, `finger1_3_${s}`], bend, swing } };
  }

  /** body-space rest directions of the hand: along the fingers, out of the palm */
  frame(side: Side) {
    return this.info[side];
  }

  /**
   * turn the hand so its fingers point along `fingersW` and its palm faces `palmW` (world); the
   * forearm's twist bone takes half the roll, so the wrist does not wring
   */
  orient(side: Side, fingersW: THREE.Vector3, palmW: THREE.Vector3) {
    const r = this.rig;
    const h = this.info[side];
    const hand = r.bone(`${side}Hand`);
    const fore = r.bones[`lowerarm02_${side === 'Left' ? 'L' : 'R'}`];
    r.aim(hand, h.fingers, h.palm, fingersW.clone(), palmW.clone());
    if (!fore) return;
    // the roll about the forearm, relative to rest, in the twist bone's frame
    const d = hand.quaternion.clone().multiply(r.restQuat(hand).clone().invert());
    const ax = hand.position.clone().normalize();
    const twist = 2 * Math.atan2(d.x * ax.x + d.y * ax.y + d.z * ax.z, d.w);
    const wrapped = Math.atan2(Math.sin(twist), Math.cos(twist));
    fore.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(ax, wrapped * 0.5));
    fore.updateMatrixWorld(true);
    r.aim(hand, h.fingers, h.palm, fingersW, palmW);
  }

  /** the grip (hand.ts) on the finger bones, from their rest */
  pose(side: Side, hp: HandPose) {
    const r = this.rig;
    const h = this.info[side];
    const P = blendPose(hp);
    const tense = hp.tense ?? 0;
    h.digits.forEach((f, i) => {
      const [k0, k1, k2, spread] = P.fingers[i];
      r.turn(f.bones[0], h.palm, f.spread * spread * 0.8);
      r.turn(f.bones[0], f.curl, k0 + tense - f.rest[0]);
      r.turn(f.bones[1], f.curl, k1 + tense * 0.8 - f.rest[1]);
      r.turn(f.bones[2], f.curl, k2 + tense * 0.5 - f.rest[2]);
    });
    // the thumb rests about like 'relax'
    const [swing, lift, t1, t2] = P.thumb;
    const th = h.thumb;
    r.turn(th.bones[0], h.palm, th.swing * (swing - 0.35) * 0.6);
    r.turn(th.bones[0], th.bend, (lift - 0.3) * 0.6);
    r.turn(th.bones[1], th.bend, (t1 - 0.15) * 0.9);
    r.turn(th.bones[2], th.bend, (t2 - 0.2) * 0.9);
  }
}

/** the clothes' own control bones swing with the thighs, so the legs do not walk through the hem */
export function followLegs(rig: Rig, prefix: 'Kurti' | 'Saree', left: number, right: number) {
  for (const [s, a] of [['L', left], ['R', right]] as const) {
    const front = a < 0 ? 0.8 : 0.35;
    const back = a < 0 ? 0.35 : 0.8;
    if (rig.bones[`${prefix}_Front_1_${s}`]) rig.turn(`${prefix}_Front_1_${s}`, AXIS.X, a * front);
    if (rig.bones[`${prefix}_Back_1_${s}`]) rig.turn(`${prefix}_Back_1_${s}`, AXIS.X, a * back);
  }
}

/** bones that hang (braids, the pallu): kept as they were at rest in the world, whatever the head does */
export function hang(rig: Rig, names: string[], sway = 0) {
  const q = new THREE.Quaternion();
  for (const n of names) {
    const b = rig.bones[n];
    if (!b) continue;
    b.parent!.updateMatrixWorld(true);
    rig.setWorldQ(b, rig.restWorldQ(b, q));
    if (sway) rig.turn(n, AXIS.Z, sway);
  }
}
