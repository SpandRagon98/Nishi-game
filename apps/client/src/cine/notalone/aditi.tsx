import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { wobble } from '../timeline';
import { AXIS, Rig, blinkAt } from './avatar';
import type { HandPose } from './hand';
import { Hands, faceRig, followLegs, person, type Kind } from './cast';
import type { Anchors } from './script';
import { labelTexture, phoneScreen, type PhoneState } from './screens';

/**
 * Aditi for the cutscene (cast.ts): a black kurti over ivory trousers, her leather sling bag on her
 * left hip. Two-bone IK arms reach the script's wrist goals and her own hands take its grips; the
 * neck looks at things; the spine leans, breathes and sobs; her face blinks, fears, cries and talks.
 * In first person her head is not drawn and the lens sits at her eyes.
 */
export interface HandGoal {
  /** where the wrist goes, in her body space (feet at the origin, +z in front of her, +x her left) */
  at: THREE.Vector3;
  /** which way the elbow points (body space) */
  pole: THREE.Vector3;
  /** palm towards this world point, fingers up (holding the phone or the reel up to look at it) */
  face?: THREE.Vector3;
  /** fingertips towards this world point, palm down (typing, reaching) */
  aim?: THREE.Vector3;
  /** with `face`: showing something to that point, held palm up under its lower rim (the reel) */
  cradle?: boolean;
  /** 0..1 right hand only: the phone held to her ear (placed from her head, so it stays on her ear as she moves) */
  ear?: number;
}

export interface AditiDrive {
  pos: THREE.Vector3;
  yaw: number;
  /** ground speed, m/s (drives the gait) */
  speed: number;
  /** forward lean of the spine (rad) */
  lean: number;
  breathRate: number;
  breathDepth: number;
  /** 0..1 hand and head tremble */
  tremble: number;
  /** 0..1 quiet sobbing: the shoulders catch */
  sob: number;
  /** 0..1 she is speaking (her jaw and lips move) */
  talk: number;
  look: THREE.Vector3 | null;
  handR: HandGoal | null;
  handL: HandGoal | null;
  gripR: HandPose;
  gripL: HandPose;
  phoneVisible: boolean;
  phone: PhoneState;
  screen: number;
  reelInHand: boolean;
  label: number;
  /** the timeline's clock (so breathing and tremble stop when the preview is paused) */
  time: number;
  /** the lens is her eyes: her head is not drawn */
  fp: boolean;
}

export function makeDrive(): AditiDrive {
  return {
    pos: new THREE.Vector3(), yaw: 0, speed: 0, lean: 0, breathRate: 0.3, breathDepth: 0.3, tremble: 0, sob: 0, talk: 0, look: null,
    handR: null, handL: null, gripR: { grip: 'relax' }, gripL: { grip: 'relax' }, phoneVisible: false,
    phone: { mode: 'off', bars: 0, msgs: [], draft: null, dots: false, callSecs: 0, pulse: 0 },
    screen: 0, reelInHand: false, label: 0, time: 0, fp: true,
  };
}

/** the model is 1.66 m to the top of her hair; she is about 1.60 m */
const SCALE = 0.965;
const ELBOW_BACK = new THREE.Vector3(0, 0, -1);

/**
 * the phone at her right ear, in her head's rest frame (model space, +x her left): its speaker on her
 * ear canal, its top up and back over the ear, its bottom forward along her cheek towards her mouth,
 * the screen to her face; the hand cupped behind it, fingers reaching back along it towards her hair
 */
const EAR = new THREE.Vector3(-0.07, 1.53, 0.03);
const PHONE_UP = new THREE.Vector3(-0.08, 0.78, -0.62).normalize();
/** where the phone sits on her palm at the ear (wrist frame: fingers -y, palm +z) */
const PHONE_AT_EAR = new THREE.Vector3(0, -0.08, 0.03);

/** dev: live knobs (window.__tune.key = value) for fitting props to the hands */
const TUNE: Record<string, number> = {};
if (import.meta.env.DEV) (window as unknown as { __tune: typeof TUNE }).__tune = TUNE;
const tn = (k: string, v: number) => TUNE[k] ?? v;

const tmp = new THREE.Vector3();
const tmp2 = new THREE.Vector3();
const tmpQ = new THREE.Quaternion();
const tmpQ2 = new THREE.Quaternion();
const tmpM = new THREE.Matrix4();

