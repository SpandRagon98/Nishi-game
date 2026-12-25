import * as THREE from 'three';
import { makeSink } from './sink';
import { governor } from '../govern';
import { DRACOLoader, DRACO_GLTF_CONFIG } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { audio, FORCE_MUTE } from '../../audio/engine';
import { storyQuality } from '../../state/settings';
import cassetteUrl from '../story/dream/assets/cassette.glb?url';
import maUrl from '../story/dream/assets/ma.glb?url';
import recorderUrl from '../story/dream/assets/recorder.glb?url';
import { sfx } from '../story/dream/sfx';
import { sound } from '../story/sound';
import { chapterCard } from '../titlecard';
import { go as goTo, leave, load, warmUp } from '../handoff';
import { primeVideos, playVideo } from '../playvid';
import { IOS, TOUCH, touchpad } from '../touchpad';
import { BORN, familyPhoto } from './family';
import mapUrl from './assets/ma_map.jpg?url';
import { briefcase, cable, microphone, mixer, reelDeck, researchWall, scope } from './maprops';

/**
 * THE DOORBELL, playable (preview/night-flat): the game's first gameplay after the dream. 3:14 in the
 * morning, Aditi's flat in Kolkata, first person. The doorbell rang as she woke: find out who.
 *
 * The flat: her bedroom, a long corridor with one bare bulb, the kitchen, the bathroom, her mother's
 * room (locked for twenty-seven years), the front room with her restoration desk, and outside the
 * front door the building's landing. Look at things (E): the inspect view turns them in the hand.
 * The door is locked and the keys are not on their hook; they are on her mother's prayer shelf, by a
 * lamp nobody lit. The bell rings again while she looks. Open the door: nobody, and a cassette on the
 * floor with her name on it in her mother's hand. She takes it to her deck and presses PLAY: the
 * scene ends on the tape's hiss.
 *
 * Furniture: the purchased soviet interior props pack, baked by scripts/night/pack_export.py into
 * media/ (git-ignored). The rooms are drawn here (world-space shaders); lit in real time (moonlight
 * through the grilles, the bulb, the shrine's red lamp, the landing's tube, her phone's torch); the
 * grade is the wake-up's cold blue. `?mute` keeps every sound silent.
 *
 * MA'S ROOM (preview/ma-room, the same flat: `MA`): after the tape. Her mother's key is taped to the back
 * of the photograph above her bed (turn it over); her room is windowless and dark, its tube light
 * struggles; in the corner cupboard, a briefcase with an eight-digit lock; in the small cupboard by her
 * almirah, a photograph with the date (family.ts); in the briefcase, the map to Nishipur Junction.
 */

/** relative, so it works from both pages this script runs (night-flat, ma-room) and under the hosted base */
const MEDIA = '../night-flat/media/';
const H = 3.1;
const EYE = 1.56;
const WALK = 1.35;
const HURRY = 2.4;
const RAD = 0.18; // (a slight woman, turning a shoulder: a 0.8 m doorway leaves her room to be off centre)
const MA = location.pathname.includes('/ma-room');
/** Ma's room's north wall: on her room's own page it stands a metre further out (more room to move in) */
const MA_N = MA ? -5.2 : -4.2;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>('view');
const subs = $('subs');
const hint = $('hint');
const actEl = $('act');
const objEl = $('objective');
const objText = $('objText');
const helpEl = $('inspectHelp');

const ramp = (t: number, a: number, b: number) => Math.min(1, Math.max(0, (t - a) / (b - a)));
const smooth = (k: number) => k * k * (3 - 2 * k);
const now = () => performance.now() / 1000;
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

/* ───────────────────────────── the renderer ───────────────────────────── */

const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
const quality = storyQuality();
renderer.setPixelRatio(quality.dpr);
renderer.toneMapping = THREE.AgXToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
scene.background = new THREE.Color('#020304');
const camera = new THREE.PerspectiveCamera(66, 16 / 9, 0.03, 60);
camera.rotation.order = 'YXZ';
scene.add(camera);

/** the noise's lattice worked out once: the card blends the eight corners itself (it was eight hashes, forty for an fbm, a pixel) */
const uLattice = (() => {
  const N = 64;
  const d = new Uint16Array(N ** 3);
  const fr = (v: number) => v - Math.floor(v);
  let k = 0;
  for (let z = 0; z < N; z++)
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const [a, b, c] = [x, y, z].map((v) => fr((v < N / 2 ? v : v - N) * 0.1031));
        const s = a * (c + 31.32) + b * (b + 31.32) + c * (a + 31.32);
        d[k++] = THREE.DataUtils.toHalfFloat(fr((a + s + b + s) * (c + s)));
      }
  const t = new THREE.Data3DTexture(d, N, N, N);
  Object.assign(t, { format: THREE.RedFormat, type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, wrapR: THREE.RepeatWrapping, needsUpdate: true });
  return { value: t };
})();
const NOISE = /* glsl */ `
uniform highp sampler3D uLattice;
float h13(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float vn(vec3 p) {
  vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return texture(uLattice, (i + f + 0.5) / 64.0).r;
}
float fbm(vec3 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * vn(p); p = p * 2.03 + 1.7; a *= 0.5; } return s; }
`;

/* ───────────────────────────── surfaces ───────────────────────────── */

/**
 * The flat's own surfaces, drawn in world space (no UVs): distempered walls over an oil-paint dado,
 * damp creeping up from the floor and down from the ceiling, cracks; red-oxide floors polished in
 * patches; terrazzo; glazed tiles; a stained ceiling; old wood.
 */
