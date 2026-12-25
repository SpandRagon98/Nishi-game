import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MIRROR, mirrorUniforms, NO_MIRROR, NOISE, uNoise, WORLD_VARYING } from './road';

/**
 * The Maidan: open grass, no road and nobody on it. One sheet of ground (turf, worn earth, standing water) and real
 * blades of grass, a square of them that travels with the lens: each tuft wraps round to the far side as the car
 * passes, so a few thousand cover the whole field. Where cars and feet have gone the grass lies short.
 * The same picture (`mask`) tells the ground and the blades where the field ends and where it is trodden.
 */
type V2 = THREE.Vector2;
export type FieldCtx = {
  scene: THREE.Scene;
  /** the field's edge, plan coordinates (three x, z) */
  ring: V2[];
  s0: number;
  s1: number;
  sideAt: (s: number, lat: number, out?: V2, w?: number) => V2;
  project: (p: V2) => { s: number; d: number };
  inside: (p: V2) => boolean;
  weather: (m: THREE.MeshStandardMaterial, k: number) => void;
  /** tufts of grass, and pixels a metre of the mask */
  blades: number;
  res: number;
  trees: THREE.Matrix4[];
  /** things the car must not drive through */
  keep: { p: V2; r: number }[];
};

let z = 4021;
const r = (a = 0, b = 1) => a + (b - a) * ((z = (z * 16807) % 2147483647) / 2147483647);
const quat = (a: number) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), a);

/** the ground under a wheel, metres: old football pitches and tufts, never level (0 to 9 cm) */
export const fieldBump = (x: number, y: number) => 0.045 + 0.02 * Math.sin(x * 0.9 + y * 0.35) + 0.015 * Math.sin(y * 1.3 - x * 0.4 + 1) + 0.01 * Math.sin(x * 2.1 + y * 2.7);

