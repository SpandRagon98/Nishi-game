import * as THREE from 'three';
import { DRACOLoader, DRACO_GLTF_CONFIG } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import aditiUrl from '../story/road/assets/aditi2.glb?url';
import kabirUrl from '../story/cast/kabir.glb?url';
import { AXIS, blinkAt, Rig } from '../notalone/avatar';
import { faceRig, followLegs, Hands, prepare } from '../notalone/cast';
import { NO_MIRROR } from './road';

/**
 * Inside the car: the steering wheel cut loose from the body so it turns, the three dials lit and
 * reading, Kabir at the wheel with his hands on it and Aditi beside him. Car space: +z ahead, +x left.
 * The people are fetched the first time someone looks in; until then two dark shapes stand in for them.
 */
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const WHEEL = { c: V(-0.41, 0.82, 0.377), r: 0.18, tilt: 0.3 };
const SEAT = { kabir: V(-0.355, 0.6, -0.07), aditi: V(0.355, 0.6, -0.07) };
const DIALS = [
  { x: -0.28, max: 100, big: 'C' },
  { x: -0.39, max: 120, big: 'km/h' },
  { x: -0.496, max: 1, big: 'F' },
];

type Seated = { body: THREE.Group; rig: Rig; hands: Hands; yaw: number; pitch: number };

