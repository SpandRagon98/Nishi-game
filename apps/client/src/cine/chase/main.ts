import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { audio, FORCE_MUTE } from '../../audio/engine';
import { storyQuality } from '../../state/settings';
import { AXIS, Rig } from '../notalone/avatar';
import { Hands, faceRig, followLegs, loadPerson, type Kind } from '../notalone/cast';
import { sfx } from '../story/dream/sfx';
import { sound } from '../story/sound';
import { chapterCard } from '../titlecard';
import { go, load } from '../handoff';
import { primeVideos, playVideo } from '../playvid';
import { IOS, TOUCH, touchpad } from '../touchpad';


/**
 * THE RECURRING DREAM, playable (preview/dream-chase): a first-person level, built to look like the
 * Gemini video. A tunnel of cold smoke turning round a white light at its end, a wet black path that
 * sparkles, her mother in her saree walking away into the light, her long shadow coming back at the
 * child. You are the child (her own model: you see her arms reaching). W / ↑ runs after her, the mouse
 * or ← → look and steer, A D step aside, E or a click reaches for her.
 *
 * The dream will not let you reach her: the nearer you get the slower your legs go, and when you are
 * almost at her the light surges and she is far again. After the third time (and about a minute) the
 * next time you nearly reach her the light takes everything, and the video plays on as the cutscene:
 * she stops, her head comes round, the face. Smash to black, and the morning (media/wake.mp4).
 *
 * Sound is the game's (story/sound.ts, story/dream/sfx.ts) and the dream's voices; `?mute` keeps it all
 * silent.
 */

const MEDIA = 'media/';
/** the video's own white surge, and its cues after it (seconds of the Gemini video; plate.mp4 is cut from SURGE on) */
const SURGE = 9.45;
const TURN = 12.6;
const FACE = 14.5;
const BURST = 16.4;
/** the cut to her waking: before the video's own fade to black (19.2 on), so the face cuts straight to her eyes */
const END = 19.15;

/** metres a second: the child running, stepping aside, backing off; her mother walking */
const RUN = 3.7;
const SIDE = 2.0;
const BACK = 1.4;
const MA_WALK = [1.3, 1.4, 1.5, 1.55];
/** she starts this far ahead, slips back to about this far, and is reached (almost) here */
const D0 = 11;
const D_SLIP = 1.9;
const D_REACH = 3.3;
/** she slips away this many times; the next time the child nearly reaches her, the cutscene */
const SLIPS = 3;

/**
 * What happens each time she is almost caught: never the same thing twice.
 * 1 `fall`: the child goes down on the wet rock while her mother walks on.
 * 2 `smoke`: her hands go through her; she is smoke, and the smoke is her mother again, far ahead.
 * 3 `push`: she stops; the air itself throws the child back down the dark.
 */
type Slip = 'fall' | 'smoke' | 'push';
const SLIP: Slip[] = ['fall', 'smoke', 'push'];
const SLIP_DUR: Record<Slip, number> = { fall: 2.8, smoke: 3.1, push: 4.4 };
/** smoke: when she is all gone (and is moved), and when she starts to come together again */
const GONE_AT = 1.25;
const BACK_AT = 1.75;
/** the push: when it hits, how long she is in the air, how far it throws her */
const HIT_AT = 0.62;
const FLY = 1.05;
const THROW = 15;
/** how far the path may be left either side of its middle */
const HALF_PATH = 2.5;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>('view');
const plate = $<HTMLVideoElement>('plate');
const wake = $<HTMLVideoElement>('wake');
const subs = $('subs');
const hint = $('hint');
const reachEl = $('reach');
const bars = $('bars');
const objEl = $('objective');
const objText = $('objText');

/** the path bends gently left and right (the same in the shaders) */
const cx = (z: number) => 2.2 * Math.sin(z * 0.017) + 0.9 * Math.sin(z * 0.041 + 1.3);
const CX_GLSL = /* glsl */ `float cx(float z) { return 2.2 * sin(z * 0.017) + 0.9 * sin(z * 0.041 + 1.3); }`;
const ramp = (t: number, a: number, b: number) => Math.min(1, Math.max(0, (t - a) / (b - a)));
const smooth = (k: number) => k * k * (3 - 2 * k);
const now = () => performance.now() / 1000;

/* ───────────────────────────── the renderer ───────────────────────────── */

const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(storyQuality().dpr);
renderer.toneMapping = THREE.AgXToneMapping;
renderer.toneMappingExposure = 0.72;
const scene = new THREE.Scene();
const FOG = new THREE.Color('#08121a');
scene.background = FOG;
// (no scene fog: every surface takes the air and the mist itself, `air` below)
const camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.03, 220);
camera.rotation.order = 'YXZ';

const NOISE = /* glsl */ `
float h13(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float vn(vec3 p) {
  vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h13(i), h13(i + vec3(1,0,0)), f.x), mix(h13(i + vec3(0,1,0)), h13(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h13(i + vec3(0,0,1)), h13(i + vec3(1,0,1)), f.x), mix(h13(i + vec3(0,1,1)), h13(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm(vec3 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * vn(p); p = p * 2.03 + 1.7; a *= 0.5; } return s; }
`;

/** the air: dark teal, and toward the light it is the light (in-scattering) */
const AIR = /* glsl */ `
uniform vec3 uGlow;
uniform float uGlowK;
const vec3 FOGC = vec3(${FOG.r.toFixed(4)}, ${FOG.g.toFixed(4)}, ${FOG.b.toFixed(4)});
const vec3 GLOWC = vec3(0.74, 0.9, 1.06);
uniform float uMistT;
float mh(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float mn(vec3 p) {
  vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(mh(i), mh(i + vec3(1,0,0)), f.x), mix(mh(i + vec3(0,1,0)), mh(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(mh(i + vec3(0,0,1)), mh(i + vec3(1,0,1)), f.x), mix(mh(i + vec3(0,1,1)), mh(i + vec3(1,1,1)), f.x), f.y), f.z);
}
vec3 air(vec3 c, vec3 P) {
  vec3 v = P - cameraPosition; float d = length(v); v /= d;
  vec3 g = normalize(uGlow - cameraPosition);
  float a = max(dot(v, g), 0.0);
  vec3 fogC = FOGC + GLOWC * uGlowK * (pow(a, 14.0) * 0.8 + pow(a, 4.0) * 0.08);
  c = mix(c, fogC, 1.0 - exp(-d * 0.05));
  // the ground mist: thick at the ankles, thin by the child's chest, rolling down the tunnel
  // (the height falloff integrated along the ray; its body sampled where the ray runs low)
  float b = 1.7;
  float cy = cameraPosition.y, dy = P.y - cy;
  float ex = exp(-b * cy) * (abs(dy) > 1e-3 ? (1.0 - exp(-b * dy)) / (b * dy) : 1.0);
  vec3 Q = mix(cameraPosition, P, 0.65);
  float roll = mn(vec3(Q.xz * vec2(0.45, 0.3) + vec2(uMistT * 0.07, -uMistT * 0.11), uMistT * 0.04)) * 0.65
             + mn(vec3(Q.xz * 1.3 + vec2(-uMistT * 0.12, uMistT * 0.05), 3.0 + uMistT * 0.07)) * 0.35;
  float m = 1.0 - exp(-d * ex * 0.27 * (0.15 + 1.9 * roll * roll));
  vec3 mistC = vec3(0.065, 0.1, 0.13) + GLOWC * uGlowK * (pow(a, 6.0) * 0.3 + 0.03);
  return mix(c, mistC, m * 0.9);
}
`;

const U = {
  uTime: { value: 0 },
  uGlow: { value: new THREE.Vector3() },
  uGlowK: { value: 1 },
  uMa: { value: new THREE.Vector3() },
  uMistT: { value: 0 },
  /** her mother coming apart into smoke: 0 whole … 1 gone */
  uGone: { value: 0 },
};

/** a standard material (the people, the rocks) taking the same air and mist as the tunnel */
function misty<T extends THREE.Material>(m: T, extra?: (sh: THREE.WebGLProgramParametersWithUniforms) => void, key = extra ? 'misty-skin' : 'misty'): T {
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uGlow: U.uGlow, uGlowK: U.uGlowK, uMistT: U.uMistT });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vMistW;')
      .replace('#include <fog_vertex>', '#include <fog_vertex>\nvMistW = (inverse(viewMatrix) * mvPosition).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vMistW;\n${AIR}`)
      .replace('#include <fog_fragment>', 'gl_FragColor.rgb = air(gl_FragColor.rgb, vMistW);');
    extra?.(sh);
  };
  m.customProgramCacheKey = () => key;
  return m;
}