const KIND = { paint: 0, tile: 1, oxide: 2, terrazzo: 3, ceiling: 4, cement: 5, wood: 6 } as const;
function surface(kind: keyof typeof KIND, a: string, b = a, rough = 0.85) {
  const m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: rough, metalness: 0 });
  const uA = { value: new THREE.Color(a) };
  const uB = { value: new THREE.Color(b) };
  m.onBeforeCompile = (s) => {
    s.uniforms.uA = uA;
    s.uniforms.uLattice = uLattice;
    s.uniforms.uB = uB;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vW;\nvarying vec3 vNW;')
      .replace('#include <fog_vertex>', '#include <fog_vertex>\nvW = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvNW = normalize(mat3(modelMatrix) * objectNormal);');
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        #define KIND ${KIND[kind]}
        uniform vec3 uA; uniform vec3 uB;
        varying vec3 vW; varying vec3 vNW;
        ${NOISE}
        float hgt = 0.0; float rgh = 0.0; float wet = 0.0;
        vec3 bumpN(vec3 n, float h, float k) {
          vec3 dpx = dFdx(-vViewPosition), dpy = dFdy(-vViewPosition);
          vec3 r1 = cross(dpy, n), r2 = cross(n, dpx);
          float det = dot(dpx, r1);
          vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2) * k;
          return normalize(abs(det) * n - g);
        }
        vec3 shade(vec3 P, vec3 N) {
          vec2 q = vec2(abs(N.x) > 0.5 ? P.z : P.x, P.y);
          vec3 c;
          #if KIND == 0 || KIND == 1
            float m = fbm(vec3(q * 1.4, 0.0));
            c = uA * (0.84 + 0.26 * m);
            rgh = 0.92;
            hgt = m * 0.35 + vn(vec3(q * 38.0, 2.0)) * 0.08;
            #if KIND == 1
              // glazed tiles to 1.5 m, 15 cm square, grout between
              if (P.y < 1.5) {
                vec2 t = q / 0.15; vec2 f = fract(t); vec2 id = floor(t);
                float gr = 1.0 - smoothstep(0.0, 0.035, min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)));
                c = uB * (0.93 + 0.1 * h13(vec3(id, 1.0))) * (1.0 - 0.1 * fbm(vec3(q * 3.0, 4.0)));
                c = mix(c, vec3(0.34, 0.33, 0.3), gr);
                rgh = mix(0.3, 0.85, gr);
                hgt = -gr * 0.6;
              }
            #else
              // the dado: oil paint to 1.05 m, a dark line on top
              if (P.y < 1.05) {
                c = uB * (0.9 + 0.16 * fbm(vec3(q * 3.0, 1.0)));
                rgh = 0.62;
              }
              c *= 1.0 - 0.45 * smoothstep(0.012, 0.0, abs(P.y - 1.05));
            #endif
            // damp: up from the floor, down from the ceiling, a darker tide line at its edge
            float dn = fbm(vec3(q * 0.6, 5.0));
            float up = dn + (0.7 - P.y) * 0.55;
            float dw = dn + (P.y - 2.55) * 0.5;
            float damp = smoothstep(0.52, 0.66, up) + smoothstep(0.55, 0.7, dw);
            float tide = smoothstep(0.03, 0.0, abs(up - 0.53)) + smoothstep(0.03, 0.0, abs(dw - 0.56));
            c = mix(c, c * vec3(0.66, 0.6, 0.48), clamp(damp, 0.0, 1.0) * 0.65);
            c *= 1.0 - 0.22 * tide;
            // grime at the skirting
            c *= 0.7 + 0.3 * smoothstep(0.0, 0.3, P.y);
            // hairline cracks
            float cr = abs(fbm(vec3(q * 2.6, 9.0)) - 0.5);
            float crack = smoothstep(0.0025, 0.0, cr) * smoothstep(0.62, 0.72, fbm(vec3(q * 0.45, 3.0)));
            c *= 1.0 - 0.4 * crack;
            hgt -= crack * 0.8;
          #elif KIND == 2
            // red oxide, polished where feet go, a dull bloom elsewhere, a few hairline cracks
            vec2 p = P.xz;
            float m = fbm(vec3(p * 1.3, 0.0));
            c = uA * (0.72 + 0.4 * m) * (0.9 + 0.2 * vn(vec3(p * 9.0, 1.0)));
            float polish = fbm(vec3(p * 0.6, 7.0));
            rgh = mix(0.68, 0.4, smoothstep(0.38, 0.62, polish));
            float cr = abs(fbm(vec3(p * 1.2, 4.0)) - 0.5);
            float crack = smoothstep(0.005, 0.0, cr) * smoothstep(0.58, 0.72, fbm(vec3(p * 0.4, 8.0)));
            c *= 1.0 - 0.6 * crack;
            hgt = m * 0.2 - crack;
            // a black border a hand wide along the walls is drawn by the skirting
          #elif KIND == 3
            // terrazzo: grey with marble chips, 30 cm slabs
            vec2 p = P.xz;
            vec2 cell = floor(p * 55.0);
            float chip = h13(vec3(cell, 3.0));
            float shape = vn(vec3(p * 55.0, 1.0));
            c = uA * (0.85 + 0.15 * fbm(vec3(p * 2.0, 2.0)));
            c = mix(c, vec3(0.07), step(0.8, chip) * step(0.45, shape));
            c = mix(c, vec3(0.75, 0.73, 0.68), step(chip, 0.12) * step(0.5, shape));
            vec2 f = fract(p / 0.3);
            float gr = 1.0 - smoothstep(0.0, 0.012, min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)));
            c *= 1.0 - 0.45 * gr;
            rgh = 0.5 + 0.2 * fbm(vec3(p, 6.0));
            hgt = -gr * 0.5;
          #elif KIND == 4
            // the ceiling: whitewash, a brown stain where the roof leaked
            vec2 p = P.xz;
            float m = fbm(vec3(p * 0.8, 1.0));
            c = uA * (0.85 + 0.2 * m);
            float st = fbm(vec3(p * 0.35, 11.0));
            c = mix(c, c * vec3(0.62, 0.52, 0.38), smoothstep(0.6, 0.72, st) * 0.8);
            c *= 1.0 - 0.25 * smoothstep(0.02, 0.0, abs(st - 0.6));
            rgh = 0.95;
            hgt = m * 0.2;
          #elif KIND == 5
            // the landing's cement tiles, a step's worth of dirt
            vec2 p = P.xz;
            vec2 f = fract(p / 0.3); vec2 id = floor(p / 0.3);
            float gr = 1.0 - smoothstep(0.0, 0.02, min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)));
            c = uA * (0.8 + 0.2 * h13(vec3(id, 2.0))) * (0.75 + 0.35 * fbm(vec3(p * 2.5, 3.0)));
            c *= 1.0 - 0.5 * gr;
            rgh = 0.78;
            hgt = -gr * 0.5 + fbm(vec3(p * 12.0, 1.0)) * 0.2;
          #else
            // wood: dark varnish over a long grain
            float g = fbm(vec3(q.x * 30.0, q.y * 1.2, 0.0));
            float rings = 0.5 + 0.5 * sin(q.x * 90.0 + g * 14.0);
            c = uA * (0.7 + 0.25 * g + 0.12 * rings);
            rgh = 0.62 + 0.2 * g;
            hgt = rings * 0.15;
          #endif
          return c;
        }`,
      )
      .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb *= shade(vW, normalize(vNW));')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = rgh;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = bumpN(normal, hgt, 0.0025);');
  };
  m.customProgramCacheKey = () => `night-${kind}`;
  return m;
}

const MAT = {
  bed: surface('paint', '#8fa8a2', '#455f59'),
  corr: surface('paint', '#c2b48c', '#5f4e36'),
  liv: surface('paint', '#c9bd9c', '#56473a'),
  kit: surface('tile', '#b6b29c', '#d6d5cc'),
  bath: surface('tile', '#a5b1ad', '#c9d2d0'),
  ma: surface('paint', '#9a8f7a', '#4a3e30'),
  land: surface('paint', '#a39b82', '#3f4c42'),
  out: surface('paint', '#7d7666', '#4d473c'),
  oxide: surface('oxide', '#6e2a20'),
  terrazzo: surface('terrazzo', '#8b8a84'),
  cement: surface('cement', '#6d6a63'),
  ceiling: surface('ceiling', '#c9c6bb'),
  wood: surface('wood', '#3b2618'),
  woodLight: surface('wood', '#5a3c25'),
  frame: new THREE.MeshStandardMaterial({ color: '#2f4a3a', roughness: 0.55 }),
  iron: new THREE.MeshStandardMaterial({ color: '#141516', roughness: 0.45, metalness: 0.7 }),
  brass: new THREE.MeshStandardMaterial({ color: '#a7843f', roughness: 0.3, metalness: 1 }),
  skirting: new THREE.MeshStandardMaterial({ color: '#1b1412', roughness: 0.4 }),
  marble: new THREE.MeshStandardMaterial({ color: '#cfcac0', roughness: 0.2 }),
};

/* ───────────────────────────── the flat ───────────────────────────── */

type Box2 = { x0: number; x1: number; z0: number; z1: number; on?: () => boolean; wall?: boolean };
/** what she cannot walk through (plan view) */
const solids: Box2[] = [];
const world = new THREE.Group();
scene.add(world);

function box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, mat: THREE.Material, shadow = true) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), mat);
  m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  m.castShadow = shadow;
  m.receiveShadow = true;
  world.add(m);
  return m;
}

type Hole = [number, number, number, number];
const T = 0.16;
/**
 * a wall on the line `c` (axis 'z': the line z = c, running along x from a0 to a1; axis 'x': the line
 * x = c, along z), in two skins: `neg` faces the -z (or -x) side, `pos` the other; holes are [a0, a1,
 * y0, y1] (a door when y0 is 0)
 */
function wall(axis: 'x' | 'z', c: number, a0: number, a1: number, holes: Hole[], neg: THREE.Material, pos: THREE.Material, top = H) {
  const cuts = [...holes].sort((p, q) => p[0] - q[0]);
  const piece = (b0: number, b1: number, y0: number, y1: number) => {
    if (b1 - b0 < 1e-3 || y1 - y0 < 1e-3) return;
    for (const [mat, s0, s1] of [
      [neg, c - T / 2, c],
      [pos, c, c + T / 2],
    ] as const) {
      if (axis === 'z') box(b0, b1, y0, y1, s0, s1, mat);
      else box(s0, s1, y0, y1, b0, b1, mat);
    }
  };
  // (`wall`: hands cannot reach through it. Over a sill they can)
  const solid = (b0: number, b1: number, wall = true) => {
    if (b1 - b0 < 1e-3) return;
    solids.push(axis === 'z' ? { x0: b0, x1: b1, z0: c - T / 2, z1: c + T / 2, wall } : { x0: c - T / 2, x1: c + T / 2, z0: b0, z1: b1, wall });
  };
  let at = a0;
  for (const [h0, h1, y0, y1] of cuts) {
    piece(at, h0, 0, top);
    solid(at, h0);
    piece(h0, h1, 0, y0);
    piece(h0, h1, y1, top);
    if (y0 > 0.3) solid(h0, h1, false);
    at = h1;
  }
  piece(at, a1, 0, top);
  solid(at, a1);
}

function floor(x0: number, x1: number, z0: number, z1: number, mat: THREE.Material, y = 0, ceil = H, cmat: THREE.Material = MAT.ceiling) {
  const f = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), mat);
  f.rotation.x = -Math.PI / 2;
  f.position.set((x0 + x1) / 2, y, (z0 + z1) / 2);
  f.receiveShadow = true;
  world.add(f);
  const c = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), cmat);
  c.rotation.x = Math.PI / 2;
  c.position.set((x0 + x1) / 2, ceil, (z0 + z1) / 2);
  c.receiveShadow = true;
  c.castShadow = true;
  world.add(c);
}

// floors and ceilings
floor(-5, 0, 0, 4, MAT.oxide);
floor(0, 5.2, 0, 4, MAT.oxide);
floor(-5, 5.2, -1.4, 0, MAT.oxide);
floor(-5, -1.6, -4.2, -1.4, MAT.terrazzo);
floor(-1.6, 0.6, -4.2, -1.4, MAT.terrazzo);
floor(0.6, 5.2, MA_N, -1.4, MAT.oxide);
floor(5.2, 8.2, -2.6, 1.2, MAT.cement, 0, 3.0);

const IN = MAT.out;
// walls (see the plan in the module comment: x east, z south)
wall('z', -4.2, -5, -1.6, [[-3.4, -2.5, 1.1, 2.2]], IN, MAT.kit); // the kitchen's window looks north
wall('z', -4.2, -1.6, 0.6, [[-0.8, -0.2, 1.85, 2.4]], IN, MAT.bath);
wall('z', MA_N, 0.6, 5.2, [], IN, MAT.ma);
wall('z', -1.4, -5, -1.6, [[-3.6, -2.8, 0, 2.1]], MAT.kit, MAT.corr);
wall('z', -1.4, -1.6, 0.6, [[-0.8, 0.0, 0, 2.1]], MAT.bath, MAT.corr);
wall('z', -1.4, 0.6, 5.2, [[1.3, 2.3, 0.85, 2.05], [3.3, 4.1, 0, 2.1]], MAT.ma, MAT.corr);
wall('z', 0, -5, 0, [[-1.3, -0.5, 0, 2.1]], MAT.corr, MAT.bed);
wall('z', 0, 0, 5.2, [[1.3, 2.6, 0, 2.35]], MAT.corr, MAT.liv);
wall('z', 4, -5, 0, [[-3.4, -2.0, 0.85, 2.3]], MAT.bed, IN);
wall('z', 4, 0, 5.2, [[2.8, 4.4, 0.85, 2.3]], MAT.liv, IN);
wall('x', -5, -4.2, -1.4, [], IN, MAT.kit);
wall('x', -5, -1.4, 0, [[-1.0, -0.4, 1.5, 2.25]], IN, MAT.corr);
wall('x', -5, 0, 4, [], IN, MAT.bed);
wall('x', -1.6, -4.2, -1.4, [], MAT.kit, MAT.bath);
wall('x', 0.6, -4.2, -1.4, [], MAT.bath, MAT.ma);
if (MA) wall('x', 0.6, MA_N, -4.2, [], IN, MAT.ma);
wall('x', 0, 0, 4, [], MAT.bed, MAT.liv);
wall('x', 5.2, MA_N, -1.4, [], MAT.ma, MAT.land);
wall('x', 5.2, -1.4, 0, [[-1.15, -0.25, 0, 2.1]], MAT.corr, MAT.land);
wall('x', 5.2, 0, 4, [], MAT.liv, MAT.land);
// the landing
wall('x', 8.2, -2.6, 1.2, [[-1.3, -0.4, 0, 2.1]], MAT.land, IN, 3.0);
wall('z', -2.6, 5.2, 8.2, [], IN, MAT.land, 3.0);
wall('z', 1.2, 5.2, 8.2, [[5.5, 8.0, 0, 2.5]], MAT.land, IN, 3.0);
// the stairwell going down (dark): a few steps, then nothing
for (let i = 0; i < 7; i++) box(5.5, 8.0, -0.17 * (i + 1) - 0.1, -0.17 * (i + 1), 1.2 + i * 0.28, 1.2 + (i + 1) * 0.28, MAT.cement);
solids.push({ x0: 5.4, x1: 8.1, z0: 1.05, z1: 1.3 });
// the stair rail
box(5.5, 8.0, 0.9, 0.95, 1.08, 1.13, MAT.iron);
for (let x = 5.6; x < 8.0; x += 0.14) box(x - 0.008, x + 0.008, 0, 0.9, 1.1, 1.116, MAT.iron);

// skirting: a dark band along the rooms' walls
function skirt(axis: 'x' | 'z', c: number, a0: number, a1: number, side: 1 | -1) {
  const s0 = c + side * (T / 2);
  const s1 = s0 + side * 0.012;
  if (axis === 'z') box(a0, a1, 0, 0.1, Math.min(s0, s1), Math.max(s0, s1), MAT.skirting, false);
  else box(Math.min(s0, s1), Math.max(s0, s1), 0, 0.1, a0, a1, MAT.skirting, false);
}
skirt('x', -5, 0, 4, 1);
skirt('z', 4, -5, -3.4, -1);
skirt('z', 4, -2.0, 0, -1);
skirt('x', 0, 0, 4, -1);
skirt('x', 0, 0, 4, 1);
skirt('z', 4, 0, 2.8, -1);
skirt('z', 4, 4.4, 5.2, -1);
skirt('x', 5.2, 0, 4, -1);
skirt('z', -1.4, -5, -3.6, 1);
skirt('z', -1.4, -2.8, -0.8, 1);
skirt('z', -1.4, 0.0, 1.3, 1);
skirt('z', -1.4, 2.3, 3.3, 1);
skirt('z', -1.4, 4.1, 5.2, 1);
skirt('z', 0, -5, -1.3, -1);
skirt('z', 0, -0.5, 1.3, -1);
skirt('z', 0, 2.6, 5.2, -1);

/** a door's wooden frame (the hole [a0, a1] on the line c, h high) */
function doorFrame(axis: 'x' | 'z', c: number, a0: number, a1: number, h: number) {
  const d = T / 2 + 0.02;
  const w = 0.07;
  const e = 0.004; // proud of the wall's cut faces, so the two never fight for the same pixels
  if (axis === 'z') {
    box(a0 - w, a0 + e, 0, h + w, c - d, c + d, MAT.wood);
    box(a1 - e, a1 + w, 0, h + w, c - d, c + d, MAT.wood);
    box(a0 - w, a1 + w, h - e, h + w, c - d, c + d, MAT.wood);
  } else {
    box(c - d, c + d, 0, h + w, a0 - w, a0 + e, MAT.wood);
    box(c - d, c + d, 0, h + w, a1 - e, a1 + w, MAT.wood);
    box(c - d, c + d, h - e, h + w, a0 - w, a1 + w, MAT.wood);
  }
}
doorFrame('z', -1.4, -3.6, -2.8, 2.1);
doorFrame('z', -1.4, -0.8, 0.0, 2.1);
doorFrame('z', -1.4, 3.3, 4.1, 2.1);
doorFrame('z', 0, -1.3, -0.5, 2.1);
doorFrame('z', 0, 1.3, 2.6, 2.35);
doorFrame('x', 5.2, -1.15, -0.25, 2.1);
doorFrame('x', 8.2, -1.3, -0.4, 2.1);

/** a panelled door leaf, its hinge at the group's origin, running along +x from it */
function leaf(w: number, h = 2.06) {
  const g = new THREE.Group();
  const t = 0.04;
  const slab = new THREE.Mesh(new THREE.BoxGeometry(w, h, t), MAT.wood);
  slab.position.set(w / 2, h / 2, 0);
  slab.castShadow = slab.receiveShadow = true;
  g.add(slab);
  for (const [y0, y1] of [
    [0.15, 0.95],
    [1.1, 1.9],
  ])
    for (const [x0, x1] of [
      [0.1, w / 2 - 0.05],
      [w / 2 + 0.05, w - 0.1],
    ])
      for (const s of [-1, 1]) {
        const p = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, 0.012), MAT.woodLight);
        p.position.set((x0 + x1) / 2, (y0 + y1) / 2, s * (t / 2 + 0.004));
        p.castShadow = p.receiveShadow = true;
        g.add(p);
      }
  for (const s of [-1, 1]) {
    const k = new THREE.Mesh(new THREE.SphereGeometry(0.028, 16, 12), MAT.brass);
    k.position.set(w - 0.08, 1.0, s * 0.05);
    g.add(k);
  }
  world.add(g);
  return g;
}
type Door = { g: THREE.Group; rot: number; ang: number; to: number; open: number; shut: Box2 };
/** a hinged door: `open` is the angle it stands at when open (signed: which way it swings) */
function door(x: number, z: number, w: number, rot: number, open: number, ang: number, shut: Box2): Door {
  const g = leaf(w);
  g.position.set(x, 0.01, z);
  g.rotation.y = rot + ang;
  const d: Door = { g, rot, ang, to: ang, open, shut };
  shut.on = () => Math.abs(d.ang) < 0.9;
  solids.push(shut);
  return d;
}
// (rot: the leaf's direction from its hinge, as a turn about y from +x)
const doors = {
  bed: door(-1.3, 0, 0.8, 0, -1.75, -1.75, { x0: -1.3, x1: -0.5, z0: -0.05, z1: 0.05 }),
  kit: door(-3.6, -1.4, 0.8, 0, 1.25, 1.25, { x0: -3.6, x1: -2.8, z0: -1.45, z1: -1.35 }),
  bath: door(0.0, -1.4, 0.8, Math.PI, -1.55, -0.3, { x0: -0.8, x1: 0, z0: -1.45, z1: -1.35 }),
  ma: door(3.3, -1.4, 0.8, 0, 1.45, 0, { x0: 3.3, x1: 4.1, z0: -1.45, z1: -1.35 }),
  front: door(5.2, -0.25, 0.9, Math.PI / 2, 1.7, 0, { x0: 5.15, x1: 5.25, z0: -1.15, z1: -0.25 }),
};
door(8.2, -0.4, 0.9, Math.PI / 2, 0, 0, { x0: 8.15, x1: 8.25, z0: -1.3, z1: -0.4 });
// the front door's peephole and its bolt
const peep = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.07, 16), MAT.brass);
peep.rotation.z = Math.PI / 2;
peep.position.set(0.45, 1.55, 0);
doors.front.g.add(peep);

// the prayer niche in the corridor's north wall: a recess, a marble shelf
const NICHE = surface('paint', '#5a1e14', '#5a1e14');
box(1.3, 2.3, 0.85, 2.05, -1.8, -1.72, NICHE);
box(1.22, 1.304, 0.85, 2.05, -1.8, -1.4, NICHE);
box(2.296, 2.38, 0.85, 2.05, -1.8, -1.4, NICHE);
box(1.3, 2.3, 2.046, 2.1, -1.8, -1.4, NICHE);
box(1.25, 2.35, 0.82, 0.86, -1.8, -1.32, MAT.marble);

/* ───────────────────────────── windows and the night outside ───────────────────────────── */

function paintTex(w: number, h: number, fn: (c: CanvasRenderingContext2D, w: number, h: number) => void, srgb = true) {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  fn(cv.getContext('2d')!, w, h);
  const t = new THREE.CanvasTexture(cv);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
/** the lane at night: the house across, dark, one window lit, the wires, a streetlamp's glow */
const nightTex = paintTex(1024, 768, (c, W, Hh) => {
  const sky = c.createLinearGradient(0, 0, 0, Hh);
  sky.addColorStop(0, '#0c1526');
  sky.addColorStop(0.5, '#152338');
  sky.addColorStop(1, '#0a0e14');
  c.fillStyle = sky;
  c.fillRect(0, 0, W, Hh);
  // the house across the lane
  c.fillStyle = '#121418';
  c.fillRect(0, Hh * 0.18, W, Hh);
  for (let i = 0; i < 400; i++) {
    c.fillStyle = `rgba(${30 + Math.random() * 20},${30 + Math.random() * 20},${34 + Math.random() * 20},0.25)`;
    c.fillRect(Math.random() * W, Hh * 0.18 + Math.random() * Hh, 20 + Math.random() * 60, 4 + Math.random() * 30);
  }
  for (const [x, y, lit] of [
    [120, 260, 0],
    [420, 260, 0],
    [720, 260, 1],
    [120, 560, 0],
    [420, 560, 0],
    [720, 560, 0],
  ] as const) {
    c.fillStyle = lit ? '#e7c07a' : '#07080a';
    c.fillRect(x, y, 150, 170);
    c.fillStyle = '#0b0c0d';
    for (let b = 0; b < 6; b++) c.fillRect(x + 10 + b * 25, y, 5, 170);
    if (lit) {
      // someone's silhouette, still, at the lit window
      c.fillStyle = 'rgba(10,8,6,0.85)';
      c.beginPath();
      c.ellipse(x + 92, y + 62, 18, 22, 0, 0, Math.PI * 2);
      c.fill();
      c.fillRect(x + 66, y + 82, 52, 88);
    }
  }
  // wires across the lane
  c.strokeStyle = '#050607';
  c.lineWidth = 3;
  for (let i = 0; i < 4; i++) {
    c.beginPath();
    c.moveTo(0, 90 + i * 22);
    c.quadraticCurveTo(W / 2, 150 + i * 30, W, 70 + i * 26);
    c.stroke();
  }
  // a streetlamp's glow below
  const g = c.createRadialGradient(W * 0.15, Hh * 0.95, 0, W * 0.15, Hh * 0.95, Hh * 0.6);
  g.addColorStop(0, 'rgba(160,190,230,0.45)');
  g.addColorStop(1, 'rgba(160,190,230,0)');
  c.fillStyle = g;
  c.fillRect(0, 0, W, Hh);
});

/** behind the bedroom: trees against a moonlit sky, nothing else */
const treesTex = paintTex(1024, 768, (c, W, Hh) => {
  const sky = c.createLinearGradient(0, 0, 0, Hh);
  sky.addColorStop(0, '#1a2a44');
  sky.addColorStop(0.55, '#3a5274');
  sky.addColorStop(1, '#1a2536');
  c.fillStyle = sky;
  c.fillRect(0, 0, W, Hh);
  const moon = c.createRadialGradient(W * 0.68, Hh * 0.2, 0, W * 0.68, Hh * 0.2, Hh * 0.45);
  moon.addColorStop(0, 'rgba(200,215,240,0.6)');
  moon.addColorStop(1, 'rgba(180,200,235,0)');
  c.fillStyle = moon;
  c.fillRect(0, 0, W, Hh);
  const blob = (x: number, y: number, rx: number, ry: number, n: number, col: string) => {
    c.fillStyle = col;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random());
      c.beginPath();
      c.arc(x + Math.cos(a) * rx * r, y + Math.sin(a) * ry * r, 8 + Math.random() * 26, 0, Math.PI * 2);
      c.fill();
    }
  };
  // the far tree line
  for (let x = -40; x < W + 40; x += 60) blob(x, Hh * 0.72, 60, 40, 10, '#0d1420');
  c.fillStyle = '#0d1420';
  c.fillRect(0, Hh * 0.72, W, Hh);
  // near trees: trunks, a few limbs, dense crowns lit faintly on the moon's side
  for (const [x, top, s] of [[150, 0.1, 1.2], [470, 0.28, 0.8], [840, 0.05, 1.3]] as const) {
    c.strokeStyle = '#05070b';
    c.lineCap = 'round';
    c.lineWidth = 26 * s;
    c.beginPath();
    c.moveTo(x, Hh);
    c.quadraticCurveTo(x + 20 * s, Hh * 0.7, x - 10, Hh * (top + 0.3));
    c.stroke();
    c.lineWidth = 8 * s;
    for (let b = 0; b < 5; b++) {
      c.beginPath();
      c.moveTo(x, Hh * (0.45 + b * 0.06));
      c.lineTo(x + (b % 2 ? 1 : -1) * (90 + Math.random() * 60) * s, Hh * (0.3 + b * 0.05));
      c.stroke();
    }
    blob(x + 30 * s, Hh * (top + 0.2), 180 * s, 140 * s, 160, '#121c2b');
    blob(x, Hh * (top + 0.24), 170 * s, 130 * s, 200, '#06090e');
  }
});

/** a window in the hole [a0, a1] x [y0, y1] on the line c; `out` is the outward direction (±1) */
function windowAt(axis: 'x' | 'z', c: number, a0: number, a1: number, y0: number, y1: number, out: 1 | -1, view = nightTex) {
  const g = new THREE.Group();
  const w = a1 - a0;
  const h = y1 - y0;
  // frame, iron bars in the wall's middle, two glass leaves pushed open outward
  const fr = 0.05;
  const add = (m: THREE.Mesh, x: number, y: number, z: number) => {
    m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = true;
    g.add(m);
  };
  add(new THREE.Mesh(new THREE.BoxGeometry(w, fr, T + 0.04), MAT.frame), w / 2, fr / 2, 0);
  add(new THREE.Mesh(new THREE.BoxGeometry(w, fr, T + 0.04), MAT.frame), w / 2, h - fr / 2, 0);
  add(new THREE.Mesh(new THREE.BoxGeometry(fr, h, T + 0.04), MAT.frame), fr / 2, h / 2, 0);
  add(new THREE.Mesh(new THREE.BoxGeometry(fr, h, T + 0.04), MAT.frame), w - fr / 2, h / 2, 0);
  for (let x = 0.12; x < w - 0.06; x += 0.12) add(new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, h, 8), MAT.iron), x, h / 2, 0);
  add(new THREE.Mesh(new THREE.BoxGeometry(w, 0.012, 0.012), MAT.iron), w / 2, h * 0.5, 0);
  // the outside, a few metres off
  const far = new THREE.Mesh(new THREE.PlaneGeometry(w * 4.2, h * 3.6), new THREE.MeshBasicMaterial({ map: view, color: '#5b6a80' }));
  far.position.set(w / 2, h / 2 + 0.3, out * 3.2);
  if (out < 0) far.rotation.y = 0;
  else far.rotation.y = Math.PI;
  g.add(far);
  // (axis 'z': along x, out is ±z; axis 'x': along z, out is ±x)
  if (axis === 'z') g.position.set(a0, y0, c);
  else {
    g.position.set(c, y0, a1);
    g.rotation.y = Math.PI / 2;
  }
  world.add(g);
  return g;
}
windowAt('z', 4, -3.4, -2.0, 0.85, 2.3, 1, treesTex);
// the bedroom window's curtains: thin old cotton on a rod, drawn to the sides, stirring in the draught
const curtains: THREE.Mesh[] = [];
{
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1.9, 10), MAT.iron);
  rod.rotation.z = Math.PI / 2;
  rod.position.set(-2.7, 2.42, 3.85);
  world.add(rod);
  const cloth = new THREE.MeshStandardMaterial({ color: '#8b7d6a', roughness: 0.95, side: THREE.DoubleSide });
  for (const [x, w] of [[-3.42, 0.5], [-1.98, 0.42]] as const) {
    const g = new THREE.PlaneGeometry(w, 1.72, 48, 1);
    const pa = g.attributes.position;
    for (let i = 0; i < pa.count; i++) pa.setZ(i, Math.sin(pa.getX(i) * 62) * 0.022);
    g.computeVertexNormals();
    g.translate(0, -0.86, 0); // hung from its top edge
    const m = new THREE.Mesh(g, cloth);
    m.position.set(x, 2.41, 3.83);
    m.castShadow = m.receiveShadow = true;
    world.add(m);
    curtains.push(m);
  }
}
windowAt('z', 4, 2.8, 4.4, 0.85, 2.3, 1);
windowAt('z', -4.2, -3.4, -2.5, 1.1, 2.2, -1);
windowAt('x', -5, -1.0, -0.4, 1.5, 2.25, -1);
windowAt('z', -4.2, -0.8, -0.2, 1.85, 2.4, -1);

/* ───────────────────────────── light ───────────────────────────── */

const hemi = new THREE.HemisphereLight('#4a6488', '#0d0f12', 0.8);
scene.add(hemi);

/** cold light from the lane through a window, casting its bars */
function moon(from: THREE.Vector3, to: THREE.Vector3, power: number, size = 1024) {
  const l = new THREE.SpotLight('#a9c2ff', power, 22, 0.42, 0.55, 1.6);
  l.position.copy(from);
  l.target.position.copy(to);
  l.castShadow = true;
  l.shadow.mapSize.set(size, size);
  l.shadow.bias = -0.0004;
  l.shadow.normalBias = 0.02;
  l.shadow.autoUpdate = false;
  l.shadow.needsUpdate = true;
  scene.add(l, l.target);
  return l;
}
const moons = [
  moon(new THREE.Vector3(-1.9, 5.6, 9.5), new THREE.Vector3(-3.0, 0, 1.8), 240),
  moon(new THREE.Vector3(4.6, 5.4, 9.5), new THREE.Vector3(3.1, 0, 2.0), 190),
  moon(new THREE.Vector3(-2.2, 5.0, -9.0), new THREE.Vector3(-3.2, 0.6, -2.4), 150, 512),
];

// what the moonlit sheet and floor throw back into her room
const bounce = new THREE.PointLight('#8fa9dc', 1.5, 6, 1.3);
bounce.position.set(-3.0, 1.1, 2.2);
scene.add(bounce);

/** the corridor's one bare bulb, on its flex from the ceiling */
const BULB = new THREE.Vector3(0.6, 2.55, -0.7);
const bulbMat = new THREE.MeshStandardMaterial({ color: '#fff3df', emissive: '#ffd9a0', emissiveIntensity: 3, roughness: 0.2 });
const bulbMesh = new THREE.Mesh(new THREE.SphereGeometry(0.032, 16, 12), bulbMat);
bulbMesh.position.copy(BULB);
world.add(bulbMesh);
box(BULB.x - 0.004, BULB.x + 0.004, BULB.y + 0.03, H, BULB.z - 0.004, BULB.z + 0.004, MAT.iron, false);
const bulb = new THREE.PointLight('#ffcf94', 2.2, 11, 1.7);
bulb.position.copy(BULB).add(new THREE.Vector3(0, -0.05, 0));
bulb.castShadow = true;
bulb.shadow.mapSize.set(512, 512);
bulb.shadow.bias = -0.002;
bulb.shadow.autoUpdate = false;
bulb.shadow.needsUpdate = true;
scene.add(bulb);

/** the shrine: a red zero-watt bulb at the niche's top, and the brass lamp's flame on the shelf */
const shrineRed = new THREE.PointLight('#ff2a14', 0.45, 4, 1.6);
shrineRed.position.set(1.8, 1.98, -1.55);
scene.add(shrineRed);
const redBulb = new THREE.Mesh(new THREE.SphereGeometry(0.02, 12, 10), new THREE.MeshStandardMaterial({ color: '#400', emissive: '#ff1a0a', emissiveIntensity: 4 }));
redBulb.position.set(1.8, 2.0, -1.6);
world.add(redBulb);
const flame = new THREE.PointLight('#ff9a48', 0.35, 3, 1.6);
flame.position.set(1.55, 0.98, -1.55);
scene.add(flame);
const flameMesh = new THREE.Mesh(new THREE.SphereGeometry(0.009, 10, 8), new THREE.MeshBasicMaterial({ color: '#ffd28a' }));
flameMesh.scale.set(1, 2.4, 1);
flameMesh.position.set(1.55, 0.93, -1.55);
world.add(flameMesh);
// the lamp: a small brass dish on a stem
const diya = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.025, 0.03, 20), MAT.brass);
diya.position.set(1.55, 0.875, -1.55);
world.add(diya);

/** the landing's tube light, and its line of light under the front door */
const tubeMat = new THREE.MeshStandardMaterial({ color: '#e8f4ff', emissive: '#d8ecff', emissiveIntensity: 4 });
const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 1.2, 12), tubeMat);
tube.rotation.z = Math.PI / 2;
tube.position.set(6.7, 2.62, -2.48);
world.add(tube);
box(6.05, 7.35, 2.6, 2.66, -2.52, -2.46, MAT.iron, false);
const landing = new THREE.PointLight('#d4ecff', 3.2, 9, 1.6);
landing.position.set(6.7, 2.45, -2.2);
landing.castShadow = true;
landing.shadow.mapSize.set(512, 512);
landing.shadow.bias = -0.002;
landing.shadow.autoUpdate = false;
landing.shadow.needsUpdate = true;
scene.add(landing);
const gapMat = new THREE.MeshBasicMaterial({ color: '#9ec4ff', transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false });
const gap = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.9), gapMat);
gap.rotation.x = -Math.PI / 2;
gap.position.set(5.0, 0.004, -0.7);
world.add(gap);
// and under her mother's door, a light that should not be there (the second bell)
const maGapMat = new THREE.MeshBasicMaterial({ color: '#ffd8a8', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
const maGap = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.16), maGapMat);
maGap.rotation.x = -Math.PI / 2;
maGap.position.set(3.7, 0.004, -1.25);
world.add(maGap);

/** her phone's torch (F) */
const torch = new THREE.SpotLight('#e4ecff', 0, 14, 0.5, 0.6, 1.6);
torch.castShadow = true;
torch.shadow.mapSize.set(1024, 1024);
torch.shadow.bias = -0.0005;
torch.shadow.normalBias = 0.02;
torch.position.set(0.12, -0.18, 0.05);
torch.target.position.set(0, -0.25, -3);
camera.add(torch, torch.target);

/* ───────────────────────────── Ma's Room (preview/ma-room): the same flat, after the tape ───────────────────────────── */

// the prayer niche's back stands into her mother's room
solids.push({ x0: 1.15, x1: 2.45, z0: -2.05, z1: -1.4 }, { x0: 1.15, x1: 2.45, z0: -2.05, z1: -1.8, wall: true }); // (its back wall: the shrine and the keys are in front of it)
/** her mother's tube light, in a room with no window: dead until she finds the switch, then it struggles */
const maTube = MA ? new THREE.PointLight('#e2efff', 0, 9, 1.5) : null;
const maTubeMat = new THREE.MeshStandardMaterial({ color: '#dfe9f0', emissive: '#d8ecff', emissiveIntensity: 0 });
if (maTube) {
  maTube.position.set(2.9, 2.84, (MA_N - 1.4) / 2);
  maTube.castShadow = true;
  maTube.shadow.mapSize.set(512, 512);
  maTube.shadow.bias = -0.002;
  maTube.shadow.autoUpdate = false;
  scene.add(maTube);
  const tb = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 1.2, 12), maTubeMat);
  tb.rotation.z = Math.PI / 2;
  tb.position.set(2.9, 2.98, (MA_N - 1.4) / 2);
  world.add(tb);
  box(2.25, 3.55, 3.02, 3.1, (MA_N - 1.4) / 2 - 0.06, (MA_N - 1.4) / 2 + 0.06, MAT.iron, false);
}
/** the starter's flashes (seconds after the switch), then it holds */
const FLASH = [[0.25, 0.33], [0.6, 0.66], [1.25, 1.45], [1.9, 1.97], [2.3, 2.85], [3.0, 3.1]];
let hemiK = 1;
let tubeWas = 0;

/* ───────────────────────────── things to look at ───────────────────────────── */

type Sub = { who: string; said?: string; en: string };
type Thing = {
  id: string;
  at: THREE.Vector3;
  r: number;
  verb: () => string;
  when?: () => boolean;
  use: () => void;
};
const things: Thing[] = [];
const thing = (t: Thing) => (things.push(t), t);
thing({
  id: 'bathdoor',
  at: new THREE.Vector3(-0.4, 1.05, -1.4),
  r: 0.4,
  when: () => Math.abs(doors.bath.to) < 0.9,
  verb: () => 'OPEN THE DOOR',
  use: () => {
    doors.bath.to = doors.bath.open;
    creak(1.3);
  },
});

/* ───────────────────────────── the film ───────────────────────────── */

const inspectScene = new THREE.Scene();
const inspectRoot = new THREE.Group();
inspectScene.add(inspectRoot);
{
  const key = new THREE.DirectionalLight('#dfe8ff', 3.4);
  key.position.set(-1, 1.4, 1.2);
  const rim = new THREE.DirectionalLight('#9fb8ff', 1.4);
  rim.position.set(1.2, 0.6, -1);
  inspectScene.add(key, rim, new THREE.AmbientLight('#7a8696', 1.1));
}
const inspectCam = new THREE.PerspectiveCamera(40, 16 / 9, 0.01, 5);
// something for metal and glass to reflect: a soft room, very dim in the flat, brighter in the hand
{
  const env = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = env;
  scene.environmentIntensity = 0.1;
  inspectScene.environment = env;
  inspectScene.environmentIntensity = 0.7;
}

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const gtao = new GTAOPass(scene, camera, 640, 360);
gtao.updateGtaoMaterial({ radius: 0.45, distanceExponent: 1.4, thickness: 1.2, scale: 1.1, samples: 8 });
gtao.blendIntensity = 0.85;
{ const set = gtao.setSize.bind(gtao); gtao.setSize = (w: number, h: number) => set(Math.round(w / 2), Math.round(h / 2)); } // half-res AO: ~20 → 26 fps
composer.addPass(gtao);
const bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.14, 0.45, 1.05);
composer.addPass(bloom);
const film = new ShaderPass({
  uniforms: {
    tDiffuse: { value: null },
    tInspect: { value: null },
    uInspect: { value: 0 },
    uTime: { value: 0 },
    uAspect: { value: 16 / 9 },
    uFade: { value: 1 },
    uSeed: { value: 0 },
    uBlurV: { value: new THREE.Vector2() },
    uBlurF: { value: 0 },
    uFish: { value: 0 },
    uShock: { value: 0 },
  },
  vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse, tInspect;
    uniform float uInspect, uTime, uAspect, uFade, uSeed, uBlurF, uFish, uShock;
    uniform vec2 uBlurV;
    varying vec2 vUv;
    ${NOISE}
    float lum(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
    void main() {
      vec2 uv = vUv;
      // the peephole: a fisheye lens, round, dark at its rim
      vec2 pc = (uv - 0.5) * vec2(uAspect, 1.0);
      float pr = length(pc);
      if (uFish > 0.0) {
        float k = 1.0 + uFish * 1.6 * pr * pr;
        uv = mix(uv, 0.5 + (uv - 0.5) / k * 0.82, uFish);
      }
      // motion blur: across with the head's turn, out from the middle as she walks
      vec2 mb = uBlurV + (uv - 0.5) * uBlurF;
      vec3 col = vec3(0.0);
      for (int i = 0; i < 9; i++) col += texture2D(tDiffuse, uv - mb * (float(i) / 8.0 - 0.5)).rgb;
      col /= 9.0;
      // the lens: a faint colour fringe toward the corners
      vec2 ca = (uv - 0.5) * dot(uv - 0.5, uv - 0.5) * 0.014;
      col.r = mix(col.r, texture2D(tDiffuse, uv + ca - mb * 0.2).r, 0.7);
      col.b = mix(col.b, texture2D(tDiffuse, uv - ca + mb * 0.2).b, 0.7);
      // looking at something in the hand: the room falls away behind it
      if (uInspect > 0.0) {
        vec4 ins = texture2D(tInspect, vUv);
        col *= 1.0 - 0.72 * uInspect;
        col = mix(col, ins.rgb, ins.a * uInspect);
      }
      // the grade: the wake-up's cold night blue, the colour drained, the blacks deep
      float l = lum(col);
      col = mix(vec3(l), col, 0.55);
      col *= vec3(0.74, 0.88, 1.18);
      col = pow(max(col, 0.0), vec3(1.12));
      col += vec3(0.0, 0.004, 0.014) * (1.0 - smoothstep(0.0, 0.15, l));
      // a jolt (the bell): the image kicks
      col *= 1.0 + uShock * 0.25;
      float g = h13(vec3(floor(gl_FragCoord.xy), uSeed * 517.0)) + h13(vec3(floor(gl_FragCoord.xy) * 1.7, uSeed * 211.0)) - 1.0;
      float ll = lum(col);
      col *= 1.0 + g * (0.05 + 0.08 * smoothstep(0.01, 0.2, ll) * (1.0 - smoothstep(0.5, 1.2, ll)));
      col *= 1.0 - 0.45 * smoothstep(0.4, 1.1, length((vUv - 0.5) * vec2(uAspect, 1.0)));
      if (uFish > 0.0) col *= mix(1.0, 1.0 - smoothstep(0.3, 0.44, pr), uFish);
      gl_FragColor = vec4(col * (1.0 - uFade), 1.0);
    }`,
});
composer.addPass(film);
composer.addPass(new OutputPass());
const inspectRT = new THREE.WebGLRenderTarget(1280, 720, { type: THREE.HalfFloatType, samples: 4 });
film.uniforms.tInspect.value = inspectRT.texture;