export function makeCabin(body: THREE.Object3D, carRoot: THREE.Object3D, stand: THREE.Object3D[]) {
  /* the wheel: its triangles taken out of the car's body into a mesh that turns about the column */
  const column = new THREE.Group();
  column.position.copy(WHEEL.c);
  column.rotation.x = WHEEL.tilt;
  const wheel = new THREE.Group();
  column.add(wheel);
  body.add(column);
  carRoot.updateWorldMatrix(true, true);
  body.updateWorldMatrix(true, true);
  const toBody = body.matrixWorld.clone().invert();
  const box = new THREE.Box3(V(-0.595, 0.645, 0.312), V(-0.225, 0.995, 0.443));
  carRoot.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || Array.isArray(m.material) || m.material.name !== 'Body' || m.geometry.getAttribute('position').count < 20000) return;
    const M = toBody.clone().multiply(m.matrixWorld);
    const pos = m.geometry.getAttribute('position');
    const ix = m.geometry.index!;
    const inside = new Uint8Array(pos.count);
    const p = V();
    for (let i = 0; i < pos.count; i++) inside[i] = box.containsPoint(p.fromBufferAttribute(pos, i).applyMatrix4(M)) ? 1 : 0;
    const mine: number[] = [];
    const rest: number[] = [];
    for (let i = 0; i < ix.count; i += 3) {
      const [a, b, c] = [ix.getX(i), ix.getX(i + 1), ix.getX(i + 2)];
      (inside[a] && inside[b] && inside[c] ? mine : rest).push(a, b, c);
    }
    const g = m.geometry.clone();
    g.setIndex(mine);
    m.geometry.setIndex(rest);
    const w = new THREE.Mesh(g, m.material);
    column.updateMatrix();
    column.matrix.clone().invert().multiply(M).decompose(w.position, w.quaternion, w.scale);
    w.layers.set(NO_MIRROR);
    wheel.add(w);
  });

  /* the dials */
  const needles = DIALS.map(({ x, max, big }, k) => {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d')!;
    g.fillStyle = '#040606';
    g.fillRect(0, 0, 128, 128);
    g.translate(64, 64);
    g.strokeStyle = g.fillStyle = '#b9ffe2';
    g.font = '13px sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const n = k === 1 ? 12 : 4;
    for (let i = 0; i <= n; i++) {
      const a = -2.2 + (4.4 * i) / n;
      g.lineWidth = i % 2 ? 1.5 : 3;
      g.beginPath();
      g.moveTo(Math.sin(a) * 56, -Math.cos(a) * 56);
      g.lineTo(Math.sin(a) * 47, -Math.cos(a) * 47);
      g.stroke();
      if (k === 1 && i % 2 === 0) g.fillText(String((max / n) * i), Math.sin(a) * 36, -Math.cos(a) * 36);
    }
    g.fillText(big, 0, 26);
    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    const face = new THREE.Mesh(new THREE.CircleGeometry(0.044, 24), new THREE.MeshBasicMaterial({ map, color: '#7fa898', fog: false }));
    face.position.set(x, 0.89, 0.583);
    face.rotation.y = Math.PI;
    const hand = new THREE.Mesh(new THREE.PlaneGeometry(0.0022, 0.034).translate(0, 0.013, 0), new THREE.MeshBasicMaterial({ color: '#ff5a2a', fog: false }));
    hand.position.z = 0.001;
    face.add(hand);
    face.traverse((o) => o.layers.set(NO_MIRROR));
    body.add(face);
    return hand;
  });

  /* the two of them */
  const people: { kabir?: Seated; aditi?: Seated } = {};
  let loading: Promise<void> | null = null;
  const sit = (g: THREE.Object3D, at: THREE.Vector3, scale: number): Seated => {
    prepare(g);
    g.scale.setScalar(scale);
    const b = new THREE.Group();
    b.add(g);
    b.position.set(at.x, 0, at.z);
    const rig = new Rig(g, b);
    rig.face = faceRig(rig);
    g.traverse((o) => {
      o.layers.set(NO_MIRROR);
      o.castShadow = false;
      // (a few of her vertices follow no bone and would stay standing when she sits: out with them)
      const m = o as THREE.SkinnedMesh;
      const loose = m.isSkinnedMesh ? m.skeleton.bones.findIndex((x) => x.name === 'neutral_bone') : -1;
      if (loose < 0) return;
      const { index, attributes } = m.geometry;
      const on = (i: number) => attributes.skinIndex.getX(i) === loose && attributes.skinWeight.getX(i) > 0.5;
      const keep: number[] = [];
      for (let i = 0; i < index!.count; i += 3) {
        const t = [index!.getX(i), index!.getX(i + 1), index!.getX(i + 2)];
        if (!t.some(on)) keep.push(...t);
      }
      m.geometry.setIndex(keep);
    });
    b.visible = false;
    body.add(b);
    return { body: b, rig, hands: new Hands(rig), yaw: 0, pitch: 0 };
  };
  const load = () =>
    (loading ??= (async () => {
      const gltf = new GLTFLoader().setDRACOLoader(new DRACOLoader().setDecoderPath(DRACO_GLTF_CONFIG));
      const [k, a] = await Promise.all([gltf.loadAsync(kabirUrl), gltf.loadAsync(aditiUrl)]);
      people.kabir = sit(k.scene, SEAT.kabir, 1);
      people.aditi = sit(a.scene, SEAT.aditi, 0.965);
    })().catch(() => {
      loading = null; // (no signal: the dark shapes stay, and the next look in tries again)
    }));

  const q = new THREE.Quaternion();
  const world = (v: THREE.Vector3) => body.localToWorld(v);
  const turned = (v: THREE.Vector3) => v.applyQuaternion(q).normalize();
  function pose(p: Seated, seatY: number, t: number, lean: number, yaw: number, pitch: number, dt: number, floorZ: number) {
    const { rig, body: b } = p;
    const S = rig.model.scale.x;
    rig.reset();
    rig.shift('Hips', V(0, (seatY - rig.restAt('Hips').y * S) / S, 0));
    const br = Math.sin(t * 1.5) * 0.012;
    for (const n of ['Spine', 'Spine1', 'Spine2']) {
      rig.turn(n, AXIS.X, (br - 0.05) / 3);
      rig.turn(n, AXIS.Z, lean / 3);
    }
    p.yaw = THREE.MathUtils.damp(p.yaw, yaw, 4, dt);
    p.pitch = THREE.MathUtils.damp(p.pitch, pitch, 4, dt);
    for (const [n, f] of [['Neck', 0.3], ['Neck1', 0.2], ['Neck2', 0.2], ['Head', 0.3]] as const) {
      rig.turn(n, AXIS.Y, p.yaw * f);
      rig.turn(n, AXIS.X, p.pitch * f);
      rig.turn(n, AXIS.Z, -lean * f * 0.6);
    }
    b.updateMatrixWorld(true);
    for (const [s, side] of [['Left', 1], ['Right', -1]] as const)
      rig.limb(`${s}UpLeg`, `${s}Leg`, `${s}Foot`, world(V(b.position.x + side * 0.12, 0.42, floorZ)), turned(V(side * 0.35, 1, 0.2)), V(0, 0, 1));
    const shut = blinkAt(t, seatY * 7 + b.position.x);
    rig.morph('eyeBlinkLeft', shut);
    rig.morph('eyeBlinkRight', shut);
  }
  function arm(p: Seated, side: 1 | -1, at: THREE.Vector3, fingers: THREE.Vector3, palm: THREE.Vector3, grip: 'fist' | 'relax') {
    const s = side > 0 ? 'Left' : 'Right';
    p.rig.limb(`${s}Arm`, `${s}ForeArm`, `${s}Hand`, world(at), turned(V(side * 0.6, -1, -0.25)), V(0, 0, -1));
    const f = turned(fingers);
    const n = turned(palm);
    n.addScaledVector(f, -n.dot(f)).normalize();
    p.hands.orient(s, f, n);
    p.hands.pose(s, { grip, tense: grip === 'fist' ? 0.1 : 0 });
  }

  const eye = V(-0.355, 1.2, -0.06);
  return {
    load,
    people,
    /** where Kabir's eyes are, in the car's space */
    eye,
    /** `view`: 0 outside, 1 the back seat, 2 through his eyes; `steer`: the road wheels (+ left) */
    tick(dt: number, t: number, steer: number, speed: number, view: 0 | 1 | 2, look: { k: number; a: number }) {
      const th = THREE.MathUtils.clamp(-steer * 3.2, -2, 2);
      wheel.rotation.z = th;
      const kmh = speed * 3.6;
      needles[0].rotation.z = 0.5;
      needles[1].rotation.z = 2.2 - (4.4 * Math.min(kmh, 120)) / 120 + Math.sin(t * 23) * 0.006 * Math.min(1, speed);
      needles[2].rotation.z = -0.35;
      const { kabir, aditi } = people;
      const real = view > 0 && !!kabir && !!aditi;
      for (const o of stand) o.visible = !real && view !== 2;
      if (kabir) kabir.body.visible = real;
      if (aditi) aditi.body.visible = real && view === 1;
      if (!real) return;
      body.updateWorldMatrix(true, false);
      body.getWorldQuaternion(q);
      const lean = THREE.MathUtils.clamp(steer * speed * 0.03, -0.09, 0.09);
      pose(kabir, SEAT.kabir.y, t, lean, view === 2 ? 0 : look.k + steer * 0.5, 0.04, dt, 0.72);
      // the hands ride the rim, and let it slide through them past a quarter turn
      const held = THREE.MathUtils.clamp(th, -1, 1);
      const back = V(0, Math.sin(WHEEL.tilt), -Math.cos(WHEEL.tilt));
      for (const side of [1, -1] as const) {
        const a = (-side * Math.PI) / 3 + held;
        const radial = V(-Math.sin(a), Math.cos(a), 0).applyAxisAngle(AXIS.X, WHEEL.tilt);
        arm(
          kabir,
          side,
          WHEEL.c.clone().addScaledVector(radial, WHEEL.r + 0.03).addScaledVector(back, 0.07),
          back.clone().negate().addScaledVector(radial, -0.35),
          radial.clone().negate().addScaledVector(back, 0.25),
          'fist',
        );
      }
      // through his eyes there is no head in the way
      kabir.rig.bone('Head').scale.setScalar(view === 2 ? 0.001 : 1);
      if (view === 1) {
        pose(aditi, SEAT.aditi.y, t + 3, lean, look.a, 0.06, dt, 0.7);
        followLegs(aditi.rig, 'Kurti', -0.9, -0.9);
        for (const side of [1, -1] as const) arm(aditi, side, V(SEAT.aditi.x + side * 0.08, 0.79, 0.15), V(-side * 0.3, -0.2, 1), V(0, -1, 0), 'relax');
      }
    },
  };
}
