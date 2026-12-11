import { useFrame, useThree } from '@react-three/fiber';
import { Bloom, EffectComposer, Noise, Vignette } from '@react-three/postprocessing';
import { BlendFunction, DepthOfFieldEffect, Effect, EffectAttribute, FXAAEffect } from 'postprocessing';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import '../../three/Atmosphere'; // the game's height fog, installed before any shader compiles
import { GradeEffect } from '../../three/Effects';
import { wobble } from '../timeline';
import type { Director, Interactable } from './engine';
import { InspectView } from './inspect';
import { StoryPerson } from './person';
import { CarSet } from './sets/car';
import { DreamSet } from './sets/dream';
import { FlatSet } from './sets/flat';
import { LindsaySet } from './sets/lindsay';
import { RaiBariSet } from './sets/raibari';

/** what the page's DOM layer reads each frame (the prompt under the crosshair) */
export interface Ui {
  prompt: string | null;
  target: Interactable | null;
  locked: boolean;
}

const EYE_H = 1.52;
const tmp = new THREE.Vector3();
const tmp2 = new THREE.Vector3();
const tmp4 = new THREE.Matrix4();

/** keys held (movement), shared by the frame loop */
const held = new Set<string>();

function Run({ d, ui }: { d: Director; ui: Ui }) {
  const w = d.world;
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const get = useThree((s) => s.get);
  const cam = useRef({ pos: new THREE.Vector3(), dir: new THREE.Vector3(0, 0, 1), look: new THREE.Vector3(), init: false, mode: '' });
  const prevMode = useRef(w.mode);
  const look = useRef({ dx: 0, dy: 0 });

  useEffect(() => {
    if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__story = { d, w, camera, scene, ui, gl, get };
  }, [d, w, camera, scene, ui, gl, get]);

  // input: WASD / arrows walk, the mouse looks (pointer lock; dragging works too), E or a click acts, F the torch
  useEffect(() => {
    const el = gl.domElement;
    const act = () => {
      if (!d.tl.playing) return;
      if (w.inspect) {
        w.inspect = null;
        d.emit();
        return;
      }
      if (w.mode === 'play' && !w.daw && (!w.call || w.call.state === 'ringing') && ui.target) ui.target.act(w, d.act);
      d.emit();
    };
    const down = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const k = e.code;
      held.add(k);
      if (k === 'KeyE' || k === 'Enter') act();
      else if (k === 'KeyF' && w.mode === 'play' && w.set.torchOk) {
        w.player.torch = !w.player.torch;
        if (w.player.torch) d.act.complete('torch');
      } else if (k === 'Escape' && w.inspect) {
        w.inspect = null;
        d.emit();
      }
    };
    const up = (e: KeyboardEvent) => held.delete(e.code);
    let drag: { x: number; y: number } | null = null;
    const pdown = (e: PointerEvent) => {
      if (w.mode !== 'play' || !d.tl.playing || w.daw || w.call) return;
      if (w.inspect) {
        drag = { x: e.clientX, y: e.clientY };
        return;
      }
      if (document.pointerLockElement === el) act();
      else {
        el.requestPointerLock?.()?.catch?.(() => {});
        drag = { x: e.clientX, y: e.clientY };
      }
    };
    const pmove = (e: PointerEvent) => {
      if (document.pointerLockElement === el) {
        look.current.dx += e.movementX;
        look.current.dy += e.movementY;
      } else if (drag) {
        const dx = e.clientX - drag.x;
        const dy = e.clientY - drag.y;
        drag = { x: e.clientX, y: e.clientY };
        if (w.inspect) {
          w.inspect.rotY += dx * 0.012;
          w.inspect.rotX = THREE.MathUtils.clamp(w.inspect.rotX + dy * 0.01, -1.2, 1.2);
        } else {
          look.current.dx += dx * 1.5;
          look.current.dy += dy * 1.5;
        }
      }
    };
    const pup = () => (drag = null);
    const lockChange = () => (ui.locked = document.pointerLockElement === el);
    addEventListener('keydown', down);
    addEventListener('keyup', up);
    el.addEventListener('pointerdown', pdown);
    addEventListener('pointermove', pmove);
    addEventListener('pointerup', pup);
    document.addEventListener('pointerlockchange', lockChange);
    const blur = () => held.clear();
    addEventListener('blur', blur);
    return () => {
      removeEventListener('keydown', down);
      removeEventListener('keyup', up);
      el.removeEventListener('pointerdown', pdown);
      removeEventListener('pointermove', pmove);
      removeEventListener('pointerup', pup);
      document.removeEventListener('pointerlockchange', lockChange);
      removeEventListener('blur', blur);
      if (document.pointerLockElement === el) document.exitPointerLock();
      held.clear();
    };
  }, [d, w, gl, ui]);

  // the clock, the player, the scene's direction: before anything is drawn
  useFrame((_, raw) => {
    const dt = Math.min(raw, 0.1);
    const running = d.tl.playing;
    if (running) d.update(dt);
    else w.t = d.tl.time;
    const t = w.t;
    w.card.alpha = 0;
    // a gate opened: the player takes over from wherever the cinematic left her
    if (w.mode !== prevMode.current) {
      if (w.mode === 'play') {
        // pose the cinematic's last frame first (a skip or seek may land the gate in this same frame)
        w.mode = 'cine';
        d.scene.direct(t, w, 0, d.act);
        w.mode = 'play';
        w.player.pos.copy(w.aditi.pos);
        w.player.pos.y = w.aditi.pos.y;
        w.player.yaw = w.aditi.yaw;
        w.player.pitch = -0.05;
      } else {
        if (document.pointerLockElement === gl.domElement) document.exitPointerLock();
        w.inspect = null;
      }
      prevMode.current = w.mode;
    }
    const p = w.player;
    const free = w.mode === 'play' && running && !w.inspect && !w.daw && !w.call;
    if (free) {
      p.yaw -= look.current.dx * 0.0022;
      p.pitch = THREE.MathUtils.clamp(p.pitch - look.current.dy * 0.0022, -1.2, 1.1);
      const f = (held.has('KeyW') || held.has('ArrowUp') ? 1 : 0) - (held.has('KeyS') || held.has('ArrowDown') ? 1 : 0);
      const s = (held.has('KeyD') || held.has('ArrowRight') ? 1 : 0) - (held.has('KeyA') || held.has('ArrowLeft') ? 1 : 0);
      const speed = held.has('ShiftLeft') ? 2.1 : 1.35;
      const mv = tmp.set(Math.sin(p.yaw) * f - Math.cos(p.yaw) * s, 0, Math.cos(p.yaw) * f + Math.sin(p.yaw) * s);
      if (mv.lengthSq() > 1) mv.normalize();
      mv.multiplyScalar(speed * dt);
      p.speed = mv.length() / Math.max(dt, 1e-4);
      p.pos.add(mv);
      const walk = d.scene.walk;
      if (walk) {
        const r = 0.24;
        const [x0, z0, x1, z1] = walk.area;
        for (const [a, b, c, e] of walk.walls) {
          // push out of each box (a circle against an axis-aligned rectangle)
          const cx = THREE.MathUtils.clamp(p.pos.x, a, c);
          const cz = THREE.MathUtils.clamp(p.pos.z, b, e);
          const dx = p.pos.x - cx;
          const dz = p.pos.z - cz;
          const dd = dx * dx + dz * dz;
          if (dd < r * r) {
            if (dd > 1e-8) {
              const k = (r - Math.sqrt(dd)) / Math.sqrt(dd);
              p.pos.x += dx * k;
              p.pos.z += dz * k;
            } else {
              // inside: out the nearest side
              const o = [p.pos.x - a + r, c - p.pos.x + r, p.pos.z - b + r, e - p.pos.z + r];
              const m = Math.min(...o);
              if (m === o[0]) p.pos.x = a - r;
              else if (m === o[1]) p.pos.x = c + r;
              else if (m === o[2]) p.pos.z = b - r;
              else p.pos.z = e + r;
            }
          }
        }
        p.pos.x = THREE.MathUtils.clamp(p.pos.x, x0 + r, x1 - r);
        p.pos.z = THREE.MathUtils.clamp(p.pos.z, z0 + r, z1 - r);
      }
    } else p.speed = 0;
    look.current.dx = look.current.dy = 0;

    // in play, her body walks where the player does (the lens is at her eyes; the head is not drawn)
    if (w.mode === 'play') {
      const a = w.aditi;
      a.pos.set(p.pos.x - Math.sin(p.yaw) * 0.09, p.pos.y, p.pos.z - Math.cos(p.yaw) * 0.09);
      a.yaw = p.yaw;
      a.sit = 0;
      a.fp = true;
    }
    w.aditi.time = w.kabir.time = d.clock;
    w.lens.shake = 0;
    w.black = 0;
    d.scene.direct(t, w, running ? dt : 0, d.act);
    w.aditi.talk = THREE.MathUtils.damp(w.aditi.talk, d.speaking('ADITI', t) ? 1 : 0, 12, dt);
    w.kabir.talk = THREE.MathUtils.damp(w.kabir.talk, d.speaking('KABIR', t) ? 1 : 0, 12, dt);

    if (w.mode === 'play') {
      const a = w.aditi;
      a.look = tmp2.set(p.pos.x + Math.sin(p.yaw) * 3 * Math.cos(p.pitch), EYE_H + Math.sin(p.pitch) * 3, p.pos.z + Math.cos(p.yaw) * 3 * Math.cos(p.pitch)).clone();
      if (p.torch && w.set.torchOk) {
        a.propR = 'torch';
        a.gripR = { grip: 'fist' };
        const fwd = new THREE.Vector3(Math.sin(p.yaw) * Math.cos(p.pitch), Math.sin(p.pitch), Math.cos(p.yaw) * Math.cos(p.pitch));
        a.handR = {
          at: new THREE.Vector3(p.pos.x - Math.cos(p.yaw) * 0.2, 1.12 + Math.sin(p.pitch) * 0.25, p.pos.z + Math.sin(p.yaw) * 0.2).addScaledVector(fwd, 0.32),
          pole: new THREE.Vector3(-Math.cos(p.yaw), -0.6, Math.sin(p.yaw)),
          fingers: new THREE.Vector3(-Math.cos(p.yaw), -0.3, Math.sin(p.yaw)).normalize(),
          palm: new THREE.Vector3(Math.cos(p.yaw), 0, -Math.sin(p.yaw)),
        };
      }
      // what can be done from here: the nearest thing she is looking at, within reach
      const eye = tmp.set(p.pos.x, EYE_H + p.pos.y, p.pos.z);
      const fwd = new THREE.Vector3(Math.sin(p.yaw) * Math.cos(p.pitch), Math.sin(p.pitch), Math.cos(p.yaw) * Math.cos(p.pitch));
      let best: Interactable | null = null;
      let bestScore = -Infinity;
      for (const it of d.scene.interact ?? []) {
        if (!it.when(w)) continue;
        if (it.anywhere) {
          best = it;
          break;
        }
        const to = tmp2.subVectors(it.at, eye);
        const dist = to.length();
        if (dist > (it.reach ?? 1.7)) continue;
        const ang = to.normalize().angleTo(fwd);
        const cone = Math.min(0.9, 0.32 + 0.25 / Math.max(dist, 0.3));
        if (ang > cone) continue;
        const score = -ang - dist * 0.15;
        if (score > bestScore) (bestScore = score), (best = it);
      }
      ui.target = w.inspect || w.daw || (w.call && w.call.state !== 'ringing') ? null : best;
      ui.prompt = ui.target?.label ?? null;
    } else {
      ui.target = null;
      ui.prompt = null;
    }
  }, -2);

  // the lens, once the people are posed this frame
  useFrame((_, raw) => {
    const dt = Math.min(raw, 0.05);
    const L = w.lens;
    const c = cam.current;
    const mode = w.mode === 'play' ? 'player' : L.mode;
    const t = d.clock;
    if (mode === 'player') {
      const p = w.player;
      c.pos.set(p.pos.x, p.pos.y + EYE_H + Math.sin(t * 7.5) * 0.012 * Math.min(1, p.speed), p.pos.z);
      c.dir.set(Math.sin(p.yaw) * Math.cos(p.pitch), Math.sin(p.pitch), Math.cos(p.yaw) * Math.cos(p.pitch));
      camera.position.copy(c.pos);
      camera.lookAt(tmp.copy(c.pos).add(c.dir));
      L.focus.copy(c.pos).addScaledVector(c.dir, 2.5);
      L.bokeh = 0;
      if (camera.fov !== 62) {
        camera.fov = 62;
        camera.updateProjectionMatrix();
      }
      c.mode = mode;
      return;
    }
    const cut = !c.init || L.cut || c.mode !== mode;
    L.cut = false;
    if (mode === 'eyes') {
      const e = w.aditiEyes;
      const want = tmp.copy(e.gaze);
      want.applyAxisAngle(new THREE.Vector3(0, 1, 0), L.yaw);
      const side = tmp2.crossVectors(want, new THREE.Vector3(0, 1, 0)).normalize();
      want.applyAxisAngle(side, L.pitch).normalize();
      c.pos.copy(e.eye);
      if (cut) c.dir.copy(want);
      else c.dir.lerp(want, 1 - Math.exp(-6 * dt)).normalize();
      camera.position.copy(c.pos);
      camera.lookAt(tmp.copy(c.pos).add(c.dir));
      if (L.bokeh === 0) L.focus.copy(c.pos).addScaledVector(c.dir, 1.6);
    } else {
      if (cut || c.pos.distanceTo(L.pos) > 0.6) {
        c.pos.copy(L.pos);
        c.look.copy(L.look);
      } else {
        const k = 1 - Math.exp(-10 * dt);
        c.pos.lerp(L.pos, k);
        c.look.lerp(L.look, k);
      }
      camera.position.copy(c.pos);
      camera.lookAt(c.look);
    }
    c.init = true;
    c.mode = mode;
    // a held camera breathes; fear and jolts shake it
    const sh = 0.0025 + L.shake;
    camera.rotateX(wobble(t * 0.6, 1) * sh);
    camera.rotateY(wobble(t * 0.5, 2) * sh);
    camera.rotateZ(wobble(t * 0.4, 3) * sh * 0.5);
    if (Math.abs(camera.fov - L.fov) > 1e-3) {
      camera.fov = L.fov;
      camera.updateProjectionMatrix();
    }
  }, 0.5);

  const aditiRef = useMemo(() => ({ current: w.aditi }), [w]);
  const kabirRef = useMemo(() => ({ current: w.kabir }), [w]);
  const aditiEyes = useMemo(() => ({ current: w.aditiEyes }), [w]);
  const kabirEyes = useMemo(() => ({ current: w.kabirEyes }), [w]);
  const torch = useMemo(() => ({ on: false }), []);
  const torchRef = useMemo(() => ({ current: torch }), [torch]);
  useFrame(() => void (torch.on = w.mode === 'play' && w.player.torch && !!w.set.torchOk), -1);
  const wRef = useMemo(() => ({ current: w }), [w]);

  return (
    <>
      {d.scene.set === 'car' && <CarSet w={wRef} />}
      {d.scene.set === 'flat' && <FlatSet w={wRef} />}
      {d.scene.set === 'raibari' && <RaiBariSet w={wRef} />}
      {d.scene.set === 'lindsay' && <LindsaySet w={wRef} />}
      {d.scene.set === 'dream' && <DreamSet w={wRef} />}
      <StoryPerson who="aditi" drive={aditiRef} eyes={aditiEyes} torchLight={torchRef} />
      <StoryPerson who="kabir" drive={kabirRef} eyes={kabirEyes} />
      <InspectView w={wRef} />
    </>
  );
}

