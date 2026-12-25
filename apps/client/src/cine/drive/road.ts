/**
 * The drive's road: old Kolkata tarmac after rain. The aggregate, the cracks, the tar seals and the cut-in repairs
 * are textures painted once at load (mipmapped, so they neither shimmer nor cost much per pixel); the wet comes from
 * one noise field; and on Medium and up the standing water mirrors the street (a second, small render from under the
 * road). Also here: the speed bumps, and the tram tracks in their granite setts.
 *
 * All of it draws from its own random numbers, so nothing else in the street moves when this changes.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

let z = 777;
const r = (a = 0, b = 1) => a + (b - a) * ((z = (z * 16807) % 2147483647) / 2147483647);

/* ───────────────────────────── noise, from a texture ───────────────────────────── */

const noiseTex = (() => {
  const N = 256;
  const v = new Uint8Array(N * N).map(() => Math.floor(r(0, 256)));
  const d = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const i = (y * N + x) * 4;
      d[i] = v[y * N + x];
      // the green is the red shifted, so one lookup holds two slices of a 3D noise
      d[i + 1] = v[((y - 17 + N) % N) * N + ((x - 37 + N) % N)];
      d[i + 3] = 255;
    }
  const t = new THREE.DataTexture(d, N, N);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
})();
export const uNoise = { value: noiseTex };

/** shared GLSL: value noise in two and three dimensions, and where the road holds water (needs uniform uNoise) */
export const NOISE = /* glsl */ `
  uniform sampler2D uNoise;
  float n2(vec2 x){ vec2 i = floor(x); vec2 f = fract(x); f = f * f * (3.0 - 2.0 * f); return texture2D(uNoise, (i + f + 0.5) / 256.0).r; }
  float n3(vec3 x){ vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
    vec2 rg = texture2D(uNoise, (i.xy + vec2(37.0, 17.0) * i.z + f.xy + 0.5) / 256.0).yx; return mix(rg.x, rg.y, f.z); }
  float wetAt(vec2 q){ return smoothstep(0.46, 0.58, n2(q * 0.09) * 0.55 + n2(q * 0.37) * 0.33 + n2(q * 1.7) * 0.12); }
`;

export const WORLD_VARYING = (sh: THREE.WebGLProgramParametersWithUniforms) => {
  sh.uniforms.uNoise = uNoise;
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vWW;\nvarying vec3 vWN;')
    .replace(
      '#include <worldpos_vertex>',
      `#include <worldpos_vertex>
      #ifdef USE_INSTANCING
        vWW = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
        vWN = normalize(mat3(modelMatrix * instanceMatrix) * objectNormal);
      #else
        vWW = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vWN = normalize(mat3(modelMatrix) * objectNormal);
      #endif`,
    );
};

/* ───────────────────────────── the textures ───────────────────────────── */

const canvas = (w: number, h = w) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d', { willReadFrequently: true })!] as const;
};
/** draw something that must tile: once in place, and again wherever it runs over an edge */
function wrap(g: CanvasRenderingContext2D, N: number, fn: () => void) {
  for (const dx of [-N, 0, N])
    for (const dy of [-N, 0, N]) {
      g.save();
      g.translate(dx, dy);
      fn();
      g.restore();
    }
}
const data = (px: Uint8ClampedArray, w: number, h: number, aniso: number) => {
  const t = new THREE.DataTexture(px as unknown as Uint8Array<ArrayBuffer>, w, h);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = aniso;
  t.needsUpdate = true;
  return t;
};
/** a height picture (its red) to normal.xy + height, tiling */
function relief(src: CanvasRenderingContext2D, N: number, k: number) {
  const s = src.getImageData(0, 0, N, N).data;
  const out = new Uint8ClampedArray(N * N * 4);
  const at = (x: number, y: number) => s[(((y + N) % N) * N + ((x + N) % N)) * 4];
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const i = (y * N + x) * 4;
      out[i] = 128 + (at(x - 1, y) - at(x + 1, y)) * k;
      out[i + 1] = 128 + (at(x, y - 1) - at(x, y + 1)) * k;
      out[i + 2] = s[i];
      out[i + 3] = 255;
    }
  return out;
}