/* ── the tunnel: smoke turning round the light, the walls breathing ── */
const walls = new THREE.Mesh(
  (() => {
    const g = new THREE.CylinderGeometry(4.2, 4.2, 140, 72, 140, true);
    g.rotateX(Math.PI / 2);
    return g;
  })(),
  new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: U,
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vW;
      varying vec2 vDir;
      ${CX_GLSL}
      void main() {
        vec4 w0 = modelMatrix * vec4(position, 1.0);
        float ang = atan(position.y, position.x);
        float r = 1.0 + 0.08 * sin(w0.z * 0.31 + ang * 3.0 + uTime * 0.4) + 0.05 * sin(w0.z * 0.83 - ang * 5.0 - uTime * 0.3);
        vec4 w = modelMatrix * vec4(position.xy * r, position.z, 1.0);
        w.x += cx(w.z);
        vW = w.xyz;
        // (the angle itself wraps at the seam: pass the direction, take the angle per pixel)
        vDir = position.xy;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vW;
      varying vec2 vDir;
      ${NOISE}
      ${AIR}
      void main() {
        float z = vW.z;
        // a vortex: the smoke wound round the bore, turning, drawn down the tunnel past her
        float tw = atan(vDir.y, vDir.x) + z * 0.07 + uTime * 0.16;
        vec3 q = vec3(cos(tw) * 1.7, sin(tw) * 1.7, z * 0.11 - uTime * 0.22);
        float f = fbm(q * 1.15 + vec3(0.0, 0.0, uTime * 0.04));
        float g = fbm(q * 2.6 + 3.1 - vec3(0.0, uTime * 0.06, 0.0));
        float smoke = smoothstep(0.32, 0.86, f * 0.78 + g * 0.42);
        float dz = uGlow.z - z;
        // lit from the light: bright in a ring round it, dim back here
        float lit = (exp(-abs(dz) * 0.085) * 1.45 + 0.08) * uGlowK;
        vec3 c = vec3(0.01, 0.017, 0.019) + vec3(0.27, 0.42, 0.52) * smoke * lit + vec3(0.68, 0.85, 0.95) * pow(smoke, 3.0) * exp(-abs(dz) * 0.06) * uGlowK;
        // (darker low down, where the rock meets the water)
        c *= 0.55 + 0.45 * smoothstep(-0.3, 2.5, vW.y);
        gl_FragColor = vec4(air(c, vW), 1.0);
      }`,
  }),
);
walls.frustumCulled = false;
walls.position.y = 2.25;
scene.add(walls);

/* ── the path: wet black rock, the light running down it, sparkles, her shadow ── */
const floor = new THREE.Mesh(
  (() => {
    const g = new THREE.PlaneGeometry(9, 160, 36, 320);
    g.rotateX(-Math.PI / 2);
    return g;
  })(),
  new THREE.ShaderMaterial({
    uniforms: U,
    vertexShader: /* glsl */ `
      varying vec3 vW;
      ${CX_GLSL}
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        w.x += cx(w.z);
        // the ground dips to the walls, and is never quite level
        float lx = position.x;
        w.y -= 0.35 * smoothstep(2.6, 4.5, abs(lx));
        w.y += (sin(w.z * 0.9 + lx * 1.3) * sin(w.z * 0.37 - lx * 2.1)) * (0.02 + 0.07 * smoothstep(1.2, 3.0, abs(lx)));
        vW = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uMa;
      varying vec3 vW;
      ${NOISE}
      ${AIR}
      float bump(vec2 p) { return vn(vec3(p * 1.6, 0.0)) * 0.55 + vn(vec3(p * 4.7, 2.0)) * 0.3 + vn(vec3(p * 13.0, 5.0)) * 0.15; }
      /** broken slabs: distance to the nearest crack, and each slab's own tone */
      vec2 slabs(vec2 p) {
        vec2 i = floor(p); vec2 f = fract(p);
        float d1 = 9.0, d2 = 9.0, id = 0.0;
        for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
          vec2 o = vec2(float(x), float(y));
          vec2 c = o + vec2(h13(vec3(i + o, 1.0)), h13(vec3(i + o, 2.0))) * 0.8 + 0.1 - f;
          float d = dot(c, c);
          if (d < d1) { d2 = d1; d1 = d; id = h13(vec3(i + o, 4.0)); } else if (d < d2) d2 = d;
        }
        return vec2(sqrt(d2) - sqrt(d1), id);
      }
      void main() {
        vec3 P = vW;
        float e = 0.04;
        // (the slabs' outlines wander: rock breaks, it is not laid)
        vec2 warp = vec2(vn(vec3(P.xz * 0.8, 21.0)), vn(vec3(P.xz * 0.8, 23.0))) - 0.5;
        vec2 sl = slabs(P.xz * vec2(0.9, 0.7) + warp * 0.9);
        float crack = (1.0 - smoothstep(0.01, 0.06, sl.x)) * smoothstep(0.25, 0.6, vn(vec3(P.xz * 0.5, 27.0)));
        float h = bump(P.xz) - crack * 0.25 + (sl.y - 0.5) * 0.08;
        float hx = bump(P.xz + vec2(e, 0.0)) - (1.0 - smoothstep(0.01, 0.06, slabs((P.xz + vec2(e, 0.0)) * vec2(0.9, 0.7) + warp * 0.9).x)) * 0.25;
        float hz = bump(P.xz + vec2(0.0, e)) - (1.0 - smoothstep(0.01, 0.06, slabs((P.xz + vec2(0.0, e)) * vec2(0.9, 0.7) + warp * 0.9).x)) * 0.25;
        vec3 N = normalize(vec3((h - hx) * 0.9, e, (h - hz) * 0.9));
        vec3 V = normalize(cameraPosition - P);
        vec3 L = normalize(uGlow - P);
        // the wet comes and goes: pools in some stretches, stone only damp in others; always in the cracks
        float pools = smoothstep(0.42, 0.62, fbm(vec3(P.xz * 0.22, 7.0)));
        float wet = max(smoothstep(0.37 + 0.12 * pools, 0.26 + 0.1 * pools, h), crack * 0.3);
        vec3 Nw = normalize(mix(N, vec3(0.0, 1.0, 0.0), wet * 0.85));
        // the light mirrored in the wet: only where the reflection finds it, a long streak down the path
        vec3 R = reflect(-V, Nw);
        float rl = max(dot(R, L), 0.0);
        float spec = pow(rl, mix(40.0, 160.0, wet)) * mix(0.08, 4.0, wet);
        // sparkles: grains of wet stone each catching the light at their own angle
        vec2 cell = floor(P.xz * 24.0);
        float hs = h13(vec3(cell, 3.0));
        vec3 Ns = normalize(vec3(h13(vec3(cell, 7.0)) - 0.5, 1.6, h13(vec3(cell, 9.0)) - 0.5));
        float tw = 0.5 + 0.5 * sin(uTime * 5.0 + hs * 60.0);
        vec2 fc = fract(P.xz * 24.0) - 0.5 - (vec2(h13(vec3(cell, 11.0)), h13(vec3(cell, 13.0))) - 0.5) * 0.5;
        float dot_ = 1.0 - smoothstep(0.05, 0.16, length(fc));
        float spark = step(0.965, hs) * dot_ * pow(max(dot(reflect(-V, Ns), L), 0.0), 18.0) * tw * 9.0;
        float distG = length(uGlow - P);
        float fall = 1.0 / (1.0 + distG * distG * 0.004);
        // her shadow: the light is low behind her, so it runs all the way back to the child
        vec2 G = uGlow.xz, M = uMa.xz;
        vec2 d = M - G; float lmg = max(length(d), 0.5); d /= lmg;
        vec2 rel = P.xz - M;
        float s = dot(rel, d);
        float lat = abs(rel.x * d.y - rel.y * d.x);
        float w = 0.2 * (lmg + max(s, 0.0)) / lmg;
        float sh = smoothstep(-0.15, 0.1, s) * (1.0 - smoothstep(w * 0.55, w, lat)) * (1.0 - smoothstep(16.0, 40.0, s));
        float lightK = (1.0 - 0.92 * sh) * uGlowK;
        // stone of many greys, a little brown and green; darker where wet
        float tone = fbm(vec3(P.xz * 0.35, 3.0));
        vec3 base = mix(vec3(0.011, 0.012, 0.012), vec3(0.03, 0.028, 0.024), tone) * (0.55 + 0.9 * sl.y);
        base = mix(base, vec3(0.012, 0.02, 0.016), smoothstep(0.55, 0.75, fbm(vec3(P.xz * 0.6, 11.0))) * 0.7);
        base *= (1.0 - 0.55 * wet) * (1.0 - 0.6 * crack) * (0.7 + 0.6 * h);
        vec3 c = base + vec3(0.2, 0.27, 0.29) * fall * max(dot(N, L), 0.0) * 0.12 * lightK;
        c += vec3(0.8, 0.93, 1.0) * (spec * 1.3 + spark) * (0.35 + 0.65 * fall) * lightK;
        // the pools mirror the tunnel: the misty air, and the light where it lines up (more at a glance)
        float fres = 0.02 + 0.98 * pow(1.0 - max(dot(Nw, V), 0.0), 5.0);
        vec3 gdir = normalize(uGlow - P);
        vec3 env = FOGC * 2.5 + GLOWC * uGlowK * (pow(max(dot(R, gdir), 0.0), 4.0) * 0.5 + 0.04);
        c += env * fres * wet * 0.7 * (1.0 - 0.7 * sh);
        // (the shadow takes the bright air over it too: a dark road back to the child)
        gl_FragColor = vec4(air(c, P) * (1.0 - 0.6 * sh * uGlowK), 1.0);
      }`,
  }),
);
floor.frustumCulled = false;
scene.add(floor);

/* ── rocks and boulders along the path: wet, lumpy, the light catching their tops ── */
const rockGeo = (() => {
  const g = new THREE.IcosahedronGeometry(1, 3);
  const p = g.getAttribute('position');
  const v = new THREE.Vector3();
  const n3 = (x: number, y: number, z: number) => Math.sin(x * 3.1 + y * 1.7) * Math.sin(y * 2.3 - z * 2.9) * Math.sin(z * 1.9 + x * 2.6);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const k = 1 + 0.22 * n3(v.x, v.y, v.z) + 0.09 * n3(v.x * 3, v.y * 3, v.z * 3) + 0.04 * n3(v.x * 7, v.y * 7, v.z * 7);
    // flatter underneath, as stones lie
    v.multiplyScalar(k);
    if (v.y < 0) v.y *= 0.45;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
})();
// (the stone's own grain and pits in its relief; wet in patches, which shine, and dry in others)
const rockMat = misty(
  new THREE.MeshStandardMaterial({ color: '#1a1f22', roughness: 0.32, metalness: 0.05 }),
  (sh) => {
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        {
          vec3 q = vMistW * 7.0;
          float e = 0.06;
          float b0 = mn(q) * 0.6 + mn(q * 3.1) * 0.4;
          vec3 gw = vec3(mn(q + vec3(e, 0, 0)) * 0.6 + mn((q + vec3(e, 0, 0)) * 3.1) * 0.4 - b0,
                         mn(q + vec3(0, e, 0)) * 0.6 + mn((q + vec3(0, e, 0)) * 3.1) * 0.4 - b0,
                         mn(q + vec3(0, 0, e)) * 0.6 + mn((q + vec3(0, 0, e)) * 3.1) * 0.4 - b0) / e;
          normal = normalize(normal - (viewMatrix * vec4(gw, 0.0)).xyz * 0.035);
        }`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\nfloat wetR = smoothstep(0.4, 0.65, mn(vMistW * 1.8));\nroughnessFactor = mix(0.62, 0.16, wetR);\ndiffuseColor.rgb *= mix(1.25, 0.7, wetR) * (0.8 + 0.4 * mn(vMistW * 11.0));',
      );
  },
  'misty-rock',
);
const ROCKS = 170;
const ROCK_STEP = 0.55;
const rocks = new THREE.InstancedMesh(rockGeo, rockMat, ROCKS);
rocks.frustumCulled = false;
scene.add(rocks);
const ground = (z: number, lat: number) =>
  -0.35 * smooth(ramp(Math.abs(lat), 2.6, 4.5)) + Math.sin(z * 0.9 + lat * 1.3) * Math.sin(z * 0.37 - lat * 2.1) * (0.02 + 0.07 * smooth(ramp(Math.abs(lat), 1.2, 3)));