function resize() {
  const w = innerWidth;
  const h = innerHeight;
  renderer.setSize(w, h, false);
  composer.setSize(w, h);
  const pr = renderer.getPixelRatio();
  inspectRT.setSize(w * pr, h * pr);
  camera.aspect = inspectCam.aspect = w / h;
  camera.updateProjectionMatrix();
  inspectCam.updateProjectionMatrix();
  film.uniforms.uAspect.value = w / h;
}
addEventListener('resize', resize);
resize();

/* ───────────────────────────── input ───────────────────────────── */

const held = new Set<string>();
let useAsked = false;
const GAME_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight', 'Space']);
addEventListener('keydown', (e) => {
  if (lockOn()) return void (e.code === 'Escape' && closeLock()); // typing the briefcase's code
  if (GAME_KEYS.has(e.code)) (held.add(e.code), e.preventDefault());
  if (e.code === 'KeyE' && !e.repeat) useAsked = true;
  if (e.code === 'Space' && !e.repeat) jumpAsked = true;
  if (e.code === 'KeyF' && !e.repeat && st.phase === 'play') toggleTorch();
  if (e.code === 'Escape' && insp) useAsked = true;
});
addEventListener('keyup', (e) => held.delete(e.code));
addEventListener('blur', () => held.clear());
const locked = () => document.pointerLockElement === canvas;
canvas.addEventListener('pointerdown', () => {
  if (st.phase !== 'play') return;
  if (locked()) useAsked = true;
  else canvas.requestPointerLock?.()?.catch?.(() => {});

});
addEventListener('pointermove', (e) => {
  if (st.phase !== 'play' || !(locked() || e.buttons & 1)) return;
  look.dx += e.movementX * 0.0022;
  look.dy += e.movementY * 0.0019;
});
const key = (...c: string[]) => c.some((k) => held.has(k));
const look = { dx: 0, dy: 0 };
// phones: walk with the left thumb, look with the right, USE (or the prompt itself) for E
touchpad({
  stick: 'walk',
  buttons: [{ label: 'TORCH', code: 'KeyF' }, { label: 'JUMP', code: 'Space' }, { label: 'USE', code: 'KeyE', big: true }],
  look: (dx, dy) => ((look.dx += dx * 0.0044), (look.dy += dy * 0.0038)),
  help: 'LEFT THUMB — WALK (TO THE EDGE TO HURRY) · RIGHT THUMB — LOOK<br />USE — LOOK AT, PICK UP, OPEN · TORCH — PHONE TORCH',
  text: { hint: 'LEFT THUMB — WALK · RIGHT THUMB — LOOK · USE — INTERACT', inspectHelp: 'DRAG — TURN IT · TAP USE — PUT IT BACK' },
  taps: ['act'],
  active: () => st.phase === 'play' && st.endAt < 0 && !lockOn(),
});
// phones only play a video with sound when a tap starts it: the first tap unlocks the tape for later
primeVideos(document.getElementById('tape') as HTMLVideoElement);

/* ───────────────────────────── words ───────────────────────────── */

let subUntil = 0;
function say(s: Sub, secs: number, thought = false) {
  subs.innerHTML = '';
  subs.classList.toggle('thought', thought);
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
  subUntil = now() + secs;
}
const think = (en: string, secs = 4.2) => say({ who: 'ADITI · THINKING', en }, secs, true);
/** a spoken line: her voice (if it is there yet) and its subtitle */
function speak(id: string, said: string, en: string, secs: number) {
  sound.voice(id, { gain: 1.5 });
  say({ who: 'ADITI', said, en }, secs);
}
let objNow = '';
function objective(text: string) {
  if (text === objNow) return;
  objNow = text;
  objText.textContent = text;
  objEl.classList.toggle('on', !!text);
  objEl.classList.remove('new');
  void objEl.offsetWidth;
  objEl.classList.add('new');
}

/* ───────────────────────────── state ───────────────────────────── */

const st = {
  phase: 'title' as 'title' | 'play' | 'end',
  start: 0,
  fear: 0.35,
  torch: false,
  peeped: false,
  tried: false,
  keys: false,
  open: false,
  bell2: -1,
  bell2At: 0,
  tap: false,
  tv: true,
  cassette: false,
  tapeAt: -1,
  endAt: -1,
  /** seconds of the fade to black before endAt */
  fadeFor: 2.2,
  // Ma's Room
  maKey: false,
  maOpen: false,
  lightAt: -1,
  cupOpen: false,
  lockSeen: false,
  knowDate: false,
  solved: false,
  shock: 0,
  walked: 0,
  stepAcc: 0,
  footSide: 1,
  nextDrip: 0,
  nextTick: 0,
  cues: new Set<string>(),
};
const pl = { x: -2.3, z: 1.4, yaw: -Math.PI / 4, pitch: -0.06, speed: 0, bob: 0, vx: 0, vz: 0, turnV: 0, y: 0, vy: 0, eyeY: 0 };
// Ma's Room starts after the tape: the front door shut again, her keys in her pocket, by her deck
if (MA) {
  Object.assign(st, { keys: true, open: true, cassette: true, tv: false });
  Object.assign(pl, { x: 3.3, z: 0.6, yaw: 1.15 }); // (on the floor beside her chair, facing the way out)
  st.cues.add('bell1').add('who');
}
let jumpAsked = false;
/** sitting (Ma's Room): the seat, which way it faces, when she sat, where she stood, when she got up */
let sit: { x: number; z: number; yaw: number; at: number; fx: number; fz: number; up: number } | null = null;
const SIT_EYE = 1.18;
function sitOn(x: number, z: number, yaw: number) {
  sit = { x, z, yaw, at: now(), fx: pl.x, fz: pl.z, up: -1 };
  pl.vx = pl.vz = 0;
  audio.ctx && audio.burst(audio.ctx.currentTime + 0.35, 0.08, 0.18, { type: 'lowpass', f: 380 }, audio.buses.effects, true);
}
/** a chair she can sit on: E to sit, E to get up */
function chairSeat(at: THREE.Vector3, seatX: number, seatZ: number, face: [number, number], when: () => boolean = () => true) {
  thing({ id: `chair${things.length}`, at, r: 0.32, when: () => !sit && when(), verb: () => 'SIT DOWN', use: () => sitOn(seatX, seatZ, Math.atan2(-face[0], -face[1])) });
}
const STEP = 0.12; // what she steps onto without jumping (a rug's edge); more than that, chained via a chair's rung onto its seat and the desk, needs Space
/** the camera overridden (the peephole): from where, to where, how far along */
let peepAt = -1;

/* ───────────────────────────── loading ───────────────────────────── */

const draco = new DRACOLoader().setDecoderPath(DRACO_GLTF_CONFIG);
const gltf = new GLTFLoader().setDRACOLoader(draco);
const texLoader = new THREE.TextureLoader();
const tex = (n: string, srgb: boolean) =>
  texLoader.loadAsync(MEDIA + n).then((t) => {
    // a phone (an iPhone above all) closes a page that holds too much: the 4096² sheet at half size there
    const img = t.image as HTMLImageElement;
    if (TOUCH && img.width > 2048) {
      const c = document.createElement('canvas');
      c.width = img.width / 2;
      c.height = img.height / 2;
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
      t.image = c as unknown as HTMLImageElement;
    }
    t.flipY = false;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = 8;
    return t;
  });

const PROPS = new Map<string, THREE.Mesh>();
/** the pieces as placed (the last of each name) */
const placed = new Map<string, THREE.Mesh>();
/** the height of a placed piece's top */
const top = (name: string, fallback: number) => {
  const m = placed.get(name);
  return m ? new THREE.Box3().setFromObject(m).max.y : fallback;
};
let packMat: THREE.MeshStandardMaterial | null = null;
/** pieces of the pack whose front (as modelled) is not +z: their front, as (x, z) */
const NATIVE: Record<string, [number, number]> = Object.fromEntries(
  'Light01_table Armchair01a Painting01a Painting02a Sofa03_3_red Mirror01 Mirror_shelf_a Nightstand_closed Radio01 Stove01 Table01 Table02 Telephone01 Television01 Toilet01 Towel_a Tumb01 Kitchen01 Bathroom_Watertap'
    .split(' ')
    .map((n) => [n, [1, 0]]),
);
NATIVE.Clock01 = [-1, 0];
const heading = (x: number, z: number) => Math.atan2(x, z);
/** furniture she can climb: what stands under (x, z) is found by a ray down onto the mesh */
const furn: { m: THREE.Mesh; b: THREE.Box3 }[] = [];
const downRay = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0));
function heightAt(x: number, z: number) {
  let h = 0;
  for (const f of furn) {
    if (x < f.b.min.x || x > f.b.max.x || z < f.b.min.z || z > f.b.max.z) continue;
    downRay.ray.origin.set(x, 4, z);
    const hit = downRay.intersectObject(f.m, false)[0];
    if (hit) h = Math.max(h, hit.point.y);
  }
  return h;
}
/** the highest thing under her body (centre and four points at her radius) */
const groundAt = (x: number, z: number) =>
  Math.max(heightAt(x, z), heightAt(x + RAD * 0.9, z), heightAt(x - RAD * 0.9, z), heightAt(x, z + RAD * 0.9), heightAt(x, z - RAD * 0.9));
/** a piece of the pack, its footprint centred on (x, z), facing (fx, fz), standing at y */
function prop(name: string, x: number, z: number, face: [number, number], o: { y?: number; s?: number; solid?: boolean } = {}) {
  const src = PROPS.get(name);
  if (!src) {
    console.warn('[night] no prop', name);
    return null;
  }
  const m = new THREE.Mesh(src.geometry, packMat!);
  const n = NATIVE[name] ?? [0, 1];
  m.rotation.y = heading(face[0], face[1]) - heading(n[0], n[1]);
  m.scale.setScalar(o.s ?? 1);
  m.position.set(x, o.y ?? 0, z);
  m.castShadow = m.receiveShadow = true;
  world.add(m);
  placed.set(name, m);
  if (o.solid !== false && (o.y ?? 0) < 0.5) {
    m.updateMatrixWorld(true);
    furn.push({ m, b: new THREE.Box3().setFromObject(m) });
  }
  return m;
}

async function loadAll() {
  const [pack, d, n, orm, cas, rec, ma] = await Promise.all([
    gltf.loadAsync(MEDIA + 'props.glb'),
    tex('props_d.jpg', true),
    tex('props_n.png', false),
    tex('props_orm.jpg', false),
    gltf.loadAsync(cassetteUrl),
    gltf.loadAsync(recorderUrl),
    gltf.loadAsync(maUrl).catch(() => null),
  ]);
  packMat = new THREE.MeshStandardMaterial({ map: d, normalMap: n, aoMap: orm, roughnessMap: orm, metalnessMap: orm, roughness: 1, metalness: 1, aoMapIntensity: 1 });
  pack.scene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) PROPS.set(m.name, m);
  });
  furnish();
  const photo = ma ? portrait(ma.scene) : null;
  dress(photo, cas.scene, rec.scene);
}

/* ───────────────────────────── the rooms' things ───────────────────────────── */