/**
 * Motion blur from the lens's own movement: each pixel's world point (from depth) is reprojected
 * through last frame's camera, and the frame is smeared along that path over a 1/32 s shutter. The
 * world only: things nearer than `near` metres (the car's cabin, moving with the lens) stay sharp.
 */
class LensBlurEffect extends Effect {
  constructor() {
    super(
      'LensBlur',
      /* glsl */ `
      uniform mat4 uProjInv;
      uniform mat4 uCamWorld;
      uniform mat4 uPrevViewProj;
      uniform float uShutter;
      uniform float uNear;
      void mainImage(const in vec4 inputColor, const in vec2 uv, const in float depth, out vec4 outputColor) {
        vec4 v = uProjInv * vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
        v /= v.w;
        vec4 p = uPrevViewProj * (uCamWorld * v);
        vec2 vel = (uv - (p.xy / p.w * 0.5 + 0.5)) * uShutter * smoothstep(uNear, uNear * 1.6, -v.z);
        float n = length(vel);
        if (n < 0.0006) { outputColor = inputColor; return; }
        vel *= min(1.0, 0.05 / n);
        vec3 c = vec3(0.0);
        for (int i = 0; i < 8; i++) c += texture2D(inputBuffer, uv + vel * (float(i) / 7.0 - 0.5)).rgb;
        outputColor = vec4(c / 8.0, inputColor.a);
      }`,
      {
        attributes: EffectAttribute.CONVOLUTION | EffectAttribute.DEPTH,
        uniforms: new Map<string, THREE.Uniform>([
          ['uProjInv', new THREE.Uniform(new THREE.Matrix4())],
          ['uCamWorld', new THREE.Uniform(new THREE.Matrix4())],
          ['uPrevViewProj', new THREE.Uniform(new THREE.Matrix4())],
          ['uShutter', new THREE.Uniform(0)],
          ['uNear', new THREE.Uniform(3)],
        ]),
      },
    );
  }
}

