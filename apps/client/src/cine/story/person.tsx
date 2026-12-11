import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { DRACOLoader, DRACO_GLTF_CONFIG } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { wobble } from '../timeline';
import { AXIS, Rig, blinkAt } from '../notalone/avatar';
import { Hands, faceRig, followLegs, loadPerson, prepare } from '../notalone/cast';
import kabirUrl from './cast/kabir.glb?url';
import type { Eyes, PersonDrive, Prop } from './world';

/**
 * Aditi and Kabir for the story preview. Aditi is the Chapter 1 cast model (cast/aditi.glb); Kabir is
 * built from MakeHuman's CC0 assets the same way (scripts/cast/build_kabir.py), with the same bone
 * names, so the posing kit (avatar.ts `Rig`, cast.ts `Hands` and `faceRig`) drives both.
 *
 * Posing, in order each frame: seated or walking legs, breathing spine, the neck looking at things,
 * two-bone IK arms to world wrist goals with the hand turned to its frame and the grip on its
 * fingers, the face (blinks, fear, words), the props in the hands. In first person the head is
 * clipped away and the eyes are reported for the lens.
 */
export type Who = 'aditi' | 'kabir' | 'child';

let kabirLoad: Promise<THREE.Object3D> | null = null;
let kabirModel: THREE.Object3D | null = null;
export function loadKabir() {
  if (!kabirLoad) {
    const loader = new GLTFLoader().setDRACOLoader(new DRACOLoader().setDecoderPath(DRACO_GLTF_CONFIG));
    kabirLoad = loader.loadAsync(kabirUrl).then((g) => {
      prepare(g.scene);
      kabirModel = g.scene;
      return g.scene;
    });
  }
  return kabirLoad;
}
let aditiModel: THREE.Object3D | null = null;
const aditiLoad = () => loadPerson('aditi').then((m) => (aditiModel = m));

/**
 * another cast for one preview (preview/the-road): GLBs on the same bone names, loaded instead of the
 * models above. Set before the first render; nothing else changes.
 */
const castUrl: Partial<Record<Who, string>> = {};
const castScale: Partial<Record<Who, number>> = {};
const castLoads = new Map<string, Promise<THREE.Object3D>>();
const castModels = new Map<string, THREE.Object3D>();
export function setCast(who: Who, url: string, scale = 1) {
  castUrl[who] = url;
  castScale[who] = scale;
}
function loadCast(url: string) {
  let p = castLoads.get(url);
  if (!p) {
    const loader = new GLTFLoader().setDRACOLoader(new DRACOLoader().setDecoderPath(DRACO_GLTF_CONFIG));
    p = loader.loadAsync(url).then((g) => {
      prepare(g.scene);
      castModels.set(url, g.scene);
      return g.scene;
    });
    castLoads.set(url, p);
  }
  return p;
}

/** start both downloads (call early) */
export const preloadPeople = () =>
  Promise.all([
    ...(['aditi', 'kabir'] as const).map((w) => (castUrl[w] ? loadCast(castUrl[w]!) : w === 'aditi' ? aditiLoad() : loadKabir())),
    // (a preview's extra cast: the opening dream's child)
    ...(Object.keys(castUrl) as Who[]).filter((w) => w !== 'aditi' && w !== 'kabir').map((w) => loadCast(castUrl[w]!)),
  ]);

function model(who: Who): THREE.Object3D {
  const url = castUrl[who];
  if (url) {
    const c = castModels.get(url);
    if (c) return c;
    throw loadCast(url);
  }
  const m = who === 'aditi' ? aditiModel : kabirModel;
  if (m) return m;
  throw who === 'aditi' ? aditiLoad() : loadKabir();
}

const SCALE: Record<Who, number> = { aditi: 0.965, kabir: 1, child: 1 };
const ELBOW_BACK = new THREE.Vector3(0, 0, -1);
const tmp = new THREE.Vector3();
const tmp2 = new THREE.Vector3();
const tmpQ = new THREE.Quaternion();
const tmpM = new THREE.Matrix4();