let sink: ReturnType<typeof makeSink> | null = null;
function furnish() {
  // her bedroom: a wooden bed, its head to the west wall; the steel almirah; the dresser and its mirror
  prop('Bed_sheet', -3.85, 2.0, [1, 0]);
  prop('Bed_pillow', -4.55, 2.0, [1, 0], { y: 0.43, solid: false });
  prop('Nightstand_closed', -4.63, 0.95, [1, 0]);
  prop('Closet01', -3.0, 0.42, [0, 1]);
  prop('Dresser', -0.51, 2.9, [-1, 0]);
  prop('Mirror01', -0.12, 2.9, [-1, 0], { y: top('Dresser', 1.2) + 0.08, solid: false });
  prop('Chair05', -1.4, 3.5, [-0.4, -1]); // (clear of the dresser)
  prop('Carpet_straight02', -2.55, 2.0, [1, 0], { solid: false });
  // the corridor: the coat rack and the key hook by the front door, the mat inside it, a box of old things
  prop('Clothhanger01_LOD0', 3.45, -0.1, [0, -1], { y: 1.65, solid: false });
  prop('Carpet_entrance', 4.75, -0.7, [-1, 0], { solid: false });
  prop('Box_paper01a', -4.6, -0.75, [1, 0.3]);
  // the kitchen: the counter under the north window, the cooker on it, the little fridge, a stool
  prop('Kitchen01', -3.6, -3.69, [0, 1]);
  prop('Stove01', -2.65, -3.75, [0, 1], { y: top('Kitchen01', 0.84), solid: false });
  sink = makeSink(new THREE.Vector3(-3.37, top('Kitchen01', 0.84), -3.77), placed.get('Kitchen01'));
  world.add(sink.root);
  prop('Fridge_small', -2.06, -2.1, [-1, 0]);
  prop('Chair03', -3.0, -2.3, [0, 1]);
  // the bathroom: the bath along the north wall, the commode, the mirror shelf, a towel
  prop('Bath', -0.5, -3.64, [0, 1], { s: 0.94 });
  prop('Bathroom_Watertap', -0.5, -3.97, [0, 1], { y: 0.95, solid: false });
  prop('Toilet01', -1.14, -2.2, [1, 0]);
  prop('Mirror_shelf_a', 0.42, -2.6, [-1, 0], { y: 1.15, solid: false });
  prop('Towel_a', -1.47, -3.0, [1, 0], { y: 1.1, solid: false });
  // the front room: the TV on its cabinet against the west wall, the sofa facing it, her desk on the east wall
  prop('Tumb01', 0.39, 2.3, [1, 0]);
  prop('Television01', 0.3, 2.3, [1, 0], { y: top('Tumb01', 0.83), solid: false });
  prop('Sofa03_3_red', 3.0, 2.3, [-1, 0]);
  prop('Table03', 1.75, 2.3, [1, 0], { s: 0.8 });
  prop('Table01', 4.7, 1.0, [-1, 0]);
  prop('Chair01', 4.0, 1.0, [1, 0]);
  prop('Light01_table', 4.95, 1.45, [-1, 0.3], { y: top('Table01', 0.73), solid: false });
  prop('Bookshelf02', 4.85, 2.4, [-1, 0]);
  prop('Radio01', 4.85, 2.05, [-1, 0], { y: top('Bookshelf02', 0.54), solid: false });
  prop('Houseplant02', 4.85, 2.75, [-1, 0], { y: top('Bookshelf02', 0.54), solid: false });
  prop('Armchair01a', 4.35, 3.45, [-0.6, -0.8]);
  prop('Light03', 0.35, 3.62, [1, 0]);
  prop('Chair03', 0.32, 1.0, [1, 0]); // the phone stand by the west wall, out of the way to her desk
  prop('Painting01a', 4.0, 0.09, [0, 1], { y: 1.35, solid: false });
  prop('Painting02a', 0.1, 0.95, [1, 0], { y: 1.3, solid: false });
}

const things3 = { clock: null as THREE.Group | null, tvScreen: null as THREE.Mesh | null, tvLight: null as THREE.PointLight | null, keys: null as THREE.Group | null, cassette: null as THREE.Group | null };

/** the photograph of her mother: the mother model, rendered once, aged into a print */
function portrait(ma: THREE.Object3D) {
  const W = 360;
  const Hh = 460;
  const rt = new THREE.WebGLRenderTarget(W, Hh, { samples: 4 });
  const sc = new THREE.Scene();
  sc.background = new THREE.Color('#9a9488');
  sc.add(ma);
  ma.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(ma);
  const top = b.max.y;
  const cx = (b.min.x + b.max.x) / 2;
  const cz = (b.min.z + b.max.z) / 2;
  const k = new THREE.DirectionalLight('#ffffff', 2.4);
  k.position.set(cx - 0.6, top + 0.4, cz + 1.4);
  k.target.position.set(cx, top - 0.2, cz);
  sc.add(k, k.target, new THREE.AmbientLight('#ffffff', 0.7));
  const cam = new THREE.PerspectiveCamera(20, W / Hh, 0.05, 20);
  const fy = top - (b.max.y - b.min.y) * 0.09;
  cam.position.set(cx, fy, cz + 1.25);
  cam.lookAt(cx, fy - 0.02, cz);
  const tm = renderer.toneMapping;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.setRenderTarget(rt);
  renderer.render(sc, cam);
  renderer.setRenderTarget(null);
  renderer.toneMapping = tm;
  const px = new Uint8Array(W * Hh * 4);
  renderer.readRenderTargetPixels(rt, 0, 0, W, Hh, px);
  rt.dispose();
  return paintTex(W, Hh, (c) => {
    const img = c.createImageData(W, Hh);
    for (let y = 0; y < Hh; y++)
      for (let x = 0; x < W; x++) {
        const i = ((Hh - 1 - y) * W + x) * 4;
        const o = (y * W + x) * 4;
        // linear to display, to grey, to an old print's warm sepia, its contrast gone soft
        const g = Math.pow((0.3 * px[i] + 0.59 * px[i + 1] + 0.11 * px[i + 2]) / 255, 1 / 2.2);
        const v = 0.12 + 0.8 * g;
        img.data[o] = 255 * Math.min(1, v * 1.08);
        img.data[o + 1] = 255 * Math.min(1, v * 0.97);
        img.data[o + 2] = 255 * Math.min(1, v * 0.8);
        img.data[o + 3] = 255;
      }
    c.putImageData(img, 0, 0);
    // the print's age: a vignette, foxing, a crease
    const vg = c.createRadialGradient(W / 2, Hh / 2, Hh * 0.2, W / 2, Hh / 2, Hh * 0.7);
    vg.addColorStop(0, 'rgba(40,25,10,0)');
    vg.addColorStop(1, 'rgba(40,25,10,0.55)');
    c.fillStyle = vg;
    c.fillRect(0, 0, W, Hh);
    for (let i = 0; i < 60; i++) {
      c.fillStyle = `rgba(110,80,40,${Math.random() * 0.18})`;
      c.beginPath();
      c.arc(Math.random() * W, Math.random() * Hh, Math.random() * 5, 0, Math.PI * 2);
      c.fill();
    }
    c.strokeStyle = 'rgba(255,250,235,0.18)';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(0, Hh * 0.62);
    c.lineTo(W, Hh * 0.55);
    c.stroke();
  });
}

/** a framed print: `w` wide, its back on the wall, facing (fx, fz) */
function framed(map: THREE.Texture | null, w: number, h: number, at: THREE.Vector3, face: [number, number], frameCol = '#1d1410') {
  const g = new THREE.Group();
  const fm = new THREE.MeshStandardMaterial({ color: frameCol, roughness: 0.45 });
  const f = new THREE.Mesh(new THREE.BoxGeometry(w + 0.06, h + 0.06, 0.025), fm);
  f.castShadow = true;
  g.add(f);
  const pic = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map, color: map ? '#ffffff' : '#7a7266', roughness: 0.35 }));
  pic.position.z = 0.0135;
  g.add(pic);
  // the glass, a cold sheen
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ color: '#000', roughness: 0.05, metalness: 0, transparent: true, opacity: 0.12 }));
  glass.position.z = 0.016;
  g.add(glass);
  g.position.copy(at);
  g.rotation.y = heading(face[0], face[1]);
  world.add(g);
  return g;
}