/** old film, lightly: moving grain, faded warm blacks, a breath of flicker, now and then a speck or a hairline scratch */
class FilmEffect extends Effect {
  constructor() {
    super(
      'Film',
      /* glsl */ `
      uniform float uSeed;
      uniform float uFlicker;
      uniform vec3 uScratch;
      uniform float uCool, uGrain;
      float h12(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
        vec3 c = inputColor.rgb;
        float l = dot(c, vec3(0.299, 0.587, 0.114));
        // grain: clumps a touch bigger than a pixel, strongest in the mids
        vec2 px = floor(uv * resolution / 1.4);
        float g = h12(px + uSeed * 517.0) + h12(px * 1.7 + uSeed * 211.0) - 1.0;
        c *= 1.0 + g * (0.11 + 0.1 * smoothstep(0.02, 0.3, l) * (1.0 - smoothstep(0.5, 1.0, l))) * uGrain;
        c += g * 0.006 * uGrain;
        // faded stock: the blacks lifted a little and warm, a little less colour, the light breathing
        c = mix(vec3(dot(c, vec3(0.299, 0.587, 0.114))), c, 0.9);
        c = c * 0.95 + mix(vec3(0.022, 0.018, 0.013), vec3(0.008, 0.014, 0.02), uCool);
        // (a scene that asks for it: cold, teal in the shadows, the highlights a bloodless white)
        float lc = dot(c, vec3(0.299, 0.587, 0.114));
        c = mix(c, c * mix(vec3(0.84, 0.98, 1.08), vec3(0.96, 1.0, 1.03), smoothstep(0.04, 0.55, lc)), uCool);
        c *= uFlicker;
        // dust: one cell in a few thousand catches a speck this frame
        vec2 cell = uv * vec2(aspect, 1.0) * 60.0;
        vec2 id = floor(cell);
        if (h12(id + uSeed * 97.0) > 0.9993) {
          vec2 o = vec2(h12(id + 3.1 + uSeed), h12(id + 7.7 + uSeed)) * 0.6 + 0.2;
          float s = 0.06 + 0.12 * h12(id + 1.3);
          c *= 1.0 - 0.55 * (1.0 - smoothstep(s * 0.5, s, length(fract(cell) - o)));
        }
        // a hairline scratch, some frames
        float sx = abs(uv.x - uScratch.x) * resolution.x;
        c += uScratch.z * (1.0 - smoothstep(0.4, 1.2, sx)) * (0.6 + 0.4 * h12(vec2(floor(uv.y * 90.0), uSeed)));
        outputColor = vec4(c, inputColor.a);
      }`,
      {
        uniforms: new Map<string, THREE.Uniform>([
          ['uSeed', new THREE.Uniform(0)],
          ['uFlicker', new THREE.Uniform(1)],
          ['uScratch', new THREE.Uniform(new THREE.Vector3(0.5, 0, 0))],
          ['uCool', new THREE.Uniform(0)],
          ['uGrain', new THREE.Uniform(1)],
        ]),
      },
    );
  }
}