/** the aggregate: grey stones of three sizes sunk in bitumen (normal.xy, brightness), about 2.4 m to the tile */
function aggregate(N: number, aniso: number) {
  const [, g] = canvas(N);
  g.fillStyle = '#3a3a3a';
  g.fillRect(0, 0, N, N);
  const u = N / 1024;
  for (const [n, a, b] of [[9000, 1.2, 2.2], [9000, 2, 3.4], [2600, 3.2, 5]] as const)
    for (let i = 0; i < n; i++) {
      const x = r(0, N);
      const y = r(0, N);
      const w = r(a, b) * u;
      const c = Math.floor(r() < 0.12 ? r(170, 235) : r(70, 160));
      g.fillStyle = `rgb(${c},${c},${c})`;
      const th = r(0, 3.14);
      const el = w * r(0.6, 1);
      g.beginPath();
      g.ellipse(x, y, w, el, th, 0, 7);
      if (x < 6 || y < 6 || x > N - 6 || y > N - 6) for (const dx of [-N, 0, N]) for (const dy of [-N, 0, N]) g.ellipse(x + dx, y + dy, w, el, th, 0, 7);
      g.fill();
    }
  return data(relief(g, N, 0.75), N, N, aniso);
}

/** what thirty monsoons did to it, 16 m to the tile: red = cracks, green = tar seals, blue = repairs (0.5 = none) */
function damage(N: number, aniso: number) {
  const [, c] = canvas(N);
  const [, t] = canvas(N);
  const [, p] = canvas(N);
  const u = N / 1024;
  for (const g of [c, t]) (g.fillStyle = '#000'), g.fillRect(0, 0, N, N), (g.lineJoin = g.lineCap = 'round');
  p.fillStyle = '#808080';
  p.fillRect(0, 0, N, N);
  const line = (g: CanvasRenderingContext2D, pts: number[][], w: number, a: number) =>
    wrap(g, N, () => {
      g.strokeStyle = `rgba(255,255,255,${a})`;
      g.lineWidth = w;
      g.beginPath();
      pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.stroke();
    });
  const walk = (x: number, y: number, a: number, n: number, step: number, wob: number) => {
    const pts = [[x, y]];
    for (let i = 0; i < n; i++) (a += r(-wob, wob)), (x += Math.cos(a) * step), (y += Math.sin(a) * step), pts.push([x, y]);
    return pts;
  };
  // repairs: trenches cut for pipes and cables, squares where the water main went; each with its tar seam
  for (let i = 0; i < 9; i++) {
    const w = r(50, 130) * u;
    const h = (r() < 0.5 ? r(180, 420) : r(60, 150)) * u;
    const [x, y, th, k] = [r(0, N), r(0, N), 0.16 + (r() < 0.5 ? 1.571 : 0) + r(-0.04, 0.04), Math.floor(r() < 0.6 ? r(60, 105) : r(150, 185))];
    wrap(p, N, () => {
      p.translate(x, y);
      p.rotate(th);
      p.fillStyle = `rgb(${k},${k},${k})`;
      p.fillRect(-w / 2, -h / 2, w, h);
    });
    wrap(t, N, () => {
      t.translate(x, y);
      t.rotate(th);
      t.strokeStyle = 'rgba(255,255,255,0.55)';
      t.lineWidth = 2.4 * u;
      t.strokeRect(-w / 2, -h / 2, w, h);
    });
  }
  // long wandering cracks, some sealed with a ribbon of black tar
  for (let i = 0; i < 16; i++) {
    const pts = walk(r(0, N), r(0, N), r(0, 6.28), Math.floor(r(20, 60)), 12 * u, 0.45);
    if (r() < 0.4) line(t, pts, r(3.5, 6) * u, 0.9);
    else {
      line(c, pts, r(1, 1.8) * u, 0.9);
      for (let k = 0; k < 3; k++) {
        const [bx, by] = pts[Math.floor(r(0, pts.length))];
        line(c, walk(bx, by, r(0, 6.28), Math.floor(r(4, 14)), 9 * u, 0.6), 0.9 * u, 0.7);
      }
    }
  }
  // crocodile cracking where the buses brake: a net of little plates
  for (let i = 0; i < 7; i++) {
    const [cx, cy, R, st] = [r(0, N), r(0, N), r(60, 130) * u, r(11, 17) * u];
    const pt = new Map<string, number[]>();
    const n = Math.ceil(R / st);
    for (let a = -n; a <= n; a++) for (let b = -n; b <= n; b++) pt.set(`${a},${b}`, [cx + a * st + r(-0.42, 0.42) * st, cy + b * st + r(-0.42, 0.42) * st]);
    for (let a = -n; a < n; a++)
      for (let b = -n; b < n; b++) {
        const fade = 1 - Math.hypot(a, b) / n;
        if (fade < r(0, 0.5)) continue;
        const o = pt.get(`${a},${b}`)!;
        if (r() < 0.9) line(c, [o, pt.get(`${a + 1},${b}`)!], 1.1 * u, 0.35 + 0.6 * fade);
        if (r() < 0.9) line(c, [o, pt.get(`${a},${b + 1}`)!], 1.1 * u, 0.35 + 0.6 * fade);
      }
  }
  const [cd, td, pd] = [c, t, p].map((g) => g.getImageData(0, 0, N, N).data);
  const out = new Uint8ClampedArray(N * N * 4);
  for (let i = 0; i < out.length; i += 4) (out[i] = cd[i]), (out[i + 1] = td[i]), (out[i + 2] = pd[i]), (out[i + 3] = 255);
  return data(out, N, N, aniso);
}