function dress(photo: THREE.Texture | null, cassetteSrc: THREE.Object3D, recorderSrc: THREE.Object3D) {
  // ── her mother, above her bed ──
  const maPhoto = framed(photo, 0.34, 0.44, new THREE.Vector3(-4.91, 1.85, 2.0), [1, 0]);
  thing({
    id: 'photo',
    at: new THREE.Vector3(-4.9, 1.85, 2.0),
    r: 0.3,
    verb: () => 'LOOK AT THE PHOTOGRAPH',
    use: () =>
      MA && !st.maKey
        ? inspect(maPhoto, 'Ma. Watching over my bed, every night. Where she could watch me sleep...', { onBack: foundKey })
        : inspect(maPhoto, 'Ma. She was thirty-one in this one. I’m older than her now.'),
  });
  // Ma's Room: her key, taped to the back of the frame (added once the old lever key is made, below)
  let backKey: THREE.Object3D | null = null;
  const foundKey = () => {
    jingle();
    st.maKey = true;
    setTimeout(() => speak('mr_a_chabi', 'চাবি... মা এখানে লুকিয়ে রেখেছিল।', 'A key... Ma hid it here.', 4.5), 500);
    if (insp)
      insp.onClose = () => {
        if (backKey) maPhoto.remove(backKey);
        sfx.cassette();
        objective('Open Ma’s room');
      };
  };

  // ── the clock on her nightstand: 3:14, in red ──
  const clock = new THREE.Group();
  const cb = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.08, 0.07), new THREE.MeshStandardMaterial({ color: '#16171a', roughness: 0.4 }));
  cb.castShadow = true;
  clock.add(cb);
  const face = paintTex(256, 112, (c, W, Hh) => {
    c.fillStyle = '#080202';
    c.fillRect(0, 0, W, Hh);
    c.fillStyle = '#ff2a1a';
    c.font = 'bold 86px "Courier New", monospace';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('3:14', W / 2, Hh / 2 + 4);
  });
  const fd = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 0.06), new THREE.MeshStandardMaterial({ color: '#000', emissive: '#ffffff', emissiveMap: face, emissiveIntensity: 2.2 }));
  fd.position.z = 0.0355;
  clock.add(fd);
  const nsTop = top('Nightstand_closed', 0.83);
  clock.position.set(-4.62, nsTop + 0.04, 0.8);
  clock.rotation.y = heading(1, 0.4);
  world.add(clock);
  const clockGlow = new THREE.PointLight('#ff2010', 0.35, 1.8, 1.6);
  clockGlow.position.set(-4.5, nsTop + 0.08, 0.85);
  scene.add(clockGlow);
  things3.clock = clock;
  thing({ id: 'clock', at: new THREE.Vector3(-4.62, nsTop + 0.04, 0.8), r: 0.18, verb: () => 'LOOK AT THE CLOCK', use: () => inspect(clock, '3:14. It’s always 3:14 when I wake up from it.') });
  thing({
    id: 'window',
    at: new THREE.Vector3(-2.7, 1.6, 3.95),
    r: 0.6,
    verb: () => 'LOOK OUTSIDE',
    use: () => think('Only the trees. Not one leaf moving. So what is moving the curtain?'),
  });

  // ── the corridor: the calendar never turned, the empty key hook, her mother's door ──
  const cal = paintTex(300, 420, (c, W, Hh) => {
    c.fillStyle = '#ebe4d4';
    c.fillRect(0, 0, W, Hh);
    c.fillStyle = '#7d1d16';
    c.fillRect(0, 0, W, 120);
    c.fillStyle = '#f5e9d0';
    c.font = 'bold 40px serif';
    c.textAlign = 'center';
    c.fillText('OCTOBER', W / 2, 58);
    c.font = '28px serif';
    c.fillText('1999', W / 2, 98);
    c.fillStyle = '#2b2622';
    c.font = '20px serif';
    for (let d = 1; d <= 31; d++) {
      const col = (d + 4) % 7;
      const row = Math.floor((d + 4) / 7);
      const x = 30 + col * 40;
      const y = 160 + row * 48;
      c.fillText(String(d), x, y);
      if (d === 14) {
        c.strokeStyle = '#b01e14';
        c.lineWidth = 3;
        c.beginPath();
        c.ellipse(x, y - 7, 17, 15, 0.2, 0, Math.PI * 2);
        c.stroke();
      }
    }
  });
  const calMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.42), new THREE.MeshStandardMaterial({ map: cal, roughness: 0.8, side: THREE.DoubleSide }));
  calMesh.position.set(-1.9, 1.6, -1.318);
  world.add(calMesh);
  thing({
    id: 'calendar',
    at: calMesh.position.clone(),
    r: 0.25,
    verb: () => 'LOOK AT THE CALENDAR',
    use: () => inspect(calMesh, 'October 1999. The fourteenth, circled. The day she went. I never turned the page.'),
  });
  // the key hook by the door, three hooks, all empty
  const hook = new THREE.Group();
  const hb = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.08, 0.02), MAT.woodLight);
  hb.castShadow = true;
  hook.add(hb);
  for (const x of [-0.09, 0, 0.09]) {
    const h = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.04, 8), MAT.brass);
    h.rotation.x = Math.PI / 2;
    h.position.set(x, -0.015, 0.02);
    hook.add(h);
  }
  hook.position.set(4.6, 1.5, -0.09);
  hook.rotation.y = Math.PI;
  world.add(hook);
  thing({
    id: 'hook',
    at: new THREE.Vector3(4.6, 1.5, -0.1),
    r: 0.2,
    when: () => !st.keys,
    verb: () => 'THE KEY HOOK',
    use: () => think('Empty. I hang them here every night. I know I did.'),
  });
  thing({
    id: 'madoor',
    at: new THREE.Vector3(3.7, 1.1, -1.38),
    r: 0.45,
    when: () => !st.maOpen,
    verb: () => (MA && st.maKey ? 'UNLOCK MA’S DOOR' : 'TRY MA’S DOOR'),
    use: () => {
      if (MA && st.maKey) return openMa();
      sfx.handle();
      rattle();
      if (MA) {
        think('Locked. She never carried this key. “I keep it where I can watch you sleep,” she used to say.', 6);
        objective('Find the key to Ma’s room');
        return;
      }
      think(st.bell2 >= 0 ? 'Locked. It’s been locked for twenty-seven years. Then who turned the light on in there?' : 'Ma’s room. Locked since the day she went. I don’t even know where that key is.', 5);
    },
  });

  // ── the shrine: her mother's photograph garlanded, the lamp lit, and on the shelf, the keys ──
  const shrinePhoto = framed(photo, 0.2, 0.26, new THREE.Vector3(1.85, 1.3, -1.7), [0, 1], '#3a2a12');
  // a marigold garland hung across the frame's lower half
  const mari = new THREE.InstancedMesh(new THREE.SphereGeometry(0.014, 8, 6), new THREE.MeshStandardMaterial({ color: '#e0731b', roughness: 0.9 }), 34);
  const mm = new THREE.Matrix4();
  for (let i = 0; i < 34; i++) {
    const a = (i / 33) * Math.PI;
    mm.setPosition(1.85 + Math.cos(a) * 0.14, 1.27 - Math.sin(a) * 0.16, -1.66);
    mari.setMatrixAt(i, mm);
    mari.setColorAt(i, new THREE.Color(i % 3 ? '#e0731b' : '#e8b020'));
  }
  world.add(mari);
  // the keys: a split ring, a brass and a nickel cylinder key, her mother's old iron lever key.
  // Built hanging (the ring vertical, keys down -y); each key swings on the ring (userData.swing).
  const keys = new THREE.Group();
  const MM = 0.001;
  const steel = new THREE.MeshStandardMaterial({ color: '#b9b9b4', roughness: 0.22, metalness: 1 });
  const nickel = new THREE.MeshStandardMaterial({ color: '#c8c3b4', roughness: 0.3, metalness: 1 });
  const ironK = new THREE.MeshStandardMaterial({ color: '#4b4741', roughness: 0.55, metalness: 0.9 });
  const R = 12 * MM;
  const ringCurve = new THREE.CatmullRomCurve3(
    Array.from({ length: 80 }, (_, i) => {
      const a = (i / 79) * Math.PI * 2 * 1.85 - Math.PI / 2;
      return new THREE.Vector3(Math.cos(a) * R, Math.sin(a) * R + R, ((i / 79) - 0.5) * 1.7 * MM);
    }),
  );
  keys.add(new THREE.Mesh(new THREE.TubeGeometry(ringCurve, 160, 0.8 * MM, 8), steel));
  const ext = (sh: THREE.Shape, d: number) => {
    const g = new THREE.ExtrudeGeometry(sh, { depth: d * MM, bevelEnabled: true, bevelThickness: 0.35 * MM, bevelSize: 0.35 * MM, bevelSegments: 2, curveSegments: 20 });
    g.translate(0, 0, (-d / 2) * MM);
    return g;
  };
  /** a cylinder key, hole at the origin, blade down -y, cut teeth on +x */
  const yale = (teeth: number[]) => {
    const sh = new THREE.Shape();
    const P = (x: number, y: number) => sh.lineTo(x * MM, y * MM);
    sh.moveTo(3.5 * MM, -15.5 * MM);
    sh.absellipse(0, -6 * MM, 11 * MM, 10 * MM, -1.247, Math.PI + 1.247, false);
    [[-3.5, -15.5], [-5, -17.5], [-5, -19], [-3.5, -19], [-3.5, -46], [-1.5, -49], [1.5, -49], [3.5, -46.5]].forEach(([x, y]) => P(x, y));
    teeth.forEach((d, k) => (P(3.5 - d, -44 + k * 3.6), P(3.5 - d, -42.6 + k * 3.6), P(3.5, -41 + k * 3.6)));
    [[3.5, -19], [5, -19], [5, -17.5], [3.5, -15.5]].forEach(([x, y]) => P(x, y));
    const hole = new THREE.Path();
    hole.absarc(0, -2.6 * MM, 2.4 * MM, 0, Math.PI * 2, true);
    sh.holes.push(hole);
    return ext(sh, 2.1);
  };
  /** the old lever key: a round bow, a long shank, a notched bit */
  const lever = () => {
    const g = new THREE.Group();
    const bow = new THREE.Mesh(new THREE.TorusGeometry(8.5 * MM, 1.9 * MM, 10, 32), ironK);
    bow.position.y = -10 * MM;
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(3.2 * MM, 3.2 * MM, 4 * MM, 16), ironK);
    collar.position.y = -21 * MM;
    const shank = new THREE.Mesh(new THREE.CylinderGeometry(2.2 * MM, 2.4 * MM, 50 * MM, 16), ironK);
    shank.position.y = -48 * MM;
    const tip = new THREE.Mesh(new THREE.SphereGeometry(2.2 * MM, 12, 8), ironK);
    tip.position.y = -73 * MM;
    const bs = new THREE.Shape();
    bs.moveTo(1.5 * MM, -60 * MM);
    [[11, -60], [11, -62], [8.5, -62], [8.5, -64], [11, -64], [11, -67], [7, -67], [7, -69], [11, -69], [11, -72], [1.5, -72]].forEach(([x, y]) => bs.lineTo(x * MM, y * MM));
    const bit = new THREE.Mesh(ext(bs, 2.4), ironK);
    g.add(bow, collar, shank, tip, bit);
    return g;
  };
  const brassKey = new THREE.Mesh(yale([1.2, 2.4, 0.8, 2.0, 1.4, 2.6, 1.0]), MAT.brass);
  const nickelKey = new THREE.Mesh(yale([2.2, 0.9, 1.8, 2.6, 1.1, 1.9, 0.7]), nickel);
  nickelKey.scale.setScalar(0.88);
  const oldKey = lever();
  for (const [k, a, rest, push, dz] of [
    [brassKey, -0.45, 0.55, 30, -2.4],
    [nickelKey, 0.4, -0.35, 24, 2.4],
    [oldKey, 0.0, 0.05, 36, 0],
  ] as const) {
    const pivot = new THREE.Group();
    pivot.position.set(Math.sin(a) * R, R - Math.cos(a) * R, dz * MM);
    pivot.rotation.z = rest; // fanned out where they lie; they fall to hang when she lifts the ring
    pivot.userData.swing = push;
    k.rotation.y = a * 0.6;
    pivot.add(k);
    keys.add(pivot);
  }
  keys.traverse((o) => void ((o as THREE.Mesh).isMesh && (o.castShadow = true)));
  if (MA) {
    keys.visible = false;
    // the back of Ma's photograph: brown paper, and her old room key taped across it
    const back = new THREE.Group();
    const kraft = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.5), new THREE.MeshStandardMaterial({ color: '#b08550', roughness: 0.95 }));
    kraft.rotation.y = Math.PI;
    kraft.position.z = -0.0128;
    maPhoto.add(kraft);
    const k = lever();
    k.scale.setScalar(1.7);
    k.rotation.z = 0.5;
    k.position.set(0.04, 0.09, -0.017);
    const tape = new THREE.MeshStandardMaterial({ color: '#efe8d2', roughness: 0.6, transparent: true, opacity: 0.75 });
    for (const [x, y, r] of [[0.058, 0.055, -0.55], [0.092, -0.01, -0.45]]) {
      const tp = new THREE.Mesh(new THREE.PlaneGeometry(0.07, 0.022), tape);
      tp.rotation.set(0, Math.PI, r);
      tp.position.set(x, y, -0.0215);
      back.add(tp);
    }
    back.add(k);
    maPhoto.add(back);
    backKey = back;
  }
  // on the shelf: lying flat, fanned, the keys toward the room
  keys.position.set(2.05, 0.872, -1.58);
  keys.rotation.set(-Math.PI / 2, 0, 0.5);
  world.add(keys);
  things3.keys = keys;
  thing({
    id: 'shrine',
    at: new THREE.Vector3(1.85, 1.3, -1.65),
    r: 0.28,
    when: () => MA || st.keys, // (her keys lie in front of it: those first)
    verb: () => 'LOOK AT THE SHRINE',
    use: () => inspect(shrinePhoto, 'They garlanded her photograph the year after. I never light this lamp. Somebody lit it tonight.'),
  });
  thing({
    id: 'keys',
    at: new THREE.Vector3(2.05, 0.9, -1.55),
    r: 0.14,
    when: () => !st.keys,
    verb: () => 'PICK UP THE KEYS',
    use: () =>
      (jingle(),
      inspect(keys, 'My keys. On her shelf. I didn’t put them here.', {
        onClose: () => {
          st.keys = true;
          keys.visible = false;
          sfx.cassette();
          objective('Open the front door');
        },
      })),
  });

  // ── the kitchen: two cups set out, the tap that will not stop ──
  for (const [n, x] of [
    ['Cup01', -4.62],
    ['Cup02', -4.42],
  ] as const)
    prop(n, x, -3.75, [0, 1], { y: top('Kitchen01', 0.84), solid: false });
  prop('Kettle', -2.62, -3.78, [0, 1], { y: top('Stove01', 1.2), solid: false });
  prop('Plate_stack_dirty', -3.96, -3.75, [0, 1], { y: top('Kitchen01', 0.84), solid: false });
  thing({
    id: 'cups',
    at: new THREE.Vector3(-4.52, 0.92, -3.75),
    r: 0.2,
    verb: () => 'LOOK AT THE CUPS',
    use: () => think('Two cups out. I only ever take down one. That one was hers.'),
  });
  thing({
    id: 'tap',
    at: new THREE.Vector3(-3.37, 0.99, -3.95),
    r: 0.25,
    verb: () => (st.tap ? 'THE TAP' : 'TURN OFF THE TAP'),
    use: () => {
      sfx.handle();
      st.tap = true;
      think('It’s off. It’s still dripping.');
    },
  });
  thing({ id: 'fridge', at: new THREE.Vector3(-2.06, 0.6, -2.1), r: 0.4, verb: () => 'THE FRIDGE', use: () => think('Its hum is the only thing in this flat that sounds alive.') });

  // ── the bathroom ──
  thing({
    id: 'comb',
    at: new THREE.Vector3(0.42, 1.6, -2.6),
    r: 0.3,
    verb: () => 'LOOK AT THE SHELF',
    use: () => think('Her comb. There’s still a long grey hair in it. Twenty-seven years.'),
  });

  // ── the front room: her desk and her deck, the telephone, the TV left on ──
  const deck = recorderSrc.clone(true);
  deck.traverse((o) => void ((o as THREE.Mesh).isMesh && ((o.castShadow = true), (o.receiveShadow = true))));
  deck.position.set(4.8, top('Table01', 0.73), 0.75);
  deck.rotation.y = -Math.PI / 2;
  world.add(deck);
  for (let i = 0; i < 6; i++) {
    const t = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.017, 0.07), new THREE.MeshStandardMaterial({ color: i % 2 ? '#202326' : '#3a2c22', roughness: 0.4 }));
    t.position.set(4.55 + (i % 3) * 0.012, top('Table01', 0.73) + 0.009 + Math.floor(i / 3) * 0.018, 1.2 - (i % 3) * 0.13);
    t.rotation.y = 0.2 * Math.sin(i * 7);
    t.castShadow = true;
    world.add(t);
  }
  thing({
    id: 'desk',
    at: new THREE.Vector3(4.7, 0.95, 1.0),
    r: 0.45,
    when: () => !st.cassette,
    verb: () => 'LOOK AT THE DESK',
    use: () => think('Other people’s tapes. Other people’s voices. I clean them up for a living.'),
  });
  thing({
    id: 'deck',
    at: new THREE.Vector3(4.8, top('Table01', 0.73) + 0.08, 0.75),
    r: 0.3,
    when: () => !MA && st.cassette && !insp && st.endAt < 0,
    verb: () => 'PLAY THE CASSETTE',
    use: () => {
      // in, the door shut on it, PLAY: and at once the fade into the tape's cutscene (no wait)
      sfx.insert();
      setTimeout(() => sfx.shut(), 350);
      setTimeout(() => (sfx.play(), (st.tapeAt = now())), 700);
      st.endAt = now() + 1.3;
      st.fadeFor = 1.2;
      objective('');
    },
  });
  prop('Telephone01', 0.32, 1.0, [1, 0], { y: top('Chair03', 0.46), solid: false });
  thing({
    id: 'phone',
    at: new THREE.Vector3(0.32, 0.55, 1.0),
    r: 0.25,
    verb: () => 'THE TELEPHONE',
    use: () => think('Who would I even call at 3:14 in the morning?'),
  });
  // the TV, left on, snow on its screen, its light flickering over the room
  const tvm = placed.get('Television01');
  const tvb = tvm ? new THREE.Box3().setFromObject(tvm) : null;
  const snow = document.createElement('canvas');
  snow.width = 128;
  snow.height = 96;
  const snowTex = new THREE.CanvasTexture(snow);
  snowTex.colorSpace = THREE.SRGBColorSpace;
  // the snow skins the TV's own curved glass: raycast a grid at its front, keep the cells that bulge past the bezel
  const screen = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ color: '#000', emissive: '#ffffff', emissiveMap: snowTex, emissiveIntensity: 1.6, roughness: 0.15 }));
  if (tvm && tvb) {
    tvm.updateMatrixWorld(true);
    const N = 64, rc = new THREE.Raycaster(), hits: (THREE.Vector3 | null)[] = [];
    for (let i = 0; i <= N; i++)
      for (let j = 0; j <= N; j++) {
        rc.set(new THREE.Vector3(tvb.max.x + 1, tvb.min.y + ((tvb.max.y - tvb.min.y) * i) / N, tvb.min.z + ((tvb.max.z - tvb.min.z) * j) / N), new THREE.Vector3(-1, 0, 0));
        hits.push(rc.intersectObject(tvm, true)[0]?.point ?? null);
      }
    const maxX = Math.max(...hits.map((p) => (p ? p.x : -1e9)));
    const on = hits.map((p) => !!p && p.x > maxX - 0.025);
    const pts = hits.filter((_, k) => on[k]) as THREE.Vector3[];
    const y0 = Math.min(...pts.map((p) => p.y)), y1 = Math.max(...pts.map((p) => p.y));
    const z0 = Math.min(...pts.map((p) => p.z)), z1 = Math.max(...pts.map((p) => p.z));
    const pos: number[] = [], uv: number[] = [];
    const v = (k: number) => {
      const p = hits[k]!;
      pos.push(p.x + 0.002, p.y, p.z);
      uv.push((z1 - p.z) / (z1 - z0), (p.y - y0) / (y1 - y0));
    };
    for (let i = 0; i < N; i++)
      for (let j = 0; j < N; j++) {
        const a = i * (N + 1) + j, b = a + 1, c = a + N + 1, d = c + 1;
        if (on[a] && on[b] && on[c] && on[d]) [a, b, d, a, d, c].forEach(v);
      }
    screen.geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    screen.geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    screen.geometry.computeVertexNormals();
    screen.geometry.computeBoundingSphere();
    screen.position.set(0, 0, 0);
    (screen.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
  }
  world.add(screen);
  screen.geometry.computeBoundingBox();
  const tvAt = tvb ? screen.geometry.boundingBox!.getCenter(new THREE.Vector3()) : new THREE.Vector3(0.47, 1.08, 2.3);
  const tvLight = new THREE.PointLight('#a8c8ff', 1.1, 6, 1.6);
  tvLight.position.copy(tvAt).add(new THREE.Vector3(0.4, 0, 0));
  scene.add(tvLight);
  things3.tvScreen = screen;
  things3.tvLight = tvLight;
  thing({
    id: 'tv',
    at: tvAt.clone(),
    r: 0.4,
    verb: () => (st.tv ? 'SWITCH OFF THE TV' : 'THE TV'),
    use: () => {
      if (!st.tv) return think('Dead. Good.');
      st.tv = false;
      sfx.handle();
      think('I didn’t leave it on. I don’t even watch it.');
    },
  });

  // ── the front door: the peephole, the door ──
  thing({
    id: 'peep',
    at: new THREE.Vector3(5.12, 1.55, -0.7),
    r: 0.12,
    when: () => !st.open && !st.peeped && !st.keys, // (once: after that the door is what she wants)
    verb: () => 'LOOK THROUGH THE PEEPHOLE',
    use: () => {
      peepAt = now();
      st.peeped = true;
    },
  });
  thing({
    id: 'door',
    at: new THREE.Vector3(5.12, 1.05, -0.4),
    r: 0.4,
    when: () => !st.open,
    verb: () => (st.keys ? 'UNLOCK THE DOOR' : 'OPEN THE DOOR'),
    use: () => {
      if (!st.keys) {
        sfx.handle();
        rattle();
        st.tried = true;
        think('Locked. And the keys aren’t on the hook.', 3.6);
        objective('The door is locked. Find the keys.');
        return;
      }
      unlock();
    },
  });

  // ── the cassette, on the landing's floor at the threshold ──
  const cas = cassetteSrc.clone(true);
  cas.traverse((o) => void ((o as THREE.Mesh).isMesh && (o.castShadow = true)));
  const label = handLabel();
  const paper = new THREE.Mesh(new THREE.PlaneGeometry(0.086, 0.0175 * 2.2), new THREE.MeshStandardMaterial({ map: label, roughness: 0.8 }));
  paper.position.set(0, 0.012, 0.00415);
  cas.add(paper);
  const casG = new THREE.Group();
  casG.add(cas);
  // lying flat, its label up, turned a little
  cas.rotation.x = -Math.PI / 2;
  casG.position.set(5.48, 0.008, -0.62);
  casG.visible = !MA;
  casG.rotation.y = 0.5;
  world.add(casG);
  things3.cassette = casG;
  thing({
    id: 'cassette',
    at: new THREE.Vector3(5.48, 0.05, -0.62),
    r: 0.26,
    when: () => st.open && !st.cassette,
    verb: () => 'PICK UP THE CASSETTE',
    use: () => {
      st.cassette = true;
      sfx.cassette();
      inspect(casG, null, { hold: true });
      casG.visible = false;
      setTimeout(() => speak('d_n_haater', 'এটা... মায়ের হাতের লেখা।', 'This is... Ma’s handwriting.', 5), 1700);
      objective('');
      // then she lowers it, and goes to her deck
      setTimeout(() => {
        if (insp) insp.hold = false;
        closeInspect();
        objective('Play the cassette on your deck');
      }, 7200);
    },
  });

  if (MA) {
    chairSeat(new THREE.Vector3(4.0, 0.55, 1.0), 3.95, 1.0, [1, 0]);
    maRoom();
  }
  // shadows once, with everything in its place
  for (const l of [...moons, bulb, landing]) l.shadow.needsUpdate = true;
  if (maTube) maTube.shadow.needsUpdate = true;
}

/* ───────────────────────────── Ma's Room ───────────────────────────── */

const lit = () => st.lightAt >= 0 && now() - st.lightAt > 3.4;
const lockEl = document.getElementById('lock');
const codeEl = document.getElementById('code') as HTMLInputElement | null;
function lockOn() {
  return !!lockEl?.classList.contains('on');
}
function closeLock() {
  lockEl?.classList.remove('on');
  closeInspect();
}
/** what moves in her mother's room and her own: the cupboard's two doors, the drawers, the briefcase's lid */
const anim: { o: THREE.Object3D; k: 'ry' | 'rx' | 'z'; to: number }[] = [];
function ease(dt: number) {
  const f = 1 - Math.exp(-dt * 4);
  for (const a of anim) {
    if (a.k === 'ry') a.o.rotation.y += (a.to - a.o.rotation.y) * f;
    else if (a.k === 'rx') a.o.rotation.x += (a.to - a.o.rotation.x) * f;
    else a.o.position.z += (a.to - a.o.position.z) * f;
  }
}
const click = (f = 2400, k = 0.25) => audio.ctx && audio.burst(audio.ctx.currentTime, 0.02, k, { type: 'bandpass', f, q: 4 }, audio.buses.effects);
let scopeTrace: THREE.Texture | null = null;

function openMa() {
  sfx.handle();
  if (audio.ctx) audio.burst(audio.ctx.currentTime + 0.3, 0.06, 0.35, { type: 'bandpass', f: 900, q: 3 }, audio.buses.effects);
  st.maOpen = true;
  setTimeout(() => {
    doors.ma.to = doors.ma.open;
    creak(2.6);
  }, 700);
  setTimeout(() => think('Twenty-seven years. It smells of dust... and warm wires.', 4), 2600);
  setTimeout(() => st.lightAt < 0 && objective('Turn on the light'), 3400);
}

function maStory(u: number, dt: number) {
  ease(dt);
  if (scopeTrace) scopeTrace.offset.x = (now() * 0.15) % 1;
  if (u > 1.8 && !st.cues.has('ma0')) {
    st.cues.add('ma0');
    think('Ma kept every recording she ever made. If there is a map to Nishipur Junction, it is in her room.', 5.5);
    setTimeout(() => objNow || objective('Get into Ma’s room'), 1500);
  }
  if (st.maOpen && st.lightAt < 0 && pl.z < -1.75 && !st.cues.has('dark')) {
    st.cues.add('dark');
    think('I can’t see a thing. The switch... it was by the door.', 4);
  }
}