/** the rock for slot i: deterministic, so it is the same rock whenever the child comes back */
function rockAt(i: number) {
  const r = (k: number) => {
    const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
    return x - Math.floor(x);
  };
  const kind = r(1);
  const side = r(2) < 0.5 ? -1 : 1;
  let lat: number, size: number;
  if (kind < 0.22) (lat = side * (2.9 + r(3) * 0.9), (size = 0.45 + r(4) * 0.65));
  else if (kind < 0.55) (lat = side * (2.1 + r(3) * 0.9), (size = 0.16 + r(4) * 0.28));
  else (lat = side * (0.7 + r(3) * 1.8), (size = 0.04 + r(4) * 0.09));
  const z = i * ROCK_STEP + r(5) * ROCK_STEP;
  return { x: cx(z) + lat, z, lat, size, sx: 0.8 + r(6) * 0.6, sy: 0.6 + r(7) * 0.5, sz: 0.8 + r(8) * 0.6, rot: r(9) * 6.28, tilt: (r(10) - 0.5) * 0.5 };
}
let rockBase = -1;
const rockM = new THREE.Matrix4();
const rockQ = new THREE.Quaternion();
const rockE = new THREE.Euler();
function placeRocks(z: number) {
  const base = Math.floor((z - 14) / ROCK_STEP);
  if (base === rockBase) return;
  rockBase = base;
  for (let k = 0; k < ROCKS; k++) {
    const R = rockAt(base + k);
    rockQ.setFromEuler(rockE.set(R.tilt, R.rot, R.tilt * 0.6));
    rockM.compose(new THREE.Vector3(R.x, ground(R.z, R.lat) - R.size * R.sy * 0.42 - 0.06, R.z), rockQ, new THREE.Vector3(R.size * R.sx, R.size * R.sy, R.size * R.sz));
    rocks.setMatrixAt(k, rockM);
  }
  rocks.instanceMatrix.needsUpdate = true;
}
/** the child is stopped by the bigger stones */
function pushOutOfRocks() {
  const base = Math.floor((pl.z - 3) / ROCK_STEP);
  for (let i = base; i < base + 12; i++) {
    const R = rockAt(i);
    if (R.size < 0.15) continue;
    const rad = R.size * Math.max(R.sx, R.sz) * 0.85 + 0.15;
    const dx = pl.x - R.x;
    const dz = pl.z - R.z;
    const d = Math.hypot(dx, dz);
    if (d < rad && d > 1e-4) (pl.x = R.x + (dx / d) * rad, (pl.z = R.z + (dz / d) * rad));
  }
}

/* ── the light at the end, beyond her: drawn behind her (she stands in front of it) ── */
function radial(stops: [number, string][]) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const x = c.getContext('2d')!;
  const g = x.createRadialGradient(128, 128, 0, 128, 128, 128);
  for (const [k, col] of stops) g.addColorStop(k, col);
  x.fillStyle = g;
  x.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const glowTex = radial([[0, 'rgba(255,255,255,1)'], [0.2, 'rgba(255,255,255,0.75)'], [0.5, 'rgba(255,255,255,0.18)'], [1, 'rgba(255,255,255,0)']]);
const glowBig = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: new THREE.Color(0.34, 0.42, 0.46), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
const glowCore = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: new THREE.Color(1.1, 1.22, 1.26), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
glowBig.scale.setScalar(9);
glowCore.scale.setScalar(2.2);
scene.add(glowBig, glowCore);

/* ── dust in the air, all round the child, catching the light ── */
const dust = (() => {
  const n = 1400;
  const pos = new Float32Array(n * 3);
  for (let i = 0; i < n * 3; i++) pos[i] = Math.random();
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const m = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { ...U, uDpr: { value: 1 } },
    vertexShader: /* glsl */ `
      uniform float uTime, uDpr;
      uniform vec3 uGlow;
      varying float vA;
      void main() {
        // a box 8 × 4 × 24 m round the child: every speck wraps round it, drifting
        vec3 box = vec3(8.0, 4.0, 24.0);
        vec3 p = position * box + vec3(sin(uTime * 0.3 + position.y * 20.0) * 0.3, uTime * 0.05, -uTime * 0.25);
        vec3 c = cameraPosition - vec3(box.x * 0.5, 1.5, 4.0);
        p = c + mod(p - c, box);
        vec4 mv = viewMatrix * vec4(p, 1.0);
        vec3 v = normalize(p - cameraPosition);
        float toward = max(dot(v, normalize(uGlow - cameraPosition)), 0.0);
        vA = (0.15 + 0.85 * pow(toward, 6.0)) * smoothstep(0.3, 1.2, -mv.z) * (0.4 + 0.6 * fract(position.x * 91.7));
        gl_PointSize = uDpr * (1.5 + 3.0 * fract(position.z * 57.3)) * 3.0 / -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      varying float vA;
      void main() {
        float r = length(gl_PointCoord - 0.5);
        float a = (1.0 - smoothstep(0.1, 0.5, r)) * vA;
        gl_FragColor = vec4(vec3(0.75, 0.88, 0.95) * a, a);
      }`,
  });
  const p = new THREE.Points(g, m);
  p.frustumCulled = false;
  return p;
})();
scene.add(dust);

/* ── light for the people: the light behind her; a little round the child's hands ── */
scene.add(new THREE.HemisphereLight('#3f5a60', '#070a0b', 0.5));
const backLight = new THREE.PointLight('#d6eef6', 65, 0, 2);
scene.add(backLight);
// (short reach: they light the child's hands and nothing else) a soft key from above her left shoulder,
// and the cold light of the tunnel round the edges of her fingers
const handKey = new THREE.PointLight('#f2dccb', 0.9, 1.3, 1.5);
const handRim = new THREE.PointLight('#bfe4ee', 1.8, 0.95, 1.2);
scene.add(handKey, handRim);

/* ── the people ── */
function dress(kind: Kind, model: THREE.Object3D, scale: number) {
  model.scale.setScalar(scale);
  const body = new THREE.Group();
  body.add(model);
  scene.add(body);
  const rig = new Rig(model, body);
  rig.face = faceRig(rig);
  return { kind, body, rig, hands: new Hands(rig) };
}
type Person = ReturnType<typeof dress>;
let ma: Person | null = null;
let kid: Person | null = null;
const hidden: THREE.Bone[] = [];
const MA_SCALE = 0.99;
const KID_SCALE = 0.97;
/** where the child's eyes are in her body (camera goes there) */
const eye = new THREE.Vector3(0, 1.08, 0.08);
const loaded = Promise.all([loadPerson('ma'), loadPerson('child')]).then(([m, c]) => {
  ma = dress('ma', m, MA_SCALE);
  kid = dress('child', cloneSkinned(c), KID_SCALE);
  const eL = kid.rig.restAt('LeftEye');
  const eR = kid.rig.restAt('RightEye');
  eye.copy(eL.add(eR).multiplyScalar(0.5 * KID_SCALE)).add(new THREE.Vector3(0, 0, 0.04));
  // first person: nothing of her own head (it is where the lens is)
  hidden.push(kid.rig.bone('Head'));
  kid.body.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const mat = m.material as THREE.MeshPhysicalMaterial;
    if (/Hair|Brows|Lashes|Eyes|Ribbons/.test(mat.name)) m.visible = false;
    else if (/Skin/.test(mat.name)) m.material = handSkin(mat);
    else m.material = misty(mat.clone());
  });
  ma.body.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) m.material = misty((m.material as THREE.Material).clone(), dissolve, 'misty-ma');
  });
  legs.ankle = ma.rig.restAt('LeftFoot').y * MA_SCALE;
});