/** granite setts between the tram rails (normal.xy, brightness), 1.2 m to the tile */
function setts(N: number, aniso: number) {
  const [, g] = canvas(N);
  g.fillStyle = '#181818';
  g.fillRect(0, 0, N, N);
  const rows = 8;
  const h = N / rows;
  for (let j = 0; j < rows; j++) {
    const off = (j % 2) * h * 0.8;
    const n = 5;
    const w = N / n;
    for (let i = 0; i < n; i++) {
      const c = Math.floor(r(120, 200));
      const [x, y, ww, hh] = [i * w + off + r(2, 5), j * h + r(2, 4), w - r(6, 11), h - r(5, 9)];
      for (let k = 0; k < 4; k++) {
        const v = Math.floor(c * (0.7 + k * 0.1));
        g.fillStyle = `rgb(${v},${v},${v})`;
        for (const dx of [0, -N]) g.beginPath(), g.roundRect(x + dx + k * 2, y + k * 2, ww - k * 4, hh - k * 4, 9), g.fill();
      }
      for (let k = 0; k < 40; k++) {
        const v = Math.floor(r(80, 210));
        g.fillStyle = `rgba(${v},${v},${v},0.5)`;
        g.fillRect((x + r(4, ww - 6)) % N, y + r(4, hh - 6), 2, 2);
      }
    }
  }
  return data(relief(g, N, 0.6), N, N, aniso);
}

export type RoadQ = { tex: number; aniso: number };
const uAsph = { value: null as THREE.Texture | null };
const uDam = { value: null as THREE.Texture | null };
const uSett = { value: null as THREE.Texture | null };
export function paintRoad(q: RoadQ) {
  uAsph.value = aggregate(q.tex, q.aniso);
  uDam.value = damage(q.tex, q.aniso);
  uSett.value = setts(512, q.aniso);
}

/* ───────────────────────────── the street in the water ───────────────────────────── */

/** objects on this layer are seen by the lens but never by the mirror (the road itself, mist, light pools) */
export const NO_MIRROR = 1;
const uRefl = { value: null as THREE.Texture | null };
const uReflM = { value: new THREE.Matrix4() };
const uReflK = { value: 0 };
/** a small render of the street from under the road; `every` = 2 refreshes it on alternate frames */
export function makeMirror(scale: number, every: number) {
  const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
  const cam = new THREE.PerspectiveCamera();
  const look = new THREE.Vector3();
  const bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
  let n = 0;
  let rest = every;
  uRefl.value = rt.texture;
  uReflK.value = 1;
  return {
    /** drawn afresh every so many frames; 0: not at all, a plain sheen instead */
    pace: (k: number) => ((rest = k), (uReflK.value = k ? 1 : 0)),
    size: (w: number, h: number) => rt.setSize(Math.max(4, Math.round(w * scale)), Math.max(4, Math.round(h * scale))),
    render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, from: THREE.PerspectiveCamera) {
      if (!rest || n++ % rest) return;
      from.getWorldDirection(look);
      cam.position.set(from.position.x, -from.position.y, from.position.z);
      cam.up.set(0, -1, 0);
      cam.lookAt(cam.position.x + look.x, cam.position.y - look.y, cam.position.z + look.z);
      // (what is further off than this is lost in the mist by the time it has been down to the road and back)
      Object.assign(cam, { fov: from.fov, aspect: from.aspect, near: from.near, far: from.far > 100 ? 110 : 48 });
      cam.updateProjectionMatrix();
      cam.updateMatrixWorld();
      uReflM.value.copy(bias).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
      // (the road samples this texture, so it must not be bound while it is being drawn into: the road is hidden)
      const shadows = renderer.shadowMap.autoUpdate;
      renderer.shadowMap.autoUpdate = false;
      renderer.setRenderTarget(rt);
      renderer.render(scene, cam);
      renderer.setRenderTarget(null);
      renderer.shadowMap.autoUpdate = shadows;
    },
  };
}
/**
 * GLSL: the light a wet surface gives back. `w` 0 (damp) to 1 (standing water), `nn` the surface's slope (its water
 * ripples the picture), all in world space. Without the mirror: a cold sheen off the mist.
 */