/** her mother's room, the small cupboard by her almirah, the photograph in it, the briefcase, the map */
function maRoom() {
  const mat = (color: string, roughness = 0.6, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
  const add = (parent: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => {
    const o = new THREE.Mesh(g, m);
    o.position.set(x, y, z);
    o.castShadow = o.receiveShadow = true;
    parent.add(o);
    return o;
  };
  const sheet = (map: THREE.Texture, w: number, h: number, at: THREE.Vector3, ry: number) => {
    const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map, roughness: 0.85 }));
    o.position.copy(at);
    o.rotation.y = ry;
    o.receiveShadow = true;
    world.add(o);
    return o;
  };
  const N = MA_N + T / 2; // the north wall's face
  /** move a drawer (or anything) toward `to`, replacing what it was moving toward */
  const moveTo = (o: THREE.Object3D, k: 'ry' | 'rx' | 'z', to: number) => {
    const a = anim.find((q) => q.o === o && q.k === k);
    if (a) a.to = to;
    else anim.push({ o, k, to });
  };

  // ── her desk along the north wall, her chair, her lamp ──
  const DX = 2.5;
  const DZ = N + 0.42;
  prop('Table02', DX, DZ, [0, 1]);
  prop('Chair01', DX, DZ + 0.8, [0, -1]);
  const dt = top('Table02', 0.835);
  prop('Light01_table', DX + 0.8, N + 0.2, [0, 1], { y: dt, solid: false });
  chairSeat(new THREE.Vector3(DX, 0.55, DZ + 0.8), DX, DZ + 0.84, [0, -1], () => st.maOpen);
  // her tape deck, the oscilloscope (left on, a green trace breathing in the dark), the mixing desk and her headphones
  const reel = reelDeck();
  reel.position.set(1.86, dt, DZ + 0.03);
  reel.rotation.y = 0.06;
  world.add(reel);
  const trace = paintTex(256, 192, (c, W, Hh) => {
    c.fillStyle = '#020a04';
    c.fillRect(0, 0, W, Hh);
    c.strokeStyle = 'rgba(80,200,120,0.25)';
    c.lineWidth = 1;
    for (let i = 1; i < 8; i++) (c.beginPath(), c.moveTo((W * i) / 8, 0), c.lineTo((W * i) / 8, Hh), c.stroke());
    for (let i = 1; i < 6; i++) (c.beginPath(), c.moveTo(0, (Hh * i) / 6), c.lineTo(W, (Hh * i) / 6), c.stroke());
    c.strokeStyle = '#7dffa8';
    c.lineWidth = 3;
    c.beginPath();
    for (let x = 0; x <= W; x++) {
      const p = (x / W) * Math.PI * 2;
      c.lineTo(x, Hh / 2 + Math.sin(p * 3) * 26 * Math.sin(p) + Math.sin(p * 17) * 6);
    }
    c.stroke();
  });
  trace.wrapS = THREE.RepeatWrapping;
  scopeTrace = trace;
  const osc = scope(trace);
  osc.position.set(2.45, dt, DZ - 0.07);
  osc.rotation.y = -0.05;
  world.add(osc);
  const scopeGlow = new THREE.PointLight('#5dff8e', 0.35, 1.6, 1.6);
  scopeGlow.position.set(2.39, dt + 0.15, DZ + 0.28);
  scene.add(scopeGlow);
  const mix = mixer();
  mix.position.set(3.02, dt, DZ + 0.1);
  mix.rotation.y = -0.12;
  world.add(mix);
  // their leads: over the desk's back edge, down behind it, along the skirting to the wall socket
  for (const o of [reel, osc, mix]) o.updateMatrixWorld(true);
  const W = (o: THREE.Object3D, p: THREE.Vector3) => o.localToWorld(p.clone());
  const sock = new THREE.Vector3(1.3, 0.32, N);
  const socket = new THREE.Group();
  add(socket, new THREE.BoxGeometry(0.16, 0.1, 0.014), mat('#d9d2c2', 0.45), 0, 0, 0.007);
  for (const x of [-0.04, 0.04]) add(socket, new THREE.BoxGeometry(0.034, 0.05, 0.05), mat('#121212', 0.5), x, -0.004, 0.035);
  socket.position.copy(sock);
  world.add(socket);
  const backEdge = N + 0.03;
  const down = (from: THREE.Vector3, plugX: number) => [
    new THREE.Vector3(from.x, dt + 0.012, backEdge),
    new THREE.Vector3(from.x + 0.02, dt - 0.08, N + 0.025),
    new THREE.Vector3(from.x + 0.05, 0.25, N + 0.03),
    new THREE.Vector3(from.x - 0.05, 0.012, N + 0.05),
    new THREE.Vector3((from.x + plugX) / 2, 0.01, N + 0.06),
    new THREE.Vector3(plugX, 0.04, N + 0.05),
    new THREE.Vector3(plugX, sock.y - 0.03, N + 0.06),
  ];
  const deckPort = W(reel, reel.userData.port);
  world.add(cable([deckPort, deckPort.clone().add(new THREE.Vector3(0, -0.01, -0.03)), ...down(deckPort, sock.x - 0.04)]));
  const mixPorts = (mix.userData.ports as THREE.Vector3[]).map((p) => W(mix, p));
  world.add(cable([mixPorts[2], mixPorts[2].clone().add(new THREE.Vector3(0, 0, -0.04)), ...down(mixPorts[2], sock.x + 0.04)]));
  world.add(cable([deckPort.clone().add(new THREE.Vector3(0.03, 0, 0)), new THREE.Vector3(deckPort.x + 0.1, dt + 0.01, backEdge), new THREE.Vector3((deckPort.x + mixPorts[0].x) / 2, dt + 0.012, backEdge + 0.01), new THREE.Vector3(mixPorts[0].x, dt + 0.01, mixPorts[0].z - 0.05), mixPorts[0]], 0.003, '#2a1d12'));
  // the scope's probe leads, out of its front and round to the mixer's inputs
  (osc.userData.ports as THREE.Vector3[]).forEach((p, i) => {
    const a = W(osc, p);
    const b = mixPorts[i];
    world.add(
      cable([
        a,
        a.clone().add(new THREE.Vector3(0, -0.05, 0.05)),
        new THREE.Vector3(a.x + 0.04 + i * 0.02, dt + 0.006, a.z + 0.14 + i * 0.03),
        new THREE.Vector3(b.x - 0.26, dt + 0.006, b.z + 0.36),
        new THREE.Vector3(b.x - 0.26, dt + 0.006, b.z - 0.04),
        new THREE.Vector3(b.x, b.y, b.z - 0.04),
        b,
      ], 0.0028, i ? '#3a1612' : '#101214'),
    );
  });
  // the microphone on its boom in the middle of the room, aimed at nothing
  const micG = microphone();
  micG.position.set(3.78, 0, -2.95);
  world.add(micG);
  micG.updateMatrixWorld(true);
  solids.push({ x0: 3.55, x1: 4.01, z0: -3.2, z1: -2.7 });
  const micHead = W(micG, micG.userData.head);

  // ── the wall over her desk: everything she found about Nishipur Junction, threaded to its name ──
  const wallG = researchWall();
  wallG.position.set(DX + 0.05, 0, N + 0.001);
  world.add(wallG);
  const spectroAt = (wallG.userData.spectro as THREE.Vector3).clone().add(wallG.position);

  // ── the west wall: a low shelf of reel boxes, her notice board over it, archive boxes in the corner ──
  const SZ = -3.55;
  prop('Bookshelf02', 0.97, SZ, [1, 0]);
  const shelfTop = top('Bookshelf02', 0.54);
  for (let i = 0; i < 14; i++) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.022, 0.19), mat(i % 3 ? '#d8cfb8' : '#c4b48c', 0.8));
    b.position.set(0.97 + (i % 2) * 0.01, shelfTop + 0.011 + Math.floor(i / 7) * 0.023, SZ - 0.5 + (i % 7) * 0.17);
    b.rotation.y = Math.sin(i * 3.3) * 0.1;
    b.castShadow = true;
    world.add(b);
  }
  prop('Box_paper01a', 0.98, N + 0.45, [1, 0.2]);
  prop('Box_paper01a', 1.0, N + 0.47, [1, -0.1], { y: top('Box_paper01a', 0.3), solid: false });
  const board = paintTex(1100, 750, (c, W, Hh) => {
    c.fillStyle = '#8a6a44';
    c.fillRect(0, 0, W, Hh);
    for (let i = 0; i < 4000; i++) {
      c.fillStyle = Math.random() < 0.5 ? 'rgba(60,40,20,0.25)' : 'rgba(170,130,90,0.25)';
      c.fillRect(Math.random() * W, Math.random() * Hh, 2, 2);
    }
    const note = (x: number, y: number, w: number, h: number, r: number, bg: string, lines: string[], size = 26, ink = '#1d2a6e') => {
      c.save();
      c.translate(x, y);
      c.rotate(r);
      c.fillStyle = 'rgba(0,0,0,0.3)';
      c.fillRect(6, 6, w, h);
      c.fillStyle = bg;
      c.fillRect(0, 0, w, h);
      c.fillStyle = ink;
      c.font = `${size}px "Segoe Print", "Comic Sans MS", cursive`;
      lines.forEach((l, k) => c.fillText(l, 14, 44 + k * size * 1.4));
      c.fillStyle = '#b3201a';
      c.beginPath();
      c.arc(w / 2, 10, 7, 0, Math.PI * 2);
      c.fill();
      c.restore();
    };
    note(40, 40, 330, 250, -0.04, '#efe8d4', ['STATIONS (E. Rly)', 'Sealdah ✗  Howrah ✗', 'Bandel ✗  Naihati ✗', 'Nishipur Jn — ?'], 25);
    note(410, 60, 300, 190, 0.05, '#f3e7a6', ['heard at 3:14 —', '"platform zero"', 'on every tape.'], 28);
    note(740, 40, 320, 260, -0.03, '#efe8d4', ['Not in the', 'Railway Time Table', '1962, 1975, 1988.', 'Not on any map.'], 27);
    note(90, 360, 380, 300, 0.03, '#e6e0cf', ['the voices on the', 'platform are not', 'the dead. They are', 'the ones it kept.'], 28, '#5a1410');
    note(520, 330, 260, 150, -0.06, '#d9c79a', ['TICKET', 'to: NISHIPUR JN', 'fare: —'], 26, '#2a2a2a');
    note(800, 380, 260, 260, 0.04, '#efe8d4', ['Aditi —', 'if I don’t', 'come back,', 'don’t follow.'], 26, '#1d2a6e');
    c.strokeStyle = '#b3201a';
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(205, 50);
    c.lineTo(650, 345);
    c.lineTo(560, 70);
    c.stroke();
  });
  const boardMesh = new THREE.Group();
  add(boardMesh, new THREE.BoxGeometry(1.14, 0.79, 0.03), MAT.woodLight, 0, 0, -0.016);
  add(boardMesh, new THREE.PlaneGeometry(1.1, 0.75), new THREE.MeshStandardMaterial({ map: board, roughness: 0.9 }), 0, 0, 0.0005);
  boardMesh.position.set(0.71, 1.55, SZ);
  boardMesh.rotation.y = Math.PI / 2;
  world.add(boardMesh);

  // ── the tape rack: a tall cabinet of labelled reels against the prayer niche's back (behind it, not through it) ──
  box(1.15, 2.45, 0, 1.95, -2.02, -1.81, MAT.wood);
  const rack = paintTex(780, 1170, (c, W) => {
    c.fillStyle = '#20150d';
    c.fillRect(0, 0, W, 1170);
    for (let r = 0; r < 6; r++) {
      c.fillStyle = '#3b2618';
      c.fillRect(0, r * 195 + 180, W, 15);
      for (let i = 0; i < 26; i++) {
        const x = 10 + i * 29;
        c.fillStyle = ['#d8cfb8', '#c4b48c', '#e8e0cc', '#a99c7c'][(i * 7 + r) % 4];
        c.fillRect(x, r * 195 + 22, 25, 158);
        c.fillStyle = 'rgba(30,30,80,0.7)';
        c.fillRect(x + 6, r * 195 + 40, 13, 60 + ((i * 13 + r * 5) % 50));
      }
    }
  });
  sheet(rack, 1.3, 1.91, new THREE.Vector3(1.8, 0.975, -2.025), Math.PI);

  // ── the light switch by the door ──
  const sw = new THREE.Group();
  add(sw, new THREE.BoxGeometry(0.12, 0.17, 0.015), mat('#d9d2c2', 0.4), 0, 0, 0);
  for (const y of [0.035, -0.035]) add(sw, new THREE.BoxGeometry(0.025, 0.04, 0.02), mat('#1b1412', 0.4), 0, y, 0.01);
  sw.position.set(4.45, 1.3, -1.49);
  sw.rotation.y = Math.PI;
  world.add(sw);

  // ── the cupboard in the corner (against the east wall, facing her tube light), its two doors, and on its
  //    shelf her briefcase ──
  const cx0 = 4.6; // its front
  const cx1 = 5.12;
  const cz0 = N;
  const cz1 = N + 0.85;
  const cz = (cz0 + cz1) / 2;
  box(cx0, cx1, 0, 1.9, cz0, cz0 + 0.03, MAT.woodLight);
  box(cx0, cx1, 0, 1.9, cz1 - 0.03, cz1, MAT.woodLight);
  box(cx0, cx1, 1.87, 1.9, cz0, cz1, MAT.woodLight);
  box(cx0, cx1, 0, 0.08, cz0, cz1, MAT.woodLight);
  box(cx0 + 0.02, cx1, 0.92, 0.95, cz0, cz1, MAT.woodLight);
  box(cx1 - 0.02, cx1, 0, 1.9, cz0, cz1, MAT.wood);
  solids.push({ x0: cx0 - 0.02, x1: cx1, z0: cz0, z1: cz1 + 0.05 });
  const leafW = (cz1 - cz0) / 2;
  const cupDoors: THREE.Group[] = [];
  for (const s of [1, -1]) {
    const g = new THREE.Group();
    g.position.set(cx0 - 0.012, 0.04, s > 0 ? cz0 : cz1);
    add(g, new THREE.BoxGeometry(0.02, 1.84, leafW - 0.005), MAT.wood, 0, 0.92, (s * leafW) / 2);
    add(g, new THREE.BoxGeometry(0.006, 1.6, leafW - 0.09), MAT.woodLight, -0.012, 0.92, (s * leafW) / 2);
    add(g, new THREE.SphereGeometry(0.014, 12, 10), MAT.brass, -0.025, 1.0, s * (leafW - 0.05));
    world.add(g);
    cupDoors.push(g);
  }
  const { group: brief, lid: lidPivot } = briefcase();
  brief.position.set((cx0 + cx1) / 2 + 0.02, 0.95, cz);
  brief.rotation.y = -Math.PI / 2;
  world.add(brief);
  // the map, folded inside it
  add(brief, new THREE.BoxGeometry(0.34, 0.008, 0.24), mat('#d8ccaa', 0.9), 0, 0.06, 0);
  const mapGeo = new THREE.PlaneGeometry(0.71, 0.4, 36, 18);
  {
    // its folds: down the middle and in thirds across, the paper standing a little proud between them
    const p = mapGeo.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const y = p.getY(i);
      const tri = (v: number, per: number) => Math.abs(((v / per) % 2 + 2) % 2 - 1);
      p.setZ(i, 0.012 * (Math.abs(x) / 0.355) + 0.004 * tri(y + 0.2, 0.4 / 3));
    }
    mapGeo.computeVertexNormals();
  }
  const mapG = new THREE.Group();
  add(mapG, mapGeo, new THREE.MeshStandardMaterial({ map: mapTex(), roughness: 0.88, side: THREE.DoubleSide }), 0, 0, 0);

  // ── her bedroom: the small cupboard by the almirah, three drawers; only the middle one opens, the photograph in it ──
  const chest = new THREE.Group();
  const dw = 0.6;
  const dd = 0.42;
  add(chest, new THREE.BoxGeometry(dw, 0.04, dd), MAT.woodLight, 0, 0.84, 0);
  add(chest, new THREE.BoxGeometry(0.03, 0.82, dd), MAT.woodLight, -dw / 2 + 0.015, 0.41, 0);
  add(chest, new THREE.BoxGeometry(0.03, 0.82, dd), MAT.woodLight, dw / 2 - 0.015, 0.41, 0);
  add(chest, new THREE.BoxGeometry(dw, 0.82, 0.02), MAT.wood, 0, 0.41, -dd / 2 + 0.01);
  add(chest, new THREE.BoxGeometry(dw, 0.06, dd), MAT.wood, 0, 0.03, 0);
  chest.position.set(-1.98, 0, 0.08 + dd / 2);
  world.add(chest);
  solids.push({ x0: -2.3, x1: -1.66, z0: 0.08, z1: 0.08 + dd + 0.02 });
  // (bottom to top)
  const drawers: THREE.Group[] = [];
  for (let i = 0; i < 3; i++) {
    const g = new THREE.Group();
    add(g, new THREE.BoxGeometry(dw - 0.07, 0.23, 0.02), MAT.wood, 0, 0.115, dd / 2 - 0.01);
    add(g, new THREE.SphereGeometry(0.016, 12, 10), MAT.brass, 0, 0.13, dd / 2 + 0.012);
    // a keyhole under the knob of the two that are locked
    if (i !== 1) add(g, new THREE.CylinderGeometry(0.006, 0.006, 0.004, 12), MAT.brass, 0, 0.08, dd / 2 + 0.001).rotation.x = Math.PI / 2;
    add(g, new THREE.BoxGeometry(dw - 0.1, 0.012, dd - 0.06), MAT.woodLight, 0, 0.02, 0);
    for (const s of [-1, 1]) add(g, new THREE.BoxGeometry(0.012, 0.15, dd - 0.06), MAT.woodLight, (s * (dw - 0.11)) / 2, 0.09, 0);
    add(g, new THREE.BoxGeometry(dw - 0.1, 0.15, 0.012), MAT.woodLight, 0, 0.09, -dd / 2 + 0.03);
    g.position.set(0, 0.08 + i * 0.25, 0);
    chest.add(g);
    drawers.push(g);
  }
  // in the middle one, the photograph (her hand under the print)
  const photoMat = new THREE.MeshStandardMaterial({ color: '#7a7266', roughness: 0.7 });
  const famG = new THREE.Group();
  add(famG, new THREE.PlaneGeometry(0.15, 0.245), photoMat, 0, 0, 0);
  famG.rotation.set(-Math.PI / 2, 0, 0.25);
  famG.position.set(0.02, 0.028, 0.01);
  drawers[1].add(famG);
  familyPhoto(renderer, paintTex)
    .then((map) => {
      photoMat.map = map;
      photoMat.color.set('#ffffff');
      photoMat.needsUpdate = true;
    })
    .catch((e) => console.warn('[night] the family photograph', e));

  // ── things to look at ──
  const dark = () => st.maOpen && !lit();
  thing({
    id: 'switch',
    at: new THREE.Vector3(4.45, 1.3, -1.5),
    r: 0.18,
    when: () => st.maOpen && st.lightAt < 0,
    verb: () => 'TURN ON THE LIGHT',
    use: () => {
      click(3200, 0.4);
      st.lightAt = now();
      objective('');
      setTimeout(() => speak('mr_a_jol', 'জ্বল... প্লিজ, জ্বল।', 'Come on... please, come on.', 3), 900);
      setTimeout(() => {
        think('Older than me, this tube. Like everything in here.', 3.6);
        if (!st.cupOpen) objective('Search Ma’s room');
      }, 5200);
    },
  });
  thing({
    id: 'scope',
    at: W(osc, new THREE.Vector3(-0.06, 0.15, 0.2)),
    r: 0.22,
    when: () => st.maOpen,
    verb: () => 'THE OSCILLOSCOPE',
    use: () => think(dark() ? 'It’s on. Who leaves a scope on for twenty-seven years?' : 'A voice has a shape. Ma taught me that. She said some shapes don’t come out of a throat.', 5),
  });
  const looks: [string, THREE.Vector3, number, string, string][] = [
    ['reel', W(reel, new THREE.Vector3(0, 0.12, 0)), 0.26, 'THE REEL-TO-REEL', 'Her Akai. She would loop the same four seconds all night, slower and slower, until it said something.'],
    ['mixer', W(mix, new THREE.Vector3(0, 0.07, 0.03)), 0.24, 'THE MIXING DESK', 'Her headphones, where she put them down. “Hiss in, hiss out,” she said. “Listen to what is in between.”'],
    ['mic', micHead, 0.25, 'THE MICROPHONE', 'She recorded empty rooms. Hours of empty rooms. She said they were never empty.'],
    ['spectro', spectroAt, 0.5, 'THE PRINTOUTS', 'Spectrograms. The same band circled on every one. “Not us.”'],
    ['tapes', new THREE.Vector3(1.8, 1.2, -2.05), 0.55, 'THE TAPE RACK', 'Hundreds of reels. Every one dated, in her hand. The last one is the night she went.'],
    ['reelboxes', new THREE.Vector3(0.97, shelfTop + 0.05, SZ), 0.4, 'THE REEL BOXES', 'Howrah, platform 9. Sealdah, 3 a.m. Bandel. She went to every station alone, at night, with a microphone.'],
    ['research', new THREE.Vector3(DX + 0.05, 2.4, N), 0.42, 'NISHIPUR JUNCTION', 'Clippings, timetables, her photographs from every platform at three in the morning. Years of it. Every thread goes to one name.'],
  ];
  for (const [id, at, r, verb, said] of looks) thing({ id, at, r, when: lit, verb: () => verb, use: () => think(said, 5.5) });
  thing({
    id: 'board',
    at: new THREE.Vector3(0.72, 1.55, SZ),
    r: 0.5,
    when: lit,
    verb: () => 'THE NOTICE BOARD',
    use: () => inspect(boardMesh, 'Every station crossed out but one. And a note for me. She knew.', { size: 0.4 }),
  });
  thing({
    id: 'cupboard',
    at: new THREE.Vector3(cx0, 1.1, cz),
    r: 0.45,
    when: () => lit() && !st.cupOpen,
    verb: () => 'OPEN THE CUPBOARD',
    use: () => {
      st.cupOpen = true;
      creak(1.2);
      anim.push({ o: cupDoors[0], k: 'ry', to: -1.5 }, { o: cupDoors[1], k: 'ry', to: 1.6 });
      setTimeout(() => maTube && (maTube.shadow.needsUpdate = true), 1600); // (its light now falls inside)
      setTimeout(() => think('Her briefcase. She took it everywhere. Except that night.', 4.5), 900);
      setTimeout(() => objective('Open Ma’s briefcase'), 2000);
    },
  });
  thing({
    id: 'briefcase',
    at: new THREE.Vector3(cx0 + 0.12, 1.02, cz),
    r: 0.28,
    when: () => st.cupOpen && !st.solved,
    verb: () => 'OPEN THE BRIEFCASE',
    use: () => {
      inspect(brief, null, { pitch: 0.4, size: 0.2 });
      click(1500, 0.3);
      if (!st.lockSeen) {
        st.lockSeen = true;
        setTimeout(() => speak('mr_a_aat', 'আটটা সংখ্যা... কারো জন্মদিন? আমার? নাকি অন্য কারো?', 'Eight digits... a birthday? Mine? Or someone else’s?', 6), 600);
        setTimeout(() => st.solved || objective(st.knowDate ? 'Try the date on the briefcase' : 'Find the eight-digit code'), 6500);
      }
      setTimeout(() => {
        if (!insp || st.solved) return;
        document.exitPointerLock?.();
        lockEl?.classList.add('on');
        helpEl.classList.remove('on');
        if (codeEl) (codeEl.value = ''), codeEl.focus();
      }, 700);
    },
  });
  // the drawers: the top and bottom are locked; the middle one opens, and shuts again
  const drawerAt = (i: number) => new THREE.Vector3(-1.98, 0.21 + i * 0.25, 0.08 + dd);
  for (const i of [0, 2])
    thing({
      id: `drawer${i}`,
      at: drawerAt(i),
      r: 0.12,
      verb: () => (i ? 'TRY THE TOP DRAWER' : 'TRY THE BOTTOM DRAWER'),
      use: () => {
        click(420, 0.35);
        setTimeout(() => click(380, 0.3), 110);
        think('Locked.', 2);
      },
    });
  let midOpen = false;
  let midSeen = false;
  const midAt = drawerAt(1);
  thing({
    id: 'drawer1',
    at: midAt,
    r: 0.12,
    verb: () => (midOpen ? 'CLOSE THE MIDDLE DRAWER' : 'OPEN THE MIDDLE DRAWER'),
    use: () => {
      midOpen = !midOpen;
      click(500, 0.3);
      moveTo(drawers[1], 'z', midOpen ? 0.28 : 0);
      midAt.z = 0.08 + dd + (midOpen ? 0.28 : 0);
      if (midOpen && !midSeen) {
        midSeen = true;
        think('A photograph...', 4.5);
      }
    },
  });
  thing({
    id: 'family',
    at: new THREE.Vector3(-1.96, 0.38, 0.08 + dd / 2 + 0.28),
    r: 0.16,
    when: () => midOpen && drawers[1].position.z > 0.2,
    verb: () => 'LOOK AT THE PHOTOGRAPH',
    use: () => {
      inspect(famG, 'Ma and me. I must have been six. Under it, in her hand: “Aditi, born 14 · 03 · 1993.”', { size: 0.17, lift: 0.028 });
      if (st.knowDate) return;
      st.knowDate = true;
      setTimeout(() => speak('mr_a_choddo', 'চোদ্দ, তিন... তিনটে চোদ্দ। ওটা কখনো সময় ছিল না।', 'Fourteen, three... three-fourteen. It was never the time.', 6), 4600);
      if (st.lockSeen) setTimeout(() => st.solved || objective('Try the date on the briefcase'), 9000);
    },
  });

  // the code: wrong, a dull clack; right, the latches jump and the lid comes up on the map
  const shake = () => {
    codeEl!.classList.remove('bad');
    void codeEl!.offsetWidth;
    codeEl!.classList.add('bad');
  };
  const tryCode = () => {
    if (!codeEl) return;
    if (codeEl.value.length < 8) return shake();
    if (codeEl.value !== BORN) {
      click(300, 0.4);
      shake();
      codeEl.value = '';
      think(st.knowDate ? 'No... day, month, year. The way she wrote it.' : 'No. Whose date would she use?', 3);
      return;
    }
    st.solved = true;
    lockEl?.classList.remove('on');
    click(2100, 0.45);
    setTimeout(() => click(2300, 0.45), 160);
    anim.push({ o: lidPivot, k: 'rx', to: -1.7 });
    objective('');
    if (insp) insp.onClose = undefined;
    setTimeout(() => {
      inspect(mapG, null, { size: 0.36, lift: 0.022, onClose: finish });
      setTimeout(() => speak('mr_a_hogg', 'নিশিপুর জংশন... হগ মার্কেটের ঠিক পাশে।', 'Nishipur Junction... right beside Hogg Market.', 5), 1400);
      setTimeout(() => think('Under the clock tower. Ma, you drew me the way in.', 6), 7200);
    }, 900);
  };
  const finish = () => (st.endAt = now() + 3.2);
  document.getElementById('codeTry')?.addEventListener('click', tryCode);
  document.getElementById('codeBack')?.addEventListener('click', closeLock);
  codeEl?.addEventListener('keydown', (e) => e.key === 'Enter' && tryCode());
  codeEl?.addEventListener('input', () => (codeEl.value = codeEl.value.replace(/\D/g, '').slice(0, 8)));
}