function Effects({ d, dof: withDof }: { d: Director; dof: boolean }) {
  const film = !!d.scene.film;
  const camera = useThree((s) => s.camera);
  const lens = d.world.lens;
  const dof = useMemo(() => {
    const e = new DepthOfFieldEffect(camera, { focusDistance: 3, focusRange: 1.5, bokehScale: 1, resolutionScale: 0.5 });
    // a lens with no bokeh blurs nothing: skip its blur passes (the costliest part) and blend it out;
    // but run them on the first frame, so their shaders compile then and not on a cut mid-scene
    const update = e.update.bind(e);
    let first = true;
    e.update = (r, i, dt) => void ((first || e.blendMode.opacity.value > 0) && ((first = false), update(r, i, dt)));
    return e;
  }, [camera]);
  const grade = useMemo(() => {
    const g = new GradeEffect();
    g.uniforms.get('uSat')!.value = 0.7;
    return g;
  }, []);
  // FXAA (one pass, in place of SMAA's three) must see the raw frame, so it has to sort first in the
  // merged pass: marking it a convolution (which it is) does that
  const fxaa = useMemo(() => {
    const e = new FXAAEffect();
    (e as unknown as { setAttributes(a: number): void }).setAttributes(EffectAttribute.CONVOLUTION);
    return e;
  }, []);
  const blur = useMemo(() => new LensBlurEffect(), []);
  const grain = useMemo(() => new FilmEffect(), []);
  useEffect(() => () => (dof.dispose(), grade.dispose(), fxaa.dispose(), blur.dispose(), grain.dispose()), [dof, grade, fxaa, blur, grain]);
  const mb = useRef({ prev: new THREE.Matrix4(), pos: new THREE.Vector3(), dir: new THREE.Vector3(), has: false, flick: 1, scratch: 0 });
  useFrame((_, dt) => {
    if (film) {
      // the lens blur: last frame's camera against this one's; a cut (a jump, a snap turn) or a
      // paused clock blurs nothing
      const m = mb.current;
      camera.updateMatrixWorld();
      const dir = camera.getWorldDirection(tmp2);
      const cut = !m.has || camera.position.distanceTo(m.pos) > 1.2 || dir.dot(m.dir) < 0.9;
      const u = blur.uniforms;
      u.get('uProjInv')!.value.copy(camera.projectionMatrixInverse);
      u.get('uCamWorld')!.value.copy(camera.matrixWorld);
      u.get('uPrevViewProj')!.value.copy(cut ? tmp4.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse) : m.prev);
      u.get('uShutter')!.value = Math.min(1, 1 / 32 / Math.max(dt, 1e-3));
      u.get('uNear')!.value = d.world.set.blurNear ?? 3;
      m.prev.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      m.pos.copy(camera.position);
      m.dir.copy(dir);
      m.has = true;
      // the film: grain reseeded every frame, the flicker drifting, a scratch now and then
      const g = grain.uniforms;
      g.get('uSeed')!.value = Math.random();
      m.flick = THREE.MathUtils.lerp(m.flick, 0.965 + Math.random() * 0.07, 0.35);
      g.get('uFlicker')!.value = m.flick;
      if (m.scratch > 0) m.scratch -= dt;
      else if (Math.random() < dt * 0.15) {
        m.scratch = 0.25 + Math.random() * 0.5;
        g.get('uScratch')!.value.x = 0.1 + Math.random() * 0.8;
      }
      g.get('uScratch')!.value.z = m.scratch > 0 ? 0.02 : 0;
      // (w.set.cool 0..1 a cold grade, grain ×w.set.grain: both off unless a scene sets them)
      g.get('uCool')!.value = d.world.set.cool ?? 0;
      g.get('uGrain')!.value = d.world.set.grain ?? 1;
    }
    dof.target = lens.focus;
    const dist = camera.position.distanceTo(lens.focus);
    dof.cocMaterial.focusRange = Math.max(0.08, dist * 0.35);
    dof.bokehScale = lens.bokeh * 2.2;
    dof.blendMode.opacity.value = lens.bokeh > 0.005 ? 1 : 0;
    grade.uniforms.get('uSat')!.value = d.world.set.sat ?? 0.7;
  }, 0.6);
  return (
    <EffectComposer multisampling={0} ref={(c) => void (import.meta.env.DEV && ((window as unknown as Record<string, unknown>).__composer = c))}>
      <primitive object={fxaa} dispose={null} />
      {film ? <primitive object={blur} dispose={null} /> : <></>}
      {withDof ? <primitive object={dof} dispose={null} /> : <></>}
      <Bloom intensity={0.55} luminanceThreshold={0.75} luminanceSmoothing={0.2} mipmapBlur levels={5} />
      <primitive object={grade} dispose={null} />
      {film ? <primitive object={grain} dispose={null} /> : <Noise blendFunction={BlendFunction.MULTIPLY} opacity={0.18} />}
      <Vignette offset={0.2} darkness={0.78} eskil={false} />
    </EffectComposer>
  );
}