/**
 * a reel's flange: grey plastic with three windows on to the tape (alpha), a spindle hole, moulded
 * rings; the label sits between two windows at the top
 */
function flangeTexture() {
  const S = 512;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d')!;
  const c = S / 2;
  g.fillStyle = '#000';
  g.fillRect(0, 0, S, S);
  g.fillStyle = '#9a9ea3';
  g.beginPath();
  g.arc(c, c, c - 2, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = 'rgba(40,44,48,0.5)';
  for (const r of [0.97, 0.9, 0.25]) {
    g.lineWidth = 3;
    g.beginPath();
    g.arc(c, c, c * r, 0, Math.PI * 2);
    g.stroke();
  }
  // the windows (cut out: black is transparent)
  g.fillStyle = '#000';
  for (const a0 of [90, -150, -30]) {
    const a = (a0 * Math.PI) / 180;
    const w = (27 * Math.PI) / 180;
    g.beginPath();
    g.arc(c, c, c * 0.84, a - w, a + w);
    g.arc(c, c, c * 0.32, a + w * 0.8, a - w * 0.8, true);
    g.closePath();
    g.fill();
  }
  g.beginPath();
  g.arc(c, c, c * 0.11, 0, Math.PI * 2);
  g.fill();
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}


/**
 * first person: whatever of her own clothes and neck comes within `uClip.w` of `uClip.xyz` (world) is
 * not drawn, so the collar and hood never fill the lens when she looks down
 */
function clipNearEyes<T extends THREE.Material>(m: T, u: { uClip: { value: THREE.Vector4 } }) {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uClip = u.uClip;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vClipW;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvClipW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vClipW;\nuniform vec4 uClip;')
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (distance(vClipW, uClip.xyz) < uClip.w) discard;');
  };
  m.customProgramCacheKey = () => 'clipNearEyes';
  return m;
}

/** a fresh, posable copy of one of the cutscene's people (cast.ts; suspends until loaded); `body` is where the caller places them */
export function dressPerson(kind: Kind, scale: number) {
  const model = cloneSkinned(person(kind));
  model.scale.setScalar(scale);
  const body = new THREE.Group();
  body.add(model);
  const rig = new Rig(model, body);
  rig.face = faceRig(rig);
  return { model, body, rig, hands: new Hands(rig) };
}

