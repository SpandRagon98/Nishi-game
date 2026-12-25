import * as THREE from 'three';
import { audio } from '../../audio/engine';
import { AXIS, Rig } from '../notalone/avatar';
import { faceRig, Hands, followLegs } from '../notalone/cast';
import { NOISE, NO_MIRROR, uNoise } from './road';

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
    uNoise,
    uGone: { value: 0 },
    uT: { value: 0 },
    uRim: { value: 1 },
    /** her own pallor: how much of her shows with no light on her */
    uPale: { value: 0.4 },
    uEyeL: { value: V() },
    uEyeR: { value: V() },
    uMouth: { value: V() },
    uTipL: { value: V() },
    uTipR: { value: V() },
    /** her hair drawn aside off her face */
    uPart: { value: 0 },
    /** where her head has gone since she was modelled (the hair is rooted in it) */
    uHead: { value: new THREE.Matrix4() },
    uA: { value: 0 },
    /** her hair stops at this height: at the windscreen, so it does not come through the dash */
    uCut: { value: -9 },
    /** the light her eyes throw back, far off */
    uShine: { value: 0 },
  };

  /**
   * every surface of her: wet, lit cold from above one side whatever the street does, a rim of light, and the
   * coming apart. `body` paints it: it may set diffuseColor, `bump` (metres of relief) and `wet` (0 matt, 1 running)
   */
  const HOLLOW = `float hollowAt(vec3 p){
    vec3 a = vec3(abs(p.x), p.y, p.z);
    float cheek = smoothstep(0.03, 0.006, length((a - vec3(0.047, uMouth.y + 0.022, uMouth.z - 0.03)) * vec3(1.0, 0.72, 0.6)));
    float temple = smoothstep(0.024, 0.006, length((a - vec3(0.064, uEyeL.y + 0.026, uEyeL.z - 0.028)) * vec3(0.8, 0.8, 0.7)));
    return max(cheek, temple * 0.75); }`;
  const surface = (src: THREE.MeshStandardMaterial, key: string, rim: number, body: string) => {
    const m = new THREE.MeshStandardMaterial({ map: src.map, roughness: 0.6, metalness: 0, envMapIntensity: 0.22, alphaHash: true, side: THREE.DoubleSide, fog: false });
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, u);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>\nuniform float uGone, uT; uniform vec3 uEyeL, uMouth; varying vec3 vRest;\n${HOLLOW}`)
        .replace('#include <begin_vertex>', key === 'skin' ? '#include <begin_vertex>\ntransformed -= normal * 0.0085 * hollowAt(position);' : '#include <begin_vertex>')
        .replace('#include <skinning_vertex>', `#include <skinning_vertex>
          vRest = position;
          vec3 pq = transformed * 9.0;
          transformed += uGone * (vec3(sin(pq.y + uT * 7.0), 0.6 + sin(pq.x * 1.7) * 0.5, cos(pq.y * 1.3 + pq.x)) * 0.22 + normalize(objectNormal + 1e-4) * 0.1);`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
          uniform float uRim, uPale; uniform vec3 uEyeL, uEyeR, uMouth, uTipL, uTipR; varying vec3 vRest; float bump = 0.0, wet = 0.3, blood = 0.0;
          ${NOISE}
          ${HOLLOW}
          float ridge(vec3 p){ return 1.0 - smoothstep(0.0, 0.085, abs(n3(p) - 0.5)); }`)
        .replace('#include <map_fragment>', `
          float lum = 0.5;
          #ifdef USE_MAP
            lum = dot(texture2D(map, vMapUv).rgb, vec3(0.35, 0.5, 0.15));
          #endif
          vec3 R = vRest;
          ${body}`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(0.86, 0.24, wet);')
        .replace('#include <normal_fragment_maps>', `
          {
            // the relief, from how it changes across the screen (no second texture)
            vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
            vec3 r1 = cross(sy, normal), r2 = cross(normal, sx);
            float det = dot(sx, r1);
            vec3 gr = sign(det) * (dFdx(bump) * r1 + dFdy(bump) * r2);
            vec3 bn = abs(det) * normal - gr;
            float bl = dot(bn, bn);
            // (a sliver of a triangle has no slope to read: a zero here would black out the whole frame)
            if (bl > 1e-24 && bl < 1e12) normal = bn * inversesqrt(bl);
          }`)
        .replace('#include <opaque_fragment>', `
          vec3 vv = normalize(vViewPosition);
          float fr = clamp(1.0 - abs(dot(normal, vv)), 0.0, 1.0);
          vec3 kd = normalize(vec3(-0.55, 0.62, 0.55));
          float key = dot(normal, kd);
          outgoingLight += diffuseColor.rgb * uPale * (0.07 + 1.4 * pow(clamp(key * 0.62 + 0.38, 0.0, 1.0), 2.1));
          outgoingLight += vec3(0.75, 0.88, 0.95) * uPale * pow(max(dot(normal, normalize(kd + vv)), 0.0), mix(10.0, 60.0, wet)) * wet * 0.3;
          outgoingLight += vec3(0.42, 0.6, 0.7) * pow(fr, 3.0) * smoothstep(-0.2, 0.7, normal.x) * ${rim.toFixed(2)} * uRim;
          outgoingLight = clamp(outgoingLight, vec3(0.0), vec3(8.0));
          if (!(dot(outgoingLight, vec3(1.0)) < 100.0)) outgoingLight = vec3(0.0);
          #include <opaque_fragment>`);
    };
    m.customProgramCacheKey = () => 'woman3' + key;
    return m;
  };
  // days in the river: the colour gone out of it, livid where the blood settled, the veins black under it
  const FLESH = `
    float b1 = n3(R * 17.0), b2 = n3(R * 47.0 + 3.0), b3 = n3(R * 140.0);
    vec3 warp = vec3(b1, b2, b1) * 0.35;
    vec3 col = mix(vec3(0.3, 0.315, 0.285), vec3(0.45, 0.455, 0.4), b2) * (0.4 + 0.95 * lum);
    col = mix(col, vec3(0.23, 0.17, 0.235), smoothstep(0.5, 0.78, b1) * 0.62);
    col = mix(col, vec3(0.24, 0.28, 0.19), smoothstep(0.55, 0.8, n3(R * 23.0 + 9.0)) * 0.55);
    float vein = ridge(R * 30.0 + warp * 2.2) * 0.8 + ridge(R * 71.0 + warp * 3.0 + 11.0) * 0.5;
    vein *= smoothstep(0.36, 0.66, n3(R * 11.0 + 21.0));
    col = mix(col, vec3(0.055, 0.045, 0.085), clamp(vein, 0.0, 1.0) * 0.62);
    float dl = distance(R, uEyeL), dr = distance(R, uEyeR), de = min(dl, dr);
    // the sockets: bruised, sunk, the rims raw
    float socket = smoothstep(0.05, 0.017, de + (b2 - 0.5) * 0.012);
    float hol = hollowAt(R);
    col *= 1.0 - 0.62 * hol;
    col = mix(col, vec3(0.022, 0.013, 0.018), socket * 0.96);
    col = mix(col, vec3(0.2, 0.025, 0.02), smoothstep(0.0185, 0.0155, de) * 0.4);
    // what has run out of them, and out of her mouth: black, and still wet
    vec3 e = dl < dr ? uEyeL : uEyeR;
    float off = (n3(vec3(R.y * 60.0, e.x * 50.0, 2.0)) - 0.5) * 0.016;
    float below = e.y - R.y;
    float tear = smoothstep(0.0058, 0.0018, abs(R.x - e.x - off)) + 0.8 * smoothstep(0.0036, 0.001, abs(R.x - e.x * 1.24 - off * 1.4));
    tear *= smoothstep(0.004, 0.014, below) * smoothstep(0.085 + 0.05 * b1, 0.02, below) * step(0.07, R.z);
    vec3 mo = (R - uMouth) * vec3(0.82, 1.55, 0.8);
    float lip = smoothstep(0.034, 0.017, length(mo) + (b2 - 0.5) * 0.01);
    float drop = uMouth.y - R.y;
    float run = smoothstep(0.42, 0.6, n3(vec3(R.x * 150.0, R.y * 7.0, 5.0))) * smoothstep(0.031, 0.014, abs(R.x)) * smoothstep(0.0, 0.015, drop) * smoothstep(0.2, 0.05, drop) * step(0.03, R.z);
    // the corners of it torn, back into the cheeks
    float ax = abs(R.x), gy = R.y - (uMouth.y + 0.004 + 0.34 * (ax - 0.022));
    float gash = smoothstep(0.0075, 0.0025, abs(gy) * (1.0 + 60.0 * max(0.0, ax - 0.03)) + (b3 - 0.5) * 0.004) * smoothstep(0.017, 0.023, ax) * smoothstep(0.062, 0.046, ax) * step(0.03, R.z);
    blood = clamp(tear + lip * smoothstep(0.35, 0.62, b2 + lip * 0.3) + run, 0.0, 1.0);
    // lips split and cracked
    float crack = ridge(vec3(R.x * 260.0, R.y * 60.0, 1.0)) * lip;
    col = mix(col, vec3(0.13, 0.055, 0.06), lip * 0.75);
    col = mix(col, vec3(0.012, 0.004, 0.005), clamp(blood * 0.93 + crack * 0.5 + gash, 0.0, 1.0));
    col = mix(col, vec3(0.1, 0.014, 0.012), smoothstep(0.016, 0.004, abs(gy)) * smoothstep(0.017, 0.023, ax) * smoothstep(0.066, 0.05, ax) * step(0.03, R.z) * (1.0 - gash) * 0.6);
    // the scalp dark under the hair
    col *= mix(1.0, 0.07, smoothstep(0.048, 0.082, R.y - uEyeL.y + (b2 - 0.5) * 0.02 + (n3(vec3(R.x * 300.0, R.y * 30.0, 3.0)) - 0.5) * 0.03) + smoothstep(0.05, 0.02, R.z) * smoothstep(-0.05, 0.0, R.y - uEyeL.y));
    // fingers gone black from the tips
    float tip = min(distance(R, uTipL), distance(R, uTipR));
    col = mix(col, vec3(0.022, 0.02, 0.026), smoothstep(0.15, 0.035, tip + (b2 - 0.5) * 0.05) * 0.94);
    wet = clamp(0.16 + 0.3 * smoothstep(0.5, 0.8, b1) + 0.6 * blood - 0.15 * b3, 0.0, 1.0);
    bump = (b3 * 0.0007 + n3(R * 420.0) * 0.00035 + n3(vec3(R.x * 60.0, R.y * 230.0, R.z * 60.0)) * 0.0006 - vein * 0.0005 - crack * 0.0012 + blood * 0.0007
      // skin that has been under water a week: loose, creased across
      + ridge(vec3(R.x * 38.0, R.y * 105.0, R.z * 38.0) + warp) * 0.0006 - hol * 0.005 - gash * 0.003);
    // the inside of her mouth: no light gets in there
    float inside = gl_FrontFacing ? smoothstep(0.149, 0.1455, R.z + R.x * R.x * 11.0) * step(0.03, R.z) * smoothstep(0.03, 0.024, abs(R.x)) * smoothstep(0.031, 0.026, abs(R.y - uMouth.y)) : 1.0;
    col = mix(col, vec3(0.012, 0.002, 0.003) * (0.4 + b2), inside);
    wet = mix(wet, 0.25, inside);
    bump *= 1.0 - inside;
    diffuseColor.rgb = col;`;
  // the saree she went in: thin cotton stuck to itself, river mud up from the hem, the front of it soaked black-red
  const cloth = (tone: string, stain: number) => `
    float fold = n3(vec3(R.x * 24.0, R.y * 3.6, R.z * 24.0)), fine = n3(vec3(R.x * 85.0, R.y * 13.0, R.z * 85.0));
    float c1 = n3(R * 6.0 + 2.0), c2 = n3(R * 27.0);
    vec3 col = ${tone} * (0.42 + 0.75 * fold) * (0.8 + 0.4 * fine);
    float water = smoothstep(0.35, 0.7, c1 + (c2 - 0.5) * 0.35);
    col *= mix(1.0, 0.5, water);
    // tide lines where it dried and was wetted again
    col = mix(col, col * vec3(0.52, 0.45, 0.33), (1.0 - smoothstep(0.0, 0.045, abs(c1 + (c2 - 0.5) * 0.35 - 0.42))) * 0.8);
    float mud = smoothstep(0.85, 0.15, R.y + (c2 - 0.5) * 0.35 + (fold - 0.5) * 0.3);
    col = mix(col, vec3(0.045, 0.036, 0.024) * (0.6 + c2), mud * 0.92);
    float front = smoothstep(0.15, 0.03, abs(R.x + (c1 - 0.5) * 0.1)) * smoothstep(0.02, 0.09, R.z) * smoothstep(0.72, 1.18, R.y + (c2 - 0.5) * 0.25);
    float soak = front * smoothstep(0.3, 0.62, n3(vec3(R.x * 30.0, R.y * 5.0, 7.0)) + front * 0.32);
    col = mix(col, vec3(0.032, 0.006, 0.006), soak * ${stain.toFixed(2)});
    wet = clamp(0.06 + 0.2 * water + 0.4 * soak, 0.0, 0.5);
    bump = fold * 0.0042 + fine * 0.0012 + sin(R.y * 2600.0) * 0.00004;
    diffuseColor.rgb = col;`;
  const EYE = `
    // a clouded lens over what was brown, the white gone yellow and shot with blood
    float iris = smoothstep(0.42, 0.16, lum), pupil = smoothstep(0.07, 0.03, lum);
    float shot = ridge(R * 330.0) * 0.6 + ridge(R * 720.0 + 4.0) * 0.35;
    vec3 col = mix(vec3(0.33, 0.31, 0.26), vec3(0.17, 0.02, 0.015), shot * 0.62);
    col = mix(col, mix(vec3(0.36, 0.4, 0.39), vec3(0.24, 0.29, 0.29), n3(R * 900.0)), iris * 0.95);
    col = mix(col, vec3(0.004), pupil);
    // in the shadow of the brow
    col *= mix(0.35, 1.0, smoothstep(0.0095, -0.002, R.y - uEyeL.y));
    wet = 0.96;
    diffuseColor.rgb = col;`;
  const mats: THREE.MeshStandardMaterial[] = [];
  model.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const src = m.material as THREE.MeshStandardMaterial;
    const n = src.name;
    m.frustumCulled = false;
    // (her own dressed hair and jewellery stayed in the river)
    if (/Hair|Lashes|Brows|Pearl|Hardware|Shoe/.test(n)) return void (m.visible = false);
    const mat = /Skin/.test(n)
      ? surface(src, 'skin', 0.35, FLESH)
      : /Eyes/.test(n)
        ? surface(src, 'eye', 0, EYE)
        : /Zari|Bindi/.test(n)
          ? surface(src, 'zari', 0.3, cloth('vec3(0.3, 0.028, 0.026)', 0.8))
          : /Blouse/.test(n)
            ? surface(src, 'blouse', 0.3, cloth('vec3(0.085, 0.02, 0.02)', 0.9))
            : surface(src, 'saree', 0.5, cloth('vec3(0.36, 0.365, 0.33)', 0.95));
    m.material = mat;
    if (/Eyes/.test(n)) {
      const was = mat.onBeforeCompile;
      mat.onBeforeCompile = (sh, r) => {
        was.call(mat, sh, r);
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uShine;').replace('#include <opaque_fragment>', 'outgoingLight += vec3(0.8, 0.95, 1.0) * uShine;\n#include <opaque_fragment>');
      };
    }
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
  if (rig.bones.finger3_3_L) u.uTipL.value.copy(rig.restAt('finger3_3_L'));
  if (rig.bones.finger3_3_R) u.uTipR.value.copy(rig.restAt('finger3_3_R'));

  /* what is in her mouth: long stained teeth, uneven, some gone; a black tongue. Set in the skull and the jaw */
  rig.reset();
  root.updateMatrixWorld(true);
  {
    const tm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.22, envMapIntensity: 0.6, fog: false });
    const M = u.uMouth.value;
    const row = (up: 1 | -1) => {
      const g = new THREE.BufferGeometry();
      const pos: number[] = [];
      const col: number[] = [];
      for (let i = 0; i < 12; i++) {
        if ((up > 0 && i === 8) || (up < 0 && (i === 3 || i === 10))) continue;
        const x = (i - 5.5) * 0.0043;
        const w = 0.0021 * (1 + 0.15 * (RND(i + up * 9) - 0.5));
        const len = 0.0098 + 0.0042 * RND(i * 3 + up) + (Math.abs(i - 5.5) > 2 && Math.abs(i - 5.5) < 3 ? 0.0045 : 0);
        const zz = (q: number) => M.z - 0.0135 - q * q * 21;
        const y0 = M.y + up * 0.0105;
        const y1 = y0 - up * len;
        const lean = (RND(i + 33) - 0.5) * 0.0018;
        const dz = 0.0022;
        // a tapered peg: gum end, then the edge
        const A = [[x - w, y0, zz(x - w)], [x + w, y0, zz(x + w)], [x + w * 0.72 + lean, y1, zz(x) + 0.0006], [x - w * 0.72 + lean, y1, zz(x) + 0.0006]];
        const Bk = A.map(([a, b, c]) => [a, b, c - dz]);
        const quads = [[A[0], A[1], A[2], A[3]], [Bk[1], Bk[0], Bk[3], Bk[2]], [A[1], Bk[1], Bk[2], A[2]], [Bk[0], A[0], A[3], Bk[3]], [A[3], A[2], Bk[2], Bk[3]]];
        const age = 0.55 + 0.45 * RND(i + 70);
        for (const q of quads)
          for (const k of up > 0 ? [0, 3, 1, 1, 3, 2] : [0, 1, 3, 1, 2, 3]) {
            pos.push(...q[k]);
            // brown at the root, a dirty yellow at the edge
            const e = k > 1 ? 1 : 0.22;
            col.push(0.5 * age * e, 0.42 * age * e, 0.26 * age * e);
          }
      }
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.computeVertexNormals();
      tm.side = THREE.DoubleSide;
      const m = new THREE.Mesh(g, tm);
      m.frustumCulled = false;
      model.add(m);
      m.updateMatrixWorld(true);
      return m;
    };
    rig.bone('Head').attach(row(1));
    const jaw = rig.bones.jaw ?? rig.bone('Head');
    jaw.attach(row(-1));
    const tg = new THREE.SphereGeometry(1, 14, 10);
    const tongue = new THREE.Mesh(tg, new THREE.MeshStandardMaterial({ color: '#1c0a0d', roughness: 0.18, fog: false }));
    tongue.scale.set(0.0145, 0.0062, 0.026);
    tongue.position.set(M.x, M.y - 0.013, M.z - 0.034);
    tongue.rotation.x = 0.12;
    tongue.frustumCulled = false;
    model.add(tongue);
    tongue.updateMatrixWorld(true);
    jaw.attach(tongue);
  }
  /* her nails have gone on growing: yellow, split, black at the quick */
  {
    const nm = new THREE.MeshStandardMaterial({ color: '#3a3222', roughness: 0.5, fog: false });
    const ng = new THREE.ConeGeometry(0.0044, 0.024, 6).scale(1, 1, 0.45).translate(0, 0.02, 0);
    for (const l of ['L', 'R'])
      for (let i = 1; i <= 5; i++) {
        const tip = rig.bones[`finger${i}_3_${l}`];
        const mid = rig.bones[`finger${i}_2_${l}`];
        if (!tip || !mid) continue;
        const a = tip.getWorldPosition(V());
        const d = a.clone().sub(mid.getWorldPosition(V()));
        const m = new THREE.Mesh(ng, nm);
        m.position.copy(a).addScaledVector(d, 0.62);
        m.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize());
        m.scale.setScalar(0.8 + 0.5 * RND(i + (l === 'L' ? 3 : 40)));
        m.frustumCulled = false;
        root.add(m);
        m.updateMatrixWorld(true);
        tip.attach(m);
      }
  }
  const headRest = rig.bone('Head').matrixWorld.clone().invert().multiply(model.matrixWorld);

  /* her hair: rooted all over the scalp, lying wet on the skull, then straight down: over the face, the shoulders, to her thighs */
  const hair = (() => {
    const N = 1500;
    const SEG = 11;
    const pos: number[] = []; // on the scalp, as modelled
    const fall: number[] = []; // how far it has fallen from there; across the card; along it
    const out: number[] = []; // which way it leans off the body
    const id: number[] = [];
    const idx: number[] = [];
    const c = V(0, u.uEyeL.value.y + 0.012, 0.062);
    for (let i = 0; i < N; i++) {
      const a = RND(i * 1.7) * Math.PI * 2;
      const front = Math.cos(a);
      // thinner over the face, and a gap where one eye looks out
      const wisp = front > 0.5 && i % 7 === 0; // a few, stuck across her face
      if (!wisp && front > 0.5 && (RND(i + 11) < 0.66 || (Math.sin(a) > 0.0 && Math.sin(a) < 0.5 && RND(i + 12) < 0.9))) continue;
      const p0 = 0.08 + 1.0 * Math.sqrt(RND(i + 21)); // from the parting outward
      const p1 = front > 0.45 ? 1.12 : 1.62;
      const L = (front > 0.5 ? 0.42 + 0.4 * RND(i + 50) : 0.68 + 0.36 * RND(i + 50)) * (RND(i + 61) < 0.12 ? 0.6 : 1);
      const w = wisp ? 0.0012 + 0.0016 * RND(i + 90) : (front > 0.5 ? 0.0024 : 0.0036) + (front > 0.5 ? 0.003 : 0.0052) * RND(i + 90);
      const bend = wisp ? (RND(i + 71) - 0.5) * 0.075 : 0;
      const lift = 1.005 + 0.045 * RND(i + 31) + (RND(i + 44) < 0.08 ? 0.05 : 0);
      const flat = 0.2;
      const base = pos.length / 3;
      const toBack = front < 0.15 ? -1 : 1;
      for (let s = 0; s <= SEG; s++) {
        const t = s / SEG;
        const on = clamp(t / flat, 0, 1);
        const p = lerp(p0, Math.max(p1, p0 + 0.1), on);
        const r = Math.sin(p) * lift;
        const x = c.x + Math.sin(a) * r * 0.0735;
        const y = c.y + Math.cos(p) * 0.099 * lift;
        const z = c.z + Math.cos(a) * r * (front > 0 ? 0.0935 : 0.1);
        const d = Math.max(0, (t - flat) / (1 - flat)) * L;
        // round the neck, over the shoulder, down the breast or the back
        const sh = clamp((d - 0.05) / 0.16, 0, 1);
        const ox = Math.sin(a) * sh * (0.05 + 0.05 * RND(i + 5)) + (RND(i * 3 + Math.floor(s / 2)) - 0.5) * 0.034 * t + bend * Math.sin(on * 1.2 + d * 9);
        const oz = toBack * sh * (0.035 + 0.055 * RND(i + 6)) * (1 - 0.4 * Math.abs(front)) + toBack * clamp((d - 0.12) / 0.2, 0, 1) * (toBack > 0 ? 0.055 : 0.02);
        for (const e of [-1, 1]) {
          pos.push(x, y, z);
          fall.push(d, e * w * (1 - 0.45 * t), t);
          out.push(ox, 0, oz);
          id.push(i, a);
        }
        if (s < SEG) idx.push(base + s * 2, base + s * 2 + 1, base + s * 2 + 2, base + s * 2 + 1, base + s * 2 + 3, base + s * 2 + 2);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aF', new THREE.Float32BufferAttribute(fall, 3));
    g.setAttribute('aO', new THREE.Float32BufferAttribute(out, 3));
    g.setAttribute('aI', new THREE.Float32BufferAttribute(id, 2));
    g.setIndex(idx);
    const m = new THREE.ShaderMaterial({
      uniforms: u,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        attribute vec3 aF, aO; attribute vec2 aI; uniform mat4 uHead; uniform float uT, uGone, uPart; varying vec3 vF; varying float vI; varying vec3 vP;
        void main(){
          vec3 p = (uHead * vec4(position, 1.0)).xyz;
          float d = aF.x * ${S.toFixed(2)}, t = aF.z;
          p.y -= d;
          p += aO;
          // drawn aside off her face as the mouth opens
          float fr = smoothstep(0.35, 0.9, cos(aI.y)) * smoothstep(0.08, 0.3, t);
          float sd = sin(aI.y) > 0.24 ? 1.0 : -1.0;
          float stuck = step(aI.x - 7.0 * floor(aI.x / 7.0 + 0.001), 0.5) * step(0.5, cos(aI.y));
          p.x += sd * fr * uPart * 0.075 * (1.0 - 0.85 * stuck);
          p.z -= fr * uPart * 0.035 * (1.0 - 0.6 * stuck);
          float sway = d * d;
          p.x += sway * (sin(uT * 1.1 + aI.x) * 0.05 + sin(uT * 0.7 + position.y * 9.0) * 0.05 + uGone * sin(aI.x * 7.0) * 1.2);
          p.z += sway * (cos(uT * 0.9 + aI.x) * 0.04 + uGone * cos(aI.x * 5.0) * 1.2);
          p.y += uGone * d * 0.9;
          vec4 wp = modelMatrix * vec4(p, 1.0);
          // each card turned to the lens, so it is never seen edge on
          vec3 to = normalize(cameraPosition - wp.xyz);
          vec3 across = normalize(cross(vec3(sin(aI.x) * 0.12, 1.0, cos(aI.x) * 0.12), to));
          wp.xyz += across * aF.y;
          vP = wp.xyz; vF = vec3(sign(aF.y), t, d); vI = aI.x;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vF; varying float vI; varying vec3 vP; uniform float uA, uPale, uCut;
        float h1(float n){ return fract(sin(n * 12.9898) * 43758.5453); }
        void main(){
          // nine wet strands to a card, their ends gone one by one, clumping to points
          float x = (vF.x * 0.5 + 0.5) * 9.0;
          float id = floor(x) + vI * 9.0, k = h1(id);
          // (where it must stop, it stops in points)
          if (vP.y < uCut + 0.2 * h1(id + 5.0) * h1(vI)) discard;
          float across = abs(fract(x) - 0.5);
          if (across > mix(0.36, 0.1, vF.y) * (0.6 + 0.6 * h1(id + 9.0)) || k < vF.y * 1.15 - 0.12) discard;
          if (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) > uA) discard;
          vec3 V = normalize(cameraPosition - vP);
          vec3 T = normalize(vec3((k - 0.5) * 0.25, 1.0, (h1(id + 3.0) - 0.5) * 0.25));
          // the long broken highlight along wet hair (Kajiya), two lobes
          vec3 H = normalize(V + normalize(vec3(-0.35, 0.85, 0.2)));
          float th = dot(T, H);
          float s1 = pow(sqrt(max(0.0, 1.0 - th * th)), 160.0), s2 = pow(sqrt(max(0.0, 1.0 - (th + 0.12) * (th + 0.12))), 34.0);
          float wetK = 0.35 + 0.65 * h1(floor(vP.y * 34.0) + id);
          vec3 col = vec3(0.0095, 0.0085, 0.0095) * (0.4 + 1.3 * k) * (1.4 - across * 2.0);
          col += vec3(0.5, 0.6, 0.68) * (s1 * 0.75 * wetK + s2 * 0.13 * (0.4 + k)) * (0.3 + uPale) * (0.3 + k);
          gl_FragColor = vec4(col, 1.0);
        }`,
    });
    const mesh = new THREE.Mesh(g, m);
    mesh.frustumCulled = false;
    root.add(mesh);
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

  const st = { mouth: 0, reach: 0, /** at the glass: 1 */ fury: 0, /** how near she keeps her hands (the windscreen is in the way) */ close: 0, cut: -9, look: V(0, 1.4, 5), tilt: 0.42 };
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
    rig.turn('Spine', AXIS.X, 0.1 + 0.25 * st.reach + 0.12 * st.fury);
    rig.turn('Spine1', AXIS.Z, -0.08 + j(1) * 0.12);
    rig.turn('Spine2', AXIS.X, 0.12 + 0.14 * st.fury);
    const shake = st.fury * (Math.sin(t * 71) * 0.6 + Math.sin(t * 113 + 1) * 0.4);
    for (const [n, k] of [['Neck', 0.3], ['Neck1', 0.2], ['Neck2', 0.2], ['Head', 0.3]] as const) {
      rig.turn(n, AXIS.Y, yaw * k + j(2) * 0.25 + shake * 0.07);
      rig.turn(n, AXIS.Z, (st.tilt * (1 - 0.55 * st.fury) + j(3) * 0.5) * k * 1.4 + shake * 0.035);
      rig.turn(n, AXIS.X, (0.16 - 0.3 * st.mouth - 0.3 * st.fury) * k + j(4) * 0.1);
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
      const out = V(side * lerp(0.27, 0.31, st.close), (1.34 + 0.06 * st.close) * S + j(7 + side) * 0.06, lerp(0.6, 0.38, st.close));
      const at = root.localToWorld(hang.lerp(out, st.reach));
      rig.limb(`${s}Arm`, `${s}ForeArm`, `${s}Hand`, at, V(side * 0.7, lerp(-0.4, -1, st.reach), lerp(-0.6, -0.1, st.reach)).applyQuaternion(q), V(0, 0, -1));
      // (hands up, open, the palms to the glass)
      const fing = V(-side * 0.12, lerp(-1, 1, st.reach), lerp(0.12, 0.42, st.reach)).applyQuaternion(q).normalize();
      const palm = V(-side * (1 - st.reach), -st.reach * 0.3, -0.2 + 1.2 * st.reach).applyQuaternion(q);
      palm.addScaledVector(fing, -palm.dot(fing)).normalize();
      hands.orient(s, fing, palm);
      hands.pose(s, { grip: 'point', to: 'relax', k: lerp(1.25, 0.75, st.reach), tense: 0.12 + j(9) * 0.2 });
      const l = side > 0 ? 'L' : 'R';
      for (let i = 2; i <= 5; i++) rig.bones[`finger${i}_1_${l}`]?.scale.setScalar(1.35);
    }
    // the mouth: it opens past where a jaw stops
    if (rig.bones.jaw) {
      rig.turn('jaw', AXIS.X, 0.05 + st.mouth * (0.8 + 0.16 * st.fury) + j(11) * 0.06 + shake * 0.05);
      rig.shift('jaw', V(0, -0.024 * st.mouth - 0.012 * st.fury, 0));
    }
    u.uPart.value = clamp(st.mouth * 0.75 + st.reach * 0.35, 0.15, 1);
    face('eyeWideLeft', 1);
    face('eyeWideRight', 1);
    root.updateMatrixWorld(true);
    // the hair's roots go with the skull; from there it hangs
    u.uHead.value.copy(root.matrixWorld).invert().multiply(rig.bone('Head').matrixWorld).multiply(headRest);
    hair.visible = true;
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
      lamp.intensity = root.visible ? (0.3 + (0.62 - 0.4 * st.close) * st.reach) * a * clamp((7 - near) / 4, 0, 1) : 0;
      if (!root.visible) return;
      u.uT.value = t;
      u.uCut.value = st.cut;
      u.uPale.value = lerp(0.34, 0.95, clamp((near - 4) / 16, 0, 1));
      u.uGone.value = damp(u.uGone.value, going ? 1 : 0, going ? 4 : 30, dt);
      for (const m of mats) m.opacity = a * air;
      u.uA.value = a * air;
      u.uShine.value = 0.75 * clamp((near - 5) / 16, 0, 1);
      // (behind her as the lens sees it)
      const d = w.copy(root.position).sub(cam).setY(0).normalize();
      glow.position.copy(root.position).addScaledVector(d, 1.6);
      glow.position.y = 1.35;
      glowM.opacity = 0.5 * a * clamp((near - 5) / 14, 0, 1) * (0.86 + 0.14 * Math.sin(t * 13) * Math.sin(t * 5.3));
      // (from below and to one side, as the headlamps would)
      lamp.position.copy(root.position).addScaledVector(d, lerp(-0.8, -0.5, st.close));
      lamp.position.x += d.z * 0.45;
      lamp.position.z -= d.x * 0.45;
      lamp.position.y = root.position.y + lerp(1.15, 1.62, st.close);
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
};