/**
 * Shadows were most of the frame. A lamp's shadow map is redrawn only while it is lit; still lamps
 * take turns, one every other frame (characters move slowly: 30 refreshes a second between them); a
 * lamp that moves (the torch in her hand, the street lamps) redraws every frame. Props smaller than a
 * hand cast none.
 * three's PCF is already soft (Vogel disk + noise); radius 3 stands in for the PCSS it replaced.
 */
function ShadowBudget() {
  const scene = useThree((s) => s.scene);
  const st = useRef({ f: 0, turn: 0, lights: [] as THREE.PointLight[], at: new Map<THREE.Light, number>() });
  useFrame(() => {
    const k = st.current;
    if (k.f++ % 30 === 0) {
      // re-scan twice a second: sets and people arrive late
      const lights: THREE.PointLight[] = [];
      const box = new THREE.Vector3();
      scene.traverse((o) => {
        const l = o as THREE.PointLight;
        if (l.isLight && l.castShadow && l.shadow) {
          if (l.shadow.autoUpdate) ((l.shadow.autoUpdate = false), (l.shadow.radius = 3), (l.shadow.needsUpdate = true));
          lights.push(l);
          return;
        }
        const m = o as THREE.Mesh;
        if (m.isMesh && m.castShadow && !(m as THREE.SkinnedMesh).isSkinnedMesh && !m.userData.sized) {
          m.userData.sized = true;
          if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
          m.getWorldScale(box);
          if (m.geometry.boundingSphere!.radius * Math.max(box.x, box.y, box.z) < 0.12) m.castShadow = false;
        }
      });
      k.lights = lights;
    }
    const still: THREE.PointLight[] = [];
    for (const l of k.lights) {
      if (!l.visible || l.intensity <= 0 || !l.parent) continue;
      const e = l.matrixWorld.elements;
      const key = e[12] * 7.1 + e[13] * 3.3 + e[14] + e[8] * 0.37 + e[10] * 0.53;
      if (k.at.get(l) !== key) (k.at.set(l, key), (l.shadow.needsUpdate = true));
      else still.push(l);
    }
    // still lamps: one every other frame, in turn (30 refreshes a second between them)
    if (still.length && k.f % 2) still[k.turn++ % still.length].shadow.needsUpdate = true;
  }, -0.5);
  return null;
}

export function StoryStage({ d, ui, lite }: { d: Director; ui: Ui; lite: boolean }) {
  return (
    <>
      {lite ? <></> : <ShadowBudget />}
      <Run d={d} ui={ui} />
      <Effects d={d} dof={!lite} />
    </>
  );
}