/** eaten away in drifting patches, the torn edges lit; what is left of the cloth and hair pulled out into the air */
function dissolve(sh: THREE.WebGLProgramParametersWithUniforms) {
  sh.uniforms.uGone = U.uGone;
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>\nuniform float uGone;\nuniform float uMistT;')
    .replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      if (uGone > 0.0) {
        float w = sin(position.y * 9.0 + uMistT * 3.0) * sin(position.x * 13.0 - uMistT * 2.0 + position.z * 7.0);
        transformed += (normal * (0.05 + 0.1 * w) + vec3(0.05 * w, 0.12, 0.0)) * uGone * uGone;
      }`,
    );
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uGone;').replace(
    'gl_FragColor.rgb = air(gl_FragColor.rgb, vMistW);',
    `gl_FragColor.rgb = air(gl_FragColor.rgb, vMistW);
    if (uGone > 0.001) {
      vec3 q = vMistW * vec3(5.0, 3.2, 5.0) + vec3(0.0, -uMistT * 0.9, uMistT * 0.3);
      float n = mn(q) * 0.6 + mn(q * 3.3) * 0.28 + mn(q * 9.0) * 0.12;
      float cut = mix(0.08, 0.95, uGone);
      if (n < cut) discard;
      gl_FragColor.rgb += vec3(0.3, 0.42, 0.48) * (1.0 - smoothstep(0.0, 0.13, n - cut)) * smoothstep(0.0, 0.2, uGone);
    }`,
  );
}

/* ── the smoke she turns into: it billows off her, runs down the tunnel, and is her again ── */
const smoke = (() => {
  const n = 300;
  const seeds = new Float32Array(n * 4);
  const body = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 4; k++) seeds[i * 4 + k] = Math.random();
    // where on her it starts: a figure's outline (the head, the shoulders, the saree's fall)
    const y = Math.random() * 1.58;
    const w = y > 1.36 ? 0.1 : y > 1.1 ? 0.2 : 0.17 + 0.1 * (1 - y / 1.1);
    const a = Math.random() * 6.283;
    const r = Math.sqrt(Math.random());
    body.set([Math.cos(a) * r * w, y, Math.sin(a) * r * w * 0.7], i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(body, 3));
  g.setAttribute('aS', new THREE.BufferAttribute(seeds, 4));
  const m = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uT: { value: -1 }, uH: { value: 720 }, uFrom: { value: new THREE.Vector3() }, uTo: { value: new THREE.Vector3() }, uTime: U.uTime },
    vertexShader: /* glsl */ `
      attribute vec4 aS;
      uniform float uT, uH, uTime;
      uniform vec3 uFrom, uTo;
      varying float vA, vS, vR;
      void main() {
        // off her from the outside in; then away down the dark in a stream, turning; then to her again
        float t0 = 0.12 + aS.x * 0.75;
        float out_ = clamp((uT - t0) / 1.1, 0.0, 1.0);
        float go = smoothstep(0.0, 1.0, clamp((uT - 0.75 - aS.y * 0.55) / 1.15, 0.0, 1.0));
        vec3 away = normalize(vec3(position.x * 4.0 + aS.z - 0.5, 0.35 + aS.w * 0.5, position.z * 2.0 - 0.3));
        vec3 p = mix(uFrom, uTo, go) + position;
        float loose = sin(3.1416 * go) + (1.0 - go) * out_;
        float th = go * 9.0 + aS.x * 6.283 + uTime * 0.6;
        p += away * loose * (0.35 + 0.5 * aS.w) + vec3(cos(th), sin(th) * 0.7, 0.0) * sin(3.1416 * go) * (0.35 + 0.7 * aS.z);
        vec4 mv = viewMatrix * vec4(p, 1.0);
        vA = smoothstep(t0, t0 + 0.3, uT) * (1.0 - smoothstep(0.86, 1.0, go)) * smoothstep(0.25, 1.1, -mv.z);
        vS = aS.w;
        vR = aS.x * 6.283 + uT * (aS.y - 0.5) * 1.5;
        gl_PointSize = uH * (0.24 + 0.5 * out_ * (0.5 + aS.z)) * (1.0 - 0.45 * go) / max(-mv.z, 0.35);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      varying float vA, vS, vR;
      uniform float uTime;
      ${NOISE}
      void main() {
        vec2 q = gl_PointCoord - 0.5;
        float r = length(q) * 2.0;
        q = mat2(cos(vR), -sin(vR), sin(vR), cos(vR)) * q;
        float n = vn(vec3(q * 5.0, vS * 40.0 + uTime * 0.25)) * 0.65 + vn(vec3(q * 11.0, vS * 90.0)) * 0.35;
        float a = smoothstep(1.0, 0.15, r + (n - 0.5) * 0.9) * vA * 0.2;
        if (a < 0.003) discard;
        gl_FragColor = vec4(mix(vec3(0.05, 0.075, 0.09), vec3(0.34, 0.45, 0.5), n * (0.35 + 0.65 * vS)), a);
      }`,
  });
  const p = new THREE.Points(g, m);
  p.frustumCulled = false;
  p.visible = false;
  scene.add(p);
  return { p, u: m.uniforms };
})();

/**
 * the child's skin, seen this close: her own skin (cast.ts/surface.ts: pores, sheen) on a copy, with what a
 * hand has: the colour never even (darker over the knuckles' creases, a flush, freckle-fine mottling), the
 * shine never even, and the fine relief a little deeper
 */
function handSkin(src: THREE.MeshPhysicalMaterial) {
  const m = src.clone();
  m.normalScale = new THREE.Vector2(0.16, 0.16);
  m.roughness = 0.56;
  m.sheen = 0.5;
  m.sheenColor = new THREE.Color('#c0624a');
  return misty(m, (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSkinP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSkinP = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSkinP;')
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        float sk1 = mn(vSkinP * 22.0), sk2 = mn(vSkinP * 95.0), sk3 = mn(vSkinP * 280.0);
        float mottle = sk1 * 0.45 + sk2 * 0.35 + sk3 * 0.2;
        diffuseColor.rgb *= mix(0.82, 1.1, mottle);
        // a flush in patches (fingertips, knuckles are where it gathers; the noise stands in)
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.12, 0.9, 0.86), smoothstep(0.5, 0.85, sk1) * 0.6);
        // fine creases: thin dark lines across the skin
        diffuseColor.rgb *= 1.0 - 0.14 * pow(1.0 - abs(sk2 * 2.0 - 1.0), 10.0);`,
      )
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor *= mix(0.78, 1.18, mn(vSkinP * 60.0));');
  });
}

