import * as THREE from 'three';
import { NOISE, uNoise } from './road';

/**
 * The city beyond the Maidan, where it really stands (metres from the district's origin, x east, y north): The 42,
 * Kolkata's tallest, due south over the grass; Tata Centre, Chatterjee International and the rest of Chowringhee's
 * towers beside it; the Victoria Memorial's dome; the Vidyasagar Setu to the west. Drawn at the sky's own depth, so
 * their distance costs nothing: one mesh, one set of points.
 */
type Tower = { x: number; y: number; w: number; d: number; h: number; a?: number; /** 0 flats, 1 offices, 2 The 42's crown, 3 trees, 4 floodlit stone */ k?: number; lit?: number; z0?: number };
const FROM = new THREE.Vector2(-270, 60);

export function makeSkyline(scene: THREE.Scene, fog: THREE.Color) {
  let z = 88;
  const r = (a = 0, b = 1) => a + (b - a) * ((z = (z * 16807) % 2147483647) / 2147483647);
  const T: Tower[] = [
    // The 42: podium, the slab, the taller core, its lit crown
    { x: -263, y: -1505, w: 74, d: 50, h: 24, lit: 0.05, k: 1 },
    { x: -263, y: -1505, w: 40, d: 26, h: 252, lit: 0.24, k: 2 },
    { x: -266, y: -1511, w: 20, d: 24, h: 268, lit: 0.03, k: 2 },
    { x: -352, y: -1374, w: 42, d: 24, h: 79, lit: 0.05, k: 1 },
    { x: -211, y: -632, w: 30, d: 30, h: 91, lit: 0.05, k: 1 },
    { x: -250, y: -920, w: 40, d: 20, h: 72, lit: 0.06, k: 1 },
    { x: -280, y: -1300, w: 34, d: 26, h: 84, lit: 0.06, k: 1 },
    { x: -190, y: -1180, w: 30, d: 22, h: 66, lit: 0.08 },
    { x: -120, y: -1420, w: 26, d: 26, h: 96, lit: 0.09 },
    { x: -60, y: -1750, w: 28, d: 28, h: 118, lit: 0.09 },
    { x: 40, y: -1900, w: 30, d: 30, h: 104, lit: 0.09 },
    { x: -420, y: -1900, w: 30, d: 26, h: 88, lit: 0.08 },
    { x: -520, y: -2150, w: 36, d: 26, h: 110, lit: 0.08 },
    // the Victoria Memorial: the block, the drum and dome, its corner towers
    { x: -993, y: -1716, w: 103, d: 69, h: 22, k: 4 },
    { x: -993, y: -1716, w: 26, d: 26, h: 41, k: 4 },
    { x: -993, y: -1716, w: 18, d: 18, h: 52, k: 4 },
    { x: -993, y: -1716, w: 7, d: 7, h: 58, k: 4 },
    ...[-1, 1].map((s) => ({ x: -993 + s * 44, y: -1690, w: 10, d: 10, h: 31, k: 4 })),
    // the second bridge's two portals
    ...[[-2596, -367], [-2990, -560]].flatMap(([x, y]) => [-1, 1].map((s) => ({ x: x + s * 6, y: y + s * 15, w: 5, d: 5, h: 127, k: 4 }))),
  ];
  // Chowringhee's old fronts running away south on the left, Alipore and Hastings low on the right
  for (let y = -290; y > -1560; y -= r(24, 46)) T.push({ x: -178 + y * 0.03 + r(-6, 14), y, w: r(18, 34), d: r(20, 40), h: r() < 0.16 ? r(40, 62) : r(14, 30), lit: 0.04 });
  for (let k = 0; k < 46; k++) T.push({ x: r(-1700, 500), y: r(-2600, -1900), w: r(22, 48), d: 24, h: r(20, 74), lit: 0.07 });
  // the trees that close the field in
  const belt = [[-150, -290], [-184, -300], [-300, -330], [-470, -350], [-640, -250], [-740, 0], [-760, 260], [-640, 460], [-440, 560], [-250, 640], [60, 700], [420, 640]];
  for (let i = 1; i < belt.length; i++) {
    const [ax, ay] = belt[i - 1];
    const [bx, by] = belt[i];
    const L = Math.hypot(bx - ax, by - ay);
    T.push({ x: (ax + bx) / 2, y: (ay + by) / 2, w: L + 6, d: 0, h: i < 4 ? 8 : 15, a: Math.atan2(by - ay, bx - ax), k: 3 });
  }
  T.sort((p, q) => Math.hypot(q.x - FROM.x, q.y - FROM.y) - Math.hypot(p.x - FROM.x, p.y - FROM.y));

  const pos: number[] = [];
  const uv: number[] = [];
  const info: number[] = []; // kind, seed, height, lit
  T.forEach((t, n) => {
    const c = Math.cos(t.a ?? 0.03);
    const s = Math.sin(t.a ?? 0.03);
    const P = (u: number, v: number, h: number) => [t.x + (u * t.w * c) / 2 - (v * t.d * s) / 2, h, -(t.y + (u * t.w * s) / 2 + (v * t.d * c) / 2)];
    const face = (a: [number, number], b: [number, number], w: number, both = false) => {
      const q = [[a, 0, 0], [b, 0, w], [b, t.h, w], [a, 0, 0], [b, t.h, w], [a, t.h, 0]] as const;
      for (const [e, h, u] of both ? [...q, ...[...q].reverse()] : q) pos.push(...P(e[0], e[1], h)), uv.push(u, h), info.push(t.k ?? 0, n * 1.37, t.h, t.lit ?? 0);
    };
    if (!t.d) return face([-1, 0], [1, 0], t.w, true);
    const C: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    C.forEach((p, i) => face(p, C[(i + 1) % 4], i % 2 ? t.d : t.w));
  });
  const uK = { value: 0 };
  const uT = { value: 0 };
  const FAR = 'gl_Position.z = gl_Position.w * 0.9999;';
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aI', new THREE.Float32BufferAttribute(info, 4));
  const city = new THREE.Mesh(
    g,
    new THREE.ShaderMaterial({
      uniforms: { uK, uNoise, uFog: { value: fog } },
      transparent: true,
      depthWrite: false,
      vertexShader: `attribute vec4 aI; varying vec4 vI; varying vec2 vU; varying float vD; void main(){ vI = aI; vU = uv; vec4 p = modelViewMatrix * vec4(position, 1.0); vD = length(p.xyz); gl_Position = projectionMatrix * p; ${FAR} }`,
      fragmentShader: /* glsl */ `
        varying vec4 vI; varying vec2 vU; varying float vD; uniform float uK; uniform vec3 uFog;
        ${NOISE}
        float h1(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        void main(){
          float haze = 1.0 - exp(-vD / 1500.0);
          vec3 col = mix(uFog * 0.32, uFog, haze * 0.8);
          float a = 1.0;
          if (vI.x > 2.5 && vI.x < 3.5) {
            // crowns of old trees, one behind another
            float top = vI.z * (0.22 + 0.62 * n2(vec2(vU.x * 0.075, vI.y)) + 0.26 * n2(vec2(vU.x * 0.3, vI.y + 9.0)) + 0.14 * n2(vU * 0.9));
            if (vU.y > top) discard;
            col = uFog * mix(1.05, 0.72, vU.y / vI.z);
            a = smoothstep(-1.0, 6.5, vU.y);
          } else if (vI.x > 3.5) {
            col = mix(vec3(0.17, 0.155, 0.125), uFog, haze * 0.72) * mix(1.25, 0.8, vU.y / vI.z);
          } else {
            vec2 cell = vec2(vU.x / 4.4, vU.y / 6.2);
            vec2 id = floor(cell), f = fract(cell);
            float on = step(1.0 - vI.w, h1(id + vI.y)) * step(6.0, vU.y);
            float pane = smoothstep(0.08, 0.22, f.x) * smoothstep(0.92, 0.78, f.x) * smoothstep(0.12, 0.3, f.y) * smoothstep(0.88, 0.7, f.y);
            float c = h1(id * 1.7 + vI.y);
            vec3 lamp = c < 0.6 ? vec3(1.0, 0.62, 0.28) : c < 0.85 ? vec3(0.85, 0.92, 1.0) : vec3(0.7, 1.0, 0.9);
            col += lamp * on * pane * (0.35 + 0.5 * h1(id + 3.1)) * (1.0 - haze * 0.45);
            // glass between dark fins; the stair lights burn all night up its middle
            if (vI.x > 1.5) {
              col = (col + vec3(0.014, 0.019, 0.026)) * (0.85 + 0.35 * step(0.5, fract(vU.x / 6.6)));
              float mid = smoothstep(1.4, 0.7, abs(vU.x - 20.0));
              col += vec3(0.8, 0.9, 1.0) * mid * step(0.45, fract(vU.y / 6.2)) * 0.22;
              col += vec3(0.75, 0.88, 1.0) * smoothstep(vI.z - 34.0, vI.z, vU.y) * 0.5;
              col += vec3(0.9, 0.96, 1.0) * smoothstep(vI.z - 2.6, vI.z - 1.6, vU.y) * 0.8;
            } else col += vec3(0.05, 0.03, 0.012) * smoothstep(26.0, 0.0, vU.y);
          }
          // their feet are in the mist
          if (vI.x < 2.5 || vI.x > 3.5) a *= smoothstep(-2.0, 20.0, vU.y);
          gl_FragColor = vec4(col, a * uK);
        }`,
    }),
  );
  city.renderOrder = 12; // after the sky
  /* lamps: Chowringhee, Casuarina Avenue, Outram Road, the bridge's deck and cables; red ones on the towers */
  const lp: number[] = [];
  const lc: number[] = [];
  const dot = (x: number, h: number, y: number, c: string, size: number, blink = 0) => {
    const k = new THREE.Color(c);
    lp.push(x, h, -y);
    lc.push(k.r, k.g, k.b, size + (blink ? 100 : 0));
  };
  const row = (a: number[], b: number[], step: number, h: number, c: string, size: number) => {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    for (let s = 0; s < L; s += step) if (r() > 0.12) dot(a[0] + ((b[0] - a[0]) * s) / L + r(-1, 1), h, a[1] + ((b[1] - a[1]) * s) / L, c, size * r(0.75, 1.1));
  };
  row([-190, -270], [-232, -1450], 38, 9, '#ff9436', 9);
  row([-204, -270], [-250, -1450], 38, 9, '#ff9436', 9);
  row([-620, -260], [-900, -1650], 52, 9, '#ff9436', 9);
  row([-250, -700], [-880, -900], 48, 9, '#ffb46a', 8);
  row([-760, 300], [-900, -300], 50, 9, '#ff9436', 9);
  row([-2300, -230], [-3300, -720], 34, 32, '#ffd9a0', 16);
  for (const [x, y] of [[-2596, -367], [-2990, -560]]) for (let k = 1; k < 9; k++) for (const s of [-1, 1]) dot(x + s * k * 19, 127 - k * 11, y + s * k * 9.3, '#cfe0ff', 9);
  for (const s of [-1, 1]) dot(-263 + s * 19, 254, -1493, '#ff1a10', 34, 1), dot(-263 + s * 20, 128, -1492, '#ff1a10', 20, 1);
  dot(-266, 271, -1505, '#ff1a10', 40, 1);
  for (const [x, h, y] of [[-211, 93, -632], [-352, 81, -1374], [-60, 120, -1750], [-520, 112, -2150]]) dot(x, h, y, '#ff1a10', 24, 1);
  const pg = new THREE.BufferGeometry();
  pg.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3));
  pg.setAttribute('aC', new THREE.Float32BufferAttribute(lc, 4));
  const lampsM = new THREE.ShaderMaterial({
    uniforms: { uK, uT, uH: { value: 720 } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `attribute vec4 aC; uniform float uT, uH, uK; varying vec3 vC; void main(){ vec4 p = modelViewMatrix * vec4(position, 1.0); float d = length(p.xyz);
      float b = step(50.0, aC.w); float s = aC.w - 100.0 * b;
      vC = aC.rgb * uK * mix(1.0, 0.25 + 0.75 * smoothstep(-0.2, 0.5, sin(uT * 2.1)), b) * mix(1.0, 0.5, smoothstep(600.0, 2600.0, d));
      gl_Position = projectionMatrix * p; ${FAR} gl_PointSize = clamp(s * uH / d, 2.5, 16.0) * (1.0 + b * 0.5); }`,
    fragmentShader: 'varying vec3 vC; void main(){ float r = length(gl_PointCoord - 0.5) * 2.0; float a = exp(-r * r * 9.0) + 0.22 * max(0.0, 1.0 - r); gl_FragColor = vec4(vC * a, 1.0); }',
  });
  const dots = new THREE.Points(pg, lampsM);
  dots.renderOrder = 13;
  for (const o of [city, dots]) (o.frustumCulled = false), (o.visible = false), scene.add(o);
  return {
    tick(t: number, k: number, h: number) {
      uT.value = t;
      uK.value = k;
      lampsM.uniforms.uH.value = h;
      city.visible = dots.visible = k > 0.01;
    },
  };
}
