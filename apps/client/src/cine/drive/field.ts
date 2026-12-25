import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MIRROR, mirrorUniforms, NO_MIRROR, NOISE, uNoise, WORLD_VARYING } from './road';

/**
 * The Maidan: open grass, no road and nobody on it. One sheet of ground (turf, worn earth, standing water) and real
 * blades of grass, a square of them that travels with the lens: each tuft wraps round to the far side as the car
 * passes, so a few thousand cover the whole field. Where cars and feet have gone the grass lies short.
 * The ground is not level: swells, hollows and washboard, and through them the track, two ruts that other cars have
 * worn, to be followed as a road. `ground` is the height under any wheel; the sheet is drawn from the same numbers.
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

const { clamp, lerp, smoothstep } = THREE.MathUtils;
const h2 = (x: number, y: number) => {
  const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return v - Math.floor(v);
};
/** smooth noise, 0 to 1 */
const vn = (x: number, y: number) => {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const ease = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
  const fx = ease(x - ix);
  return lerp(lerp(h2(ix, iy), h2(ix + 1, iy), fx), lerp(h2(ix, iy + 1), h2(ix + 1, iy + 1), fx), ease(y - iy));
};
/** the two ruts: how far each is from the track's middle */
const RUT = 0.74;

export function makeField(ctx: FieldCtx) {
  const { ring, scene } = ctx;
  const x0 = Math.min(...ring.map((p) => p.x)) - 2;
  const y0 = Math.min(...ring.map((p) => p.y)) - 2;
  const w = Math.max(...ring.map((p) => p.x)) + 2 - x0;
  const h = Math.max(...ring.map((p) => p.y)) + 2 - y0;

  /* ── the track: along the way, wandering as a track does ── */
  const track: V2[] = [];
  for (let s = ctx.s0 - 6; s <= ctx.s1 + 8; s++) {
    const k = smoothstep(s, ctx.s0, ctx.s0 + 40) * (1 - smoothstep(s, ctx.s1 - 40, ctx.s1));
    track.push(ctx.sideAt(s, k * (1.5 * Math.sin(s * 0.043) + 0.7 * Math.sin(s * 0.105 + 2)), new THREE.Vector2(), 6));
  }
  for (let k = 0; k < 12; k++) for (let i = 1; i < track.length - 1; i++) track[i].multiplyScalar(2).add(track[i - 1]).add(track[i + 1]).multiplyScalar(0.25);

  /* ── the lie of the land, one number every metre and a quarter: height, and where the track is from here ── */
  const D = 1.25;
  const nx = Math.ceil(w / D) + 1;
  const ny = Math.ceil(h / D) + 1;
  const high = new Float32Array(nx * ny); // metres
  const off = new Float32Array(nx * ny).fill(12); // metres to the track's middle (+ left)
  const along = new Float32Array(nx * ny); // metres down the track
  const near = new Float32Array(nx * ny).fill(1e9);
  const rim = new Float32Array(nx * ny); // metres in from the field's edge (- outside)
  for (let i = 0; i < track.length; i++) {
    const p = track[i];
    const d = track[Math.min(i + 1, track.length - 1)].clone().sub(track[Math.max(i - 1, 0)]).normalize();
    const cx = Math.round((p.x - x0) / D);
    const cy = Math.round((p.y - y0) / D);
    for (let gy = Math.max(0, cy - 9); gy <= Math.min(ny - 1, cy + 9); gy++)
      for (let gx = Math.max(0, cx - 9); gx <= Math.min(nx - 1, cx + 9); gx++) {
        const dx = x0 + gx * D - p.x;
        const dy = y0 + gy * D - p.y;
        const q = dx * dx + dy * dy;
        const n = gy * nx + gx;
        if (q >= near[n]) continue;
        near[n] = q;
        off[n] = clamp(dx * d.y - dy * d.x, -12, 12);
        along[n] = i + dx * d.x + dy * d.y;
      }
  }
  const at = new THREE.Vector2();
  for (let gy = 0; gy < ny; gy++)
    for (let gx = 0; gx < nx; gx++) {
      const n = gy * nx + gx;
      const x = x0 + gx * D;
      const y = y0 + gy * D;
      let e = 1e9;
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i];
        const b = ring[(i + 1) % ring.length];
        const bx = b.x - a.x;
        const by = b.y - a.y;
        const t = clamp(((x - a.x) * bx + (y - a.y) * by) / (bx * bx + by * by), 0, 1);
        e = Math.min(e, (a.x + bx * t - x) ** 2 + (a.y + by * t - y) ** 2);
      }
      e = Math.sqrt(e) * (ctx.inside(at.set(x, y)) ? 1 : -1);
      rim[n] = e;
      // level with the pavement at the edge, and round what stands on it
      let k = smoothstep(e, 1, 13);
      for (const q of ctx.keep) k *= smoothstep(Math.hypot(x - q.p.x, y - q.p.y), q.r - 6, q.r + 8);
      if (k <= 0) continue;
      const s = along[n];
      // on the track: humps one after another, in some stretches, that set a car nodding
      const on = 1 - smoothstep(Math.abs(off[n]), 1.6, 4.5);
      const whoop = on * smoothstep(vn(s * 0.022, 5), 0.42, 0.62) * (0.5 + 0.5 * Math.sin(s * 1.02));
      high[n] = k * (0.95 * vn(x / 26, y / 26) + 0.42 * vn(x / 9.5 + 40, y / 9.5) + 0.27 * vn(x / 4.6, y / 4.6 + 70) + 0.27 * whoop);
    }
  const pick = (f: Float32Array, x: number, y: number) => {
    const u = clamp((x - x0) / D, 0, nx - 1.001);
    const v = clamp((y - y0) / D, 0, ny - 1.001);
    const n = Math.floor(v) * nx + Math.floor(u);
    return lerp(lerp(f[n], f[n + 1], u % 1), lerp(f[n + nx], f[n + nx + 1], u % 1), v % 1);
  };
  /** the ground under a wheel, metres: the sheet, the ruts pressed into it, and the clods too small to draw */
  const ground = (x: number, y: number) => {
    const k = smoothstep(pick(rim, x, y), 1, 9);
    if (k <= 0) return 0;
    const d = Math.abs(pick(off, x, y));
    const rut = 1 - smoothstep(Math.abs(d - RUT), 0.1, 0.3);
    const wild = smoothstep(d, 1.4, 3.2); // off the track it is rougher going: tussocks
    return pick(high, x, y) + k * (0.05 - 0.06 * rut + (0.105 + 0.075 * wild) * (vn(x * 0.95, y * 0.95 + 9) - 0.5) + (0.035 + 0.03 * wild) * (vn(x * 2.3 + 5, y * 2.3) - 0.5));
  };
  const half = new Uint16Array(nx * ny * 2);
  for (let n = 0; n < nx * ny; n++) (half[n * 2] = THREE.DataUtils.toHalfFloat(high[n])), (half[n * 2 + 1] = THREE.DataUtils.toHalfFloat(off[n]));
  const land = new THREE.DataTexture(half, nx, ny, THREE.RGFormat, THREE.HalfFloatType);
  land.minFilter = land.magFilter = THREE.LinearFilter;
  land.needsUpdate = true;
  // (whole floats: a half cannot tell the centimetres of a tread eight hundred metres along. Blended by hand)
  const way = new THREE.DataTexture(along, nx, ny, THREE.RedFormat, THREE.FloatType);
  way.needsUpdate = true;
  const uLand = { value: land };
  const uWay = { value: way };
  const LAND = `uniform sampler2D uLand; vec2 landAt(vec2 q){ return texture2D(uLand, ((q - vec2(${x0.toFixed(3)}, ${y0.toFixed(3)})) / ${D} + 0.5) / vec2(${nx}.0, ${ny}.0)).rg; }`;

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
  // where a car has left the track to go round something, and come back to it
  for (const [i, n, side] of [[90, 46, 1], [215, 60, -1], [352, 44, 1], [470, 70, -1], [610, 50, 1], [700, 40, -1]])
    for (const k of [-RUT, RUT]) {
      const pts: V2[] = [];
      for (let j = i; j < Math.min(i + n, track.length - 2); j += 2) {
        const d = track[j + 1].clone().sub(track[j]).normalize();
        pts.push(new THREE.Vector2(d.y, -d.x).multiplyScalar(side * 4.6 * Math.sin((Math.PI * (j - i)) / n) + k).add(track[j]));
      }
      worn(pts, 0.36, 0.62);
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
  const uT = { value: 0 };
  /** the mist that lies on the grass: 0 none */
  const uLow = { value: 0 };
  // it lies in banks, and they move: how thick it is over q
  const BANKS = 'uniform float uT, uLow; float bank(vec2 q){ return smoothstep(0.25, 0.8, n2(q * 0.035 + vec2(uT * 0.045, uT * 0.02)) * 0.65 + n2(q * 0.11 - vec2(uT * 0.05, 0.0)) * 0.35); }';
  // (close by it thins, and along the track most of all: the way must be seen)
  const LOWFOG = (p: string, clear = '0.0') => `
    float fogFactor = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth * (1.0 + uLow * (0.3 + 2.0 * bank(mix(cameraPosition.xz, ${p}.xz, 0.8))) * smoothstep(14.0, 46.0, vFogDepth)) * (1.0 - 0.8 * uLow * (${clear})));
    gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor * (1.0 + 0.25 * uLow), fogFactor);`;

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
  // the sheet, in squares, so what is behind the lens is not drawn
  const TILE = 40;
  const tiles: THREE.BufferGeometry[] = [];
  for (let ty = 0; ty < ny - 1; ty += TILE)
    for (let tx = 0; tx < nx - 1; tx += TILE) {
      const pos: number[] = [];
      const nor: number[] = [];
      const idx: number[] = [];
      const id = new Map<number, number>();
      const put = (gx: number, gy: number) => {
        const n = gy * nx + gx;
        let i = id.get(n);
        if (i !== undefined) return i;
        id.set(n, (i = pos.length / 3));
        pos.push(x0 + gx * D, 0.016 + high[n], y0 + gy * D);
        const H = (a: number, b: number) => high[clamp(gy + b, 0, ny - 1) * nx + clamp(gx + a, 0, nx - 1)];
        const v = new THREE.Vector3((H(-1, 0) - H(1, 0)) / (2 * D), 1, (H(0, -1) - H(0, 1)) / (2 * D)).normalize();
        nor.push(v.x, v.y, v.z);
        return i;
      };
      for (let gy = ty; gy < Math.min(ty + TILE, ny - 1); gy++)
        for (let gx = tx; gx < Math.min(tx + TILE, nx - 1); gx++) {
          if (Math.max(rim[gy * nx + gx], rim[gy * nx + gx + 1], rim[(gy + 1) * nx + gx], rim[(gy + 1) * nx + gx + 1]) < 0) continue;
          const [a, b, c, d] = [put(gx, gy), put(gx + 1, gy), put(gx, gy + 1), put(gx + 1, gy + 1)];
          idx.push(a, c, b, b, c, d);
        }
      if (!idx.length) continue;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      g.setIndex(idx);
      tiles.push(g);
    }
  const earth = new THREE.MeshStandardMaterial({ roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  earth.onBeforeCompile = (sh) => {
    WORLD_VARYING(sh);
    mirrorUniforms(sh);
    Object.assign(sh.uniforms, { uMask, uBox, uLand, uWay, uT, uLow, uTurf: { value: turf } });
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWW; varying vec3 vWN;\n${NOISE}\n${MIRROR}\nuniform sampler2D uMask, uTurf, uWay; uniform vec4 uBox; float gW = 0.0, bump = 0.0, damp = 0.0, path = 0.0; vec2 gN = vec2(0.0);
${LAND}
${BANKS}
        float wayAt(vec2 q){ vec2 c = (q - vec2(${x0.toFixed(3)}, ${y0.toFixed(3)})) / ${D}; ivec2 i = ivec2(floor(c)); vec2 f = fract(c);
          return mix(mix(texelFetch(uWay, i, 0).r, texelFetch(uWay, i + ivec2(1, 0), 0).r, f.x), mix(texelFetch(uWay, i + ivec2(0, 1), 0).r, texelFetch(uWay, i + ivec2(1, 1), 0).r, f.x), f.y); }
        // a tyre's print: ribs down the middle, lugs off to each side
        float tread(float u, float s){ float lug = smoothstep(0.12, 0.2, abs(fract(s * 6.5 + abs(u) * 0.7) - 0.5)); return max(lug * step(0.3, abs(u)), smoothstep(0.1, 0.16, abs(fract(u * 2.2 + 0.25) - 0.5)) * step(abs(u), 0.42)) * step(abs(u), 1.0); }`)
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        {
          vec2 q = vWW.xz;
          damp = 0.0; path = 0.0;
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
          bump = (n2(q * 5.0) * 0.03 + n2(q * 13.0) * 0.012) * (1.0 - gW);
          // the track: two ruts through wet earth, prints in them, the mud they threw up beside them
          float d = landAt(q).g, ad = abs(d);
          if (ad < 4.5) {
            float s = wayAt(q);
            float wob = (n2(vec2(s * 0.3, 3.0 + step(0.0, d) * 9.0)) - 0.5) * 0.2;
            float e1 = ad - ${RUT} + wob, w1 = abs(e1) + (rag - 0.5) * 0.09;
            float rut = smoothstep(0.26, 0.14, w1);
            float lip = smoothstep(0.52, 0.3, w1) * (1.0 - rut);
            // someone else, another night, not quite in line
            float d2 = d + 0.5 * sin(s * 0.061) + 0.24, e2 = abs(d2) - 0.68;
            float old = smoothstep(0.17, 0.09, abs(e2) + (rag - 0.5) * 0.1) * smoothstep(0.3, 0.5, n2(vec2(s * 0.09, 40.0)));
            float worn = smoothstep(2.3, 1.0, ad + (n2(q * 0.9) - 0.5) * 1.3);
            float fine = smoothstep(0.55, 0.2, fwidth(s * 6.5));
            float pr = (tread(e1 / 0.17, s) * rut + tread(e2 / 0.12, s * 1.2) * old * (1.0 - rut) * 0.6) * fine;
            vec3 clay = vec3(0.31, 0.245, 0.165) * (0.55 + 0.7 * rag) * (0.75 + 0.5 * n2(vec2(s * 0.7, d * 3.0)));
            // trampled grass between them, going to earth
            diffuseColor.rgb = mix(diffuseColor.rgb, mix(grass * vec3(0.82, 0.72, 0.6), clay, 0.45 + 0.45 * rag), worn * 0.9);
            diffuseColor.rgb = mix(diffuseColor.rgb, clay * 1.15, max(lip * 0.85, old * 0.8));
            diffuseColor.rgb = mix(diffuseColor.rgb, clay * mix(0.42, 0.8, pr), rut);
            float pool = rut * smoothstep(0.54, 0.64, n2(vec2(s * 0.13, 9.0 + step(0.0, d) * 5.0)) + 0.1 * rag);
            gW = max(gW * (1.0 - lip) * (1.0 - 0.6 * worn), pool);
            diffuseColor.rgb *= mix(1.0, 0.4, pool);
            path = worn;
            damp = max(rut, old) * 0.55 + lip * 0.25;
            bump = mix(bump, bump * 0.6 - 0.055 * rut - 0.02 * old + 0.04 * lip + 0.013 * pr, max(max(rut, lip), old)) * (1.0 - pool) - 0.045 * pool;
          }
          gN = (vec2(n2(q * 9.0), n2(q * 9.0 + 31.0)) - 0.5) * (1.0 - gW) * 1.3;
        }`,
      )
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(mix(0.92, 0.5, damp), 0.14, gW);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          // its relief, from how it changes across the screen
          vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
          vec3 r1 = cross(sy, normal), r2 = cross(normal, sx);
          float det = dot(sx, r1);
          vec3 bn = abs(det) * normal - sign(det) * (dFdx(bump) * r1 + dFdy(bump) * r2);
          float bl = dot(bn, bn);
          if (bl > 1e-24 && bl < 1e12) normal = bn * inversesqrt(bl);
          normal = normalize(normal + mat3(viewMatrix) * vec3(gN.x, 0.0, gN.y) * 0.5);
        }`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nif (gW > 0.02) totalEmissiveRadiance += wetLight(vWW, gW, gN, normalize(cameraPosition - vWW)) * gW;')
      .replace('#include <fog_fragment>', LOWFOG('vWW', 'path'));
  };
  for (const g of tiles) {
    const m = new THREE.Mesh(g, earth);
    m.receiveShadow = true;
    m.layers.set(NO_MIRROR);
    m.renderOrder = -2;
    scene.add(m);
  }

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
  const grass: THREE.Mesh[] = [];
  for (const [size, share, from, far, sc] of [[19, 0.5, 0, 9, 1], [58, 0.5, 8, 28, 1.7]] as const) {
    const n = Math.round(ctx.blades * share);
    const b = tuft.clone() as THREE.InstancedBufferGeometry;
    b.instanceCount = n;
    b.setAttribute('aO', new THREE.InstancedBufferAttribute(new Float32Array(Array.from({ length: n }, () => [r(0, size), r(0, size), r(0, 6.28), r()]).flat()), 4));
    const m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, { uC, uT, uLow, uMask, uBox, uLand, uNoise });
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>\nattribute vec4 aO; attribute vec2 aK; uniform vec2 uC; uniform float uT; uniform sampler2D uMask; uniform vec4 uBox; varying vec3 vG, vP;\n${NOISE}\n${LAND}`)
        .replace(
          '#include <beginnormal_vertex>',
          `vec2 gp = aO.xy + ${size.toFixed(1)} * floor((uC - aO.xy) / ${size.toFixed(1)} + 0.5);
          vec2 gm = texture2D(uMask, (gp - uBox.xy) * uBox.zw).rg;
          float gd = distance(gp, uC);
          float gb = n2(gp * 0.21 + 7.0);
          float gh = mix(0.17, 0.42, aO.w * aO.w) * (0.55 + 0.9 * gb) * mix(1.0, 0.16, smoothstep(0.1, 0.5, gm.g));
          // none in the ruts, short between and beside them
          vec2 gl = landAt(gp);
          float ga = abs(gl.y);
          gh *= mix(0.12, 1.0, smoothstep(0.2, 0.36, abs(ga - ${RUT}))) * mix(0.5, 1.0, smoothstep(0.9, 2.4, ga));
          // small at the square's rim, so nothing pops; none off the field
          gh *= step(0.85, gm.r) * smoothstep(${(size / 2).toFixed(1)}, ${(size / 2 - 3).toFixed(1)}, gd) * ${from ? `smoothstep(${from.toFixed(1)}, ${(from + 2).toFixed(1)}, gd)` : '1.0'};
          vec3 objectNormal = normalize(vec3(0.0, 0.55, 0.0) + normalize(cameraPosition - vec3(gp.x, landAt(gp).x + 0.4, gp.y)) * 0.8);`,
        )
        .replace(
          '#include <begin_vertex>',
          `float cs = cos(aO.z), sn = sin(aO.z);
          vec3 transformed = vec3((mat2(cs, sn, -sn, cs) * position.xz) * ${sc.toFixed(1)} * (0.5 + gh * 1.4), position.y * gh).xzy;
          float wind = sin(uT * 1.7 + gp.x * 0.35 + gp.y * 0.22) * 0.6 + sin(uT * 3.9 + gp.x * 1.3) * 0.25;
          transformed.xz += vec2(0.8, 0.45) * wind * aK.x * aK.x * gh * 0.3;
          transformed += vec3(gp.x, gl.x, gp.y);
          vP = transformed;
          vG = mix(vec3(0.03, 0.045, 0.017), mix(vec3(0.19, 0.26, 0.085), vec3(0.33, 0.29, 0.14), smoothstep(0.62, 0.95, aO.w * 0.5 + gb * 0.6)), aK.x) * aK.y;`,
        );
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vG, vP;\n${NOISE}\n${BANKS}`).replace('#include <color_fragment>', 'diffuseColor.rgb = vG;').replace('#include <fog_fragment>', LOWFOG('vP'))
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
  const plant = (p: V2, sc: number) => ctx.trees.push(new THREE.Matrix4().compose(new THREE.Vector3(p.x, pick(high, p.x, p.y) - 0.08, p.y), quat(r(0, 6.28)), new THREE.Vector3(sc, sc * r(0.9, 1.15), sc)));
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
    m.position.set(x, pick(high, x, -y), -y);
    m.rotation.y = a;
    scene.add(m);
  }

  return {
    track,
    ground,
    /** how far a point is from the middle of the track, metres */
    offTrack: (p: V2) => Math.abs(pick(off, p.x, p.y)),
    /** how much of the grass is drawn, 0 to 1 */
    thin: (k: number) => grass.forEach((g) => ((g.geometry as THREE.InstancedBufferGeometry).instanceCount = Math.round(g.userData.n * k))),
    /** each frame: the grass goes where the lens looks */
    tick(T: number, cam: THREE.Vector3, dir: THREE.Vector3, on: boolean, low: number) {
      uT.value = T;
      uLow.value = low;
      const l = Math.hypot(dir.x, dir.z) || 1;
      for (const m of grass) m.visible = on;
      uC.value.set(cam.x, cam.z).add(new THREE.Vector2((dir.x / l) * 7, (dir.z / l) * 7));
    },
  };
}