type ClipU = { uClip: { value: THREE.Vector4 }; uKeepR: { value: THREE.Vector4 }; uKeepL: { value: THREE.Vector4 }; uKeepRB: { value: THREE.Vector3 }; uKeepLB: { value: THREE.Vector3 } };
function clipNearEyes<T extends THREE.Material>(m: T, u: ClipU) {
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    prev?.call(m, sh, r);
    sh.uniforms.uClip = u.uClip;
    sh.uniforms.uKeepR = u.uKeepR;
    sh.uniforms.uKeepL = u.uKeepL;
    sh.uniforms.uKeepRB = u.uKeepRB;
    sh.uniforms.uKeepLB = u.uKeepLB;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vClipW;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvClipW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vClipW;\nuniform vec4 uClip;\nuniform vec4 uKeepR;\nuniform vec4 uKeepL;\nuniform vec3 uKeepRB;\nuniform vec3 uKeepLB;\n' +
          'float keepD(vec3 p, vec3 a, vec3 b) { vec3 pa = p - a, ba = b - a; return length(pa - ba * clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0)); }')
      .replace(
        '#include <clipping_planes_fragment>',
        '#include <clipping_planes_fragment>\nif (distance(vClipW, uClip.xyz) < uClip.w) discard;\n' +
          // (hands only: everything further than an arm's thickness from either arm, mid upper arm to fingertips, goes)
          'if (uKeepR.w > 0.0 && keepD(vClipW, uKeepR.xyz, uKeepRB) > uKeepR.w && keepD(vClipW, uKeepL.xyz, uKeepLB) > uKeepL.w) discard;',
      );
  };
  const key = m.customProgramCacheKey?.bind(m);
  m.customProgramCacheKey = () => `${key?.() ?? ''}clipNearEyes`;
  return m;
}

/** the props, built once and shared shapes; each person gets its own meshes */
function makeProp(kind: Exclude<Prop, null>): THREE.Object3D {
  const g = new THREE.Group();
  const std = (color: string, r = 0.5, m = 0) => new THREE.MeshStandardMaterial({ color, roughness: r, metalness: m });
  if (kind === 'phone') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.15, 0.0085), std('#15171a', 0.35, 0.55));
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.066, 0.143), new THREE.MeshBasicMaterial({ color: '#0b0e12' }));
    screen.position.z = 0.0044;
    screen.name = 'screen';
    g.add(body, screen);
    // on the palm, its top towards the fingertips, the screen out of the palm
    g.position.set(0, -0.105, 0.03);
    g.rotation.z = Math.PI;
  } else if (kind === 'glass') {
    const glass = new THREE.Mesh(
      new THREE.CylinderGeometry(0.036, 0.03, 0.115, 24, 1, true),
      new THREE.MeshPhysicalMaterial({ color: '#dfe9ec', roughness: 0.05, transmission: 0.9, thickness: 0.004, transparent: true, opacity: 0.55, side: THREE.DoubleSide }),
    );
    const water = new THREE.Mesh(new THREE.CylinderGeometry(0.033, 0.029, 0.08, 24), new THREE.MeshPhysicalMaterial({ color: '#b9d2d8', roughness: 0.02, transmission: 0.95, transparent: true, opacity: 0.35 }));
    water.position.y = -0.015;
    g.add(glass, water);
    // held round its middle: the glass stands up in the palm's curl
    g.position.set(0, -0.085, 0.05);
  } else if (kind === 'torch') {
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.014, 0.17, 18), std('#20242a', 0.4, 0.7));
    const head = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.017, 0.045, 18), std('#2a2e34', 0.3, 0.8));
    head.position.y = 0.105;
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.021, 18), new THREE.MeshBasicMaterial({ color: '#fff4d8' }));
    lens.name = 'lens';
    lens.position.y = 0.128;
    lens.rotation.x = -Math.PI / 2;
    g.add(body, head, lens);
    // gripped round the barrel, the head past the thumb, pointing along the fingers' curl (forward)
    g.position.set(0, -0.06, 0.04);
    g.rotation.x = -Math.PI / 2;
  } else if (kind === 'photo') {
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.17, 0.012), std('#3a2616', 0.6));
    g.add(frame);
    g.position.set(0, -0.11, 0.03);
  } else if (kind === 'reel') {
    // (the disc stands across the palm: its axis out of the palm)
    const inner = new THREE.Group();
    inner.rotation.x = Math.PI / 2;
    const flange = std('#b9b4aa', 0.38, 0.6);
    for (const y of [-0.0075, 0.0075]) {
      const f = new THREE.Mesh(new THREE.CylinderGeometry(0.089, 0.089, 0.0012, 48), flange);
      f.position.y = y;
      inner.add(f);
    }
    inner.add(new THREE.Mesh(new THREE.CylinderGeometry(0.066, 0.066, 0.0132, 36), std('#3b2a1e', 0.5, 0.2)));
    g.add(inner);
    g.position.set(0.057, -0.139, 0.036);
    g.rotation.z = Math.PI;
  } else if (kind === 'keys') {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.014, 0.0018, 8, 20), std('#b8a878', 0.3, 0.9));
    const key = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.05, 0.002), std('#c9b98a', 0.3, 0.9));
    key.position.y = -0.03;
    g.add(ring, key);
    g.position.set(0, -0.09, 0.02);
  }
  g.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).castShadow = true;
  });
  return g;
}