export const MIRROR = /* glsl */ `
  uniform sampler2D uRefl; uniform mat4 uReflM; uniform float uReflK;
  vec3 wetLight(vec3 wp, float w, vec2 nn, vec3 V){
    float fres = 0.02 + 0.98 * pow(1.0 - clamp(V.y, 0.0, 1.0), 5.0);
    vec3 sheen = vec3(0.05, 0.075, 0.095) * (0.3 + 0.7 * w) * fres;
    if (uReflK < 0.5) return sheen;
    vec4 c = uReflM * vec4(wp, 1.0);
    vec2 uv = c.xy / c.w + nn * mix(0.05, 0.012, w);
    // rough, damp tarmac smears the picture towards the lens; standing water holds it
    float s = mix(0.075, 0.008, w);
    vec3 a = texture2D(uRefl, uv).rgb * 0.28;
    a += texture2D(uRefl, uv + vec2(0.0, s * 0.4)).rgb * 0.24 + texture2D(uRefl, uv - vec2(0.0, s * 0.4)).rgb * 0.2;
    a += texture2D(uRefl, uv + vec2(0.003, s)).rgb * 0.16 + texture2D(uRefl, uv - vec2(0.003, s)).rgb * 0.12;
    return min(a, vec3(2.5)) * fres * mix(0.42, 1.0, w);
  }`;
export const mirrorUniforms = (sh: THREE.WebGLProgramParametersWithUniforms) => Object.assign(sh.uniforms, { uRefl, uReflM, uReflK });

/* ───────────────────────────── tarmac ───────────────────────────── */