export function CineAditi({ drive, anchors }: { drive: React.MutableRefObject<AditiDrive>; anchors?: React.MutableRefObject<Anchors> }) {
  const built = useMemo(() => {
    const clip = { uClip: { value: new THREE.Vector4(0, -100, 0, 0) } };
    const { model, body, rig, hands } = dressPerson('aditi', SCALE);
    // in first person nothing of her head (or her hair) is drawn: all her materials clip round it
    model.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) m.material = clipNearEyes((m.material as THREE.Material).clone(), clip);
    });
    if (import.meta.env.DEV) (window as unknown as { __aditiRig: Rig }).__aditiRig = rig;
    return { model, body, rig, hands, clip };
  }, []);

  const mats = useMemo(() => ({
    phone: new THREE.MeshStandardMaterial({ color: '#15171a', roughness: 0.35, metalness: 0.55 }),
    flange: (() => {
      const t = flangeTexture();
      return new THREE.MeshStandardMaterial({ map: t, alphaMap: t, alphaTest: 0.12, roughness: 0.38, metalness: 0.35, side: THREE.DoubleSide });
    })(),
    tape: new THREE.MeshStandardMaterial({ color: '#3b2a1e', roughness: 0.5, metalness: 0.2 }),
    hub: new THREE.MeshStandardMaterial({ color: '#d8d4cb', roughness: 0.6 }),
  }), []);
  const screen = useMemo(phoneScreen, []);
  const label = useMemo(labelTexture, []);
  const screenMat = useMemo(() => new THREE.MeshBasicMaterial({ map: screen.tex, toneMapped: false }), [screen]);
  const labelMat = useMemo(() => new THREE.MeshStandardMaterial({ map: label.tex, roughness: 0.85 }), [label]);

  const wristR = useRef<THREE.Group>(null);
  const wristL = useRef<THREE.Group>(null);
  const phone = useRef<THREE.Group>(null);
  const phoneLight = useRef<THREE.PointLight>(null);
  const reelHand = useRef<THREE.Group>(null);
  const st = useRef({ phase: 0, last: new THREE.Vector3(), init: false, headYaw: 0, headPitch: 0, ear: 0, phoneTurn: Math.PI });

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const d = drive.current;
    const s = st.current;
    const { body, rig, hands } = built;
    const t = d.time;
    // ── where she stands, and the gait from how far she moved ──
    if (!s.init || d.pos.distanceTo(s.last) > 1.5) {
      s.last.copy(d.pos);
      s.init = true;
    }
    const moved = Math.hypot(d.pos.x - s.last.x, d.pos.z - s.last.z);
    s.last.copy(d.pos);
    body.position.copy(d.pos);
    body.rotation.y = d.yaw;
    const running = d.speed > 1.8;
    s.phase += moved * ((Math.PI * 2) / (running ? 1.6 : 1.15));
    const amp = Math.min(1, d.speed / 1.4) * (running ? 0.7 : 0.45);
    const sw = Math.sin(s.phase);

    rig.reset();
    // ── legs: the stride; hips bob and sway ──
    rig.turn('LeftUpLeg', AXIS.X, -sw * amp);
    rig.turn('RightUpLeg', AXIS.X, sw * amp);
    rig.turn('LeftLeg', AXIS.X, Math.max(0, -sw) * amp * 1.3 + 0.04);
    rig.turn('RightLeg', AXIS.X, Math.max(0, sw) * amp * 1.3 + 0.04);
    rig.turn('LeftFoot', AXIS.X, -Math.max(0, -sw) * amp * 0.5);
    rig.turn('RightFoot', AXIS.X, -Math.max(0, sw) * amp * 0.5);
    // the kurti's side panels go with her thighs
    followLegs(rig, 'Kurti', -sw * amp, sw * amp);
    rig.shift('Hips', tmp.set(0, (-0.01 + Math.abs(Math.cos(s.phase)) * (running ? 0.026 : 0.014) * Math.min(1, amp * 2)) / SCALE, 0));
    rig.turn('Hips', AXIS.Y, sw * 0.07 * amp);
    // standing, her weight drifts slowly from foot to foot, the spine answering it
    const still = 1 - Math.min(1, d.speed / 0.4);
    const shift = (Math.sin(t * 0.7) * 0.7 + Math.sin(t * 0.29 + 2) * 0.3) * still;
    rig.shift('Hips', tmp.set((shift * 0.007) / SCALE, 0, 0));
    rig.turn('Hips', AXIS.Z, shift * 0.014);
    rig.turn('Spine1', AXIS.Z, -shift * 0.012);
    // ── breathing, lean, sobs ──
    const br = Math.sin(t * Math.PI * 2 * d.breathRate);
    const sob = d.sob * (Math.max(0, Math.sin(t * 5.3)) ** 6 * 0.7 + Math.max(0, Math.sin(t * 2.1 + 1)) ** 8 * 0.5);
    const bend = d.lean + br * 0.015 * d.breathDepth + sob * 0.05 + amp * 0.08;
    rig.turn('Spine', AXIS.X, bend * 0.35);
    rig.turn('Spine1', AXIS.X, bend * 0.35);
    rig.turn('Spine2', AXIS.X, bend * 0.3);
    rig.turn('Spine1', AXIS.Y, -sw * 0.05 * amp);
    const shrug = br * 0.03 * d.breathDepth + sob * 0.06;
    rig.turn('RightShoulder', AXIS.Z, shrug);
    rig.turn('LeftShoulder', AXIS.Z, -shrug);
    body.updateMatrixWorld(true);

    // ── the neck: look at what she is looking at ──
    let yaw = 0;
    let pitch = 0.05;
    if (d.look) {
      const L = body.worldToLocal(tmp.copy(d.look)).sub(body.worldToLocal(rig.at('Head', tmp2)));
      yaw = THREE.MathUtils.clamp(Math.atan2(L.x, L.z), -1.3, 1.3);
      pitch = THREE.MathUtils.clamp(Math.atan2(-L.y, Math.hypot(L.x, L.z)) - bend, -0.55, 1.1);
    }
    const shake = d.tremble * 0.006;
    s.headYaw = THREE.MathUtils.damp(s.headYaw, yaw, 4.2, dt);
    s.headPitch = THREE.MathUtils.damp(s.headPitch, pitch, 4.2, dt);
    const hy = s.headYaw + wobble(t * 5, 4) * shake;
    const hp = s.headPitch + wobble(t * 6, 1) * shake + sob * 0.05;
    for (const [n, f] of [['Neck', 0.35], ['Neck1', 0.2], ['Neck2', 0.2], ['Head', 0.25]] as const) {
      rig.turn(n, AXIS.Y, hy * f);
      rig.turn(n, AXIS.X, hp * f);
    }
    rig.turn('Head', AXIS.Z, wobble(t * 4, 7) * shake * 0.5);
    body.updateMatrixWorld(true);

    // ── arms: IK to the wrist goals; otherwise hanging and swinging with the walk ──
    const bodyQ = body.getWorldQuaternion(tmpQ2);
    // the phone at her ear: from where her head is now, the wrist and the hand's frame that put it there
    const earHold = () => {
      const head = rig.bone('Head');
      const turn = head.getWorldQuaternion(new THREE.Quaternion()).multiply(rig.restWorldQ(head, new THREE.Quaternion()).invert());
      const toW = (v: THREE.Vector3) => v.applyQuaternion(bodyQ).applyQuaternion(turn);
      const ear = rig.at('Head', new THREE.Vector3()).add(toW(EAR.clone().sub(rig.restAt('Head')).multiplyScalar(SCALE)));
      const up = toW(PHONE_UP.clone());
      const toHead = toW(new THREE.Vector3(1, 0, 0));
      toHead.addScaledVector(up, -toHead.dot(up)).normalize();
      // the speaker (1.6 cm from the top) on the ear canal, the screen just outside her hair
      const centre = ear.addScaledVector(up, -(0.075 - tn('spk', 0.016))).addScaledVector(toHead, -tn('eo', 0.05));
      // the fingers lie back from the phone's length, towards the back of her head
      const fingers = up.clone().applyAxisAngle(toHead, -tn('fb', 0.45));
      const y = fingers.clone().negate();
      const z = toHead;
      const x = new THREE.Vector3().crossVectors(y, z);
      const q = new THREE.Quaternion().setFromRotationMatrix(tmpM.makeBasis(x, y, z));
      const wristW = centre.clone().addScaledVector(fingers, PHONE_AT_EAR.y).addScaledVector(z, -PHONE_AT_EAR.z);
      // the phone turned in the hand so its top runs along `up`
      const turnIn = Math.atan2(-up.dot(x), up.dot(y));
      return { wristW, q, turnIn };
    };
    const readRoll = d.phoneVisible && d.handR?.face ? tn('roll', 0.75) : 0;
    const arm = (side: -1 | 1, goal: HandGoal | null, wrist: THREE.Group | null) => {
      const P = side < 0 ? 'Right' : 'Left';
      const hang = !goal;
      const g: HandGoal = goal ?? {
        at: new THREE.Vector3(side * 0.19, 0.77, 0.04 + sw * amp * side * 0.18),
        pole: new THREE.Vector3(side * 0.4, -0.3, -1),
      };
      const tr = d.tremble * 0.005;
      const at = g.at.clone().add(new THREE.Vector3(wobble(t * 11, side * 3) * tr, wobble(t * 13, side * 5) * tr, wobble(t * 9, side * 7) * tr));
      const target = body.localToWorld(at);
      const ear = side < 0 ? (g.ear ?? 0) : 0;
      const hold = ear > 0 ? earHold() : null;
      if (hold) target.lerp(hold.wristW, ear);
      const pole = g.pole.clone().applyQuaternion(bodyQ);
      const w = rig.limb(`${P}Arm`, `${P}ForeArm`, `${P}Hand`, target, pole, ELBOW_BACK);
      const elbow = rig.at(`${P}ForeArm`, new THREE.Vector3());
      const fore = new THREE.Vector3().subVectors(w, elbow).normalize();
      // the hand's frame: fingers along -y, palm +z
      let x: THREE.Vector3;
      let y: THREE.Vector3;
      let z: THREE.Vector3;
      if (g.face && g.cradle) {
        // the reel stood up against her palm, the palm turned to her eyes: fingers up its back, leaning in a little
        z = new THREE.Vector3().subVectors(g.face, w).normalize();
        y = new THREE.Vector3(0, -1, 0).addScaledVector(z, z.y).normalize();
        y.applyAxisAngle(z, side * tn('lean', 0.35));
      } else if (g.face) {
        z = new THREE.Vector3().subVectors(g.face, w).normalize();
        y = new THREE.Vector3(0, -1, 0).addScaledVector(z, z.y).normalize();
      } else if (g.aim) {
        y = new THREE.Vector3().subVectors(w, g.aim).normalize();
        z = new THREE.Vector3(0, -1, 0).addScaledVector(y, y.y).normalize();
      } else {
        // fingers carry on from the forearm, the palm turned in towards her thigh
        y = fore.clone().negate();
        z = new THREE.Vector3(-side, 0, hang ? -0.15 : 0.4).applyQuaternion(bodyQ);
        z.addScaledVector(y, -z.dot(y)).normalize();
      }
      // holding the phone to read it, the hand cradles it from below: turned so the fingers wrap its far edge
      const roll = side < 0 ? readRoll : 0;
      if (roll) y.applyAxisAngle(z, roll);
      x = new THREE.Vector3().crossVectors(y, z);
      const wq = new THREE.Quaternion().setFromRotationMatrix(tmpM.makeBasis(x, y, z));
      if (hold) {
        wq.slerp(hold.q, ear);
        y = new THREE.Vector3(0, 1, 0).applyQuaternion(wq);
        z = new THREE.Vector3(0, 0, 1).applyQuaternion(wq);
      }
      if (side < 0) {
        s.ear = ear;
        // (the hand's roll while reading, undone; or the turn that lays it along her cheek)
        const base = Math.PI - readRoll;
        s.phoneTurn = hold ? base + Math.atan2(Math.sin(hold.turnIn - base), Math.cos(hold.turnIn - base)) * ear : base;
      }
      // her own hand turned to that frame; the props ride in the same frame at the wrist
      hands.orient(P, y.clone().negate(), z);
      if (wrist) {
        wrist.position.copy(body.worldToLocal(w.clone()));
        wrist.quaternion.copy(bodyQ).invert().multiply(wq);
        wrist.updateMatrixWorld(true);
      }
    };
    arm(-1, d.handR, wristR.current);
    arm(1, d.handL, wristL.current);
    hands.pose('Right', { ...d.gripR, tense: (d.gripR.tense ?? 0) + d.tremble * 0.04 * (1 + wobble(t * 8, 2)) });
    hands.pose('Left', { ...d.gripL, tense: (d.gripL.tense ?? 0) + d.tremble * 0.04 * (1 + wobble(t * 8, 9)) });

    // ── her face: blinks, fear, tears, words; her eyes on what she looks at ──
    const fear = THREE.MathUtils.clamp(d.tremble, 0, 1);
    const cry = d.sob;
    const talk = d.talk * (0.5 + 0.5 * Math.abs(Math.sin(t * 11.3) * Math.sin(t * 4.1 + 1)));
    const blink = blinkAt(t, 2);
    rig.morph('eyeBlinkLeft', Math.max(blink, cry * 0.35));
    rig.morph('eyeBlinkRight', Math.max(blink, cry * 0.35));
    rig.morph('browInnerUp', 0.25 + fear * 0.45 + cry * 0.3);
    rig.morph('browDownLeft', cry * 0.25);
    rig.morph('browDownRight', cry * 0.25);
    rig.morph('eyeWideLeft', fear * 0.35 * (1 - cry));
    rig.morph('eyeWideRight', fear * 0.35 * (1 - cry));
    rig.morph('mouthFrownLeft', cry * 0.6 + fear * 0.15);
    rig.morph('mouthFrownRight', cry * 0.6 + fear * 0.15);
    rig.morph('mouthStretchLeft', cry * 0.35);
    rig.morph('mouthStretchRight', cry * 0.35);
    rig.morph('jawOpen', 0.04 + talk * 0.32 + d.breathDepth * 0.06 * Math.max(0, br));
    rig.morph('mouthFunnel', talk * 0.2);
    if (d.look && !d.fp) {
      for (const e of ['LeftEye', 'RightEye']) {
        const b = rig.bone(e);
        const from = b.getWorldPosition(tmp);
        const dir = tmp2.subVectors(d.look, from).normalize();
        rig.aim(b, AXIS.Z, AXIS.Y, dir, tmp.set(0, 1, 0));
      }
    }
    const nk = rig.at('Head', tmp).add(tmp2.set(0, tn('cy', 0.035), 0));
    built.clip.uClip.value.set(nk.x, nk.y, nk.z, d.fp ? tn('cr', 0.175) : 0);

    if (phone.current) {
      phone.current.visible = d.phoneVisible;
      phone.current.position.set(tn('px', 0), THREE.MathUtils.lerp(tn('py', -0.105), PHONE_AT_EAR.y, s.ear), tn('pz', 0.03));
      // turned back against the hand's roll, so it stays upright in the cradle; at her ear, along her cheek
      phone.current.rotation.z = s.phoneTurn;
    }
    screen.set(d.phone);
    // kept under the bloom threshold, so the text on it stays sharp
    screenMat.color.setScalar(0.1 + 0.55 * d.screen);
    if (phoneLight.current) phoneLight.current.intensity = d.phoneVisible ? d.screen * 0.12 : 0;
    if (reelHand.current) reelHand.current.visible = d.reelInHand;
    label.set(d.label, t);

    // where things really are, for the lens (it is placed after this, the same frame)
    const an = anchors?.current;
    if (an && phone.current && reelHand.current) {
      body.updateMatrixWorld(true);
      const head = rig.bone('Head');
      head.getWorldQuaternion(tmpQ);
      const turnQ = tmpQ.multiply(rig.restWorldQ(head, new THREE.Quaternion()).invert());
      an.gaze.set(0, 0, 1).applyQuaternion(bodyQ).applyQuaternion(turnQ).normalize();
      rig.at('LeftEye', an.eye).add(rig.at('RightEye', tmp)).multiplyScalar(0.5).addScaledVector(an.gaze, 0.02);
      rig.at('Head', an.head).add(tmp.set(0, 0.08, 0));
      phone.current.getWorldPosition(an.phone);
      phone.current.localToWorld(an.keys.set(0, -0.045, 0.006));
      const reel = reelHand.current;
      if (import.meta.env.DEV) (window as unknown as { __reel: THREE.Object3D }).__reel = reel;
      reel.getWorldPosition(an.reel);
      reel.localToWorld(an.label.set(0, 0.046, 0.0087));
    }
  }, 0);

  const reel = (withLabel: boolean) => (
    <group rotation={[Math.PI / 2, 0, 0]}>
      {[-0.0075, 0.0075].map((y) => (
        <mesh key={y} material={mats.flange} position={[0, y, 0]} rotation={[-Math.PI / 2, 0, 0]} castShadow>
          <circleGeometry args={[0.089, 64]} />
        </mesh>
      ))}
      <mesh material={mats.tape}>
        <cylinderGeometry args={[0.066, 0.066, 0.0132, 36]} />
      </mesh>
      <mesh material={mats.hub} position={[0, 0.0005, 0]}>
        <cylinderGeometry args={[0.021, 0.021, 0.0175, 20]} />
      </mesh>
      {withLabel && (
        <mesh material={labelMat} position={[0, 0.0087, -0.046]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[0.07, 0.0219]} />
        </mesh>
      )}
    </group>
  );

  return (
    <primitive object={built.body}>
      {/* the phone in her right hand */}
      <group ref={wristR}>
        {/* the phone on her palm and fingers: its top towards her fingertips, the screen facing out of the palm */}
        <group ref={phone} position={[0.0, -0.105, 0.03]} rotation={[0, 0, Math.PI]} visible={false}>
          <mesh material={mats.phone} castShadow>
            <boxGeometry args={[0.072, 0.15, 0.0085]} />
          </mesh>
          <mesh material={screenMat} position={[0, 0, 0.0044]}>
            <planeGeometry args={[0.066, 0.143]} />
          </mesh>
          <pointLight ref={phoneLight} color="#bcd2ff" intensity={0} distance={1.2} decay={2} position={[0, 0, 0.14]} />
        </group>
      </group>
      {/* the reel in her left hand: off the palm by the fingers' thickness, the fingers up its back, its rim in
          the web of her thumb and the thumb over its face (measured so no joint is inside it) */}
      <group ref={wristL}>
        <group ref={reelHand} position={[0.057, -0.139, 0.036]} rotation={[0, 0, Math.PI]} visible={false}>
          {reel(true)}
        </group>
      </group>
    </primitive>
  );
}
