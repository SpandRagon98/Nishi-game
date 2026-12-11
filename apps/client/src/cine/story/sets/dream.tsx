import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { blinkAt } from '../../notalone/avatar';
import { dreamAsset } from '../dream/assets';
import LIDS from '../dream/assets/aditi4_lids.json';
import { APT, KID, NM, SUN_DIR, TAPE } from '../dream/shared';
import { blob, paint, std } from '../kit';
import { StoryPerson } from '../person';
import { makeBeamDust, makeBlanket, makeMist } from './dreamCloth';
import type { World } from '../world';

/**
 * The opening dream's set (scenes/dream50.ts): the nightmare, and her flat the morning after.
 *
 * The nightmare is a corridor of dark breathing cold blue-grey off to one side of the world (from NM toward +z),
 * a far glow at its end that throws the mother's shadow back at the child, motes in the air, and the
 * thing that wears her face. The flat is scripts/dream/apt_build.py's, its light baked in Blender
 * (drawn unlit, ×1/0.55 back from how it was stored); the sun through the windows is also a real light
 * for the people in it. The cassette deck and the cassette are built here: they move.
 *
 * Both are always mounted and every light is always there (a light switched off would recompile every
 * material on the cut): `dream` picks what is drawn and the intensities follow it.
 *
 * World keys (w.set): dream (1 the nightmare, 0 the flat), glow (0..1 the far light), glowZ (its
 * distance down the corridor from NM), corrupt (0..1 the mother's face), jaw (0..1.4 her mouth past
 * what a face does), sweat (0..1 Aditi's skin wet), ghost (0..1 drawn),
 * ghostAt (its distance in front of the lens, m), ghostReach (0..1 the arms come up), door (front
 * door open, rad), fan (fan blade angle, rad), deckDoor (0..1 the recorder's flap open), playKey (0..1
 * the key down), deckLit (0..1 its lamp), sun (0..1 morning light), amb (×, default 1: the room's bounce
 * on the people; a close-up drops it so a face is half in the sun, half not), blanket (0 over her legs, 1
 * thrown back), mist (0..1 the corridor's ground mist), key (a soft window light on a face in close-up, at
 * keyX, keyY, keyZ),
 * aditiLid (Aditi's eyelids: 0 as modelled, 1 shut, -1 wide), aditiBlinks (1, the default: she
 * blinks on her own as well), blink (0..1 the lens's own eyelids: a first-person blink), blinkV (its
 * speed, per second: the lids are motion-blurred by it), phone (1 her phone on the desk), phoneLit (0..1 its
 * screen), callSecs (the call's clock on it, -1 calling).
 */

const EXPO = 1 / 0.4;
/** the dream's haze */
const FOG = '#070b0f';

/* ───────────────────────────── the nightmare ───────────────────────────── */

const NOISE = /* glsl */ `
float h13(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float vn(vec3 p) {
  vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h13(i), h13(i + vec3(1,0,0)), f.x), mix(h13(i + vec3(0,1,0)), h13(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h13(i + vec3(0,0,1)), h13(i + vec3(1,0,1)), f.x), mix(h13(i + vec3(0,1,1)), h13(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm(vec3 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * vn(p); p = p * 2.03 + 1.7; a *= 0.5; } return s; }
`;