export function makeField(ctx: FieldCtx) {
  const { ring, scene } = ctx;
  const x0 = Math.min(...ring.map((p) => p.x)) - 2;
  const y0 = Math.min(...ring.map((p) => p.y)) - 2;
  const w = Math.max(...ring.map((p) => p.x)) + 2 - x0;
  const h = Math.max(...ring.map((p) => p.y)) + 2 - y0;

  /* ── where there is grass (red), and how worn it is (green) ── */
  const c = document.createElement('canvas');
  c.width = Math.round(w * ctx.res);
  c.height = Math.round(h * ctx.res);
  const g = c.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, c.width, c.height);
  g.setTransform(ctx.res, 0, 0, ctx.res, -x0 * ctx.res, -y0 * ctx.res);
  g.lineCap = g.lineJoin = 'round';
  g.beginPath();
  ring.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
  g.closePath();
  g.fillStyle = '#f00';
  g.fill();
  g.globalCompositeOperation = 'lighter';
  const worn = (pts: V2[], width: number, a: number) => {
    g.strokeStyle = `rgba(0,255,0,${a})`;
    g.lineWidth = width;
    g.beginPath();
    pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
    g.stroke();
  };
  // the odd car has come this way before: two faint lines of flattened grass, never quite the same twice
  for (let k = 0; k < 3; k++)
    for (const side of [-0.74, 0.74]) {
      const f = r(0, 6);
      for (let s = ctx.s0; s < ctx.s1 - 9; s += 9) {
        if (r() < 0.25) continue;
        const pts = [0, 3, 6, 9].map((d) => ctx.sideAt(s + d, side + 0.7 * Math.sin((s + d) * 0.021 + f) + (k - 1) * 0.5, new THREE.Vector2(), 3));
        worn(pts, r(0.22, 0.4), r(0.1, 0.24));
      }
    }
  // short cuts people walk by day, straight across from gate to tram stop
  for (const [a, b] of [[-190, 60, -460, -120], [-176, -40, -440, 180], [-200, 330, -330, 200], [-309, 262, -185, 90], [-309, 300, -420, 398]].map(([a, b, c, d]) => [new THREE.Vector2(a, -b), new THREE.Vector2(c, -d)])) {
    const pts: V2[] = [];
    for (let k = 0; k <= 40; k++) pts.push(a.clone().lerp(b, k / 40).add(new THREE.Vector2(Math.sin(k * 0.6) * 1.6, Math.cos(k * 0.45) * 1.6)));
    worn(pts, 0.9, 0.35);
    worn(pts, 0.45, 0.35);
  }
  // clay cricket strips, bald goal mouths, scuffed ground
  for (let k = 0; k < 150; k++) {
    const p = new THREE.Vector2(x0 + r(0, w), y0 + r(0, h));
    const R = r(0.6, 3.2);
    const gr = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, R);
    gr.addColorStop(0, `rgba(0,255,0,${r(0.25, 0.7)})`);
    gr.addColorStop(1, 'rgba(0,255,0,0)');
    g.fillStyle = gr;
    g.fillRect(p.x - R, p.y - R, 2 * R, 2 * R);
  }
  const mask = new THREE.CanvasTexture(c);
  mask.flipY = false;
  mask.anisotropy = 4;
  const uMask = { value: mask };
  const uBox = { value: new THREE.Vector4(x0, y0, 1 / w, 1 / h) };

  /* ── the ground ── */
  const N = 512;
  const t = document.createElement('canvas');
  t.width = t.height = N;
  const q = t.getContext('2d')!;
  q.fillStyle = '#232b18';
  q.fillRect(0, 0, N, N);
  const stroke = (x: number, y: number, dx: number, dy: number) => {
    for (const ox of [-N, 0, N]) for (const oy of [-N, 0, N]) q.moveTo(x + ox, y + oy), q.lineTo(x + ox + dx, y + oy + dy);
  };
  for (let i = 0; i < 9000; i++) {
    const a = r(0, 6.28);
    const l = r(5, 17);
    const k = i / 9000;
    q.strokeStyle = r() < 0.1 ? `hsla(${r(42, 56)},${r(25, 40)}%,${r(30, 46)}%,0.7)` : `hsla(${r(70, 104)},${r(28, 46)}%,${10 + 22 * k + r(-4, 6)}%,0.85)`;
    q.lineWidth = r(0.8, 1.9);
    q.beginPath();
    stroke(r(0, N), r(0, N), Math.cos(a) * l, Math.sin(a) * l);
    q.stroke();
  }
  const turf = new THREE.CanvasTexture(t);
  turf.colorSpace = THREE.SRGBColorSpace;
  turf.wrapS = turf.wrapT = THREE.RepeatWrapping;
  turf.anisotropy = 8;
  const pos = ring.flatMap((p) => [p.x, 0.016, p.y]);
  const tri = THREE.ShapeUtils.triangulateShape(ring, []);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(ring.flatMap(() => [0, 1, 0]), 3));
  // (each face turned up to the sky)
  geo.setIndex(tri.flatMap(([a, b, c]) => ((ring[b].y - ring[a].y) * (ring[c].x - ring[a].x) - (ring[b].x - ring[a].x) * (ring[c].y - ring[a].y) > 0 ? [a, b, c] : [a, c, b])));
  const earth = new THREE.MeshStandardMaterial({ roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  earth.onBeforeCompile = (sh) => {
    WORLD_VARYING(sh);
    mirrorUniforms(sh);
    Object.assign(sh.uniforms, { uMask, uBox, uTurf: { value: turf } });
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWW; varying vec3 vWN;\n${NOISE}\n${MIRROR}\nuniform sampler2D uMask, uTurf; uniform vec4 uBox; float gW = 0.0; vec2 gN = vec2(0.0);`)
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        {
          vec2 q = vWW.xz;
          vec2 m = texture2D(uMask, (q - uBox.xy) * uBox.zw).rg;
          float rag = n2(q * 1.9) * 0.6 + n2(q * 6.0) * 0.4;
          if (m.r < 0.3 + 0.4 * rag) discard;                       // a ragged edge against the pavement
          vec2 q2 = mat2(0.8, 0.6, -0.6, 0.8) * q;
          vec3 a = texture2D(uTurf, q * 0.38).rgb;
          vec3 b = texture2D(uTurf, q2 * 0.13).rgb;
          float big = n2(q * 0.05) * 0.6 + n2(q * 0.21 + 7.0) * 0.4;
          vec3 grass = mix(a, b, 0.4) * mix(vec3(1.1, 1.35, 0.95), vec3(1.9, 1.75, 1.15), big);
          vec3 mud = vec3(0.075, 0.056, 0.037) * (0.55 + 0.9 * rag);
          float bare = smoothstep(0.3, 0.75, m.g + 0.35 * (n2(q * 0.8 + 3.0) - 0.45) + 0.12 * rag);
          bare = max(bare, smoothstep(0.76, 0.86, n2(q * 0.16 + 20.0)) * 0.75);
          diffuseColor.rgb = mix(grass, mud, bare);
          // rain standing in the hollows
          float low = smoothstep(0.62, 0.7, n2(q * 0.11 + 40.0) * 0.6 + n2(q * 0.5) * 0.25 + 0.25 * bare);
          gW = low * smoothstep(0.35, 0.6, rag + 0.3 * bare);
          diffuseColor.rgb *= mix(1.0, 0.35, gW);
          gN = (vec2(n2(q * 9.0), n2(q * 9.0 + 31.0)) - 0.5) * (1.0 - gW) * 1.3;
        }`,
      )
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(0.92, 0.16, gW);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normal + mat3(viewMatrix) * vec3(gN.x, 0.0, gN.y) * 0.8);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nif (gW > 0.02) totalEmissiveRadiance += wetLight(vWW, gW, gN, normalize(cameraPosition - vWW)) * gW;');
  };
  const ground = new THREE.Mesh(geo, earth);
  ground.receiveShadow = true;
  ground.layers.set(NO_MIRROR);
  ground.renderOrder = -2;
  scene.add(ground);

  /* ── the blades: two squares of tufts about the lens, a thick one close by and a wide one beyond ── */
  const tuft = (() => {
    const p: number[] = [];
    const k: number[] = []; // how far up the blade, and its shade
    const idx: number[] = [];
    for (let i = 0; i < 9; i++) {
      const a = r(0, 6.28);
      const d = Math.sqrt(r()) * 0.3;
      const yaw = r(0, 6.28);
      const hh = r(0.55, 1);
      const lean = r(0.08, 0.42);
      const wd = r(0.011, 0.02);
      const o = p.length / 3;
      const shade = r(0.75, 1.2);
      for (const [v, ww] of [[0, 1], [0.55, 0.8], [1, 0]])
        for (const s of ww ? [-1, 1] : [0]) {
          p.push(Math.cos(a) * d + Math.cos(yaw) * wd * ww * s + Math.sin(yaw) * lean * v * v, hh * v, Math.sin(a) * d - Math.sin(yaw) * wd * ww * s + Math.cos(yaw) * lean * v * v);
          k.push(v, shade);
        }
      idx.push(o, o + 1, o + 2, o + 2, o + 1, o + 3, o + 2, o + 3, o + 4);
    }
    const b = new THREE.InstancedBufferGeometry();
    b.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    b.setAttribute('aK', new THREE.Float32BufferAttribute(k, 2));
    b.setIndex(idx);
    return b;
  })();
  const uC = { value: new THREE.Vector2() };
  const uT = { value: 0 };
  const grass: THREE.Mesh[] = [];
  for (const [size, share, near, far, sc] of [[19, 0.5, 0, 9, 1], [58, 0.5, 8, 28, 1.7]] as const) {
    const n = Math.round(ctx.blades * share);
    const b = tuft.clone() as THREE.InstancedBufferGeometry;
    b.instanceCount = n;
    b.setAttribute('aO', new THREE.InstancedBufferAttribute(new Float32Array(Array.from({ length: n }, () => [r(0, size), r(0, size), r(0, 6.28), r()]).flat()), 4));
    const m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, { uC, uT, uMask, uBox, uNoise });
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>\nattribute vec4 aO; attribute vec2 aK; uniform vec2 uC; uniform float uT; uniform sampler2D uMask; uniform vec4 uBox; varying vec3 vG;\n${NOISE}`)
        .replace(
          '#include <beginnormal_vertex>',
          `vec2 gp = aO.xy + ${size.toFixed(1)} * floor((uC - aO.xy) / ${size.toFixed(1)} + 0.5);
          vec2 gm = texture2D(uMask, (gp - uBox.xy) * uBox.zw).rg;
          float gd = distance(gp, uC);
          float gb = n2(gp * 0.21 + 7.0);
          float gh = mix(0.17, 0.42, aO.w * aO.w) * (0.55 + 0.9 * gb) * mix(1.0, 0.16, smoothstep(0.1, 0.5, gm.g));
          // small at the square's rim, so nothing pops; none off the field
          gh *= step(0.85, gm.r) * smoothstep(${(size / 2).toFixed(1)}, ${(size / 2 - 3).toFixed(1)}, gd) * ${near ? `smoothstep(${near.toFixed(1)}, ${(near + 2).toFixed(1)}, gd)` : '1.0'};
          vec3 objectNormal = normalize(vec3(0.0, 0.55, 0.0) + normalize(cameraPosition - vec3(gp.x, 0.4, gp.y)) * 0.8);`,
        )
        .replace(
          '#include <begin_vertex>',
          `float cs = cos(aO.z), sn = sin(aO.z);
          vec3 transformed = vec3((mat2(cs, sn, -sn, cs) * position.xz) * ${sc.toFixed(1)} * (0.5 + gh * 1.4), position.y * gh).xzy;
          float wind = sin(uT * 1.7 + gp.x * 0.35 + gp.y * 0.22) * 0.6 + sin(uT * 3.9 + gp.x * 1.3) * 0.25;
          transformed.xz += vec2(0.8, 0.45) * wind * aK.x * aK.x * gh * 0.3;
          transformed.x += gp.x; transformed.z += gp.y;
          vG = mix(vec3(0.03, 0.045, 0.017), mix(vec3(0.19, 0.26, 0.085), vec3(0.33, 0.29, 0.14), smoothstep(0.62, 0.95, aO.w * 0.5 + gb * 0.6)), aK.x) * aK.y;`,
        );
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vG;').replace('#include <color_fragment>', 'diffuseColor.rgb = vG;')
        // (lit the same from both sides)
        .replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'));
    };
    m.customProgramCacheKey = () => 'blades' + size;
    const mesh = new THREE.Mesh(b, m);
    mesh.frustumCulled = false;
    mesh.layers.set(NO_MIRROR);
    mesh.userData.n = n;
    mesh.userData.far = far;
    scene.add(mesh);
    grass.push(mesh);
  }

  /* ── what stands in it: old trees along its edges and a few alone in the open, goals without nets ── */
  const plant = (p: V2, sc: number) => ctx.trees.push(new THREE.Matrix4().compose(new THREE.Vector3(p.x, 0, p.y), quat(r(0, 6.28)), new THREE.Vector3(sc, sc * r(0.9, 1.15), sc)));
  const clear = (p: V2, d: number) => ctx.inside(p) && ctx.project(p).d > d && !ctx.keep.some((k) => k.p.distanceTo(p) < k.r);
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const d = ring[(i + 1) % ring.length].clone().sub(a);
    const len = d.length();
    // (the south stays open: that is where the city's lights are)
    for (let s = r(2, 9); s < len; s += Math.abs(a.y - 255) < 6 ? r(26, 44) : r(9, 17)) {
      const p = a.clone().addScaledVector(d, s / len).add(new THREE.Vector2(d.y, -d.x).multiplyScalar(r(3, 13) / len));
      if (clear(p, 11)) plant(p, r(1.1, 1.8));
    }
  }
  for (let i = 0, n = 0; i < 200 && n < 11; i++) {
    const p = new THREE.Vector2(x0 + r(0, w), y0 + r(0, h));
    if (clear(p, 15) && ctx.project(p).d < 48) plant(p, r(1.3, 2)), n++;
  }
  const pipe = (len: number) => new THREE.CylinderGeometry(0.055, 0.055, len, 8);
  const goal = mergeGeometries([pipe(2.4).translate(-3.6, 1.2, 0), pipe(2.4).translate(3.6, 1.2, 0), pipe(7.3).rotateZ(Math.PI / 2).translate(0, 2.4, 0)])!;
  const white = new THREE.MeshStandardMaterial({ color: '#a9aca6', roughness: 0.6 });
  ctx.weather(white, 0.9);
  for (const [x, y, a] of [[-214, 40, 0.2], [-262, 4, 0.2], [-318, 130, 1.4], [-372, 142, 1.4]]) {
    const m = new THREE.Mesh(goal, white);
    m.position.set(x, 0, -y);
    m.rotation.y = a;
    scene.add(m);
  }

  return {
    /** how much of the grass is drawn, 0 to 1 */
    thin: (k: number) => grass.forEach((g) => ((g.geometry as THREE.InstancedBufferGeometry).instanceCount = Math.round(g.userData.n * k))),
    /** each frame: the grass goes where the lens looks */
    tick(T: number, cam: THREE.Vector3, dir: THREE.Vector3, on: boolean) {
      uT.value = T;
      const l = Math.hypot(dir.x, dir.z) || 1;
      for (const m of grass) m.visible = on;
      uC.value.set(cam.x, cam.z).add(new THREE.Vector2((dir.x / l) * 7, (dir.z / l) * 7));
    },
  };
}