export function StoryPerson({ who, drive, eyes, torchLight }: {
  who: Who;
  drive: React.MutableRefObject<PersonDrive>;
  eyes?: React.MutableRefObject<Eyes>;
  /** Aditi's torch: a spot light carried in her right hand when the torch is out and on */
  torchLight?: React.MutableRefObject<{ on: boolean }>;
}) {
  const S = castScale[who] ?? SCALE[who];
  const built = useMemo(() => {
    const clip: ClipU = { uClip: { value: new THREE.Vector4(0, -100, 0, 0) }, uKeepR: { value: new THREE.Vector4() }, uKeepL: { value: new THREE.Vector4() }, uKeepRB: { value: new THREE.Vector3() }, uKeepLB: { value: new THREE.Vector3() } };
    const m = cloneSkinned(model(who));
    m.scale.setScalar(S);
    m.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) mesh.material = clipNearEyes((mesh.material as THREE.Material).clone(), clip);
    });
    const body = new THREE.Group();
    body.add(m);
    const rig = new Rig(m, body);
    rig.face = faceRig(rig);
    const hands = new Hands(rig);
    const wristR = new THREE.Group();
    const wristL = new THREE.Group();
    body.add(wristR, wristL);
    const props: Record<string, THREE.Object3D> = {};
    for (const k of ['phone', 'reel', 'glass', 'torch', 'photo', 'keys'] as const) {
      for (const side of ['R', 'L'] as const) {
        const p = makeProp(k);
        p.visible = false;
        (side === 'R' ? wristR : wristL).add(p);
        props[k + side] = p;
      }
    }
    // the hip-height a seated pose drops from (the root bone's rest height)
    const hipY = rig.restAt('Hips').y * S;
    if (import.meta.env.DEV) (window as unknown as Record<string, Rig>)[`__${who}Rig`] = rig;
    return { body, rig, hands, clip, wristR, wristL, props, hipY };
  }, [who, S]);

  const spot = useMemo(() => {
    const s = new THREE.SpotLight('#ffe9c4', 0, 14, 0.42, 0.55, 1.6);
    s.castShadow = true;
    s.shadow.mapSize.set(1024, 1024);
    s.shadow.bias = -0.0004;
    s.shadow.camera.near = 0.08;
    return s;
  }, []);
  const st = useRef({ phase: 0, last: new THREE.Vector3(), init: false, headYaw: 0, headPitch: 0, walk: 0, hipJ: 0.55, thigh: 0.45, shin: 0.45 });

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const d = drive.current;
    const s = st.current;
    const { body, rig, hands } = built;
    const t = d.time;
    body.visible = d.visible;
    if (!d.visible) return;
    // ── where they are; the gait comes from how far they moved ──
    if (!s.init || d.pos.distanceTo(s.last) > 1.2) {
      s.last.copy(d.pos);
      s.init = true;
    }
    const moved = Math.hypot(d.pos.x - s.last.x, d.pos.z - s.last.z);
    s.last.copy(d.pos);
    const speed = dt > 0 ? moved / dt : 0;
    s.walk = THREE.MathUtils.damp(s.walk, Math.min(1, speed / 1.3), 8, dt);
    body.position.copy(d.pos);
    if (d.drift) body.position.add(d.drift);
    body.rotation.set(0, d.yaw, 0, 'YXZ');
    if (d.recline) {
      // pitched back about the hips (lying in bed, sitting up): the hips stay where the seat puts them
      const hip = tmp.set(0, d.seatH, 0);
      body.position.add(hip.clone().applyEuler(body.rotation).sub(hip.applyEuler(new THREE.Euler(-d.recline, d.yaw, 0, 'YXZ'))));
      body.rotation.x = -d.recline;
    }
    s.phase += moved * ((Math.PI * 2) / 1.2);
    const amp = s.walk * 0.42 * (1 - d.sit);
    const sw = Math.sin(s.phase);

    rig.reset();
    // ── legs: seated, or the stride ──
    const sit = d.sit;
    // seated thigh pitch, knee bend, foot: a chair by default; over a raised floor (a car's footwell)
    // the legs reach forward along it until the ankles sit just above it (two-bone IK in the leg's plane)
    let th = 1.42;
    let kn = 1.32;
    if (d.floor !== undefined) {
      const h = Math.max(0.05, s.hipJ - (d.floor - d.pos.y) - 0.08);
      const D = 0.9 * (s.thigh + s.shin);
      const x = Math.sqrt(Math.max(0, D * D - h * h));
      const a = Math.atan2(x, h);
      th = a + Math.acos(THREE.MathUtils.clamp((s.thigh ** 2 + D * D - s.shin ** 2) / (2 * s.thigh * D), -1, 1));
      kn = Math.PI - Math.acos(THREE.MathUtils.clamp((s.thigh ** 2 + s.shin ** 2 - D * D) / (2 * s.thigh * s.shin), -1, 1));
    }
    if (d.recline !== undefined) {
      // in bed: the legs lie along it, however far back the body is
      th = Math.max(-0.15, th - d.recline);
      kn = 0.1;
    }
    rig.turn('LeftUpLeg', AXIS.X, -sw * amp - sit * th);
    rig.turn('RightUpLeg', AXIS.X, sw * amp - sit * th);
    rig.turn('LeftLeg', AXIS.X, Math.max(0, -sw) * amp * 1.3 + 0.04 + sit * kn);
    rig.turn('RightLeg', AXIS.X, Math.max(0, sw) * amp * 1.3 + 0.04 + sit * kn);
    rig.turn('LeftFoot', AXIS.X, -Math.max(0, -sw) * amp * 0.5 + sit * (th - kn));
    rig.turn('RightFoot', AXIS.X, -Math.max(0, sw) * amp * 0.5 + sit * (th - kn));
    // seated, the knees part a little
    rig.turn('LeftUpLeg', AXIS.Z, -sit * 0.08);
    rig.turn('RightUpLeg', AXIS.Z, sit * 0.08);
    if (who === 'aditi') followLegs(rig, 'Kurti', -sw * amp - sit * 0.9, sw * amp - sit * 0.9);
    // hips: down onto the seat; walking, they bob and sway
    const drop = sit * (built.hipY - d.seatH);
    rig.shift('Hips', tmp.set(0, (-drop - 0.008 + Math.abs(Math.cos(s.phase)) * 0.014 * Math.min(1, amp * 2)) / S, sit * -0.02 / S));
    rig.turn('Hips', AXIS.Y, sw * 0.07 * amp);
    // standing still, the weight drifts from foot to foot
    const still = (1 - s.walk) * (1 - sit);
    const shift = (Math.sin(t * 0.7 + (who === 'kabir' ? 2 : 0)) * 0.7 + Math.sin(t * 0.29 + 2) * 0.3) * still;
    rig.shift('Hips', tmp.set((shift * 0.007) / S, 0, 0));
    rig.turn('Hips', AXIS.Z, shift * 0.014);
    rig.turn('Spine1', AXIS.Z, -shift * 0.012);
    if (d.floor !== undefined) {
      // (the leg's measures for the reach above, taken from the posed rig: they hold from frame to frame)
      body.updateMatrixWorld(true);
      const hip = rig.at('LeftUpLeg', new THREE.Vector3());
      const knee = rig.at('LeftLeg', new THREE.Vector3());
      const ankle = rig.at('LeftFoot', new THREE.Vector3());
      s.hipJ = hip.y - d.pos.y;
      s.thigh = hip.distanceTo(knee);
      s.shin = knee.distanceTo(ankle);
    }
    // ── breathing and lean (seated: sitting back against the seat a touch) ──
    const br = Math.sin(t * Math.PI * 2 * d.breathRate);
    const bend = d.lean + br * 0.015 * d.breathDepth + amp * 0.08 - sit * 0.05;
    rig.turn('Spine', AXIS.X, bend * 0.35);
    rig.turn('Spine1', AXIS.X, bend * 0.35);
    rig.turn('Spine2', AXIS.X, bend * 0.3);
    rig.turn('Spine1', AXIS.Y, -sw * 0.05 * amp);
    const shrug = br * 0.03 * d.breathDepth;
    rig.turn('RightShoulder', AXIS.Z, shrug);
    rig.turn('LeftShoulder', AXIS.Z, -shrug);
    body.updateMatrixWorld(true);

    // ── the neck looks at what they look at ──
    let yaw = 0;
    let pitch = 0.05;
    if (d.look) {
      const L = body.worldToLocal(tmp.copy(d.look)).sub(body.worldToLocal(rig.at('Head', tmp2)));
      const lim = d.neckMax ?? 1.45;
      yaw = d.headTurn !== undefined ? 0 : THREE.MathUtils.clamp(Math.atan2(L.x, L.z), -lim, lim);
      pitch = THREE.MathUtils.clamp(Math.atan2(-L.y, Math.hypot(L.x, L.z)) - bend, -0.6, 1.1);
    }
    const shake = d.fear * 0.006;
    s.headYaw = d.snapHead ? yaw : THREE.MathUtils.damp(s.headYaw, yaw, 4.5, dt);
    s.headPitch = d.snapHead ? pitch : THREE.MathUtils.damp(s.headPitch, pitch, 4.5, dt);
    const hy = s.headYaw + wobble(t * 5, 4) * shake;
    const hp = s.headPitch + wobble(t * 6, 1) * shake;
    for (const [n, f] of [['Neck', 0.3], ['Neck1', 0.2], ['Neck2', 0.2], ['Head', 0.3]] as const) {
      rig.turn(n, AXIS.Y, hy * f);
      rig.turn(n, AXIS.X, hp * f);
      if (d.tilt) rig.turn(n, AXIS.Z, d.tilt * f);
    }
    // a big turn takes the chest along
    rig.turn('Spine2', AXIS.Y, THREE.MathUtils.clamp(hy, -1.5, 1.5) * 0.18);
    body.updateMatrixWorld(true);
    if (d.headTurn) {
      // (about the body's upright through the skull's base: the head turns in place on the neck)
      const hb = rig.bone('Head');
      const up = tmp.set(0, 1, 0).applyQuaternion(body.getWorldQuaternion(tmpQ));
      rig.setWorldQ(hb, new THREE.Quaternion().setFromAxisAngle(up, d.headTurn).multiply(hb.getWorldQuaternion(new THREE.Quaternion())));
      body.updateMatrixWorld(true);
    }

    // ── arms: IK to the wrist goals; otherwise hanging (or resting on the thighs, seated) ──
    const bodyQ = body.getWorldQuaternion(tmpQ.identity()).clone();
    const arm = (side: -1 | 1) => {
      const P = side < 0 ? 'Right' : 'Left';
      const goal = side < 0 ? d.handR : d.handL;
      const wrist = side < 0 ? built.wristR : built.wristL;
      let target: THREE.Vector3;
      let pole: THREE.Vector3;
      if (goal) {
        const tr = d.fear * 0.004;
        target = goal.at.clone().add(tmp.set(wobble(t * 11, side * 3) * tr, wobble(t * 13, side * 5) * tr, wobble(t * 9, side * 7) * tr));
        pole = goal.pole.clone();
      } else {
        // hanging at the side, swinging with the stride; seated, the hands lie on the thighs
        const hangAt = new THREE.Vector3(side * 0.19 * S, 0.77 * S, 0.04 + sw * amp * side * 0.18);
        const lapAt = new THREE.Vector3(side * 0.1, d.seatH + 0.13, 0.3);
        target = body.localToWorld(hangAt.lerp(lapAt, sit));
        pole = new THREE.Vector3(side * 0.4, -0.3, -1).applyQuaternion(bodyQ);
      }
      const w = rig.limb(`${P}Arm`, `${P}ForeArm`, `${P}Hand`, target, pole, ELBOW_BACK);
      const elbow = rig.at(`${P}ForeArm`, new THREE.Vector3());
      const fore = new THREE.Vector3().subVectors(w, elbow).normalize();
      // the hand's frame: fingers along -y, palm +z
      const y = (goal?.fingers ? goal.fingers.clone() : fore.clone()).normalize().negate();
      let z: THREE.Vector3;
      if (goal?.palm) z = goal.palm.clone();
      else if (goal) z = new THREE.Vector3(0, -1, 0);
      else z = new THREE.Vector3(-side, sit ? -1.6 : 0, -0.15).applyQuaternion(bodyQ);
      z.addScaledVector(y, -z.dot(y));
      if (z.lengthSq() < 1e-6) z.set(-side, 0, 0).applyQuaternion(bodyQ).addScaledVector(y, -y.dot(tmp.set(-side, 0, 0).applyQuaternion(bodyQ)));
      z.normalize();
      const x = new THREE.Vector3().crossVectors(y, z);
      const wq = new THREE.Quaternion().setFromRotationMatrix(tmpM.makeBasis(x, y, z));
      hands.orient(P, y.clone().negate(), z);
      wrist.position.copy(body.worldToLocal(w.clone()));
      wrist.quaternion.copy(bodyQ).invert().multiply(wq);
    };
    arm(-1);
    arm(1);
    const tense = d.fear * 0.04;
    hands.pose('Right', { ...d.gripR, tense: (d.gripR.tense ?? 0) + tense * (1 + wobble(t * 8, 2)) });
    hands.pose('Left', { ...d.gripL, tense: (d.gripL.tense ?? 0) + tense * (1 + wobble(t * 8, 9)) });
    for (const [k, p] of Object.entries(built.props)) p.visible = (k.endsWith('R') ? d.propR : d.propL) === k.slice(0, -1);

    // ── the face ──
    const talk = d.talk * (0.5 + 0.5 * Math.abs(Math.sin(t * 11.3) * Math.sin(t * 4.1 + 1)));
    const blink = blinkAt(t, who === 'kabir' ? 5 : 2);
    rig.morph('eyeBlinkLeft', blink);
    rig.morph('eyeBlinkRight', blink);
    rig.morph('browInnerUp', 0.15 + d.fear * 0.5);
    rig.morph('eyeWideLeft', d.fear * 0.35);
    rig.morph('eyeWideRight', d.fear * 0.35);
    rig.morph('mouthFrownLeft', d.fear * 0.2);
    rig.morph('mouthFrownRight', d.fear * 0.2);
    rig.morph('jawOpen', 0.03 + talk * 0.3 + d.breathDepth * 0.05 * Math.max(0, br));
    rig.morph('mouthFunnel', talk * 0.18);
    if (d.look && !d.fp) {
      for (const e of ['LeftEye', 'RightEye']) {
        const b = rig.bone(e);
        const from = b.getWorldPosition(tmp);
        rig.aim(b, AXIS.Z, AXIS.Y, tmp2.subVectors(d.look, from).normalize(), new THREE.Vector3(0, 1, 0));
      }
    }
    body.updateMatrixWorld(true);
    const head = rig.at('Head', new THREE.Vector3());
    built.clip.uClip.value.set(head.x, head.y + 0.035, head.z, d.fp ? 0.17 : 0);
    for (const [P, u, ub] of [['Right', built.clip.uKeepR, built.clip.uKeepRB], ['Left', built.clip.uKeepL, built.clip.uKeepLB]] as const) {
      if (!d.handsOnly) {
        u.value.w = 0;
        continue;
      }
      // (the arm from the middle of the upper arm out past the fingertips: a hand is never drawn without its arm)
      const wr = rig.at(`${P}Hand`, new THREE.Vector3());
      const fa = rig.at(`${P}ForeArm`, tmp2);
      const ua = rig.at(`${P}Arm`, tmp);
      const L = wr.distanceTo(fa);
      ub.value.copy(wr).addScaledVector(wr.clone().sub(fa), 0.5);
      u.value.set((ua.x + fa.x) / 2, (ua.y + fa.y) / 2, (ua.z + fa.z) / 2, 0.36 * L);
    }

    // ── what the lens and the scene need: the eyes, the gaze, the props ──
    const e = eyes?.current;
    if (e) {
      const hb = rig.bone('Head');
      hb.getWorldQuaternion(tmpQ);
      const turnQ = tmpQ.clone().multiply(rig.restWorldQ(hb, new THREE.Quaternion()).invert());
      e.gaze.set(0, 0, 1).applyQuaternion(bodyQ).applyQuaternion(turnQ).normalize();
      rig.at('LeftEye', e.eye).add(rig.at('RightEye', tmp)).multiplyScalar(0.5).addScaledVector(e.gaze, 0.02);
      e.head.copy(head);
      built.wristR.getWorldPosition(e.propR);
      built.wristL.getWorldPosition(e.propL);
    }
    // the torch in her right hand lights where it points
    const tl = torchLight?.current;
    const torchOn = !!tl?.on && d.propR === 'torch';
    spot.intensity = torchOn ? 9 : 0;
    const tp = built.props.torchR;
    const lens = tp.getObjectByName('lens');
    if (lens) ((lens as THREE.Mesh).material as THREE.MeshBasicMaterial).color.set(torchOn ? '#fff4d8' : '#3a3a36');
    if (torchOn) {
      tp.updateMatrixWorld(true);
      tp.localToWorld(spot.position.set(0, 0.13, 0));
      tp.localToWorld(spot.target.position.set(0, 4, 0));
      spot.target.updateMatrixWorld();
    }
  }, 0);

  return (
    <>
      <primitive object={built.body} />
      {torchLight && (
        <>
          <primitive object={spot} />
          <primitive object={spot.target} />
        </>
      )}
    </>
  );
}