export function tarmac(m: THREE.MeshStandardMaterial, name: string) {
  const wetMin = name === 'Puddle' ? 1 : 0;
  const stripe = name === 'Paint stripe';
  m.metalness = 0;
  if (!stripe) m.color.set('#4a4d50'); // one road, however the district's build had cut it up
  m.onBeforeCompile = (sh) => {
    WORLD_VARYING(sh);
    mirrorUniforms(sh);
    Object.assign(sh.uniforms, { uAsph, uDam });
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\nvarying vec3 vWW; varying vec3 vWN;\n${NOISE}\n${MIRROR}
        uniform sampler2D uAsph, uDam; float gW = 0.0, gR = 0.5; vec2 gN = vec2(0.0);`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        {
          vec2 q = vWW.xz;
          vec2 q2 = mat2(0.8, 0.6, -0.6, 0.8) * q;
          vec3 a1 = texture2D(uAsph, q * 0.42).rgb;
          vec3 a2 = texture2D(uAsph, q2 * 0.13).rgb;
          vec3 dm = texture2D(uDam, q * 0.0625).rgb;
          vec3 dm2 = texture2D(uDam, q2 * 0.041 + 0.37).rgb;
          float up = smoothstep(0.7, 0.95, vWN.y);
          float macro = n2(q * 0.045 + 3.0) * 0.6 + n2(q * 0.17 + 9.0) * 0.4;
          // worn pale and stony in places, tight black bitumen in others
          float worn = smoothstep(0.35, 0.75, macro);
          float grit = a1.b * 0.7 + a2.b * 0.3;
          vec3 base = diffuseColor.rgb * mix(0.55 + 0.75 * grit, 0.3 + 1.5 * grit, ${stripe ? '0.3' : 'worn'}) * (0.72 + 0.5 * macro);
          base *= mix(vec3(1.0), vec3(1.05, 1.0, 0.93), worn);                         // road dust, a little warm
          ${stripe ? 'base *= 0.75 + 0.5 * smoothstep(0.3, 0.6, grit + macro * 0.4);' : 'base *= 0.45 + 1.1 * dm.b;'}
          float crack = max(dm.r, dm2.r * 0.6);
          float tar = max(dm.g, dm2.g * 0.7);
          base *= 1.0 - crack * 0.72;
          base = mix(base, vec3(0.012, 0.012, 0.014), tar * ${stripe ? '0.35' : '0.85'});
          // oil dropped where cars wait
          float oil = smoothstep(0.7, 0.82, n2(q * 0.42 + 31.0)) * smoothstep(0.35, 0.6, n2(q * 0.05 + 5.0));
          base *= 1.0 - 0.45 * oil;
          float w = wetAt(q);
          // the damp rim round every puddle, then the water itself
          gW = max(${wetMin.toFixed(1)}, w * w) * up;
          float damp = 0.4 + 0.6 * smoothstep(0.0, 0.5, w);
          diffuseColor.rgb = base * mix(1.0, 0.45, damp * up) * mix(1.0, 0.45, gW);
          gN = ((a1.rg - 0.5) * 0.9 + (a2.rg - 0.5) * 0.7) * (1.0 - gW) * up;
          gR = mix(mix(0.62, 0.36, damp) - 0.1 * (grit - 0.4), 0.3, max(oil, tar));
        }`,
      )
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(gR, 0.2, gW);')
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        normal = normalize(normal + mat3(viewMatrix) * vec3(gN.x, 0.0, gN.y) * 0.8);`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        totalEmissiveRadiance += wetLight(vWW, 0.18 + 0.82 * gW, gN, normalize(cameraPosition - vWW)) * smoothstep(0.7, 0.95, vWN.y);`,
      );
  };
  m.customProgramCacheKey = () => 'tarmac2' + name;
}

/** any other flat thing on the road (setts, steel, painted humps): wet, and mirroring as the tarmac does */
function wetFlat(m: THREE.MeshStandardMaterial, o: { sett?: boolean; k?: number }) {
  m.onBeforeCompile = (sh) => {
    WORLD_VARYING(sh);
    mirrorUniforms(sh);
    Object.assign(sh.uniforms, { uSett, uAsph });
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWW; varying vec3 vWN;\n${NOISE}\n${MIRROR}\nuniform sampler2D uSett, uAsph; vec2 gN = vec2(0.0); float gW = 0.0;`)
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        {
          vec3 s = ${o.sett ? 'texture2D(uSett, vMapUv).rgb' : 'texture2D(uAsph, vWW.xz * 0.42).rgb'};
          gN = (s.rg - 0.5) * ${o.sett ? '1.3' : '0.7'};
          gW = wetAt(vWW.xz) * 0.8;
          diffuseColor.rgb *= (0.35 + 1.0 * s.b) * (0.7 + 0.5 * n2(vWW.xz * 0.6)) * mix(1.0, 0.5, gW);
        }`,
      )
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.25, gW);`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normal + mat3(viewMatrix) * vec3(gN.x, 0.0, gN.y) * 0.8);')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\ntotalEmissiveRadiance += wetLight(vWW, 0.15 + 0.6 * gW, gN, normalize(cameraPosition - vWW)) * ${(o.k ?? 1).toFixed(2)};`);
  };
  m.customProgramCacheKey = () => 'wetflat' + (o.sett ? 's' : '') + (o.k ?? 1);
}

/* ───────────────────────────── what crosses it ───────────────────────────── */

type V2 = THREE.Vector2;
export type RoadCtx = {
  scene: THREE.Scene;
  sideAt: (s: number, lat: number, out?: V2, w?: number) => V2;
  routeDir: (s: number, out?: V2, w?: number) => V2;
  halfAt: (s: number) => number;
};
export type Hump = { p: V2; d: V2; half: number };
const HUMP_L = 0.75; // half its length along the road
const HUMP_H = 0.085;