/** the corridor's walls: dark, breathing, cold smoke moving in them, lit toward the glow */
function wallMaterial() {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: {
      uTime: { value: 0 },
      uGlow: { value: 1 },
      uGlowZ: { value: 30 },
      uFog: { value: new THREE.Color(FOG) },
      uDensity: { value: 0.05 },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vW;
      varying float vDepth;
      void main() {
        vec3 p = position;
        // (the axis is z) the walls breathe in and out and twist slowly along the corridor
        float r = 1.0 + 0.06 * sin(p.z * 0.35 + uTime * 0.9) + 0.04 * sin(p.z * 1.3 - uTime * 0.6 + atan(p.y, p.x) * 3.0);
        float a = 0.025 * p.z + 0.18 * sin(uTime * 0.21);
        p.xy = mat2(cos(a), -sin(a), sin(a), cos(a)) * p.xy * r;
        vec4 w = modelMatrix * vec4(p, 1.0);
        vW = w.xyz;
        vec4 v = viewMatrix * w;
        vDepth = -v.z;
        gl_Position = projectionMatrix * v;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uGlow, uGlowZ, uDensity;
      uniform vec3 uFog;
      varying vec3 vW;
      varying float vDepth;
      ${NOISE}
      void main() {
        vec3 q = vec3(vW.x * 0.55, vW.y * 0.55, vW.z * 0.22 - uTime * 0.12);
        float f = fbm(q + vec3(0.0, uTime * 0.05, 0.0));
        float g = fbm(q * 2.3 - vec3(uTime * 0.07, 0.0, 0.0));
        float smoke = pow(clamp(f * 0.75 + g * 0.45 - 0.25, 0.0, 1.0), 2.2);
        // lit toward the far glow, and a little everywhere
        float toward = exp(-abs(vW.z - uGlowZ) * 0.07);
        vec3 smokeC = vec3(0.36, 0.5, 0.6);
        vec3 c = vec3(0.006, 0.009, 0.012) + smokeC * smoke * (0.22 + 1.1 * toward) * uGlow;
        c *= 0.75 + 0.25 * smoothstep(-0.5, 2.8, vW.y);
        float fogK = 1.0 - exp(-uDensity * uDensity * vDepth * vDepth);
        gl_FragColor = vec4(mix(c, uFog, fogK), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

/** the dust the glow catches: drifting, turning, a few thousand specks */
function motes(n: number) {
  const pos = new Float32Array(n * 3);
  const seed = new Float32Array(n);
  let s = 7;
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < n; i++) {
    pos[i * 3] = (r() - 0.5) * 4.4;
    pos[i * 3 + 1] = r() * 3.2;
    pos[i * 3 + 2] = r() * 60 - 6;
    seed[i] = r();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
  const m = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uGlow: { value: 1 }, uGlowZ: { value: 30 }, uMap: { value: blob() }, uScale: { value: 300 } },
    vertexShader: /* glsl */ `
      uniform float uTime, uGlowZ, uScale;
      attribute float seed;
      varying float vA;
      void main() {
        vec3 p = position;
        float t = uTime * (0.05 + 0.08 * seed);
        p.x += sin(t * 3.0 + seed * 40.0) * 0.35;
        p.y = mod(p.y + t * 0.6, 3.2);
        p.z += cos(t * 2.0 + seed * 17.0) * 0.5;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vec4 w = modelMatrix * vec4(p, 1.0);
        vA = (0.25 + 0.75 * exp(-abs(w.z - uGlowZ) * 0.05)) * (0.4 + 0.6 * seed) * smoothstep(0.0, 0.6, -mv.z);
        gl_PointSize = uScale * (0.012 + 0.02 * seed) / -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform float uGlow;
      varying float vA;
      void main() {
        float a = texture2D(uMap, gl_PointCoord).a * vA * uGlow;
        gl_FragColor = vec4(vec3(0.74, 0.86, 1.0) * a * 0.9, a);
      }`,
  });
  return new THREE.Points(g, m);
}

/** a bone turned so the way it points at rest (toward its child, `dir` in its own frame) points along `to` (world), by k */
function aimBone(b: THREE.Bone, rest: { q: THREE.Quaternion; dir: THREE.Vector3 }, to: THREE.Vector3, k: number) {
  const parentQ = b.parent!.getWorldQuaternion(new THREE.Quaternion());
  const restW = parentQ.clone().multiply(rest.q);
  const from = rest.dir.clone().applyQuaternion(restW);
  const want = new THREE.Quaternion().setFromUnitVectors(from, to.clone().normalize()).multiply(restW);
  b.quaternion.copy(rest.q).slerp(parentQ.invert().multiply(want), k);
}

function Nightmare({ w }: { w: React.MutableRefObject<World> }) {
  const walls = useMemo(() => {
    const g = new THREE.CylinderGeometry(3.3, 3.3, 150, 48, 220, true);
    g.rotateX(Math.PI / 2);
    const m = new THREE.Mesh(g, wallMaterial());
    m.position.set(NM.x, 1.9, NM.z + 60);
    m.frustumCulled = false;
    return m;
  }, []);
  const floor = useMemo(() => {
    // dark wet stone: the glow runs down it in a long streak
    const tex = paint(512, 512, (c, W, H) => {
      c.fillStyle = '#7a7a7a';
      c.fillRect(0, 0, W, H);
      for (let i = 0; i < 2200; i++) {
        const v = 90 + Math.random() * 90;
        c.fillStyle = `rgba(${v},${v},${v},${0.08 + Math.random() * 0.2})`;
        c.beginPath();
        c.arc(Math.random() * W, Math.random() * H, 2 + Math.random() * 14, 0, Math.PI * 2);
        c.fill();
      }
    }, false);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(2, 40);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(6, 150), std('#0e1215', 0.32, 0, { roughnessMap: tex }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(NM.x, 0, NM.z + 60);
    m.receiveShadow = true;
    return m;
  }, []);
  const dust = useMemo(() => {
    const p = motes(2600);
    p.position.copy(NM);
    p.frustumCulled = false;
    return p;
  }, []);
  const glow = useMemo(() => {
    const g = new THREE.Group();
    const big = new THREE.Sprite(new THREE.SpriteMaterial({ map: blob(), color: '#a6c6dc', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    // (inside the corridor's bore: the walls would cut a larger one to a hard disc)
    big.scale.setScalar(5.6);
    g.add(big);
    return g;
  }, []);
  const ghost = useMemo(() => {
    const src = dreamAsset('ghost');
    const g = cloneSkinned(src);
    const bones: Record<string, THREE.Bone> = {};
    g.traverse((o) => {
      if ((o as THREE.Bone).isBone) bones[o.name] = o as THREE.Bone;
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.frustumCulled = false;
        const mat = (m.material as THREE.MeshStandardMaterial).clone();
        mat.color.multiplyScalar(0.85);
        m.material = mat;
      }
    });
    const holder = new THREE.Group();
    holder.add(g);
    holder.updateMatrixWorld(true);
    // each arm bone's rest: its local turn and which way its child lies (in its own frame)
    const rest: Record<string, { q: THREE.Quaternion; dir: THREE.Vector3 }> = {};
    for (const n of ['LeftArm', 'RightArm', 'LeftForeArm', 'RightForeArm', 'Head', 'neck']) {
      const b = bones[n];
      if (!b) continue;
      const child = b.children.find((c) => (c as THREE.Bone).isBone);
      rest[n] = { q: b.quaternion.clone(), dir: child ? child.position.clone().normalize() : new THREE.Vector3(0, 1, 0) };
    }
    holder.visible = false;
    return { holder, bones, rest };
  }, []);
  const mist = useMemo(makeMist, []);
  const glowRef = useRef<THREE.Group>(null);
  const camera = useThree((s) => s.camera);
  useFrame(() => {
    const W = w.current;
    const s = W.set;
    const t = W.t;
    const on = (s.dream ?? 1) > 0.5;
    walls.visible = floor.visible = dust.visible = on;
    glow.visible = on;
    const gz = NM.z + (s.glowZ ?? 40);
    const gk = s.glow ?? 0;
    const wu = (walls.material as THREE.ShaderMaterial).uniforms;
    wu.uTime.value = t;
    wu.uGlow.value = gk;
    wu.uGlowZ.value = gz;
    wu.uDensity.value = s.fogD ?? 0.05;
    const du = (dust.material as THREE.ShaderMaterial).uniforms;
    du.uTime.value = t;
    du.uGlow.value = gk;
    du.uGlowZ.value = gz;
    mist.g.visible = on && (s.mist ?? 0) > 0;
    for (const m of mist.mats) {
      const u = m.uniforms;
      u.uTime.value = t;
      u.uGlow.value = gk;
      u.uGlowZ.value = gz;
      u.uDensity.value = s.fogD ?? 0.05;
      (u.uFog.value as THREE.Color).set(FOG);
      u.uK.value = s.mist ?? 0;
    }
    glow.position.set(NM.x, 1.7, gz);
    (glow.children[0] as THREE.Sprite).material.opacity = 0.8 * gk;
    // the thing in front of her: its face at her eyes, lunging; the arms coming up at her
    const gh = ghost.holder;
    gh.visible = on && (s.ghost ?? 0) > 0.5;
    if (gh.visible) {
      const fwd = camera.getWorldDirection(new THREE.Vector3());
      fwd.y = 0;
      fwd.normalize();
      const at = camera.position.clone().addScaledVector(fwd, s.ghostAt ?? 0.6);
      // (its head at the lens: the body stands lower than it would, the legs are out of frame)
      const headH = 1.58;
      gh.position.set(at.x, camera.position.y - headH + 0.02, at.z);
      gh.rotation.set(0, Math.atan2(-fwd.x, -fwd.z), 0);
      gh.updateMatrixWorld(true);
      const reach = s.ghostReach ?? 0;
      const back = fwd.clone().negate();
      for (const side of ['Left', 'Right'] as const) {
        // (its left is the lens's right: it faces the lens)
        const out = new THREE.Vector3(-back.z, 0, back.x).multiplyScalar(side === 'Left' ? -1 : 1);
        // hanging, a little forward; then up and at her, the hands spreading
        const hang = new THREE.Vector3(0, -1, 0).addScaledVector(back, 0.35).addScaledVector(out, 0.15);
        const at = back.clone().addScaledVector(out, 0.28).add(new THREE.Vector3(0, 0.18, 0));
        const arm = ghost.bones[`${side}Arm`];
        const fore = ghost.bones[`${side}ForeArm`];
        if (arm && ghost.rest[`${side}Arm`]) aimBone(arm, ghost.rest[`${side}Arm`], hang.clone().lerp(at, reach), 1);
        gh.updateMatrixWorld(true);
        if (fore && ghost.rest[`${side}ForeArm`]) aimBone(fore, ghost.rest[`${side}ForeArm`], hang.clone().lerp(at.clone().addScaledVector(out, -0.35), reach), 1);
        gh.updateMatrixWorld(true);
      }
      // the head cocked, jittering
      const head = ghost.bones.Head;
      if (head) {
        head.quaternion.copy(ghost.rest.Head?.q ?? head.quaternion);
        head.rotateZ(0.35 + Math.sin(t * 47) * 0.05);
        head.rotateX(-0.2 + Math.sin(t * 61) * 0.04);
      }
    }
  });
  useEffect(() => {
    const m = walls.material as THREE.ShaderMaterial;
    return () => m.dispose();
  }, [walls]);
  return (
    <>
      <primitive object={walls} />
      <primitive object={floor} />
      <primitive object={dust} />
      <primitive object={mist.g} />
      <group ref={glowRef}>
        <primitive object={glow} />
      </group>
      <primitive object={ghost.holder} />
    </>
  );
}

/* ───────────────── the mother's face, going wrong (her own model, her own face) ───────────────── */

/**
 * Patches the mother's materials (the second person's: meshes named Avatar*) so her skin can turn:
 * grey and bloodless, black veins coming up under it, the sockets sinking dark, the eyes clouding.
 * Each frame (after she is posed) her face is pushed past where a face goes: the jaw hanging, the
 * mouth stretched, the eyes wide.
 */
function useMotherCorruption(w: React.MutableRefObject<World>) {
  const scene = useThree((s) => s.scene);
  const st = useRef<{
    found: boolean;
    u: { uCorrupt: { value: number }; uEyeL: { value: THREE.Vector3 }; uEyeR: { value: THREE.Vector3 } };
    morphs: THREE.Mesh[];
    bones: Record<string, THREE.Bone>;
    skin: THREE.MeshStandardMaterial[];
  }>({
    found: false,
    u: { uCorrupt: { value: 0 }, uEyeL: { value: new THREE.Vector3() }, uEyeR: { value: new THREE.Vector3() } },
    morphs: [],
    bones: {},
    skin: [],
  });
  const find = () => {
    const k = st.current;
    if (k.found) return;
    const meshes: THREE.Mesh[] = [];
    scene.traverse((o) => {
      if ((o as THREE.Mesh).isMesh && /^Avatar|^haircut|^outfit/.test(o.name)) meshes.push(o as THREE.Mesh);
    });
    if (!meshes.length) return;
    k.found = true;
    scene.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      if ((o as THREE.Mesh).isMesh && m && /^Character \|/.test(m.name)) (m.userData.rough ??= m.roughness), k.skin.push(m);
    });
    for (const m of meshes) {
      const name = m.name;
      const skin = /AvatarHead|AvatarBody/.test(name);
      const eye = /Eyeball|Cornea/.test(name);
      if (m.morphTargetDictionary) k.morphs.push(m);
      const sk = (m as THREE.SkinnedMesh).skeleton;
      if (sk) for (const b of sk.bones) k.bones[b.name] = b;
      if (!skin && !eye) continue;
      const mat = m.material as THREE.Material;
      const prev = mat.onBeforeCompile;
      mat.onBeforeCompile = (sh, r) => {
        prev?.call(mat, sh, r);
        sh.uniforms.uCorrupt = k.u.uCorrupt;
        sh.uniforms.uEyeL = k.u.uEyeL;
        sh.uniforms.uEyeR = k.u.uEyeR;
        const body = eye
          ? /* glsl */ `
            // the eyes clouding over, milky, the iris gone
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78, 0.8, 0.74), uCorrupt * 0.92);`
          : /* glsl */ `
            {
              vec3 p = vClipW * 22.0;
              float n = fbm(p);
              float vein = 1.0 - smoothstep(0.0, 0.045, abs(fbm(p * 0.7 + 3.1) - 0.5));
              float g = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
              vec3 dead = vec3(g) * vec3(0.78, 0.86, 0.8) * (0.62 + 0.3 * n);
              diffuseColor.rgb = mix(diffuseColor.rgb, dead, smoothstep(0.0, 0.6, uCorrupt));
              diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.06, 0.02, 0.05), vein * smoothstep(0.25, 1.0, uCorrupt) * 0.85);
              float sock = min(distance(vClipW, uEyeL), distance(vClipW, uEyeR));
              diffuseColor.rgb *= 1.0 - smoothstep(0.042, 0.012, sock) * 0.85 * uCorrupt;
            }`;
        sh.fragmentShader = sh.fragmentShader
          .replace('#include <common>', `#include <common>\nuniform float uCorrupt;\nuniform vec3 uEyeL;\nuniform vec3 uEyeR;\n${NOISE}`)
          .replace('#include <map_fragment>', `#include <map_fragment>\n${body}`);
      };
      const key = mat.customProgramCacheKey?.bind(mat);
      mat.customProgramCacheKey = () => `${key?.() ?? ''}corrupt${eye ? 'E' : 'S'}`;
      mat.needsUpdate = true;
    }
  };
  useEffect(find);
  // after the people are posed (0), before the frame is drawn (1)
  useFrame(() => {
    find();
    const k = st.current;
    const s = w.current.set;
    const c = s.corrupt ?? 0;
    k.u.uCorrupt.value = c;
    const eL = k.bones.LeftEye;
    const eR = k.bones.RightEye;
    if (eL && eR) {
      eL.getWorldPosition(k.u.uEyeL.value);
      eR.getWorldPosition(k.u.uEyeR.value);
    }
    // Aditi waking: her skin wet
    for (const m of k.skin) m.roughness = THREE.MathUtils.lerp(m.userData.rough, 0.22, s.sweat ?? 0);
    const jaw = s.jaw ?? 0;
    if (c > 0 || jaw > 0) {
      for (const m of k.morphs) {
        const d = m.morphTargetDictionary!;
        const inf = m.morphTargetInfluences!;
        const set = (n: string, v: number) => d[n] !== undefined && (inf[d[n]] = Math.max(inf[d[n]], v));
        set('jawOpen', jaw);
        set('mouthStretchLeft', c);
        set('mouthStretchRight', c);
        set('mouthLowerDownLeft', c);
        set('mouthLowerDownRight', c);
        set('mouthUpperUpLeft', c * 0.8);
        set('mouthUpperUpRight', c * 0.8);
        set('eyeWideLeft', c);
        set('eyeWideRight', c);
        set('browInnerUp', c);
        set('noseSneerLeft', c * 0.6);
        set('noseSneerRight', c * 0.6);
        if (d.eyeBlinkLeft !== undefined) inf[d.eyeBlinkLeft] *= 1 - c;
        if (d.eyeBlinkRight !== undefined) inf[d.eyeBlinkRight] *= 1 - c;
      }
    }
  }, 0.7);
}

/* ───────────────── Aditi's eyelids (her model's eyes are painted open) ───────────────── */

/**
 * aditi4's eyes are painted on her face, open. Her lids are drawn by the shader: over each eye, from the
 * crease down to where the lid's edge is now, the face is drawn from the lid skin between crease and
 * open lid (scripts/dream/aditi4_build.py measured where on her texture each point over the eye is,
 * aditi4_lids.json), stretched down over the eye, with a dark line of lashes at its edge. Wide, the
 * lid's skin is squeezed up toward the crease and the eye stretched up after it.
 */
function lidTexture() {
  const { nx, nz, eyes } = LIDS;
  const data = new Float32Array(nx * nz * 2 * 4);
  eyes.forEach((e, k) => {
    for (let i = 0; i < nx * nz; i++) {
      data[(k * nx * nz + i) * 4] = e.uv[i * 2];
      data[(k * nx * nz + i) * 4 + 1] = e.uv[i * 2 + 1];
    }
  });
  const t = new THREE.DataTexture(data, nx, nz * 2, THREE.RGBAFormat, THREE.FloatType);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}
const f5 = (v: number) => v.toFixed(5);
const LID_GLSL = /* glsl */ `
  vec2 lidUv = vMapUv;
  float lash = 0.0;
  if (abs(uLid) > 0.001 && vRest.z > 0.04) {
    ${LIDS.eyes
      .map(
        (e, k) => `{
      float dx = (vRest.x - ${f5(e.cx)}) / ${f5(e.a)};
      if (abs(dx) < 1.0) {
        float g = pow(1.0 - dx * dx, 0.7);
        float zu = ${f5(e.cz)} + ${f5(e.up)} * g;
        float zl = ${f5(e.cz)} - ${f5(e.lo)} * g;
        float zc = ${f5(e.cz)} + ${f5(e.cr)} * g;
        // (shut: the lid's edge comes down to the lower lid; wide, below 0: it goes up toward the crease)
        float ek = uLid >= 0.0 ? mix(zu, zl - 0.0004, uLid) : zu - uLid * 0.45 * (zc - zu);
        float z = vRest.y;
        float src = -1.0;
        if (z >= ek && z <= zc) src = zc - (zc - z) * (zc - zu) / max(zc - ek, 1e-5);
        // (not the underside of the lid's rim, which a low camera sees: it is no part of the eye seen from the front)
        else if (uLid < 0.0 && z >= ${f5(e.cz)} && z < ek && vRestN.y > -0.1) src = ${f5(e.cz)} + (z - ${f5(e.cz)}) * (zu - ${f5(e.cz)}) / max(ek - ${f5(e.cz)}, 1e-5);
        if (src > -1.0) {
          float u = ((vRest.x - ${f5(e.x0)}) / ${f5(e.x1 - e.x0)} * ${LIDS.nx - 1}.0 + 0.5) / ${LIDS.nx}.0;
          float v = ((src - ${f5(e.z0)}) / ${f5(e.z1 - e.z0)} * ${LIDS.nz - 1}.0 + 0.5 + ${k * LIDS.nz}.0) / ${2 * LIDS.nz}.0;
          lidUv = texture2D(uLidTex, vec2(u, v)).xy;
          if (z >= ek) lash = (1.0 - smoothstep(0.0, 0.0011, z - ek)) * smoothstep(0.05, 0.3, uLid) * smoothstep(1.0, 0.75, abs(dx));
        }
      }
    }`,
      )
      .join('\n')}
  }
  // (the gradients of her own uv: across the lid's edge the looked-up uv jumps, and the mip would drop to a bright seam)
  vec4 sampledDiffuseColor = textureGrad(map, lidUv, dFdx(vMapUv), dFdy(vMapUv));
  diffuseColor *= sampledDiffuseColor;
  diffuseColor.rgb *= 1.0 - 0.8 * lash;
`;

function useAditiLids(w: React.MutableRefObject<World>) {
  const scene = useThree((s) => s.scene);
  const st = useMemo(() => ({ found: new Set<THREE.Material>(), u: { uLid: { value: 0 }, uLidTex: { value: lidTexture() } } }), []);
  const find = () => {
    scene.traverse((o) => {
      const mesh = o as THREE.SkinnedMesh;
      if (!mesh.isSkinnedMesh || !/^Aditi4/.test(mesh.name)) return;
      const mat = mesh.material as THREE.MeshStandardMaterial;
      if (st.found.has(mat) || !mat.map) return;
      st.found.add(mat);
      const prev = mat.onBeforeCompile;
      mat.onBeforeCompile = (sh, r) => {
        prev?.call(mat, sh, r);
        sh.uniforms.uLid = st.u.uLid;
        sh.uniforms.uLidTex = st.u.uLidTex;
        sh.vertexShader = sh.vertexShader
          .replace('#include <common>', '#include <common>\nvarying vec3 vRest;\nvarying vec3 vRestN;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position;\nvRestN = normal;');
        sh.fragmentShader = sh.fragmentShader
          .replace('#include <common>', '#include <common>\nvarying vec3 vRest;\nvarying vec3 vRestN;\nuniform float uLid;\nuniform sampler2D uLidTex;')
          .replace('#include <map_fragment>', LID_GLSL);
      };
      const key = mat.customProgramCacheKey?.bind(mat);
      mat.customProgramCacheKey = () => `${key?.() ?? ''}aditiLids`;
      mat.needsUpdate = true;
    });
  };
  useEffect(find);
  useFrame(() => {
    if (st.found.size === 0) find();
    const W = w.current;
    const lid = W.set.aditiLid ?? 0;
    const b = (W.set.aditiBlinks ?? 1) > 0 ? blinkAt(W.t, 2) : 0;
    st.u.uLid.value = THREE.MathUtils.clamp(b > 0.02 ? Math.max(lid, b) : lid, -1, 1);
  }, 0.7);
}

/** a first-person blink: the lens's own lids, soft and dark, closing from above (and a little from below) */
function Blink({ w }: { w: React.MutableRefObject<World> }) {
  const mesh = useMemo(() => {
    const mat = new THREE.ShaderMaterial({
      uniforms: { uK: { value: 0 }, uV: { value: 0 } },
      vertexShader: 'varying vec2 vP; void main() { vP = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: /* glsl */ `
        uniform float uK; uniform float uV; varying vec2 vP;
        float lids(float k) {
          float yu = mix(1.5, -0.42, k) + 0.34 * vP.x * vP.x;
          float yl = mix(-1.5, 0.3, k) - 0.24 * vP.x * vP.x;
          float s = 0.06 + 0.28 * (1.0 - k);
          return max(smoothstep(yu - s, yu + s, vP.y), 1.0 - smoothstep(yl - s, yl + s, vP.y));
        }
        void main() {
          // motion blur: the lids as they were across a 180° shutter (1/48 s), averaged
          float a = 0.0;
          for (int i = 0; i < 9; i++) a += lids(clamp(uK + uV * (float(i) / 8.0 - 0.5) / 48.0, 0.0, 1.0));
          a /= 9.0;
          float k = uK;
          // (light through the lids: the last of it warm)
          vec3 c = mix(vec3(0.09, 0.015, 0.005), vec3(0.0), smoothstep(0.6, 1.0, a) * k);
          gl_FragColor = vec4(c, clamp(max(a, 0.35 * k * k), 0.0, 1.0));
        }`,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
    m.frustumCulled = false;
    m.renderOrder = 1e4;
    return m;
  }, []);
  useFrame(() => {
    const k = w.current.set.blink ?? 0;
    const u = (mesh.material as THREE.ShaderMaterial).uniforms;
    u.uK.value = k;
    u.uV.value = w.current.set.blinkV ?? 0;
    mesh.visible = k > 0.001;
  });
  return <primitive object={mesh} />;
}

/* ───────────────────────────── the flat ───────────────────────────── */

/**
 * the cassette (cassette.glb: the Pony Trueman model's, scripts/dream/props_export.py): its frame is
 * TAPE's (x the long side, y up the label, z out of it); a paper label across its top, FOR ADITI in
 * ballpoint; the hubs turn
 */
function makeCassette() {
  const g = dreamAsset('cassette').clone(true);
  const hubs = ['hubL', 'hubR'].map((n) => g.getObjectByName(n)!).filter(Boolean);
  g.traverse((o) => void ((o as THREE.Mesh).isMesh && (o.castShadow = true)));
  const label = paint(512, 160, (c, W, H) => {
    c.fillStyle = '#ece4d2';
    c.fillRect(0, 0, W, H);
    c.fillStyle = '#c94a3a';
    c.fillRect(0, 0, W, 9);
    c.strokeStyle = 'rgba(60,70,140,0.25)';
    for (let i = 1; i < 4; i++) {
      c.beginPath();
      c.moveTo(10, 9 + i * 36);
      c.lineTo(W - 10, 9 + i * 36);
      c.stroke();
    }
    c.fillStyle = '#1f2f7a';
    c.font = 'italic 600 70px "Segoe Print", "Bradley Hand", "Comic Sans MS", cursive';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.save();
    c.translate(W / 2, H * 0.56);
    c.rotate(-0.02);
    c.fillText('FOR ADITI', 0, 0);
    c.restore();
  });
  const paper = new THREE.Mesh(new THREE.PlaneGeometry(0.086, 0.0175), std('#ffffff', 0.7, 0, { map: label }));
  paper.position.set(0, 0.0195, 0.00415);
  paper.rotation.z = -0.008;
  g.add(paper);
  // (lying on the landing's tiles: a soft shadow under it, the floor being drawn unlit)
  const shade = new THREE.Mesh(new THREE.PlaneGeometry(0.15, 0.11), new THREE.MeshBasicMaterial({ map: blob(), color: '#000000', transparent: true, opacity: 0.55, depthWrite: false }));
  shade.position.z = -0.0075;
  g.add(shade);
  return { g, hubs, shade };
}

/** the recorder (recorder.glb, scripts/dream/props_export.py) on the desk, its front to the west, toward her chair */
function makeDeck() {
  const g = new THREE.Group();
  const m = dreamAsset('recorder').clone(true);
  m.rotation.y = -Math.PI / 2;
  g.add(m);
  g.position.set(APT.deck.x, APT.deck.y, APT.deck.z);
  let lamp: THREE.MeshStandardMaterial | null = null;
  m.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = mesh.receiveShadow = true;
    const mat = mesh.material as THREE.MeshStandardMaterial;
    if (mat.emissiveMap) lamp = mat;
  });
  const playKey = m.getObjectByName('playKey')!;
  return { g, flap: m.getObjectByName('flap')!, playKey, keyY: playKey.position.y, lamp: lamp as THREE.MeshStandardMaterial | null };
}

/** her phone, face up on the desk by the recorder: a call to Kabir on its screen (s.phone, s.phoneLit, s.callSecs) */
function makePhone() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.008, 0.15), new THREE.MeshStandardMaterial({ color: '#141619', roughness: 0.35, metalness: 0.4 }));
  body.position.y = 0.004;
  body.castShadow = body.receiveShadow = true;
  const cv = document.createElement('canvas');
  cv.width = 256;
  cv.height = 532;
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshStandardMaterial({ color: '#000', emissive: '#fff', emissiveMap: tex, emissiveIntensity: 0, roughness: 0.15 });
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.066, 0.137), mat);
  screen.rotation.x = -Math.PI / 2;
  screen.position.y = 0.0082;
  g.add(body, screen);
  g.position.set(APT.deck.x - 0.2, APT.deskTop, APT.deck.z + 0.36);
  g.rotation.y = -Math.PI / 2 + 0.3;
  let shown = '';
  const draw = (secs: number) => {
    const status = secs < 0 ? 'Calling…' : `${String(Math.floor(secs / 60)).padStart(2, '0')}:${String(Math.floor(secs) % 60).padStart(2, '0')}`;
    if (status === shown) return;
    shown = status;
    const c = cv.getContext('2d')!;
    c.fillStyle = '#05070a';
    c.fillRect(0, 0, 256, 532);
    c.fillStyle = '#2b3540';
    c.beginPath();
    c.arc(128, 150, 46, 0, Math.PI * 2);
    c.fill();
    c.textAlign = 'center';
    c.fillStyle = '#dfe6ee';
    c.font = '600 44px system-ui, sans-serif';
    c.fillText('K', 128, 166);
    c.font = '500 34px system-ui, sans-serif';
    c.fillText('Kabir', 128, 250);
    c.fillStyle = '#8b97a3';
    c.font = '24px system-ui, sans-serif';
    c.fillText(secs < 0 ? 'Calling…' : `Speaker · ${status}`, 128, 290);
    c.fillStyle = '#c8322e';
    c.beginPath();
    c.arc(128, 440, 30, 0, Math.PI * 2);
    c.fill();
    tex.needsUpdate = true;
  };
  return { g, mat, draw };
}

/** a volume of sunlight from a window, falling along the sun (additive, faint, dust in it) */
function sunBeam(x0: number, x1: number, y0: number, y1: number, z: number, len: number) {
  const P = [
    [x0, y0], [x1, y0], [x1, y1], [x0, y1],
  ].map(([x, y]) => new THREE.Vector3(x, y, z));
  const Q = P.map((p) => p.clone().addScaledVector(SUN_DIR, len));
  const pos: number[] = [];
  const along: number[] = [];
  const quad = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, ka: number, kb: number, kc: number, kd: number) => {
    for (const [v, k] of [[a, ka], [b, kb], [c, kc], [a, ka], [c, kc], [d, kd]] as const) {
      pos.push(v.x, v.y, v.z);
      along.push(k);
    }
  };
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    quad(P[i], P[j], Q[j], Q[i], 0, 0, 1, 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('along', new THREE.Float32BufferAttribute(along, 1));
  const m = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: { uK: { value: 1 }, uTime: { value: 0 } },
    vertexShader: /* glsl */ `
      attribute float along;
      varying float vA;
      varying vec3 vW;
      void main() { vA = along; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      uniform float uK, uTime;
      varying float vA;
      varying vec3 vW;
      void main() {
        float a = (1.0 - vA) * smoothstep(0.0, 0.08, vA) * 0.045 * uK;
        a *= 0.8 + 0.2 * sin(vW.x * 9.0 + vW.y * 7.0 + uTime * 0.4);
        gl_FragColor = vec4(vec3(0.92, 0.95, 1.0) * a, a);
      }`,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false;
  return mesh;
}

function Flat({ w }: { w: React.MutableRefObject<World> }) {
  const apt = useMemo(() => {
    const g = dreamAsset('apt').clone(true);
    const parts: Record<string, THREE.Object3D> = {};
    g.traverse((o) => {
      parts[o.name] = o;
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const src = m.material as THREE.MeshStandardMaterial;
      const facade = /facade/.test(m.name);
      const mat = new THREE.MeshBasicMaterial({ map: src.map, side: THREE.DoubleSide, fog: false });
      // (the baked light was stored at 0.55×; the street outside is in full sun)
      // (a touch over what was stored, and cold: a horror's morning, not a postcard's)
      if (facade) mat.color.setRGB(1.1, 1.18, 1.28);
      else mat.color.setRGB(EXPO * 1.3, EXPO * 1.34, EXPO * 1.4);
      if (/^cur_/.test(m.name)) {
        // the curtains stir in the air from the window, from the rod down
        mat.onBeforeCompile = (sh) => {
          sh.uniforms.uTime = curtainTime;
          sh.vertexShader = sh.vertexShader
            .replace('#include <common>', '#include <common>\nuniform float uTime;')
            .replace(
              '#include <begin_vertex>',
              `#include <begin_vertex>
              float hang = clamp((2.6 - position.y) / 2.5, 0.0, 1.0);
              transformed.z += hang * hang * (0.035 * sin(uTime * 0.9 + position.x * 3.0) + 0.02 * sin(uTime * 2.1 + position.x * 7.0));`,
            );
        };
        mat.customProgramCacheKey = () => 'curtain';
      }
      if (!facade) {
        // the bake's shadows lifted (a gamma on the light map): more of the morning's bounce in the room,
        // the sunlit patches nearly as they were
        const own = mat.onBeforeCompile.bind(mat);
        const key = mat.customProgramCacheKey.bind(mat);
        mat.onBeforeCompile = (sh, r) => {
          own(sh, r);
          // (the baked blanket on the bed is cut out of the bake: dreamCloth.ts's blanket takes its place; the
          // sheet under it is whole)
          cutOut(sh);
          sh.fragmentShader = sh.fragmentShader.replace(
            '#include <map_fragment>',
            `#ifdef USE_MAP
              vec4 sampledDiffuseColor = texture2D(map, vMapUv);
              sampledDiffuseColor.rgb = pow(sampledDiffuseColor.rgb, vec3(0.72));
              diffuseColor *= sampledDiffuseColor;
            #endif`,
          );
        };
        mat.customProgramCacheKey = () => `${/^cur_/.test(m.name) ? key() : ''}lift`;
      }
      m.material = mat;
      if (!facade) m.customDepthMaterial = CUT_DEPTH;
      // the walls and everything in the flat stop the sun (it reaches her only through the windows)
      m.castShadow = !facade;
      m.receiveShadow = false;
    });
    // a plaster cornice where the window wall meets the ceiling (it hides a bright crack the bake left there)
    const cornice = new THREE.Mesh(new THREE.BoxGeometry(8.0, 0.1, 0.08), new THREE.MeshLambertMaterial({ color: '#cfc6b4' }));
    cornice.position.set(0.2, 3.05, 3.56);
    g.add(cornice);
    return { g, parts };
  }, []);
  const tape = useMemo(makeCassette, []);
  const deck = useMemo(makeDeck, []);
  const phone = useMemo(makePhone, []);
  const beams = useMemo(() => [sunBeam(-3.0, -1.6, 0.85, 2.35, 3.58, 4.2), sunBeam(1.0, 2.4, 0.85, 2.35, 3.58, 4.2)], []);
  const motes = useMemo(() => [makeBeamDust(-3.0, -1.6, 0.85, 2.35, 3.58, 4.2), makeBeamDust(1.0, 2.4, 0.85, 2.35, 3.58, 4.2)], []);
  const blanket = useMemo(makeBlanket, []);
  const view = useThree((st) => st.size);
  const cam = useThree((st) => st.camera) as THREE.PerspectiveCamera;
  useFrame(() => {
    const W = w.current;
    const s = W.set;
    const t = W.t;
    const on = (s.dream ?? 1) < 0.5;
    apt.g.visible = deck.g.visible = on;
    curtainTime.value = t;
    const door = apt.parts.front_door;
    if (door) door.rotation.y = s.door ?? 0;
    const fan = apt.parts.fan_blades;
    if (fan) fan.rotation.y = s.fan ?? 0;
    deck.flap.rotation.x = (s.deckDoor ?? 0) * 0.55;
    deck.playKey.position.y = deck.keyY - (s.playKey ?? 0) * 0.004;
    if (deck.lamp) deck.lamp.emissiveIntensity = 0.3 + 1.7 * (s.deckLit ?? 0);
    phone.g.visible = on && (s.phone ?? 0) > 0;
    if (phone.g.visible) {
      phone.mat.emissiveIntensity = 1.4 * (s.phoneLit ?? 0);
      phone.draw(s.callSecs ?? -1);
    }
    tape.g.visible = on && TAPE.show;
    tape.g.position.copy(TAPE.pos);
    tape.g.quaternion.copy(TAPE.quat);
    tape.shade.visible = TAPE.pos.y < 0.1;
    tape.hubs.forEach((h, i) => (h.rotation.z = -TAPE.reel * (i ? 1.3 : 1)));
    blanket.visible = on;
    blanket.morphTargetInfluences![0] = s.blanket ?? 0;
    for (const p of motes) {
      p.visible = on;
      const u = (p.material as THREE.ShaderMaterial).uniforms;
      u.uTime.value = t;
      u.uK.value = s.sun ?? 1;
      u.uScale.value = view.height / (2 * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2));
    }
    for (const b of beams) {
      b.visible = on;
      const u = (b.material as THREE.ShaderMaterial).uniforms;
      u.uK.value = s.sun ?? 1;
      u.uTime.value = t;
    }
  });
  return (
    <>
      <primitive object={apt.g} />
      <primitive object={deck.g} />
      <primitive object={phone.g} />
      <primitive object={tape.g} />
      {beams.map((b, i) => (
        <primitive key={i} object={b} />
      ))}
      {motes.map((p, i) => (
        <primitive key={`m${i}`} object={p} />
      ))}
      <primitive object={blanket} />
    </>
  );
}
const curtainTime = { value: 0 };
/** the bake's own blanket, cut out (in its shadow too): its world box */
function cutOut(sh: { vertexShader: string; fragmentShader: string }) {
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vCutW;')
    .replace('#include <project_vertex>', '#include <project_vertex>\nvCutW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vCutW;').replace(
    '#include <clipping_planes_fragment>',
    `#include <clipping_planes_fragment>
    if (all(greaterThan(vCutW, vec3(-2.8, 0.607, 1.64))) && all(lessThan(vCutW, vec3(-1.668, 0.8, 3.16)))) discard;`,
  );
}
const CUT_DEPTH = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
CUT_DEPTH.onBeforeCompile = cutOut;