/** her mother's map: central Calcutta in 1968, and in her red pen a station no map has, under the clock, 3:14 */
function mapTex() {
  const t = new THREE.TextureLoader().load(mapUrl);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** her name on the label, in her mother's ballpoint: Bengali, slanting, uneven */
function handLabel() {
  return paintTex(1024, 420, (c, W, Hh) => {
    c.fillStyle = '#e9e0cb';
    c.fillRect(0, 0, W, Hh);
    // the label's printed lines and its yellowing
    c.strokeStyle = 'rgba(90,110,170,0.28)';
    c.lineWidth = 3;
    for (let i = 1; i < 5; i++) {
      c.beginPath();
      c.moveTo(24, 40 + i * 76);
      c.lineTo(W - 24, 40 + i * 76);
      c.stroke();
    }
    const g = c.createRadialGradient(W * 0.3, Hh * 0.6, 10, W * 0.5, Hh * 0.5, W * 0.6);
    g.addColorStop(0, 'rgba(150,110,40,0)');
    g.addColorStop(1, 'rgba(150,110,40,0.25)');
    c.fillStyle = g;
    c.fillRect(0, 0, W, Hh);
    for (let i = 0; i < 90; i++) {
      c.fillStyle = `rgba(120,90,40,${Math.random() * 0.12})`;
      c.beginPath();
      c.arc(Math.random() * W, Math.random() * Hh, 1 + Math.random() * 6, 0, Math.PI * 2);
      c.fill();
    }
    // the name, syllable by syllable (a vowel sign stays on its letter), each a little off: a hand, not a font
    const word = 'অদিতি';
    const parts = [...new Intl.Segmenter('bn', { granularity: 'grapheme' }).segment(word)].map((g) => g.segment);
    c.textBaseline = 'alphabetic';
    c.font = '500 176px "Vrinda", "Nirmala UI", "Shonar Bangla", "Noto Sans Bengali", sans-serif';
    let x = 190;
    for (const [i, ch] of parts.entries()) {
      c.save();
      c.translate(x, 292 + Math.sin(i * 2.1) * 10);
      c.rotate(-0.07 + Math.sin(i * 1.7) * 0.05);
      c.transform(1, 0, -0.2, 1, 0, 0);
      // ballpoint: thin uneven strokes over a faint fill, the ink pooling where the pen paused
      c.fillStyle = 'rgba(28,40,120,0.55)';
      c.fillText(ch, 0, 0);
      c.strokeStyle = 'rgba(20,30,105,0.9)';
      c.lineWidth = 3.2;
      c.lineJoin = 'round';
      c.strokeText(ch, 0.8, 0.6);
      c.restore();
      x += c.measureText(ch).width * 0.96;
    }
    c.fillStyle = 'rgba(20,30,105,0.85)';
    // and the time, small, in the corner
    c.font = 'italic 500 64px "Vrinda", "Nirmala UI", sans-serif';
    c.fillText('৩:১৪', W - 230, 120);
  });
}

/* ───────────────────────────── inspecting ───────────────────────────── */

let insp: { obj: THREE.Object3D; yaw: number; pitch: number; at: number; onClose?: () => void; onBack?: () => void; hold: boolean; lastYaw?: number; lift: number } | null = null;
let jingleAt = 0;
/** take a thing into the hand: it comes to the middle of the view, the room goes dark behind it */
function inspect(obj: THREE.Object3D, thought: string | null, o: { hold?: boolean; flat?: boolean; onClose?: () => void; onBack?: () => void; size?: number; pitch?: number; lift?: number } = {}) {
  // a copy goes to the hand; the original stays put
  const copy = obj.clone(true);
  copy.visible = true;
  copy.position.set(0, 0, 0);
  copy.quaternion.identity();
  copy.scale.copy(obj.scale);
  const holder = new THREE.Group();
  holder.add(copy);
  // keys on a ring are framed as they will hang, not as they lay
  const swung = copy.getObjectsByProperty('type', 'Group').filter((p) => p.userData.swing != null);
  const lay = swung.map((p) => p.rotation.z);
  swung.forEach((p) => (p.rotation.z = 0));
  const b = new THREE.Box3().setFromObject(holder);
  swung.forEach((p, i) => (p.rotation.z = lay[i]));
  const c = b.getCenter(new THREE.Vector3());
  copy.position.sub(c);
  const s = b.getSize(new THREE.Vector3());
  // (no wider than a narrow window shows at its distance)
  const fit = 2 * 0.42 * Math.tan(THREE.MathUtils.degToRad(inspectCam.fov / 2)) * inspectCam.aspect * 0.92;
  holder.scale.setScalar(Math.min(o.size ?? 0.24, fit) / Math.max(s.x, s.y, s.z));
  inspectRoot.clear();
  inspectRoot.add(holder);
  insp = { obj: holder, yaw: 0, pitch: o.pitch ?? (o.hold ? 0.5 : o.flat ? 1.15 : 0), at: now(), onClose: o.onClose, onBack: o.onBack, hold: !!o.hold, lift: o.lift ?? 0 };
  if (thought) think(thought, 30);
  helpEl.classList.toggle('on', !o.hold);
  sfx.cassette();
}
function closeInspect() {
  if (!insp || insp.hold) return;
  const cb = insp.onClose;
  insp = null;
  inspectRoot.clear();
  helpEl.classList.remove('on');
  subs.classList.remove('on');
  canvas.requestPointerLock?.()?.catch?.(() => {});
  cb?.();
}

/* ───────────────────────────── events ───────────────────────────── */

/** a door rattled in its frame: the bolt, the wood */
function rattle() {
  if (!audio.ctx) return;
  const t = audio.ctx.currentTime;
  for (let i = 0; i < 3; i++) audio.burst(t + i * 0.11, 0.06, 0.3, { type: 'lowpass', f: 420 }, audio.buses.effects, true);
  audio.burst(t + 0.02, 0.04, 0.12, { type: 'bandpass', f: 2300, q: 3 }, audio.buses.effects);
}
/** keys on a ring: small bright clinks */
function jingle(k = 1) {
  if (!audio.ctx) return;
  jingleAt = now();
  const t = audio.ctx.currentTime;
  for (let i = 0; i < 6; i++) audio.burst(t + i * 0.045 + Math.random() * 0.03, 0.025, 0.1 * k, { type: 'bandpass', f: 4200 + Math.random() * 3800, q: 14 }, audio.buses.effects);
}
/** a hinge that has not been oiled in years */
function creak(dur = 1.6) {
  const ctx = audio.ctx;
  if (!ctx) return;
  const t = ctx.currentTime;
  const o = ctx.createOscillator();
  o.type = 'sawtooth';
  o.frequency.setValueAtTime(70, t);
  for (let i = 1; i < 12; i++) o.frequency.linearRampToValueAtTime(60 + Math.random() * 70, t + (dur * i) / 12);
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 1100;
  bp.Q.value = 4;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(0.05, t + 0.15);
  g.gain.setValueAtTime(0.05, t + dur - 0.3);
  g.gain.linearRampToValueAtTime(0, t + dur);
  o.connect(bp).connect(g).connect(audio.buses.effects);
  o.start(t);
  o.stop(t + dur + 0.05);
}
function unlock() {
  sfx.handle();
  if (audio.ctx) audio.burst(audio.ctx.currentTime + 0.25, 0.05, 0.35, { type: 'bandpass', f: 1800, q: 3 }, audio.buses.effects);
  setTimeout(() => {
    doors.front.to = doors.front.open;
    creak(2.0);
  }, 600);
  st.open = true;
  setTimeout(() => speak('d_n_keunei', 'কেউ নেই...', 'No one...', 3.5), 2600);
  setTimeout(() => objective('Something is lying at the door'), 4200);
}
function toggleTorch() {
  st.torch = !st.torch;
  torch.intensity = st.torch ? 26 : 0;
  if (audio.ctx) audio.burst(audio.ctx.currentTime, 0.02, 0.12, { type: 'bandpass', f: 3000, q: 3 }, audio.buses.effects);
}

/** the first bell: it is what woke her (the cutscene's last look) */
function bell1() {
  sfx.bell();
  st.shock = 1;
  st.fear = 0.85;
  setTimeout(() => sfx.gasp(), 500);
  objective('Someone rang the doorbell. Find out who.');
}
/** the second bell: twice, the bulb dies, and a light comes on under her mother's door */
function bell2() {
  st.bell2 = now();
  sfx.bell();
  setTimeout(() => sfx.bell(), 1500);
  st.shock = 1;
  st.fear = 1;
  setTimeout(() => sfx.gasp(), 400);
}

/* ───────────────────────────── the frame ───────────────────────────── */

const fwd = new THREE.Vector3();
const toT = new THREE.Vector3();
let last = now();
let target: Thing | null = null;
let lastTarget: Thing | null = null;
/** what the story needs her to find: offered from further off and further to the side than the rest */
const STORY = new Set(['keys', 'door', 'peep', 'cassette', 'deck', 'madoor', 'photo', 'switch', 'cupboard', 'briefcase', 'drawer1', 'family', 'map']);
const cam = { yaw: 0, pitch: 0, vy: 0, vp: 0 };
let snowAt = 0;

/** does the straight line from (ax, az) to (bx, bz) cross a wall? */
function blocked(ax: number, az: number, bx: number, bz: number) {
  for (const s of solids) {
    if (!s.wall && !s.on) continue;
    if (s.on && !s.on()) continue;
    let t0 = 0;
    let t1 = 1;
    const dx = bx - ax;
    const dz = bz - az;
    let ok = true;
    for (const [p, d, lo, hi] of [
      [ax, dx, s.x0, s.x1],
      [az, dz, s.z0, s.z1],
    ]) {
      if (Math.abs(d) < 1e-9) {
        if (p < lo || p > hi) ok = false;
      } else {
        let u0 = (lo - p) / d;
        let u1 = (hi - p) / d;
        if (u0 > u1) [u0, u1] = [u1, u0];
        t0 = Math.max(t0, u0);
        t1 = Math.min(t1, u1);
      }
    }
    if (ok && t0 < t1) return true;
  }
  return false;
}

/** the doorways' middles (all 0.8 m or more wide); `z`: walked through along z */
const DOORWAYS: { x: number; z: number; along: 'x' | 'z' }[] = [
  { x: -0.9, z: 0, along: 'z' },
  { x: -3.2, z: -1.4, along: 'z' },
  { x: -0.4, z: -1.4, along: 'z' },
  { x: 3.7, z: -1.4, along: 'z' },
  { x: 5.2, z: -0.7, along: 'x' },
];
/** walking at a doorway a little off its middle: she drifts to the opening instead of stopping at the frame */
function aimDoorway(dt: number) {
  for (const d of DOORWAYS) {
    const a = d.along;
    const b = a === 'x' ? 'z' : 'x';
    const v = a === 'x' ? pl.vx : pl.vz;
    const w = a === 'x' ? pl.vz : pl.vx;
    const to = d[a] - pl[a];
    const off = d[b] - pl[b];
    if (Math.abs(to) > 0.55 || Math.abs(off) > 0.62 || Math.abs(off) < 0.12 || Math.abs(v) < Math.abs(w) || v * to < -0.02) continue;
    pl[b] += Math.sign(off) * Math.min(Math.abs(off) - 0.1, Math.abs(v) * 0.75 * dt);
  }
}

/** her step from (ox, oz) ran into furniture: the same step turned a little, then more, until one is clear */
function slideFrom(ox: number, oz: number) {
  const mx = pl.x - ox;
  const mz = pl.z - oz;
  // (already against something, or in it: any step that is no deeper in will do, so she can never be stuck)
  const lim = Math.max(pl.y + STEP, groundAt(ox, oz));
  for (const a of [0.35, 0.7, 1.05, 1.4, 1.75])
    for (const s of [1, -1]) {
      const c = Math.cos(a * s);
      const n = Math.sin(a * s);
      const k = Math.max(0.35, Math.cos(a)); // slower the more it is turned
      pl.x = ox + (mx * c - mz * n) * k;
      pl.z = oz + (mx * n + mz * c) * k;
      collide();
      if (groundAt(pl.x, pl.z) <= lim) return;
    }
  pl.x = ox;
  pl.z = oz;
}

function collide() {
  for (let pass = 0; pass < 2; pass++)
    for (const s of solids) {
      if (s.on && !s.on()) continue;
      const nx = Math.max(s.x0, Math.min(pl.x, s.x1));
      const nz = Math.max(s.z0, Math.min(pl.z, s.z1));
      const dx = pl.x - nx;
      const dz = pl.z - nz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= RAD * RAD) continue;
      if (d2 > 1e-8) {
        const d = Math.sqrt(d2);
        pl.x = nx + (dx / d) * RAD;
        pl.z = nz + (dz / d) * RAD;
      } else {
        // inside: out the nearest side
        const opts = [
          [s.x0 - RAD - pl.x, 0],
          [s.x1 + RAD - pl.x, 0],
          [0, s.z0 - RAD - pl.z],
          [0, s.z1 + RAD - pl.z],
        ];
        opts.sort((a, b) => Math.hypot(a[0], a[1]) - Math.hypot(b[0], b[1]));
        pl.x += opts[0][0];
        pl.z += opts[0][1];
      }
    }
}