/** speed breakers: rounded tarmac humps from kerb to kerb, their yellow paint half worn off */
export function speedBumps(ctx: RoadCtx, at: number[]) {
  const [c, g] = canvas(512, 128);
  g.fillStyle = '#4b4d4f';
  g.fillRect(0, 0, 512, 128);
  for (let i = 0; i < 8; i++) {
    // slanting bars, yellow and white by turns, as the corporation paints them
    g.fillStyle = i % 2 ? '#cfcabb' : '#d8a21c';
    g.beginPath();
    g.moveTo(i * 64 + 4, 128);
    g.lineTo(i * 64 + 34, 0);
    g.lineTo(i * 64 + 64, 0);
    g.lineTo(i * 64 + 34, 128);
    g.fill();
  }
  // tyres have taken the paint off, mostly along the wheel lines
  for (let i = 0; i < 2600; i++) {
    g.fillStyle = `rgba(66,68,70,${r(0.25, 0.9)})`;
    const x = r() < 0.6 ? 256 + (r() < 0.5 ? -1 : 1) * r(60, 180) : r(0, 512);
    g.fillRect(x, r(0, 128), r(1, 9), r(1, 7));
  }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.anisotropy = 8;
  const mat = new THREE.MeshStandardMaterial({ map, roughness: 0.5 });
  wetFlat(mat, { k: 0.6 });
  const humps: Hump[] = [];
  const geos: THREE.BufferGeometry[] = [];
  for (const s of at) {
    const half = ctx.halfAt(s) - 0.12;
    const d = ctx.routeDir(s, new THREE.Vector2(), 2);
    const n = new THREE.Vector2(d.y, -d.x);
    const p = ctx.sideAt(s, 0, new THREE.Vector2(), 2);
    const geo = new THREE.PlaneGeometry(half * 2, HUMP_L * 2, 1, 14).rotateX(-Math.PI / 2);
    const pos = geo.getAttribute('position');
    const uv = geo.getAttribute('uv');
    for (let i = 0; i < pos.count; i++) {
      const [x, zz] = [pos.getX(i), pos.getZ(i)];
      const y = 0.012 + HUMP_H * Math.cos((zz / HUMP_L) * (Math.PI / 2)) ** 1.4;
      pos.setXYZ(i, p.x + n.x * x + d.x * zz, y || 0.012, p.y + n.y * x + d.y * zz);
      uv.setX(i, uv.getX(i) * (half / 2.4));
    }
    geo.computeVertexNormals();
    geos.push(geo);
    humps.push({ p, d, half });
  }
  // (flat x→left, z→forward makes the plane face down: turn it over)
  const merged = mergeGeometries(geos)!;
  mat.side = THREE.DoubleSide;
  const nrm = merged.getAttribute('normal');
  for (let i = 0; i < nrm.count; i++) if (nrm.getY(i) < 0) nrm.setXYZ(i, -nrm.getX(i), -nrm.getY(i), -nrm.getZ(i));
  const mesh = new THREE.Mesh(merged, mat);
  mesh.layers.set(NO_MIRROR);
  mesh.receiveShadow = true;
  ctx.scene.add(mesh);
  return humps;
}
/** how high the humps lift a wheel here */
export function humpAt(humps: Hump[], x: number, y: number) {
  for (const h of humps) {
    const dx = x - h.p.x;
    const dy = y - h.p.y;
    const a = dx * h.d.x + dy * h.d.y;
    if (Math.abs(a) < HUMP_L && Math.abs(dx * h.d.y - dy * h.d.x) < h.half) return HUMP_H * Math.cos((a / HUMP_L) * (Math.PI / 2)) ** 1.4;
  }
  return 0;
}

/**
 * two tram tracks down the road from s0 to s1 (metres along the route), running straight on past both ends into the
 * mist: grooved steel rails, polished by the wheels, in a bed of old granite setts; the trolley wire above
 */
