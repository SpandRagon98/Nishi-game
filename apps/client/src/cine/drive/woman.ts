import * as THREE from 'three';
import { audio } from '../../audio/engine';
import { AXIS, Rig } from '../notalone/avatar';
import { faceRig, Hands, followLegs } from '../notalone/cast';
import { NO_MIRROR } from './road';

/**
 * The woman Kabir keeps seeing in the mist: Aditi's mother, drained. A bone-white saree with its red
 * border, wet black hair to her thighs hung over her face, the eyes white, the neck broken over to one side.
 * She hangs a hand's breadth off the road and moves in jerks, a few frames a second, as if the film were
 * missing pieces. The cold light behind her cuts her out of the mist; up close she comes apart into smoke.
 */
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const { clamp, damp, lerp } = THREE.MathUtils;
const RND = (k: number) => {
  const s = Math.sin(k * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

const NOISE3 = `
float h3(vec3 p){ p = fract(p * 0.3183 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float vn3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }
`;
const soft = (() => {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,1)');
  r.addColorStop(0.35, 'rgba(255,255,255,0.42)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
})();

export function makeWoman(model: THREE.Object3D, scene: THREE.Scene) {
  const root = new THREE.Group();
  root.visible = false;
  scene.add(root);
  root.add(model);
  model.scale.setScalar(1.1); // a head too tall
  const u = {
    uGone: { value: 0 },
    uT: { value: 0 },
    uRim: { value: 1 },
    /** her own pallor: how much of her shows with no light on her */
    uPale: { value: 0.4 },
    uEyeL: { value: V() },
    uEyeR: { value: V() },
    uMouth: { value: V() },
    /** her hair drawn aside off her face */
    uPart: { value: 0 },
  };

  /** every surface of her: its colour drained to `tone`, wet at the hem, a cold edge of light, and the coming apart */
  const drained = (src: THREE.MeshStandardMaterial, tone: string, keep: number, rim: number, rough: number, flesh = false) => {
    const m = new THREE.MeshStandardMaterial({ map: src.map, normalMap: src.normalMap, color: tone, roughness: rough, metalness: 0, alphaHash: true, side: THREE.DoubleSide, fog: false });
    if (/Hair/.test(src.name)) m.alphaTest = 0.35;
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, u);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uGone, uT; varying float vH; varying vec3 vRest;')
        .replace('#include <skinning_vertex>', `#include <skinning_vertex>
          vH = position.y;
          vRest = position;
          vec3 pq = transformed * 9.0;
          transformed += uGone * (vec3(sin(pq.y + uT * 7.0), 0.6 + sin(pq.x * 1.7) * 0.5, cos(pq.y * 1.3 + pq.x)) * 0.22 + normalize(objectNormal + 1e-4) * 0.1);`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uRim, uPale; uniform vec3 uEyeL, uEyeR, uMouth; varying float vH; varying vec3 vRest;\n' + NOISE3)
        .replace('#include <map_fragment>', `
          #ifdef USE_MAP
            vec4 mc = texture2D(map, vMapUv);
            float lu = dot(mc.rgb, vec3(0.35, 0.5, 0.15));
            diffuseColor *= vec4(mix(vec3(clamp(lu * 1.6 + 0.25, 0.0, 1.2)), mc.rgb, ${keep.toFixed(2)}), mc.a);
          #endif
          diffuseColor.rgb *= mix(0.16, 1.0, smoothstep(0.05, 0.75, vH));
          ${flesh ? `
          // weeks in the water: blotched, the veins up, the sockets and the mouth gone black
          float bl = vn3(vRest * 38.0) * 0.6 + vn3(vRest * 90.0) * 0.4;
          float ve = 1.0 - smoothstep(0.0, 0.07, abs(vn3(vRest * 27.0 + 5.0) - 0.5));
          diffuseColor.rgb *= mix(0.45, 1.15, bl);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05, 0.035, 0.07), ve * 0.55);
          float pit = max(smoothstep(0.036, 0.012, distance(vRest, uEyeL)), smoothstep(0.036, 0.012, distance(vRest, uEyeR)));
          pit = max(pit, smoothstep(0.036, 0.016, length((vRest - uMouth) * vec3(0.9, 1.5, 0.8))));
          diffuseColor.rgb *= 1.0 - 0.94 * pit;` : ''}`)
        .replace('#include <opaque_fragment>', `
          float edge = pow(clamp(1.0 - abs(dot(normalize(normal + 1e-4), normalize(vViewPosition))), 0.0, 1.0), 2.5);
          outgoingLight += vec3(0.42, 0.62, 0.72) * edge * ${rim.toFixed(2)} * uRim;
          outgoingLight += diffuseColor.rgb * uPale;
          #include <opaque_fragment>`);
    };
    m.customProgramCacheKey = () => `woman${keep}${rim}${flesh}`;
    return m;
  };
  const mats: THREE.MeshStandardMaterial[] = [];
  const eyes = new THREE.MeshBasicMaterial({ color: '#dfeef0', fog: false, transparent: true });
  model.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const src = m.material as THREE.MeshStandardMaterial;
    const n = src.name;
    m.frustumCulled = false;
    if (/Lashes|Brows|Pearl|Hardware/.test(n)) return void (m.visible = false);
    if (/Eyes/.test(n)) return void (m.material = eyes);
    const mat = /Skin/.test(n)
      ? drained(src, '#6b7779', 0.05, 0.12, 0.8, true)
      : /Hair|Shoe/.test(n)
        ? drained(src, '#040405', 0, 0.05, 0.85)
        : /Zari|Bindi/.test(n)
          ? drained(src, '#6e0a0c', 0.3, 0.2, 0.7)
          : /Blouse/.test(n)
            ? drained(src, '#3a0a0c', 0.2, 0.25, 0.8)
            : drained(src, '#6f7674', 0, 0.35, 0.9);
    m.material = mat;
    mats.push(mat);
  });

  const rig = new Rig(model, root);
  const face = faceRig(rig);
  const hands = new Hands(rig);
  const S = rig.model.scale.x;
  u.uEyeL.value.copy(rig.restAt('LeftEye'));
  u.uEyeR.value.copy(rig.restAt('RightEye'));
  for (const e of [u.uEyeL.value, u.uEyeR.value]) e.z += 0.012;
  u.uMouth.value.copy(u.uEyeL.value).add(u.uEyeR.value).multiplyScalar(0.5).add(V(0, -0.072, 0.012));

  /* her hair: long wet hanks from the crown, down over the face and the shoulders */
  const hair = (() => {
    const N = 210;
    const SEG = 12;
    const pos: number[] = [];
    const idx: number[] = [];
    const nor: number[] = [];
    const amt: number[] = [];
    for (let i = 0; i < N; i++) {
      // all the way round, thinner in front: a gap where one eye looks out
      const a = (i / N) * Math.PI * 2 + (RND(i) - 0.5) * 0.12; // 0 = straight ahead (+z)
      const front = Math.cos(a);
      if (front > 0.7 && Math.sin(a) > 0.02 && Math.sin(a) < 0.62) continue;
      const L = 1.0 + RND(i + 50) * 0.35 - (front > 0.6 ? 0.28 : 0);
      const w = 0.007 + RND(i + 90) * 0.009;
      const base = pos.length / 3;
      for (let s = 0; s <= SEG; s++) {
        const t = s / SEG;
        // out over the crown, in to the neck, out over the shoulders, and straight down
        const over = clamp(t / 0.16, 0, 1);
        const y = over < 1 ? 0.125 * Math.cos((over * Math.PI) / 2) : -(t - 0.16) * L * 1.15;
        const sh = Math.max(0, 1 - Math.abs(t - 0.38) / 0.22);
        const r = Math.sin((over * Math.PI) / 2) * (0.108 + 0.012 * RND(i + 7)) + sh * 0.055 * Math.abs(Math.sin(a)) + t * 0.03;
        const wob = (RND(i * 3 + s) - 0.5) * 0.018 * t;
        const x = Math.sin(a) * r + wob;
        const z = Math.cos(a) * r * 1.08 + wob;
        const k = w * (1 - t * t * 0.85);
        const [tx, tz] = [Math.cos(a), -Math.sin(a)];
        pos.push(x - tx * k, y, z - tz * k, x + tx * k, y, z + tz * k);
        nor.push(Math.sin(a), 0.1, Math.cos(a), Math.sin(a), 0.1, Math.cos(a));
        amt.push(t, -1, i, t, 1, i);
        if (s < SEG) idx.push(base + s * 2, base + s * 2 + 1, base + s * 2 + 2, base + s * 2 + 1, base + s * 2 + 3, base + s * 2 + 2);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('aT', new THREE.Float32BufferAttribute(amt, 3));
    g.setIndex(idx);
    const m = new THREE.MeshStandardMaterial({ color: '#030303', roughness: 0.9, envMapIntensity: 0, side: THREE.DoubleSide, alphaHash: true, fog: false });
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, u);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec3 aT; varying vec3 vT; uniform float uGone, uT, uPart;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vT = aT;
          float sway = aT.x * aT.x;
          float fr = smoothstep(0.35, 0.95, normal.z) * smoothstep(0.02, 0.2, aT.x);
          transformed.x += (normal.x > 0.32 ? 1.0 : -1.0) * fr * uPart * 0.085;
          transformed.z -= fr * uPart * 0.045;
          transformed.x += sway * (sin(uT * 1.1 + position.x * 20.0) * 0.05 + uGone * sin(position.z * 40.0) * 0.8);
          transformed.z += sway * (cos(uT * 0.9 + position.x * 14.0) * 0.04 + uGone * cos(position.x * 40.0) * 0.8);
          transformed.y += uGone * aT.x * 0.9;`);
      // each hank is strands: some end early, the tips are all gaps
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vT;').replace('#include <map_fragment>', `
          float sid = floor((vT.y * 0.5 + 0.5) * 5.0) + vT.z * 7.0;
          float sr = fract(sin(sid * 12.9898) * 43758.5453);
          if (sr < vT.x * 0.85 - 0.1) discard;
          diffuseColor.rgb *= 0.3 + 1.4 * sr;`);
    };
    const mesh = new THREE.Mesh(g, m);
    mesh.frustumCulled = false;
    mesh.scale.setScalar(S);
    root.add(mesh);
    mats.push(m);
    return mesh;
  })();

  /* the cold light in the mist behind her: what makes her a figure at forty metres */
  const glowM = new THREE.SpriteMaterial({ map: soft, color: '#7d98a4', transparent: true, opacity: 0, depthWrite: false, fog: false });
  const glow = new THREE.Sprite(glowM);
  glow.scale.set(5.5, 6, 1);
  glow.renderOrder = 2;
  glow.layers.set(NO_MIRROR);
  scene.add(glow);
  // and what lights her face when she is at the glass
  const lamp = new THREE.PointLight('#b9d2d8', 0, 5, 2);
  scene.add(lamp);

  /* the smoke she leaves */
  const smoke = (() => {
    const n = 110;
    const p = new Float32Array(n * 3);
    const s = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const y = RND(i) * 1.75;
      const a = RND(i + 200) * 6.283;
      const w = (y > 1.5 ? 0.12 : 0.26) * Math.sqrt(RND(i + 400));
      p.set([Math.cos(a) * w, y, Math.sin(a) * w], i * 3);
      s.set([RND(i + 600), RND(i + 800), RND(i + 1000)], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    g.setAttribute('aS', new THREE.BufferAttribute(s, 3));
    const m = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uA: { value: 9 }, uH: { value: 700 } },
      vertexShader: `attribute vec3 aS; uniform float uA, uH; varying float vA; varying float vS;
        void main(){ float t = clamp((uA - aS.x * 0.35) / (1.3 + aS.y), 0.0, 1.0); float e = 1.0 - pow(1.0 - t, 2.5);
          vec3 q = position; q.xz *= 1.0 + e * (2.5 + 3.0 * aS.y); q.y += e * (0.5 + 1.1 * aS.z) - 0.35 * t * aS.y;
          q.x += sin(aS.z * 40.0 + e * 5.0) * 0.4 * e; q.z += cos(aS.x * 40.0 + e * 5.0) * 0.4 * e;
          vec4 mv = modelViewMatrix * vec4(q, 1.0);
          vA = smoothstep(0.0, 0.08, t) * pow(1.0 - t, 1.6) * smoothstep(0.3, 1.6, -mv.z); vS = aS.y;
          gl_PointSize = uH * (0.35 + 1.3 * e) / max(-mv.z, 0.4); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying float vA; varying float vS;
        void main(){ float r = length(gl_PointCoord - 0.5) * 2.0; float a = 1.0 - smoothstep(0.0, 1.0, r); a = a * a * vA * 0.22;
          if (a < 0.003) discard; gl_FragColor = vec4(mix(vec3(0.02, 0.025, 0.03), vec3(0.36, 0.44, 0.48), vS), a); }`,
    });
    const pts = new THREE.Points(g, m);
    pts.frustumCulled = false;
    pts.visible = false;
    pts.renderOrder = 6;
    pts.layers.set(NO_MIRROR);
    scene.add(pts);
    return { pts, uni: m.uniforms };
  })();

  const st = { mouth: 0, reach: 0, look: V(0, 1.4, 5), tilt: 0.42 };
  const w = V();
  const q = new THREE.Quaternion();
  function pose(t: number, dt: number) {
    // held on nines: she does not move, she is in one place and then in another
    const f = Math.floor(t * 9);
    const fit = RND(Math.floor(t * 1.7)) > 0.72 ? 1 : 0.18;
    const j = (k: number) => (RND(f + k * 53) - 0.5) * fit;
    root.updateMatrixWorld(true);
    const L = root.worldToLocal(w.copy(st.look));
    const yaw = clamp(Math.atan2(L.x, L.z), -1.9, 1.9);
    rig.reset();
    rig.turn('Spine', AXIS.X, 0.1 + 0.25 * st.reach);
    rig.turn('Spine1', AXIS.Z, -0.08 + j(1) * 0.12);
    rig.turn('Spine2', AXIS.X, 0.12);
    for (const [n, k] of [['Neck', 0.3], ['Neck1', 0.2], ['Neck2', 0.2], ['Head', 0.3]] as const) {
      rig.turn(n, AXIS.Y, yaw * k + j(2) * 0.25);
      rig.turn(n, AXIS.Z, (st.tilt + j(3) * 0.5) * k * 1.4);
      rig.turn(n, AXIS.X, (0.16 - 0.3 * st.mouth) * k + j(4) * 0.1);
    }
    // the legs trail: the toes drawn down, nothing under them
    rig.turn('LeftUpLeg', AXIS.X, 0.1);
    rig.turn('RightUpLeg', AXIS.X, 0.02);
    rig.turn('LeftFoot', AXIS.X, 0.7);
    rig.turn('RightFoot', AXIS.X, 0.8);
    followLegs(rig, 'Saree', 0.1, 0.05);
    root.updateMatrixWorld(true);
    root.getWorldQuaternion(q);
    for (const [s, side] of [['Left', 1], ['Right', -1]] as const) {
      const hang = V(side * 0.27, 0.68 * S + j(5 + side) * 0.05, 0.1);
      const out = V(side * 0.2, 1.42 * S + j(7 + side) * 0.06, 0.62);
      const at = root.localToWorld(hang.lerp(out, st.reach));
      rig.limb(`${s}Arm`, `${s}ForeArm`, `${s}Hand`, at, V(side * 0.7, -0.4, -0.6).applyQuaternion(q), V(0, 0, -1));
      const fing = V(-side * 0.1, lerp(-1, 0.35, st.reach), lerp(0.12, 1, st.reach)).applyQuaternion(q).normalize();
      const palm = V(-side * (1 - st.reach), -st.reach * 0.6, -0.2 + st.reach).applyQuaternion(q);
      palm.addScaledVector(fing, -palm.dot(fing)).normalize();
      hands.orient(s, fing, palm);
      hands.pose(s, { grip: 'point', to: 'relax', k: 1.25, tense: 0.12 + j(9) * 0.2 });
      const l = side > 0 ? 'L' : 'R';
      for (let i = 2; i <= 5; i++) rig.bones[`finger${i}_1_${l}`]?.scale.setScalar(1.35);
    }
    // the mouth: it opens past where a jaw stops
    if (rig.bones.jaw) {
      rig.turn('jaw', AXIS.X, 0.05 + st.mouth * 0.62 + j(11) * 0.06);
      rig.shift('jaw', V(0, -0.016 * st.mouth, 0));
    }
    u.uPart.value = clamp(st.mouth * 0.75 + st.reach * 0.35, 0.15, 1);
    face('eyeWideLeft', 1);
    face('eyeWideRight', 1);
    root.updateMatrixWorld(true);
    // the hair hangs from wherever the head is, and only half follows its turn
    const head = rig.bone('Head');
    head.getWorldPosition(w);
    root.worldToLocal(w);
    hair.position.set(w.x, w.y + 0.085 * S, w.z + 0.012);
    hair.rotation.set(0, yaw * 0.8, -st.tilt * 0.35 * (1 - st.reach * 0.4));
    void dt;
  }

  return {
    root,
    /** what she is doing: how far her mouth is open, her arms out, what she faces */
    st,
    /** she comes apart where she stands */
    burst() {
      smoke.pts.position.copy(root.position);
      smoke.uni.uA.value = 0;
      smoke.pts.visible = true;
    },
    /** `a`: how much of her there is; `air`: how much of her the mist leaves; `near`: metres to the lens */
    tick(dt: number, t: number, a: number, air: number, going: boolean, near: number, cam: THREE.Vector3, h: number) {
      if (smoke.pts.visible) {
        smoke.uni.uA.value += dt;
        smoke.uni.uH.value = h;
        if (smoke.uni.uA.value > 2.8) smoke.pts.visible = false;
      }
      glow.visible = root.visible;
      lamp.intensity = root.visible ? (0.55 + 0.7 * st.reach) * a * clamp((7 - near) / 4, 0, 1) : 0;
      if (!root.visible) return;
      u.uT.value = t;
      u.uPale.value = lerp(0.12, 0.75, clamp((near - 4) / 16, 0, 1));
      u.uGone.value = damp(u.uGone.value, going ? 1 : 0, going ? 4 : 30, dt);
      for (const m of mats) m.opacity = a * air;
      eyes.opacity = a * lerp(0.75, 1, air);
      // (behind her as the lens sees it)
      const d = w.copy(root.position).sub(cam).setY(0).normalize();
      glow.position.copy(root.position).addScaledVector(d, 1.6);
      glow.position.y = 1.35;
      glowM.opacity = 0.5 * a * clamp((near - 5) / 14, 0, 1) * (0.86 + 0.14 * Math.sin(t * 13) * Math.sin(t * 5.3));
      lamp.position.copy(root.position).addScaledVector(d, -0.9);
      lamp.position.y = 1.2;
      pose(t, dt);
    },
  };
}

/* ───────────────────────────── what she sounds like ───────────────────────────── */

const now = () => (audio.ctx ? audio.ctx.currentTime + 0.01 : -1);
export const her = {
  /** seen: the air goes tight. A cluster bowed up out of nothing, and one low blow */
  seen(k = 1) {
    const t = now();
    if (t < 0) return;
    const d = audio.buses.effects;
    audio.tone(43, 'sine', t, 0.004, 0.45 * k, 1.5, d);
    audio.burst(t, 0.5, 0.35 * k, { type: 'lowpass', f: 140 }, d, true);
    for (const f of [622, 659, 698, 932]) audio.tone(f * (1 + (Math.random() - 0.5) * 0.004), 'sawtooth', t, 0.5, 0.011 * k, 1.8, d);
  },
  /** the car's radio finds her: static, tearing */
  radio(secs = 1.6, k = 1) {
    const t = now();
    if (t < 0) return;
    for (let at = 0; at < secs; ) {
      const len = 0.05 + Math.random() * 0.22;
      audio.burst(t + at, len, (0.05 + Math.random() * 0.1) * k, { type: 'bandpass', f: 900 + Math.random() * 2600, q: 0.7 + Math.random() * 3 }, audio.buses.effects);
      if (Math.random() < 0.3) audio.tone(1400 + Math.random() * 1500, 'sine', t + at, 0.01, 0.012 * k, len, audio.buses.effects);
      at += len * (0.7 + Math.random() * 0.7);
    }
  },
  /** gone: the breath drawn in backwards, and nothing after it */
  gone(k = 1) {
    const t = now();
    if (t < 0) return;
    const f = audio.burst(t, 1.1, 0.3 * k, { type: 'bandpass', f: 2400, q: 0.9 }, audio.buses.effects);
    f.frequency.setValueAtTime(2400, t);
    f.frequency.exponentialRampToValueAtTime(300, t + 1);
  },
  /** at the glass: a throat, not a voice. Rough voiced pulses through an open mouth's resonances, tearing upward */
  scream(k = 1) {
    const ctx = audio.ctx;
    if (!ctx) return;
    const t = now();
    const D = 1.15;
    const d = audio.buses.effects;
    const out = ctx.createGain();
    out.gain.setValueAtTime(0.0001, t);
    out.gain.exponentialRampToValueAtTime(0.5 * k, t + 0.03);
    out.gain.setValueAtTime(0.5 * k, t + D * 0.6);
    out.gain.exponentialRampToValueAtTime(0.0001, t + D);
    out.connect(d);
    const throat = [[850, 5], [1450, 7], [2900, 8], [3900, 6]].map(([f, q]) => {
      const b = ctx.createBiquadFilter();
      b.type = 'bandpass';
      b.frequency.setValueAtTime(f * 0.8, t);
      b.frequency.linearRampToValueAtTime(f * 1.12, t + 0.3);
      b.Q.value = q;
      b.connect(out);
      return b;
    });
    for (const [f, g] of [[410, 0.5], [437, 0.4], [622, 0.3], [205, 0.35]]) {
      const o = ctx.createOscillator();
      const v = ctx.createGain();
      const rough = ctx.createOscillator();
      const depth = ctx.createGain();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(f * 0.7, t);
      o.frequency.exponentialRampToValueAtTime(f * 1.9, t + 0.22);
      o.frequency.linearRampToValueAtTime(f * 1.35, t + D);
      rough.frequency.value = 37 + f * 0.05;
      depth.gain.value = f * 0.22;
      rough.connect(depth).connect(o.frequency);
      v.gain.value = g;
      o.connect(v);
      for (const b of throat) v.connect(b);
      o.start(t);
      o.stop(t + D + 0.05);
      rough.start(t);
      rough.stop(t + D + 0.05);
    }
    audio.burst(t, D, 0.3 * k, { type: 'highpass', f: 2600 }, d);
    audio.burst(t, 0.7, 0.8 * k, { type: 'lowpass', f: 170 }, d, true);
    audio.tone(38, 'sine', t, 0.002, 0.7 * k, 1.2, d);
  },
  /** on the roof: something lands, and is dragged back along it */
  roof() {
    const t = now();
    if (t < 0) return;
    const d = audio.buses.effects;
    audio.burst(t, 0.3, 0.8, { type: 'lowpass', f: 210 }, d, true);
    audio.tone(92, 'triangle', t, 0.002, 0.3, 0.28, d);
    for (let i = 0; i < 7; i++) {
      const at = t + 0.75 + i * 0.13 + Math.random() * 0.05;
      const f = audio.burst(at, 0.16, 0.1, { type: 'bandpass', f: 2300 + i * 130, q: 9 }, d);
      f.frequency.setValueAtTime(2300 + i * 130, at);
      f.frequency.linearRampToValueAtTime(3100 + i * 160, at + 0.14);
    }
  },
  /** the heart, for as long as she is there */
  heart(k = 1) {
    const t = now();
    if (t < 0) return;
    audio.tone(52, 'sine', t, 0.008, 0.4 * k, 0.16, audio.buses.effects);
    audio.tone(46, 'sine', t + 0.2, 0.008, 0.28 * k, 0.18, audio.buses.effects);
  },
};