/* ───────────────────────────── both, and the light ───────────────────────────── */

export function DreamSet({ w }: { w: React.MutableRefObject<World> }) {
  const scene = useThree((s) => s.scene);
  const fog = useMemo(() => new THREE.FogExp2(FOG, 0.05), []);
  const bg = useMemo(() => new THREE.Color('#03060a'), []);
  useEffect(() => {
    scene.fog = fog;
    scene.background = bg;
    return () => {
      scene.fog = null;
      scene.background = null;
    };
  }, [scene, fog, bg]);
  useMotherCorruption(w);
  useAditiLids(w);
  const kid = useMemo(() => ({ current: KID }), []);
  const kidEyes = useMemo(() => ({ current: w.current.aditiEyes }), [w]);
  const hemi = useRef<THREE.HemisphereLight>(null);
  const sun = useRef<THREE.DirectionalLight>(null);
  const glowL = useRef<THREE.PointLight>(null);
  const fill = useRef<THREE.PointLight>(null);
  const key = useRef<THREE.PointLight>(null);
  const sunTarget = useMemo(() => new THREE.Object3D(), []);
  useFrame(() => {
    const W = w.current;
    const s = W.set;
    const dream = (s.dream ?? 1) > 0.5;
    // the haze: the dream's cold dark; the morning has none
    fog.color.set(dream ? FOG : '#cfd4d8');
    fog.density = dream ? (s.fogD ?? 0.05) : 0;
    // (morning: what shows through a seam in the walls is shadow, not sky)
    bg.set(dream ? '#03060a' : '#1d2124');
    const gk = s.glow ?? 0;
    if (glowL.current) {
      glowL.current.intensity = dream ? 260 * gk : 0;
      glowL.current.position.set(NM.x, 1.9, NM.z + (s.glowZ ?? 40) - 1.5);
    }
    if (fill.current) {
      fill.current.intensity = dream ? (s.fill ?? 0.8) * gk : 0;
      fill.current.position.set(NM.x + 0.3, 2.3, NM.z + (s.fillZ ?? 6));
    }
    if (hemi.current) {
      hemi.current.color.set(dream ? '#1c2a35' : '#dde6ec');
      hemi.current.groundColor.set(dream ? '#030508' : '#57595a');
      hemi.current.intensity = dream ? 0.35 * gk : 1.15 * (s.sun ?? 1) * (s.amb ?? 1);
    }
    if (key.current) {
      // the window's light on a face in close-up (keyX/Y/Z, its strength `key`): no shadows, cool
      key.current.intensity = dream ? 0 : (s.key ?? 0);
      key.current.position.set(s.keyX ?? 0, s.keyY ?? 1.5, s.keyZ ?? 0);
    }
    if (sun.current) {
      sun.current.intensity = dream ? 0 : 3.2 * (s.sun ?? 1);
      sunTarget.position.set(-0.5, 0.8, 1.6);
      sun.current.position.copy(sunTarget.position).addScaledVector(SUN_DIR, -12);
      sunTarget.updateMatrixWorld();
    }
  });
  return (
    <>
      <hemisphereLight ref={hemi} args={['#1c2a35', '#030508', 0.3]} />
      <directionalLight
        ref={sun}
        color="#f2eee6"
        intensity={0}
        castShadow
        target={sunTarget}
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
        shadow-camera-left={-6}
        shadow-camera-right={6}
        shadow-camera-top={5}
        shadow-camera-bottom={-5}
        shadow-camera-near={1}
        shadow-camera-far={26}
      />
      <primitive object={sunTarget} />
      <pointLight ref={glowL} color="#a9c6dd" intensity={0} distance={70} decay={1.6} castShadow shadow-mapSize={[1024, 1024]} shadow-bias={-0.002} shadow-camera-far={70} />
      <pointLight ref={fill} color="#b4c4d2" intensity={0} distance={12} decay={1.8} />
      <pointLight ref={key} color="#e6ecf2" intensity={0} distance={4} decay={2} />
      <Nightmare w={w} />
      <Flat w={w} />
      <StoryPerson who="child" drive={kid} eyes={kidEyes} />
      <Blink w={w} />
    </>
  );
}