export function tramTracks(ctx: RoadCtx, s0: number, s1: number, lats: number[]) {
  const line: { p: V2; n: V2 }[] = [];
  const da = ctx.routeDir(s0, new THREE.Vector2(), 3);
  const db = ctx.routeDir(s1, new THREE.Vector2(), 3);
  const nOf = (d: V2) => new THREE.Vector2(d.y, -d.x);
  const a = ctx.sideAt(s0, 0, new THREE.Vector2(), 3);
  const b = ctx.sideAt(s1, 0, new THREE.Vector2(), 3);
  for (let k = 60; k > 0; k -= 10) line.push({ p: a.clone().addScaledVector(da, -k), n: nOf(da) });
  for (let s = s0; s <= s1; s += 2.5) line.push({ p: ctx.sideAt(s, 0, new THREE.Vector2(), 6), n: nOf(ctx.routeDir(s, new THREE.Vector2(), 6)) });
  for (let k = 10; k <= 60; k += 10) line.push({ p: b.clone().addScaledVector(db, k), n: nOf(db) });
  /** a strip `w` wide, `lat` off the line, at height y; v runs along it in metres */
  const strip = (lat: number, w: number, y: number, vk: number, uk: number) => {
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    let v = 0;
    line.forEach(({ p, n }, i) => {
      if (i) v += p.distanceTo(line[i - 1].p);
      for (const [k, side] of [-0.5, 0.5].entries()) {
        const l = lat + side * w;
        pos.push(p.x + n.x * l, y, p.y + n.y * l);
        uv.push(k * uk, v * vk);
      }
      if (i) {
        const o = i * 2;
        idx.push(o - 2, o, o - 1, o - 1, o, o + 1);
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    g.setIndex(idx);
    return g;
  };
  const G = 1.435 / 2;
  const bed: THREE.BufferGeometry[] = [];
  const steel: THREE.BufferGeometry[] = [];
  const groove: THREE.BufferGeometry[] = [];
  const wires: number[] = [];
  for (const lat of lats) {
    bed.push(strip(lat, 2.4, 0.014, 1 / 1.2, 2));
    for (const s of [-1, 1]) {
      steel.push(strip(lat + s * G, 0.075, 0.021, 1, 1));
      groove.push(strip(lat + s * (G - 0.062), 0.05, 0.02, 1, 1));
      // the tar the road crew poured along the rail
      groove.push(strip(lat + s * (G + 0.075), 0.06, 0.018, 1, 1));
    }
    line.forEach(({ p, n }, i) => {
      if (!i) return;
      const q = line[i - 1];
      wires.push(q.p.x + q.n.x * lat, 5.6, q.p.y + q.n.y * lat, p.x + n.x * lat, 5.6, p.y + n.y * lat);
    });
  }
  // the bed's edges, where the tarmac has crept over the stones
  const [ec, eg] = canvas(64, 512);
  eg.fillStyle = '#fff';
  eg.fillRect(0, 0, 64, 512);
  eg.fillStyle = '#000';
  for (let y = 0; y < 512; y += 4) {
    eg.fillRect(0, y, 3 + 5 * Math.abs(Math.sin(y * 0.05) * Math.sin(y * 0.021 + 1)) + r(0, 2), 4);
    const w = 3 + 5 * Math.abs(Math.sin(y * 0.041 + 2) * Math.sin(y * 0.027)) + r(0, 2);
    eg.fillRect(64 - w, y, w, 4);
  }
  // whole stretches laid over in a later resurfacing
  const edge = new THREE.CanvasTexture(ec);
  edge.wrapS = edge.wrapT = THREE.RepeatWrapping;
  edge.repeat.set(0.5, 0.12);
  const white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  white.needsUpdate = true;
  const bedM = new THREE.MeshStandardMaterial({ map: white, alphaMap: edge, alphaTest: 0.5, color: '#6b6761', roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  wetFlat(bedM, { sett: true, k: 0.8 });
  const steelM = new THREE.MeshStandardMaterial({ map: white, color: '#b9bec2', roughness: 0.22, metalness: 0.9, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  steelM.envMapIntensity = 2.5;
  wetFlat(steelM, { k: 1.6 });
  const grooveM = new THREE.MeshStandardMaterial({ color: '#060606', roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  for (const [geos, mat] of [[bed, bedM], [groove, grooveM], [steel, steelM]] as const) {
    const mesh = new THREE.Mesh(mergeGeometries(geos)!, mat);
    mesh.layers.set(NO_MIRROR);
    mesh.receiveShadow = true;
    ctx.scene.add(mesh);
  }
  const wg = new THREE.BufferGeometry();
  wg.setAttribute('position', new THREE.Float32BufferAttribute(wires, 3));
  ctx.scene.add(new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: '#0a0c0c' })));
}