/* ───────────────────────────── the film ───────────────────────────── */

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.3, 0.7, 0.95);
composer.addPass(bloom);
const film = new ShaderPass({
  uniforms: {
    tDiffuse: { value: null },
    uC: { value: new THREE.Vector2(0.5, 0.5) },
    uFacing: { value: 1 },
    uTime: { value: 0 },
    uFlow: { value: 0 },
    uAspect: { value: 16 / 9 },
    uWhite: { value: 0 },
    uFade: { value: 1 },
    uSeed: { value: 0 },
    uTend: { value: 1 },
    uBlur: { value: 0 },
    uBlurV: { value: new THREE.Vector2() },
    uShock: { value: 0 },
  },
  vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uC;
    uniform float uFacing, uTime, uFlow, uAspect, uWhite, uFade, uSeed, uTend, uBlur, uShock;
    uniform vec2 uBlurV;
    varying vec2 vUv;
    ${NOISE}
    float lum(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
    void main() {
      // motion blur: out from where she runs to, and across with the lens's turn; the child's own hands
      // (warm, in front of everything, moving with her) stay sharp
      // the push: a ring of bent air going out from her
      vec2 sd = (vUv - uC) * vec2(uAspect, 1.0);
      float sr = length(sd);
      float ring = uShock > 0.0 ? exp(-pow((sr - uShock * 1.5) / 0.13, 2.0)) * (1.0 - uShock) : 0.0;
      vec2 sv = vUv - sd / max(sr, 1e-3) / vec2(uAspect, 1.0) * ring * 0.09;
      vec3 c0 = texture2D(tDiffuse, sv).rgb;
      float keep = smoothstep(0.012, 0.05, c0.r - c0.b);
      vec2 mb = ((vUv - uC) * uBlur + uBlurV) * (1.0 - keep);
      vec3 col = vec3(0.0);
      for (int i = 0; i < 9; i++) col += texture2D(tDiffuse, sv - mb * (float(i) / 8.0 - 0.5)).rgb;
      col /= 9.0;
      // the lens: a faint colour fringe toward the corners
      vec2 ca = (vUv - 0.5) * dot(vUv - 0.5, vUv - 0.5) * 0.012;
      col.r = mix(col.r, texture2D(tDiffuse, sv + ca - mb * 0.2).r, 0.7);
      col.b = mix(col.b, texture2D(tDiffuse, sv - ca + mb * 0.2).b, 0.7);
      vec2 d = (vUv - uC) * vec2(uAspect, 1.0);
      float r = length(d);
      // shafts: the bright air pulled out from the light
      vec3 rays = vec3(0.0);
      for (int i = 1; i <= 10; i++) {
        vec2 s = mix(vUv, uC, float(i) / 10.0 * 0.55);
        vec3 c = texture2D(tDiffuse, s).rgb;
        rays += c * smoothstep(0.75, 2.0, lum(c));
      }
      col += rays / 10.0 * 0.5 * uFacing;
      // the tendrils: white wisps streaming out of the light past the child, faster as she runs
      float a = atan(d.y, d.x);
      float lr = log(r + 0.03);
      // a couple of dozen wisps, each wavering on its way out, smoke streaming along it as she runs
      float wisp = 0.0;
      for (int i = 0; i < 26; i++) {
        float fi = float(i);
        float h1 = fract(sin(fi * 12.9898) * 43758.545);
        float h2 = fract(sin(fi * 78.233) * 12345.678);
        float h3 = fract(sin(fi * 39.425) * 24634.634);
        float th = fi / 26.0 * 6.2832 + h1 * 0.6 + 0.08 * sin(uTime * 0.2 + fi);
        th += (0.2 + 0.3 * h2) * sin(lr * (1.4 + h3 * 1.8) + h1 * 6.28 - uFlow * 0.6 - uTime * 0.15);
        float da = abs(atan(sin(a - th), cos(a - th))) * r;
        float w = 0.002 + (0.004 + 0.012 * h2) * r;
        float seg = 0.5 + 0.5 * sin(lr * (3.0 + 3.0 * h3) - uFlow * (1.6 + h1) - uTime * 0.5 + h2 * 6.28);
        wisp += exp(-da * da / (w * w)) * seg * seg * (0.35 + 0.65 * h3);
      }
      // out of the light, thinning; fewer over the path at her feet
      wisp *= smoothstep(0.12, 0.5, r) * (1.0 - 0.75 * smoothstep(0.0, -0.3, vUv.y - uC.y) * (1.0 - smoothstep(0.2, 0.55, abs(d.x))));
      // (behind her and the child's hands: never over a dark silhouette)
      wisp *= smoothstep(0.035, 0.14, lum(col));
      col += vec3(0.62, 0.76, 0.8) * wisp * 0.32 * uFacing * uTend;
      col += vec3(0.5, 0.62, 0.68) * ring * 0.35;
      // the surge
      col = mix(col, vec3(1.7, 1.85, 1.9), clamp(uWhite * (1.35 - r * 0.55), 0.0, 1.0));
      // the film: grain in the mids, the lens falling off, black
      // the grade: the video's cold teal, deeper blacks
      col = pow(col * vec3(0.76, 0.93, 1.14), vec3(1.2));
      // (blue in the shadows, a cold white in the highlights)
      col += vec3(-0.004, 0.0, 0.01) * (1.0 - smoothstep(0.0, 0.2, lum(col)));
      float l = lum(col);
      float g = h13(vec3(floor(gl_FragCoord.xy), uSeed * 517.0)) + h13(vec3(floor(gl_FragCoord.xy) * 1.7, uSeed * 211.0)) - 1.0;
      col *= 1.0 + g * (0.04 + 0.06 * smoothstep(0.01, 0.25, l) * (1.0 - smoothstep(0.6, 1.4, l)));
      col *= 1.0 - 0.38 * smoothstep(0.45, 1.15, length((vUv - 0.5) * vec2(uAspect, 1.0)));
      gl_FragColor = vec4(col * (1.0 - uFade), 1.0);
    }`,
});
composer.addPass(film);
composer.addPass(new OutputPass());

function resize() {
  const w = innerWidth;
  const h = innerHeight;
  renderer.setSize(w, h, false);
  composer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  film.uniforms.uAspect.value = w / h;
  (dust.material as THREE.ShaderMaterial).uniforms.uDpr.value = renderer.getPixelRatio() * (h / 720);
}
addEventListener('resize', resize);
resize();

/* ───────────────────────────── input ───────────────────────────── */

const held = new Set<string>();
let reachAsked = false;
let lookT = -10;
const GAME_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'ShiftLeft', 'ShiftRight']);
addEventListener('keydown', (e) => {
  if (GAME_KEYS.has(e.code)) (held.add(e.code), e.preventDefault());
  if (e.code === 'KeyE') reachAsked = true;
});
addEventListener('keyup', (e) => held.delete(e.code));
addEventListener('blur', () => held.clear());
const locked = () => document.pointerLockElement === canvas;
canvas.addEventListener('pointerdown', (e) => {
  if (st.phase !== 'play') return;
  if (e.button === 2 || locked()) reachAsked = true;
  else canvas.requestPointerLock?.()?.catch?.(() => {});
});
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('pointermove', (e) => {
  // locked: the mouse looks; unlocked: dragging looks
  if (st.phase !== 'play' || !(locked() || e.buttons & 1)) return;
  look.dx += e.movementX * 0.0024;
  look.dy += e.movementY * 0.002;
  lookT = now();
});
const key = (...c: string[]) => c.some((k) => held.has(k));
/** mouse movement waiting to be turned into looking (spread over a few frames) */
const look = { dx: 0, dy: 0 };
// phones: a thumbstick to run, the right thumb to look, REACH (and the prompt itself) to reach for her
touchpad({
  stick: 'walk',
  buttons: [{ label: 'REACH', code: 'KeyE', big: true }],
  look: (dx, dy) => ((look.dx += dx * 0.0048), (look.dy += dy * 0.004), (lookT = now())),
  help: 'LEFT THUMB — RUN, STEP ASIDE · RIGHT THUMB — LOOK<br />WHEN SHE IS CLOSE, TAP REACH',
  text: { hint: 'LEFT THUMB — RUN · RIGHT THUMB — LOOK', reach: 'TAP — REACH FOR HER' },
  taps: ['reach'],
  active: () => st.phase === 'play',
});

/* ───────────────────────────── subtitles, whispers ───────────────────────────── */

type Sub = { who: string; said?: string; en: string };
let subUntil = 0;
function say(s: Sub, secs: number) {
  subs.innerHTML = '';
  const add = (cls: string, text: string) => {
    const d = document.createElement('div');
    d.className = cls;
    d.textContent = text;
    subs.appendChild(d);
  };
  add('who', s.who);
  if (s.said) add('said', s.said);
  add('en', s.en);
  subs.classList.add('on');
  subUntil = performance.now() + secs * 1000;
}

const whispers: (AudioBuffer | null)[] = [];
async function loadWhispers() {
  const ctx = audio.ctx;
  if (!ctx) return;
  for (const i of [1, 2, 3]) {
    const b = await fetch(`${MEDIA}whisper${i}.wav`).then((r) => r.arrayBuffer()).catch(() => null);
    whispers[i] = b ? await ctx.decodeAudioData(b).catch(() => null) : null;
  }
}
function whisper(i: number, gain: number) {
  const ctx = audio.ctx;
  const b = whispers[i];
  if (!ctx || !b) return;
  const s = ctx.createBufferSource();
  s.buffer = b;
  const g = ctx.createGain();
  g.gain.value = gain;
  s.connect(g).connect(audio.buses.dialogue);
  s.start();
}

/* ───────────────────────────── the chase ───────────────────────────── */

type Phase = 'title' | 'play' | 'surge' | 'cut' | 'black' | 'wake' | 'end';
const st = {
  phase: 'title' as Phase,
  start: 0,
  slips: 0,
  slipAt: -1,
  slipFrom: 0,
  slipTo: 0,
  slipEnd: 0,
  kind: 'fall' as Slip,
  slipPl: 0,
  slipLat: 0,
  ghostT: 0,
  surgeAt: 0,
  white: 0,
  fov: 0,
  reach: 0,
  finalLine: false,
  nextPant: 0,
  stepAt: 0,
  stepSide: 1,
  flow: 0,
  frameT: 0,
  cues: new Set<string>(),
};
/** the child: where she stands, which way she looks, how fast she goes, her stride */
const pl = { x: cx(0), z: 0, yaw: 0, pitch: -0.03, vx: 0, vz: 0, speed: 0, phase: 0, moved: 0, turnV: 0, bobK: 0 };
/** her mother: how far down the path, how fast, her stride */
const mo = { z: D0, speed: MA_WALK[0], phase: 0 };

const dist = () => Math.hypot(cx(mo.z) - pl.x, mo.z - pl.z);

/** almost at her: she falls, or her mother is smoke, or she is thrown back (or, the last time, the light takes everything) */
function slip() {
  if (st.slipAt >= 0 || st.phase !== 'play') return;
  const t = now();
  if (st.slips >= SLIPS) return surge();
  st.slipAt = t;
  st.kind = SLIP[st.slips];
  st.slips++;
  st.slipFrom = mo.z;
  st.slipPl = pl.z;
  st.slipLat = pl.x - cx(pl.z);
  const n = st.slips;
  /** at u seconds in, if the chase is still on */
  const at = (u: number, run: () => void) => setTimeout(() => st.phase === 'play' && st.slips === n && run(), u * 1000);
  const child = (id: string, said: string, en: string, secs = 2.6) => (sound.voice(id), say({ who: 'CHILD', said, en }, secs));
  const calls = (i: number, gain: number) => (whisper(i, gain), say({ who: 'MA · A WHISPER', en: 'Aditi...' }, 1.6));
  if (st.kind === 'fall') {
    st.slipTo = pl.z + D0 + 4 + Math.random() * 2;
    pl.vx *= 0.3;
    pl.vz *= 0.3;
    sound.low(1.6, 0.45);
    // the knees, the hands on the rock, the breath knocked out of her
    at(0.34, () => (sfx.foot(1, -0.2), sfx.gasp()));
    at(0.43, () => sfx.foot(1, 0.2));
    at(0.7, () => calls(1, 0.42));
    at(1.75, () => child('d_c_darao', 'Maa... darao!', 'Ma... wait!'));
  } else if (st.kind === 'smoke') {
    // (the hands close on nothing: she keeps going, through her)
    st.slipTo = pl.z + D0 + 7;
    pl.vx *= 0.5;
    pl.vz *= 0.7;
    sfx.vanish();
    at(1.05, () => child('d_c_kothay', 'Maa? Kothay gele?', 'Ma? Where did you go?'));
    at(BACK_AT + 0.35, () => calls(2, 0.55));
    at(SLIP_DUR.smoke + 0.4, () => child('d_c_maamaa', 'Maa! Maa!', 'Ma! Ma!', 2));
  } else {
    st.slipTo = mo.z;
    sfx.gather(HIT_AT);
    sound.voice('d_m_kachhe', { gain: 1.05 });
    say({ who: 'MA', said: 'Amar kachhe aashis na, Aditi.', en: 'Don’t come near me, Aditi.' }, 2.4);
    at(HIT_AT, () => sfx.blast());
    at(HIT_AT + FLY, () => (sfx.land(), sfx.gasp()));
    at(HIT_AT + FLY + 1.1, () => child('d_c_dure', 'Maa... amake dure shoriye dio na!', 'Ma... don’t push me away!', 3));
  }
}

const STILL = { down: 0, drop: 0, lift: 0, pitch: 0, roll: 0, lunge: 0, lock: false, shake: 0, dim: 0, hands: 0, blur: 0, shock: 0, rising: false };
/** what the dream is doing to the child now: how far down she is, where her eyes go, whether she can move */
function fallNow(t: number): typeof STILL {
  const u = t - st.slipAt;
  const D = SLIP_DUR[st.kind];
  if (st.slipAt < 0 || u > D) return STILL;
  const back = (from: number, to: number) => 1 - smooth(ramp(u, D - from, D - to));
  if (st.kind === 'fall') {
    const down = smooth(ramp(u, 0.06, 0.38)) * back(0.95, 0.1);
    return {
      ...STILL,
      down,
      drop: 0.7 * down,
      lunge: 0.14 * down,
      lock: u < D - 0.5,
      // (on the ground, her eyes come up to her mother walking away)
      pitch: -0.95 * down + 0.62 * smooth(ramp(u, 0.75, 1.4)) * down,
      roll: 0.09 * down,
      shake: u > 0.34 ? Math.exp(-(u - 0.34) * 7) : 0,
      dim: 0.3 * smooth(ramp(u, 0.3, 1.0)) * back(1.3, 0),
      hands: smooth(ramp(u, 0.12, 0.36)) * back(1.05, 0.45),
      rising: u > D - 1.1,
    };
  }
  if (st.kind === 'smoke') {
    // off balance, through the place where she was; then looking for her
    const trip = smooth(ramp(u, 0.1, 0.5)) * (1 - smooth(ramp(u, 0.7, 1.5)));
    return { ...STILL, drop: 0.16 * trip, lunge: 0.1 * trip, pitch: -0.16 * trip, roll: 0.05 * trip, lock: u > 0.5 && u < BACK_AT, dim: 0.35 * smooth(ramp(u, 0.3, 1.1)) * (1 - smooth(ramp(u, BACK_AT, D))), rising: u > BACK_AT + 0.3 };
  }
  // the push: off her feet, on her back on the rock, and up again
  const land = HIT_AT + FLY;
  const fly = ramp(u, HIT_AT, land);
  const down = smooth(ramp(u, HIT_AT + 0.1, land)) * back(1.35, 0.15);
  return {
    ...STILL,
    down,
    drop: 0.76 * down,
    lift: 0.75 * Math.sin(Math.PI * fly) * (1 - 0.4 * fly),
    lunge: -0.12 * down,
    // (thrown, she sees the roof go over; on her back, her chin comes down to find her mother)
    pitch: 0.55 * smooth(ramp(u, HIT_AT, HIT_AT + 0.45)) * (1 - 0.8 * smooth(ramp(u, land + 0.3, land + 1.2))) * back(1.6, 0.4),
    roll: 0.2 * Math.sin(Math.PI * fly) - 0.13 * down,
    lock: u > 0.12 && u < D - 0.6,
    shake: (u > HIT_AT ? 1.1 * Math.exp(-(u - HIT_AT) * 5) : 0) + (u > land ? 1.5 * Math.exp(-(u - land) * 6) : 0),
    dim: 0.55 * smooth(ramp(u, land, land + 0.5)) * back(1.6, 0),
    blur: u > HIT_AT && u < land ? 1 - fly * 0.7 : 0,
    shock: ramp(u, HIT_AT - 0.05, HIT_AT + 0.6) % 1,
    rising: u > D - 1.4,
  };
}

/** the last time: the light takes everything, and the video goes on from its own surge */
/** the objective in the corner: what the child must do now */
let objNow = '';
function objective(t: number, d: number, f: ReturnType<typeof fallNow>) {
  const fin = st.slips >= SLIPS;
  const text =
    st.phase !== 'play' ? ''
    : st.slipAt >= 0 ? (
        st.kind === 'fall' ? (f.rising ? 'Get up — run after her' : 'You fell')
        : st.kind === 'smoke' ? (f.rising ? 'There — run after her' : 'Only smoke')
        : f.rising ? 'Get up — run to her again'
        : t - st.slipAt > HIT_AT ? 'She threw you back' : 'She has stopped'
      )
    : st.slipEnd > 0 && t - st.slipEnd < 3 ? (fin ? 'Run — this time, don’t let her go' : 'Run after her before the light takes her')
    : d > 20 ? 'She is getting away — run'
    : d <= D_REACH ? `Catch her — ${TOUCH ? 'tap' : 'press E'} to reach for her`
    : fin ? 'Catch her — don’t let her go'
    : st.slips === 0 ? 'Follow your mother into the light'
    : `Catch your mother (she has slipped away ${st.slips}×)`;
  if (text === objNow) return;
  objNow = text;
  objEl.classList.toggle('on', !!text);
  if (!text) return;
  objText.textContent = text;
  objEl.classList.remove('new');
  void objEl.offsetWidth;
  objEl.classList.add('new');
}

function surge() {
  st.phase = 'surge';
  st.surgeAt = now();
  reachEl.classList.remove('on');
  hint.classList.remove('on');
  objective(now(), 0, fallNow(now()));
  document.exitPointerLock?.();
  sound.low(2.2, 0.5);
}

function startCut() {
  st.phase = 'cut';
  canvas.style.visibility = 'hidden';
  plate.classList.add('on');
  bars.classList.add('on');
  plate.playbackRate = 1;
  // plate.mp4 is cut from the surge on: it plays from its start, no seek (an iPhone cannot be trusted to
  // seek a video it has not loaded, and it loads none before it plays)
  plate.currentTime = 0;
  st.frameT = 0;
  playVideo(plate);
}

/** the face, the scream, and on the frame her eyes open: a hard cut, no black between */
function smash() {
  st.phase = 'wake';
  wake.classList.add('on');
  playVideo(wake);
  plate.pause();
  plate.classList.remove('on');
  bars.classList.remove('on');
  sound.hush();
  sfx.hush();
  for (const b of ['void', 'ghost', 'score'] as const) sfx.bed(b, 0);
  sound.bed('drone', 0);
  subs.classList.remove('on');
  // the flat gets ready behind the waking video (once that is running)
  setTimeout(() => load('night-flat', () => (composer.dispose(), renderer.dispose(), renderer.forceContextLoss())), 900);
}
// the story goes on: the doorbell has rung, and the next scene is the flat
const toFlat = () => {
  if (st.phase === 'end') return;
  st.phase = 'end';
  go('night-flat');
};
wake.addEventListener('ended', toFlat);
wake.addEventListener('error', toFlat); // (a video that cannot load: straight on, never stuck)

function once(id: string, at: number, vt: number, run: () => void) {
  if (vt >= at && !st.cues.has(id)) {
    st.cues.add(id);
    run();
  }
}

/* ── her mother walking: each foot set down on the rock and left there until it lifts (leg IK), the
   pelvis turning with the legs and dropping over the swinging one, the body riding high over the
   stance leg, the arms swinging against the legs, the head held level; the saree going with her thighs ── */
const tv = new THREE.Vector3();
const tv2 = new THREE.Vector3();
/** one stride (two steps), metres; the part of it each foot is down */
const STRIDE = 1.2;
const STANCE = 0.6;
const legs = { phase: 0, ankle: 0.08 };
const tq = new THREE.Quaternion();
function poseMother(p: Person, t: number, moved: number) {
  const { body, rig, hands } = p;
  legs.phase = (legs.phase + moved / STRIDE) % 1;
  const z = mo.z;
  body.position.set(cx(z), 0, z);
  body.rotation.y = Math.atan2(cx(z + 0.5) - cx(z - 0.5), 1);
  rig.reset();
  const TAU = Math.PI * 2;
  const uL = legs.phase;
  const uR = (legs.phase + 0.5) % 1;
  /** where a foot is (body space z), how high it is off the rock, how its sole is pitched */
  const foot = (u: number) => {
    if (u < STANCE) {
      // down: going back under her as she goes on (still on the rock); the heel peels up at the end
      const heel = smooth(ramp(u, STANCE - 0.2, STANCE));
      return { z: STRIDE * (0.3 - u), lift: heel * 0.05, pitch: heel * 0.45, swing: 0 };
    }
    const s = (u - STANCE) / (1 - STANCE);
    const e = s - Math.sin(TAU * s) / TAU;
    return { z: STRIDE * (-0.3 + 0.6 * e), lift: Math.sin(Math.PI * s) * 0.07 + (1 - smooth(ramp(s, 0, 0.3))) * 0.05, pitch: 0.45 * (1 - smooth(ramp(s, 0, 0.4))) - 0.2 * smooth(ramp(s, 0.6, 1)), swing: Math.sin(Math.PI * s) };
  };
  const fL = foot(uL);
  const fR = foot(uR);
  // the body: highest over the stance leg at mid-step, lowest with both feet down; over the foot that bears her
  const ride = 0.5 + 0.5 * Math.cos(TAU * 2 * (uL - 0.3));
  rig.shift('Hips', tv.set(0.018 * Math.cos(TAU * (uL - 0.3)), -(0.05 - 0.028 * ride), 0).divideScalar(MA_SCALE));
  // the pelvis turns forward with the leg that goes forward, and drops over the one in the air
  const yaw = -0.075 * Math.cos(TAU * uL);
  rig.turn('Hips', AXIS.Y, yaw);
  rig.turn('Hips', AXIS.Z, -0.04 * fL.swing + 0.04 * fR.swing);
  rig.turn('Hips', AXIS.X, 0.03);
  // the chest turns back against it; the head stays on her way
  rig.turn('Spine1', AXIS.Y, -yaw * 0.7);
  rig.turn('Spine2', AXIS.Y, -yaw * 0.6);
  rig.turn('Spine1', AXIS.Z, (0.04 * fL.swing - 0.04 * fR.swing) * 0.6);
  const br = Math.sin(t * Math.PI * 2 * 0.2);
  rig.turn('Spine1', AXIS.X, 0.02 + br * 0.006);
  rig.turn('Neck', AXIS.Y, yaw * 0.2);
  for (const [n, f] of [['Neck', 0.4], ['Head', 0.6]] as const) rig.turn(n, AXIS.X, 0.1 * f);
  body.updateMatrixWorld(true);
  // the legs: each ankle where its foot is; the knee forward
  const fwd = tv2.set(0, 0, 1).applyQuaternion(body.quaternion).clone();
  for (const [side, f, x] of [['Left', fL, 0.095], ['Right', fR, -0.095]] as const) {
    const at = body.localToWorld(new THREE.Vector3(x, 0, f.z));
    at.y = ground(at.z, at.x - cx(at.z)) + legs.ankle + f.lift;
    rig.limb(`${side}UpLeg`, `${side}Leg`, `${side}Foot`, at, fwd.clone().addScaledVector(tv.set(x, 0, 0).applyQuaternion(body.quaternion), 2), new THREE.Vector3(0, 0, 1));
    // the sole flat on the rock, then peeling off at the heel; the toes up as the heel comes down
    const fb = rig.bone(`${side}Foot`);
    fb.parent!.updateMatrixWorld(true);
    rig.setWorldQ(fb, rig.restWorldQ(fb, tq));
    rig.turn(`${side}Foot`, AXIS.X, f.pitch);
    body.updateMatrixWorld(true);
  }
  followLegs(rig, 'Saree', -Math.atan2(fL.z, 0.8), -Math.atan2(fR.z, 0.8));
  body.updateMatrixWorld(true);
  // the arms: against the legs, a beat behind them, the elbow softer going forward
  for (const [side, s, u] of [['Left', 1, uL], ['Right', -1, uR]] as const) {
    const fz = -0.13 * Math.cos(TAU * (u - 0.06));
    rig.limb(`${side}Arm`, `${side}ForeArm`, `${side}Hand`, body.localToWorld(tv.set(s * 0.2, 0.83 + Math.max(0, fz) * 0.25, 0.02 + fz)), tv2.set(s * 0.3, 0, -1).applyQuaternion(body.quaternion), new THREE.Vector3(0, 0, -1));
    hands.pose(side, { grip: 'relax', to: 'fist', k: 0.15 });
  }
}

/* ── the child: running, her arms out after her mother, her own head not drawn ── */
const fwdOf = (x: number, y: number, z: number) => new THREE.Vector3(x, y, -z).applyQuaternion(camera.quaternion);
function poseChild(p: Person, t: number, run: number, ground_ = 0) {
  const { body, rig, hands } = p;
  const amp = run * 0.62;
  const sw = Math.sin(pl.phase);
  rig.reset();
  rig.turn('LeftUpLeg', AXIS.X, -sw * amp);
  rig.turn('RightUpLeg', AXIS.X, sw * amp);
  rig.turn('LeftLeg', AXIS.X, Math.max(0, -sw) * amp * 1.4 + 0.05);
  rig.turn('RightLeg', AXIS.X, Math.max(0, sw) * amp * 1.4 + 0.05);
  followLegs(rig, 'Kurti', -sw * amp, sw * amp);
  rig.turn('Spine', AXIS.X, 0.06 * run);
  // (her head is where the lens is)
  for (const b of hidden) b.scale.setScalar(0.001);
  body.updateMatrixWorld(true);
  // the hands: up and out after her, each going forward with the opposite foot; further when she reaches
  const R = st.reach;
  for (const [side, s] of [['Left', -1], ['Right', 1]] as const) {
    const ph = side === 'Left' ? sw : -sw;
    const k = run * ph;
    const wob = Math.sin(t * 1.3 + (s > 0 ? 0 : 2)) * 0.015;
    const target = camera.localToWorld(tv.set(s * (0.17 + 0.03 * R) + wob, -0.13 + 0.035 * k + 0.06 * R, -(0.3 + 0.07 * k + 0.12 * R)));
    let fingers = fwdOf(s * 0.18, 0.75 + 0.2 * R, 1);
    let palm = fwdOf(-s * 0.1, -1, 0.75 + 0.2 * R);
    // falling: the hands go out flat to the rock in front of her (the stumble: one hand, half way)
    const g = side === 'Left' ? ground_ : Math.min(1, ground_ * (ground_ < 0.6 ? 0.4 : 1));
    if (g > 0) {
      const on = body.localToWorld(tv2.set(-s * 0.19, 0, 0.36));
      on.y = ground(on.z, on.x - cx(on.z)) + 0.03;
      target.lerp(on, g);
      const ahead = tv2.set(-s * 0.25, 0, 1).applyQuaternion(body.quaternion);
      fingers = fingers.lerp(ahead, g).normalize();
      palm = palm.lerp(new THREE.Vector3(0, -1, 0), g).normalize();
    }
    rig.limb(`${side}Arm`, `${side}ForeArm`, `${side}Hand`, target, fwdOf(s * 0.7, -1, -0.2), new THREE.Vector3(0, 0, -1));
    hands.orient(side, fingers, palm);
    hands.pose(side, { grip: 'flat', to: 'relax', k: THREE.MathUtils.clamp((0.55 - 0.4 * R + 0.25 * Math.sin(t * 2.1 + s)) * (1 - g), 0, 1) });
  }
}

/* ───────────────────────────── the frame ───────────────────────────── */

/** last frame's lens turn, and its rate (for motion blur) */
const cam = { yaw: 0, pitch: 0, vy: 0, vp: 0 };
let last = now();
const gScreen = new THREE.Vector3();
function frame() {
  requestAnimationFrame(frame);
  const t = now();
  const dt = Math.min(0.05, t - last);
  last = t;
  U.uTime.value = t % 1000;
  film.uniforms.uTime.value = t % 1000;
  const playing = st.phase === 'play';
  const surging = st.phase === 'surge';

  if (st.phase === 'cut') return cutFrame();
  if (st.phase === 'black' || st.phase === 'wake' || st.phase === 'end') return;

  // ── the child moves ──
  let d = dist();
  const fall = fallNow(t);
  if (playing || surging) {
    const free = !surging && !fall.lock;
    const fwd = surging ? 0.5 : free ? (key('KeyW', 'ArrowUp') ? 1 : 0) - (key('KeyS', 'ArrowDown') ? 1 : 0) : 0;
    const side = free ? (key('KeyD') ? 1 : 0) - (key('KeyA') ? 1 : 0) : 0;
    const turn = free ? (key('ArrowLeft') ? 1 : 0) - (key('ArrowRight') ? 1 : 0) : 0;
    // the arrows ease in; the mouse's movement is spread over a few frames (no judder)
    pl.turnV += (turn * 1.9 - pl.turnV) * (1 - Math.exp(-dt * 10));
    if (Math.abs(pl.turnV) > 1e-3) (pl.yaw += pl.turnV * dt, (lookT = t));
    const take = 1 - Math.exp(-dt * 22);
    pl.yaw -= look.dx * take;
    pl.pitch = THREE.MathUtils.clamp(pl.pitch - look.dy * take, -0.55, 0.32);
    look.dx *= 1 - take;
    look.dy *= 1 - take;
    // the dream: the nearer she is, the heavier the child's legs
    const heavy = 0.6 + 0.4 * smooth(ramp(d, D_SLIP, 9));
    const along = fwd > 0 ? fwd * RUN * heavy : fwd * BACK;
    const fx = Math.sin(pl.yaw);
    const fz = Math.cos(pl.yaw);
    const wantX = fx * along - fz * side * SIDE;
    const wantZ = fz * along + fx * side * SIDE;
    const acc = 1 - Math.exp(-dt * (fall.lock ? 9 : fwd || side ? 4.5 : 6));
    pl.vx += (wantX - pl.vx) * acc;
    pl.vz += (wantZ - pl.vz) * acc;
    const ox = pl.x;
    const oz = pl.z;
    pl.z += pl.vz * dt;
    pl.x = THREE.MathUtils.clamp(pl.x + pl.vx * dt, cx(pl.z) - HALF_PATH, cx(pl.z) + HALF_PATH);
    pushOutOfRocks();
    const u = st.slipAt >= 0 ? t - st.slipAt : -1;
    // she is never passed: the child stops at her back (but goes through the smoke)
    if (!(u >= 0 && st.kind === 'smoke') && pl.z > mo.z - 0.7) pl.z = mo.z - 0.7;
    // thrown back down the tunnel
    if (u >= HIT_AT && st.kind === 'push' && u < HIT_AT + FLY + 0.25) {
      const k = Math.min(1, (u - HIT_AT) / FLY);
      pl.z = st.slipPl - THROW * (1 - (1 - k) ** 2.2);
      pl.x = cx(pl.z) + st.slipLat * (1 - k);
      pl.vx = pl.vz = 0;
    }
    const thrown = fall.blur > 0;
    const moved = thrown ? 0 : Math.hypot(pl.x - ox, pl.z - oz);
    pl.speed = moved / Math.max(dt, 1e-4);
    pl.phase += moved * ((Math.PI * 2) / 1.5);
    st.flow += moved * 0.12 + dt * 0.05;
    // with no one steering, the child's eyes go back to her mother (W alone follows her down the path)
    if ((t - lookT > 1.2 && fwd > 0 && !fall.down) || (st.slipAt >= 0 && st.kind !== 'fall')) {
      const want = Math.atan2(cx(mo.z) - pl.x, mo.z - pl.z);
      let dy = want - pl.yaw;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      pl.yaw += dy * (1 - Math.exp(-dt * 1.6));
      pl.pitch += (-0.03 - pl.pitch) * (1 - Math.exp(-dt * 1.2));
    }
    // her feet on the rock, her breath
    st.stepAt += moved;
    if (st.stepAt > (pl.speed > 2.4 ? 0.62 : 0.5) && pl.speed > 0.3) {
      st.stepAt = 0;
      st.stepSide = -st.stepSide;
      sfx.foot(Math.min(1, pl.speed / RUN) * 0.9 + 0.1, st.stepSide * 0.25);
    }
    if (t >= st.nextPant && pl.speed > 1.6) {
      sfx.pant(Math.min(1, pl.speed / RUN));
      st.nextPant = t + (0.65 + Math.random() * 0.15) * (RUN / Math.max(pl.speed, 1.8));
    }
  }

  // ── her mother walks on; slips away; waits for the child if she falls far behind ──
  const oz = mo.z;
  let gone = 0;
  let hover = 0;
  if (st.slipAt >= 0) {
    const u = t - st.slipAt;
    if (st.kind === 'fall') mo.z = st.slipFrom + (st.slipTo - st.slipFrom) * smooth(ramp(u, 0.1, 2.2));
    if (st.kind === 'smoke') {
      gone = u < GONE_AT ? smooth(ramp(u, 0.02, GONE_AT)) : 1 - smooth(ramp(u, BACK_AT, SLIP_DUR.smoke - 0.15));
      mo.z = u < GONE_AT ? st.slipFrom : st.slipTo;
      hover = u < GONE_AT ? 0 : 0.3 * (1 - smooth(ramp(u, BACK_AT, SLIP_DUR.smoke)));
    }
    if (u > SLIP_DUR[st.kind]) (st.slipAt = -1, (st.slipEnd = t), (st.ghostT = t + 1.6));
  } else if (playing || surging) {
    const base = MA_WALK[Math.min(st.slips, MA_WALK.length - 1)];
    mo.speed = d > 24 ? 0.5 : surging ? base * (1 - ramp(t, st.surgeAt, st.surgeAt + 0.8)) : base;
    mo.z += mo.speed * dt;
  }
  // after the smoke she goes as a ghost goes: no steps, and now and then she is gone and a little further on
  const ghostly = st.slips === 2 && st.kind === 'smoke' && playing;
  if (ghostly && st.slipAt < 0) {
    hover = 0.07 + 0.03 * Math.sin(t * 1.7);
    const u = t - st.ghostT;
    if (u > 0) {
      gone = 0.8 * Math.sin(Math.PI * Math.min(1, u / 0.5));
      if (u - dt <= 0.25 && u > 0.25 && d > 4.5) mo.z += 1.4;
      if (u > 0.5) st.ghostT = t + 1.4 + Math.random() * 1.8;
    }
  }
  U.uGone.value = gone;
  {
    const u = st.kind === 'smoke' && st.slipAt >= 0 ? t - st.slipAt : -1;
    smoke.p.visible = u >= 0;
    if (u >= 0) {
      smoke.u.uT.value = u;
      smoke.u.uH.value = renderer.domElement.height;
      smoke.u.uFrom.value.set(cx(st.slipFrom), 0, st.slipFrom);
      smoke.u.uTo.value.set(cx(st.slipTo), 0.15, st.slipTo);
    }
  }
  d = dist();
  const near = playing && st.slipAt < 0;
  if (near) {
    if (d <= D_SLIP) slip();
    else if (d <= D_REACH && reachAsked) slip();
    // the last run: the child begs her
    if (st.slips >= SLIPS && st.slipAt < 0 && d < 7 && !st.finalLine) {
      st.finalLine = true;
      sound.voice('d_c_chhere');
      say({ who: 'CHILD', said: 'Maa... amake chhere jeyo na!', en: 'Ma... don’t leave me!' }, 3.4);
    }
  }
  reachEl.classList.toggle('on', near && d <= D_REACH);
  objective(t, d, fall);
  st.reach += ((reachAsked ? 1.4 : 0) + (playing ? 1 - smooth(ramp(d, 2, 8)) : 0) * 0.7 - st.reach) * (1 - Math.exp(-dt * 4));
  reachAsked = false;
  if (st.phase === 'play' && t - st.start > 9) hint.classList.remove('on');

  // ── the light and the surge ──
  const slipK = st.slipAt >= 0 ? t - st.slipAt - (st.kind === 'push' ? HIT_AT - 0.1 : 0) : 99;
  // (a flare as she goes, short: the fall is what the child feels)
  const [flash, fade] = st.kind === 'push' ? [0.24, 0.3] : [0.5, 0.78];
  const slipWhite = st.kind !== 'smoke' && slipK > 0 && slipK < 0.12 + fade ? (slipK < 0.12 ? smooth(slipK / 0.12) : 1 - smooth((slipK - 0.12) / fade)) * flash : 0;
  const surgeWhite = surging ? smooth(ramp(t, st.surgeAt, st.surgeAt + 1.3)) : 0;
  st.white = Math.max(slipWhite, surgeWhite);
  st.fov = Math.max(slipWhite * 16, fall.blur * 22, surgeWhite * 18);
  if (surging && t > st.surgeAt + 1.35) startCut();

  // ── the beds: the dark, a drone that rises as she nears ──
  if (playing || surging) {
    const nearK = 1 - smooth(ramp(d, 2, D0));
    sfx.bed('void', 0.85);
    sound.bed('drone', 0.2 + 0.35 * nearK);
    sfx.bed('score', 0.05);
  }

  // ── place everything ──
  pl.bobK += (Math.min(1, pl.speed / RUN) - pl.bobK) * (1 - Math.exp(-dt * 5));
  const bob = Math.sin(pl.phase * 2) * 0.022 * pl.bobK;
  // the fall: the lens drops toward the rock and lurches forward, the impact shakes it, then she rises
  const shake = fall.shake * 0.035;
  const fx = (Math.sin(t * 43) + Math.sin(t * 71) * 0.5) * shake;
  const fy = (Math.sin(t * 37 + 1) + Math.sin(t * 89) * 0.5) * shake;
  if (kid) {
    kid.body.position.set(pl.x, Math.abs(bob) - fall.drop + fall.lift, pl.z);
    kid.body.rotation.y = pl.yaw;
    kid.body.updateMatrixWorld(true);
    camera.position.copy(kid.body.localToWorld(tv.copy(eye).add(tv2.set(fx, fy, fall.lunge))));
  } else camera.position.set(pl.x, 1.08 + bob - fall.drop + fall.lift, pl.z);
  camera.rotation.set(pl.pitch + bob * 0.25 + fall.pitch + fy * 0.6, pl.yaw + Math.PI, Math.sin(pl.phase) * 0.01 * pl.bobK + fall.roll + fx * 0.8);
  // motion blur: forward speed streaks out from where she runs to; the lens turning smears across
  const yawR = (pl.yaw - cam.yaw) / Math.max(dt, 1e-3);
  const pitchR = (camera.rotation.x - cam.pitch) / Math.max(dt, 1e-3);
  cam.yaw = pl.yaw;
  cam.pitch = camera.rotation.x;
  cam.vy += (yawR - cam.vy) * (1 - Math.exp(-dt * 12));
  cam.vp += (pitchR - cam.vp) * (1 - Math.exp(-dt * 12));
  film.uniforms.uBlur.value = 0.05 * pl.bobK + 0.04 * Math.min(1, fall.shake) + 0.2 * fall.blur;
  film.uniforms.uShock.value = fall.shock;
  // (a film shutter: 1/48 s of the turn, as a share of the frame)
  film.uniforms.uBlurV.value.set(THREE.MathUtils.clamp(cam.vy / 48 / 1.6, -0.05, 0.05), THREE.MathUtils.clamp(cam.vp / 48 / 1.08, -0.05, 0.05));
  // the light goes dim while she is down (the hard fall)
  U.uGlowK.value = 1 - fall.dim;
  glowBig.material.opacity = glowCore.material.opacity = 1 - fall.dim * 0.8;
  backLight.intensity = 65 * (1 - fall.dim * 0.7);
  camera.fov = 62 + st.fov;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
  // (in the light, when she slips away, she glides: her feet do not race)
  const stands = (st.slipAt >= 0 && st.kind !== 'fall') || ghostly;
  if (ma) {
    poseMother(ma, t, stands ? 0 : Math.min(Math.abs(mo.z - oz), 1.6 * dt));
    ma.body.position.y += hover;
    ma.body.visible = gone < 0.985;
  }
  if (kid) poseChild(kid, t, Math.min(1, pl.speed / RUN), fall.hands);
  handKey.position.copy(camera.localToWorld(tv.set(-0.3, 0.32, 0.05)));
  handRim.position.copy(camera.localToWorld(tv.set(0.05, 0.02, -0.85)));

  const gz = mo.z + 8;
  U.uGlow.value.set(cx(gz), 1.35, gz);
  U.uMa.value.set(cx(mo.z), 0, mo.z + (gone > 0.6 ? 60 : 0)); // (smoke throws no shadow)
  glowBig.position.copy(U.uGlow.value);
  glowCore.position.copy(U.uGlow.value).add(tv.set(0, 0, 0.5));
  backLight.position.copy(U.uGlow.value).add(tv.set(0, 0.6, -2));
  placeRocks(pl.z);
  U.uMistT.value = t % 1000;
  const zSnap = Math.round(pl.z / 2) * 2;
  walls.position.z = zSnap + 50;
  floor.position.z = zSnap + 60;

  // the light on screen, for the shafts and the tendrils
  gScreen.copy(U.uGlow.value).project(camera);
  const facing = camera.getWorldDirection(tv).dot(tv2.copy(U.uGlow.value).sub(camera.position).normalize());
  film.uniforms.uC.value.set(gScreen.x * 0.5 + 0.5, gScreen.y * 0.5 + 0.5);
  film.uniforms.uFacing.value = smooth(ramp(facing, 0.3, 0.85));
  film.uniforms.uFlow.value = st.flow;
  film.uniforms.uWhite.value = st.white;
  film.uniforms.uSeed.value = Math.random();
  film.uniforms.uFade.value = st.phase === 'title' ? 0.55 : 1 - smooth(ramp(t, st.start, st.start + 1.6));

  if (subUntil && performance.now() > subUntil) (subs.classList.remove('on'), (subUntil = 0));
  composer.render(dt);
}

/** the cutscene: the video from its own surge: she stops, her head comes round, the face */
function cutFrame() {
  const vt = (st.frameT || plate.currentTime) + SURGE; // (the film's own time: the cut starts at its surge)
  const t = now();
  if (vt < 11.2 && t >= st.nextPant) {
    sfx.foot(1 - ramp(vt, 9.6, 11.2), (st.stepSide = -st.stepSide) * 0.25);
    st.nextPant = t + 0.3;
  }
  once('low', 11.3, vt, () => sound.low(2.5, 0.5));
  once('call3', 13.0, vt, () => {
    whisper(3, 0.58);
    say({ who: 'MA · A WHISPER', en: 'Aditi...' }, 1.6);
  });
  once('face', FACE, vt, () => sfx.sting());
  once('burst', BURST, vt, () => sound.voice('d_g_burst', { gain: 1.1 }));
  once('scream', BURST + 0.17, vt, () => sound.voice('d_c_scream', { gain: 0.95 }));
  sfx.bed('void', 0.85 * (1 - 0.8 * ramp(vt, 10.2, 11.4)));
  sfx.bed('ghost', 0.9 * ramp(vt, TURN - 0.5, FACE) + 0.3 * ramp(vt, BURST, BURST + 0.3));
  sound.bed('drone', 0.4 + 0.35 * ramp(vt, 11.3, 14));
  sfx.bed('score', vt > FACE ? 0 : 0.05);
  if (subUntil && performance.now() > subUntil) (subs.classList.remove('on'), (subUntil = 0));
  if (vt >= END || plate.ended) smash();
}

// the frame on screen is what the cues must match: the video's own clock lags it
const rvfc = (plate as HTMLVideoElement & { requestVideoFrameCallback?: (cb: (n: number, m: { mediaTime: number }) => void) => number }).requestVideoFrameCallback?.bind(plate);
if (rvfc) {
  const onFrame = (_: number, m: { mediaTime: number }) => ((st.frameT = m.mediaTime), rvfc(onFrame));
  rvfc(onFrame);
}

async function begin() {
  sound.start();
  // a phone's small speaker loses the voices under the tunnel's beds: the beds down, the voices up there
  if (TOUCH) audio.setVolumes({ ambience: 0.5, effects: 0.5, dialogue: 1.4 }); // (from 0.8, 0.85, 0.9)
  void loadWhispers();
  await loaded;
  st.phase = 'play';
  st.start = now();
  st.nextPant = now() + 0.8;
  hint.classList.add('on');
  canvas.requestPointerLock?.()?.catch?.(() => {});
}

wake.muted = FORCE_MUTE;
plate.src = `${MEDIA}plate.mp4`;
// (cut from its surge, so the cut starts at its first frame)
// the whole cut in memory before the chase ends: an iPhone fetches nothing before a video plays, so at the
// cut it would start streaming it then (stalls, black frames)
void fetch(`${MEDIA}plate.mp4`)
  .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(`HTTP ${r.status}`))))
  .then((b) => {
    if (st.phase !== 'title' && st.phase !== 'play') return; // (too late: it streams)
    plate.src = URL.createObjectURL(b);
  })
  .catch(() => {});
wake.src = `${MEDIA}wake.mp4`;
// phones only play a video with sound when a tap starts it: the first tap unlocks both for later
primeVideos(plate, wake);
// an iPhone: the card waits for one tap, and the sound starts inside it (every touch in the chase is a drag,
// which an iPhone does not count: no sound, and the waking video refused). ?tapcard tries it elsewhere
const tapFirst = IOS || new URLSearchParams(location.search).has('tapcard');
chapterCard(loaded, () => void begin(), { canvas, tap: tapFirst ? () => sound.start() : undefined });
requestAnimationFrame(frame);

// ?diag: what the sound and the videos are doing, on the screen (for a phone with no console)
if (new URLSearchParams(location.search).has('diag')) {
  const d = document.createElement('pre');
  d.style.cssText = 'position:fixed;left:6px;top:6px;z-index:99;margin:0;font:10px/1.3 monospace;color:#9f9;background:rgba(0,0,0,.6);pointer-events:none';
  document.body.appendChild(d);
  const errs: string[] = [];
  addEventListener('error', (e) => errs.push(String(e.message)));
  addEventListener('unhandledrejection', (e) => errs.push(String(e.reason)));
  const vid = (v: HTMLVideoElement) => `rs${v.readyState} t${v.currentTime.toFixed(1)}${v.paused ? ' paused' : ''}${v.error ? ` ERR${v.error.code}` : ''} ${v.src.slice(0, 5)}`;
  setInterval(() => {
    d.textContent = `phase ${st.phase}  sound ${audio.ctx?.state ?? 'none'} ${audio.ctx?.sampleRate ?? ''}\nplate ${vid(plate)}\nwake ${vid(wake)}\n${errs.slice(-3).join('\n')}`;
  }, 400);
}

// for QA in the browser pane: the state, and keys that can be held without a keyboard
Object.assign(window, {
  __chase: { st, pl, mo, dist, slip, surge, frame, fallNow, hold: (code: string, on: boolean) => (on ? held.add(code) : held.delete(code)), reach: () => (reachAsked = true), camera, people: () => ({ ma, kid }),
    /** one stride of her walk stepped through by hand: where each foot is (world), to see they stay put */
    probeWalk: (n = 48) => {
      if (!ma) return null;
      const z0 = mo.z;
      const rows: number[][] = [];
      for (let i = 0; i < n; i++) {
        mo.z += STRIDE / n;
        poseMother(ma, 0, STRIDE / n);
        ma.body.updateMatrixWorld(true);
        const L = ma.rig.at('LeftFoot', new THREE.Vector3());
        const R = ma.rig.at('RightFoot', new THREE.Vector3());
        rows.push([legs.phase, L.z, L.y, R.z, R.y]);
      }
      mo.z = z0;
      return rows;
    }, glowBig, glowCore, bloom, film, renderer, backLight, U, walls, floor },
});