const soften = (k: number) => {
  renderer.setPixelRatio(Math.min(quality.dpr, Math.max(0.6, renderer.getPixelRatio() * k)));
  composer.setPixelRatio(renderer.getPixelRatio());
  resize();
};
const govern = governor('night', quality.auto, [
  ['softer', () => soften(0.85), () => soften(1 / 0.85)],
  ['no contact shadows', () => (gtao.enabled = false), () => (gtao.enabled = true)],
  ['softer', () => soften(0.85), () => soften(1 / 0.85)],
  ['no bloom', () => (bloom.enabled = false), () => (bloom.enabled = true)],
  ['softest', () => soften(0.85), () => soften(1 / 0.85)],
]);
function frame() {
  requestAnimationFrame(frame);
  if (st.phase === 'play') govern();
  tick();
}
function tick() {
  if (st.phase === 'end') return; // the cutscene has the screen
  const t = now();
  const dt = Math.min(0.05, t - last);
  last = t;
  film.uniforms.uTime.value = t % 1000;
  curtains.forEach((m, i) => (m.rotation.x = Math.sin(t * 0.7 + i * 1.3) * 0.02 + Math.sin(t * 1.9 + i) * 0.008));
  const playing = st.phase === 'play';
  const peeping = peepAt >= 0;

  // ── walking ──
  const free = playing && !insp && !peeping && st.endAt < 0;
  const fw = free && !sit ? (key('KeyW', 'ArrowUp') ? 1 : 0) - (key('KeyS', 'ArrowDown') ? 1 : 0) : 0;
  const sd = free && !sit ? (key('KeyD') ? 1 : 0) - (key('KeyA') ? 1 : 0) : 0;
  const tr = free ? (key('ArrowRight') ? 1 : 0) - (key('ArrowLeft') ? 1 : 0) : 0;
  pl.turnV += (tr * 1.7 - pl.turnV) * (1 - Math.exp(-dt * 8));
  pl.yaw -= pl.turnV * dt;
  if (free) {
    const take = 1 - Math.exp(-dt * 20);
    pl.yaw -= look.dx * take;
    pl.pitch = THREE.MathUtils.clamp(pl.pitch - look.dy * take, -1.2, 1.1);
    look.dx -= look.dx * take;
    look.dy -= look.dy * take;
  } else if (insp) {
    // the mouse turns what is in her hand
    insp.yaw += look.dx * 1.6;
    insp.pitch = THREE.MathUtils.clamp(insp.pitch + look.dy * 1.6, -1.3, 1.3);
    look.dx = look.dy = 0;
  } else look.dx = look.dy = 0;
  const fast = key('ShiftLeft', 'ShiftRight');
  const want = (fast ? HURRY : WALK) * Math.min(1, Math.hypot(fw, sd));
  const sy = Math.sin(pl.yaw);
  const cy = Math.cos(pl.yaw);
  const dirX = (-sy * fw + cy * sd) / (Math.hypot(fw, sd) || 1);
  const dirZ = (-cy * fw - sy * sd) / (Math.hypot(fw, sd) || 1);
  const acc = 1 - Math.exp(-dt * (want > pl.speed ? 5 : 7));
  pl.vx += (dirX * want - pl.vx) * acc;
  pl.vz += (dirZ * want - pl.vz) * acc;
  const ox = pl.x;
  const oz = pl.z;
  pl.x += pl.vx * dt;
  pl.z += pl.vz * dt;
  if (want > 0) aimDoorway(dt);
  collide();
  // furniture higher than a step blocks her: she slides round it, whichever way is nearest her own
  if (groundAt(pl.x, pl.z) > pl.y + STEP) slideFrom(ox, oz);
  // Space: jump; gravity brings her down onto whatever is under her
  const ground = groundAt(pl.x, pl.z);
  let grounded = pl.y <= ground + 0.01;
  if (jumpAsked && free && grounded && !sit) {
    pl.vy = 3.4; // ~0.59 m: onto the bed, over the sofa's seat
    grounded = false;
    audio.footstep('tile', { x: 0, y: 0, z: 0 }, 0.3);
  }
  jumpAsked = false;
  if (!grounded) {
    pl.vy -= 9.8 * dt;
    pl.y += pl.vy * dt;
    if (pl.y <= ground) {
      if (pl.vy < -2) audio.footstep('tile', { x: 0, y: 0, z: 0 }, Math.min(0.9, -pl.vy * 0.2));
      pl.y = ground;
      pl.vy = 0;
      grounded = true;
    }
  } else (pl.y = ground), (pl.vy = 0);
  // the eye rises smoothly onto a step, follows a fall at once
  pl.eyeY = pl.y > pl.eyeY && grounded ? pl.eyeY + (pl.y - pl.eyeY) * (1 - Math.exp(-dt * 14)) : pl.y;
  const moved = Math.hypot(pl.x - ox, pl.z - oz);
  pl.speed = moved / Math.max(dt, 1e-4);
  st.walked += moved;
  // footsteps: bare feet on the floor
  if (grounded) st.stepAcc += moved;
  if (st.stepAcc > (fast ? 0.78 : 0.66)) {
    st.stepAcc = 0;
    st.footSide = -st.footSide;
    const surf = pl.z < -1.4 && pl.x < 0.6 ? 'tile' : pl.x > 5.2 ? 'concrete' : 'tile';
    audio.footstep(surf, { x: 0, y: 0, z: 0 }, fast ? 0.6 : 0.36);
  }
  if (grounded) pl.bob += moved * 5.3;
  // sitting: down onto the seat (turning to face the desk), and up again to where she stood
  let sitK = 0;
  if (sit) {
    sitK = sit.up < 0 ? smooth(ramp(t, sit.at, sit.at + 0.8)) : 1 - smooth(ramp(t, sit.up, sit.up + 0.7));
    pl.x = THREE.MathUtils.lerp(sit.fx, sit.x, sitK);
    pl.z = THREE.MathUtils.lerp(sit.fz, sit.z, sitK);
    pl.vx = pl.vz = pl.vy = 0;
    pl.y = pl.eyeY = 0;
    if (sit.up < 0 && t - sit.at < 0.9) {
      const d = Math.atan2(Math.sin(sit.yaw - pl.yaw), Math.cos(sit.yaw - pl.yaw));
      pl.yaw += d * (1 - Math.exp(-dt * 7));
    }
    if (sit.up >= 0 && t - sit.up > 0.7) sit = null;
  }
  const bobK = grounded && !sit ? Math.min(1, pl.speed / WALK) : 0;

  // ── the camera ──
  const breathe = Math.sin(t * 1.3) * 0.006 + Math.sin(t * 0.37) * 0.004;
  let px = pl.x;
  let py = pl.eyeY + EYE + Math.abs(Math.sin(pl.bob)) * 0.03 * bobK - 0.015 * bobK + breathe * 0.4;
  let pz = pl.z;
  if (sitK > 0) py = THREE.MathUtils.lerp(py, SIT_EYE + breathe * 0.4, sitK);
  let yaw = pl.yaw + Math.sin(pl.bob * 0.5) * 0.006 * bobK;
  let pitch = pl.pitch + breathe * 0.5;
  let roll = Math.sin(pl.bob * 0.5) * 0.008 * bobK;
  let fish = 0;
  if (peeping) {
    // the peephole: lean to the door, the eye to the lens, the landing through it
    const u = t - peepAt;
    const k = smooth(ramp(u, 0, 0.7)) * (1 - smooth(ramp(u, 5.6, 6.3)));
    px = THREE.MathUtils.lerp(px, 5.235, k);
    py = THREE.MathUtils.lerp(py, 1.55, k);
    pz = THREE.MathUtils.lerp(pz, -0.7, k);
    const yawTo = -Math.PI / 2;
    let dy = yawTo - pl.yaw;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    yaw = pl.yaw + dy * k;
    pitch = pitch * (1 - k);
    roll *= 1 - k;
    fish = smooth(ramp(u, 0.5, 0.75)) * (1 - smooth(ramp(u, 5.4, 5.7)));
    if (u > 1.1 && !st.cues.has('ke')) {
      st.cues.add('ke');
      speak('d_n_ke', 'কে... কে ওখানে?', 'Who... who’s there?', 3.2);
    }
    if (u > 6.3) {
      peepAt = -1;
      pl.yaw = yaw;
      pl.pitch = 0;
      objective(st.keys ? 'Open the front door' : st.tried ? 'The door is locked. Find the keys.' : 'Nobody is there. Open the door.');
      if (!st.cues.has('peepThought')) {
        st.cues.add('peepThought');
        setTimeout(() => think('Nobody. The landing light’s going. Someone rang. I heard it.'), 300);
      }
    }
  }
  camera.position.set(px, py, pz);
  camera.rotation.set(pitch, yaw, roll);
  film.uniforms.uFish.value = fish;

  // motion blur from the head's turn (a 1/64 s shutter), from walking and from a jump
  const dyw = Math.atan2(Math.sin(yaw - cam.yaw), Math.cos(yaw - cam.yaw));
  cam.vy += (dyw / Math.max(dt, 1e-4) - cam.vy) * 0.5;
  cam.vp += ((pitch - cam.pitch) / Math.max(dt, 1e-4) - cam.vp) * 0.5;
  cam.yaw = yaw;
  cam.pitch = pitch;
  film.uniforms.uBlurV.value.set(THREE.MathUtils.clamp(cam.vy / 64 / 1.6, -0.03, 0.03), THREE.MathUtils.clamp(-cam.vp / 64 / 1.1, -0.03, 0.03));
  film.uniforms.uBlurF.value = 0.012 * bobK * (fast ? 1.5 : 1) + Math.min(0.012, Math.abs(pl.vy) * 0.003);

  // ── what she is looking at ──
  target = null;
  if (free && !sit) {
    // near is enough: anything within reach and more or less in front of her offers itself. What she looks
    // straight at comes first, then what the story wants, then the nearest
    camera.getWorldDirection(fwd);
    const flat = Math.hypot(fwd.x, fwd.z) || 1;
    let best = 1e9;
    for (const th of things) {
      if (th.when && !th.when()) continue;
      toT.copy(th.at).sub(camera.position);
      const hd = Math.hypot(toT.x, toT.z);
      const d = toT.length();
      const want = STORY.has(th.id);
      if (hd > (want ? 2.4 : 2)) continue;
      const ang = Math.acos(THREE.MathUtils.clamp(toT.dot(fwd) / d, -1, 1));
      const side = Math.acos(THREE.MathUtils.clamp((toT.x * fwd.x + toT.z * fwd.z) / (hd * flat || 1), -1, 1));
      const aimed = ang < Math.atan(th.r / d) + 0.06;
      if (!aimed && side > THREE.MathUtils.lerp(want ? 1.35 : 0.8, want ? 0.6 : 0.4, ramp(hd, 0.5, 2.2))) continue;
      const pull = Math.min(0.3, hd * 0.5);
      if (blocked(camera.position.x, camera.position.z, th.at.x - (toT.x / d) * pull, th.at.z - (toT.z / d) * pull)) continue;
      const score = ang + hd * 0.2 - (aimed ? 0.7 : 0) - (want ? 0.35 : 0) - (th === lastTarget ? 0.1 : 0);
      if (score < best) {
        best = score;
        target = th;
      }
    }
    lastTarget = target;
  }
  const canStand = free && !!sit && sit.up < 0 && t - sit.at > 0.8;
  // (seated, E gets her up; so does walking)
  if (canStand && key('KeyW', 'ArrowUp', 'KeyS', 'ArrowDown', 'KeyA', 'KeyD')) sit!.up = t;
  if (target || canStand) {
    actEl.innerHTML = `<b>${TOUCH ? 'TAP' : 'E'}</b>${target ? target.verb() : 'STAND UP'}`;
    actEl.classList.add('on');
  } else actEl.classList.remove('on');
  if (useAsked) {
    useAsked = false;
    if (insp) closeInspect();
    else if (target && free) target.use();
    else if (canStand) sit!.up = t;
  }
  for (const d of Object.values(doors)) {
    if (d.ang === d.to) continue;
    d.ang += (d.to - d.ang) * (1 - Math.exp(-dt * 2.2));
    if (Math.abs(d.to - d.ang) < 0.002) {
      d.ang = d.to;
      for (const l of [...moons, bulb, landing]) l.shadow.needsUpdate = true;
      if (maTube) maTube.shadow.needsUpdate = true;
    }
    d.g.rotation.y = d.rot + d.ang;
  }

  // ── the story ──
  if (playing) {
    const u = t - st.start;
    if (u > 1.4 && !st.cues.has('bell1')) (st.cues.add('bell1'), bell1());
    if (MA) maStory(u, dt);
    if (u > 3.6 && !insp && !st.cues.has('who')) (st.cues.add('who'), think('Someone rang. At 3:14 in the morning.', 3.5));
    // the second bell: once she is searching (the door tried), when she is away from it
    if (st.tried && st.bell2 < 0 && !st.keys && (pl.x < 2.6 || st.walked > 30)) {
      if (!st.bell2At) st.bell2At = t + 2.5;
      if (t > st.bell2At) bell2();
    }
    if (st.endAt > 0 && t > st.endAt && st.phase === 'play') {
      // faded to black on the tape's hiss: the flat goes quiet and still, and the tape's cutscene plays
      st.phase = 'end';
      document.exitPointerLock?.();
      audio.setBreath(null);
      void audio.ctx?.suspend();
      // the story goes on: after the tape, Ma's Room; after Ma's Room (Kabir pulls up outside), the drive
      const tape = $<HTMLVideoElement>('tape');
      const to = MA ? 'kolkata-drive' : 'ma-room';
      const next = () => goTo(to);
      setTimeout(() => load(to, () => (composer.dispose(), renderer.dispose(), renderer.forceContextLoss())), 900);
      tape.muted = FORCE_MUTE;
      tape.classList.add('on');
      tape.onended = next;
      tape.onerror = next; // (its render missing: straight on)
      playVideo(tape);
    }
  }
  st.fear += (0.35 - st.fear) * (1 - Math.exp(-dt * 0.08));
  st.shock *= Math.exp(-dt * 6);
  film.uniforms.uShock.value = st.shock;

  // ── the lights live ──
  const b2 = st.bell2 >= 0 ? t - st.bell2 : -1;
  // the bulb: a weak filament, sagging, catching; after the second bell it dies and comes back
  let bk = 0.92 + 0.08 * Math.sin(t * 2.1) * Math.sin(t * 0.7);
  if (Math.random() < 0.012) bk *= rnd(0.2, 0.7);
  if (b2 >= 0 && b2 < 3.4) bk *= b2 < 0.25 ? 0.3 : b2 < 2.6 ? 0 : Math.random() < 0.5 ? 0.15 : 1;
  bulb.intensity = 6.5 * bk;
  bulbMat.emissiveIntensity = 1.8 * bk;
  // the landing's tube, starting and failing; while she looks through the peephole it goes out
  let tk = Math.random() < 0.03 ? rnd(0.1, 0.6) : 1;
  if (peeping) {
    const u = t - peepAt;
    if (u > 2.4 && u < 3.3) tk = u < 2.5 || (u > 2.9 && u < 3.0) ? 0.4 : 0;
  }
  landing.intensity = 4.6 * tk;
  tubeMat.emissiveIntensity = 1.8 * tk;
  gapMat.opacity = st.open ? 0 : 0.5 * tk;
  // the flame and the red bulb
  flame.intensity = 0.95 + 0.25 * Math.sin(t * 13) * Math.sin(t * 7.3) + rnd(-0.08, 0.08);
  flameMesh.scale.y = 2.4 + 0.4 * Math.sin(t * 11);
  shrineRed.intensity = 0.8;
  // under her mother's door: a light, and something passing it
  maGapMat.opacity = b2 >= 0 && b2 < 9 ? smooth(ramp(b2, 1.0, 1.6)) * (1 - smooth(ramp(b2, 7, 9))) * (b2 > 4.2 && b2 < 5.0 ? 0.1 : 0.85) : 0;
  // the TV's snow
  if (things3.tvScreen && things3.tvLight) {
    const on = st.tv ? 1 : 0;
    (things3.tvScreen.material as THREE.MeshStandardMaterial).emissiveIntensity = 1.1 * on;
    things3.tvLight.intensity = on * (2.4 + Math.random() * 1.4);
    if (on && t - snowAt > 1 / 15) {
      snowAt = t;
      const cv = (things3.tvScreen.material as THREE.MeshStandardMaterial).emissiveMap!.image as HTMLCanvasElement;
      const c = cv.getContext('2d')!;
      const im = c.createImageData(cv.width, cv.height);
      for (let i = 0; i < im.data.length; i += 4) {
        const v = Math.random() * 200;
        im.data[i] = v * 0.85;
        im.data[i + 1] = v * 0.92;
        im.data[i + 2] = v;
        im.data[i + 3] = 255;
      }
      c.putImageData(im, 0, 0);
      (things3.tvScreen.material as THREE.MeshStandardMaterial).emissiveMap!.needsUpdate = true;
    }
  }
  // Ma's room: dark as a cupboard until her tube light is switched on; then it struggles to start, and never quite settles
  const inMa = pl.z < -1.5 && pl.x > 0.6 && pl.x < 5.2;
  if (maTube) {
    const u = st.lightAt >= 0 ? t - st.lightAt : -1;
    let k = 0;
    if (u >= 0 && u < 3.4) k = FLASH.some(([a, b]) => u > a && u < b) ? rnd(0.55, 1) : u > 1.2 ? 0.05 : 0;
    else if (u >= 3.4) k = (0.9 + 0.05 * Math.sin(t * 31) * Math.sin(t * 2.3)) * (Math.random() < 0.005 ? rnd(0.08, 0.5) : 1);
    if (k > 0.3 && tubeWas <= 0.3 && audio.ctx) audio.burst(audio.ctx.currentTime, 0.03, 0.22, { type: 'bandpass', f: 2600, q: 4 }, audio.buses.effects);
    tubeWas = k;
    maTube.intensity = 5.5 * k;
    maTubeMat.emissiveIntensity = 1.8 * k;
  }
  hemiK += ((MA && inMa ? (st.lightAt >= 0 && t - st.lightAt > 3.4 ? 0.8 : 0.12) : 1) - hemiK) * (1 - Math.exp(-dt * 2.5));
  hemi.intensity = 0.8 * hemiK;
  scene.environmentIntensity = 0.1 * hemiK; // (the room's reflections too: a windowless room has none of the night's)
  // the front door's opening shows the landing: the torch's and the bulb's shadows follow the doors
  if (st.torch) torch.shadow.needsUpdate = true;

  // the tap, dripping: heard when it lands
  if (sink) {
    if (t > st.nextDrip) {
      st.nextDrip = t + (st.tap ? rnd(1.7, 2.8) : rnd(1.2, 2.1));
      sink.fall(t);
      const g = Math.max(0, 1 - Math.hypot(pl.x + 3.4, pl.z + 3.8) / 7) ** 2;
      if (playing && audio.ctx && g > 0.01) {
        const at = audio.ctx.currentTime + sink.FALL;
        audio.tone(rnd(1300, 1700), 'sine', at, 0.001, 0.05 * g, 0.12, audio.buses.effects);
        audio.burst(at, 0.02, 0.05 * g, { type: 'bandpass', f: 3200, q: 2 }, audio.buses.effects);
      }
    }
    sink.tick(t, dt, st.nextDrip, st.tap);
  }

  // ── sound ──
  if (playing && audio.ctx) {
    audio.setBreath(st.endAt > 0 ? null : { exertion: Math.min(1, pl.speed / HURRY) * 0.5, fear: st.fear, hiding: false, down: false, voice: 'woman' });
    sound.bed('room', 0.22);
    const dk = Math.max(0, 1 - Math.hypot(pl.x + 2.2, pl.z + 2.6) / 5);
    sound.bed('fridge', 0.35 * dk * dk + 0.04 + (inMa && st.lightAt >= 0 ? 0.22 : 0)); // and her tube's choke, humming
    sound.bed('drone', 0.05 + 0.3 * Math.max(0, st.fear - 0.35));
    const tvk = st.tv ? Math.max(0, 1 - Math.hypot(pl.x - 0.6, pl.z - 2.3) / 6) : 0;
    sound.bed('hiss', Math.max(0.12 * tvk * tvk, st.tapeAt > 0 ? 0.1 : 0));
    // the clock... ticking (it is digital; it ticks anyway)
    if (t > st.nextTick) {
      st.nextTick = t + 1;
      const g = Math.max(0, 1 - Math.hypot(pl.x + 4.6, pl.z - 0.8) / 4) ** 2;
      if (g > 0.01) audio.burst(audio.ctx.currentTime, 0.008, 0.06 * g, { type: 'bandpass', f: 4200, q: 5 }, audio.buses.effects);
    }
  }

  // ── the inspect view ──
  let inK = 0;
  if (insp) {
    inK = smooth(ramp(t, insp.at, insp.at + 0.35));
    insp.obj.position.set(0, insp.lift, -0.42);
    if (insp.hold) {
      // the cassette: brought up slowly, turned to the label, held
      insp.pitch += (1.3 - insp.pitch) * (1 - Math.exp(-dt * 1.5));
      insp.yaw = Math.sin(t * 0.4) * 0.08;
    }
    insp.obj.rotation.set(insp.pitch, insp.yaw, 0);
    // turned round to its back (the photograph above her bed)
    if (insp.onBack && Math.cos(insp.yaw) < -0.25) {
      const f = insp.onBack;
      insp.onBack = undefined;
      f();
    }
    // keys swing on their ring: a pendulum each, pushed when she turns her hand
    const dyaw = insp.yaw - (insp.lastYaw ?? insp.yaw);
    insp.lastYaw = insp.yaw;
    let swings = false;
    insp.obj.traverse((o) => {
      const u = o.userData;
      if (u.swing == null) return;
      swings = true;
      u.v ??= 0;
      u.v += (-170 * Math.sin(o.rotation.z) - 2.4 * u.v) * dt - dyaw * u.swing;
      o.rotation.z += u.v * dt;
    });
    if (swings && Math.abs(dyaw) > 0.05 && t - jingleAt > 0.5) jingle(0.5);
    inspectCam.position.set(0, 0, 0);
    inspectCam.rotation.set(0, 0, 0);
    renderer.setRenderTarget(inspectRT);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.render(inspectScene, inspectCam);
    renderer.setRenderTarget(null);
  }
  film.uniforms.uInspect.value = inK;
  if (st.endAt > 0) film.uniforms.uFade.value = smooth(ramp(t, st.endAt - st.fadeFor, st.endAt));
  else film.uniforms.uFade.value = st.phase === 'title' ? 0.6 : 1 - smooth(ramp(t, st.start, st.start + 2.5));
  film.uniforms.uSeed.value = Math.random();
  if (subUntil && t > subUntil) {
    subs.classList.remove('on');
    subUntil = 0;
  }
  composer.render(dt);
}

/* ───────────────────────────── start ───────────────────────────── */

async function begin() {
  sound.start();
  st.phase = 'play';
  st.start = now();
  hint.classList.add('on');
  setTimeout(() => hint.classList.remove('on'), 9000);
  canvas.requestPointerLock?.()?.catch?.(() => {});
}

// (nothing is drawn until it is all ready: the card is up, or a cutscene is playing in front)
const ready = loadAll()
  .then(() => (IOS ? undefined : warmUp(renderer, composer.readBuffer, scene, camera)))
  .then(() => void requestAnimationFrame(frame));
chapterCard(ready, () => void begin(), { canvas });
// started from the game's menu (?story): back to the menu (Chapter 1 stays apart for now); otherwise the
// prologue from the top
const story = new URLSearchParams(location.search).has('story');
if (story) $('again').textContent = '◂ BACK TO THE MENU';
$('again').addEventListener('click', () => leave(MA ? location.href : story ? `../../${location.search.replace('?story', '').replace(/^&/, '?')}` : `../dream-chase/${location.search}`));

// QA in the browser pane: the state, where she stands, and keys that can be held without a keyboard
Object.assign(window, {
  __night: {
    st,
    pl,
    things,
    doors,
    camera,
    film,
    renderer,
    scene,
    hold: (code: string, on: boolean) => (on ? held.add(code) : held.delete(code)),
    use: () => (useAsked = true),
    step: () => tick(), // a frame on demand (a hidden pane runs none)
    go: (x: number, z: number, yaw = pl.yaw, pitch = 0) => Object.assign(pl, { x, z, yaw, pitch, vx: 0, vz: 0 }),
    get sit() { return sit; },
    lights: { bulb, landing, moons, hemi, torch, shrineRed, flame },
    PROPS,
    packMat: () => packMat,
    composer,
    gtao,
    bloom,
    get insp() { return insp; },
  },
});
