import * as THREE from 'three';
import { ease, ramp, window4 } from '../../timeline';
import type { Line, Who } from '../engine';
import type { Goal, PersonDrive, World } from '../world';

/** a spoken line */
export const L = (at: number, id: string, who: Who, said: string | undefined, en: string, via?: Line['via']): Line => ({ at, id, who, said, en, via });

export const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** the card in the middle of the frame, faded in over [a, a+0.8] and out over [b-0.8, b] */
export function card(w: World, t: number, a: number, b: number, text: string, sub?: string, style: World['card']['style'] = 'place') {
  const k = window4(t, a, a + 0.8, b - 0.8, b);
  if (k > w.card.alpha || (t >= a && t <= b)) w.card = { text, sub, alpha: k, style };
}

/** black: in from `a` to `b` (1 → 0) */
export const fadeIn = (t: number, a: number, b: number) => 1 - ramp(t, a, b);
export const fadeOut = (t: number, a: number, b: number) => ramp(t, a, b);

/** seated: hips over `at` (the floor under them), facing `yaw` */
export function seat(p: PersonDrive, at: THREE.Vector3, yaw: number, seatH: number) {
  p.pos.copy(at);
  p.yaw = yaw;
  p.sit = 1;
  p.seatH = seatH;
}

export function stand(p: PersonDrive, at: THREE.Vector3, yaw: number) {
  p.pos.copy(at);
  p.yaw = yaw;
  p.sit = 0;
}

/** a walk along keyed points [t, x, z]: position and the heading it walks in (turning ahead of the corner) */
export function walk(p: PersonDrive, t: number, keys: [number, number, number][], y = 0) {
  if (t <= keys[0][0]) {
    p.pos.set(keys[0][1], y, keys[0][2]);
  } else if (t >= keys[keys.length - 1][0]) {
    const k = keys[keys.length - 1];
    p.pos.set(k[1], y, k[2]);
  } else {
    let i = 0;
    while (t > keys[i + 1][0]) i++;
    const [t0, x0, z0] = keys[i];
    const [t1, x1, z1] = keys[i + 1];
    const k = (t - t0) / (t1 - t0);
    const kk = keys.length === 2 ? ease(k) : k;
    p.pos.set(x0 + (x1 - x0) * kk, y, z0 + (z1 - z0) * kk);
    const yawTo = Math.atan2(x1 - x0, z1 - z0);
    p.yaw = turnTo(p.yaw, yawTo, 0.25);
  }
  p.sit = 0;
}

/** an angle eased towards another along the short way round */
export function turnTo(from: number, to: number, k: number) {
  let d = to - from;
  d = Math.atan2(Math.sin(d), Math.cos(d));
  return from + d * k;
}

export const yawTo = (from: THREE.Vector3, to: THREE.Vector3) => Math.atan2(to.x - from.x, to.z - from.z);

/** a wrist goal: the hand at `at`, elbow towards `pole`, fingers along `fingers`, palm facing `palm` */
export const goal = (at: THREE.Vector3, pole: THREE.Vector3, fingers?: THREE.Vector3, palm?: THREE.Vector3): Goal => ({ at, pole, fingers, palm });

/** a point in a body's own frame (x to their left, y up, z ahead) → world */
export function local(p: PersonDrive, x: number, y: number, z: number, out = new THREE.Vector3()) {
  const c = Math.cos(p.yaw);
  const s = Math.sin(p.yaw);
  return out.set(p.pos.x + x * c + z * s, p.pos.y + y, p.pos.z - x * s + z * c);
}
/** a direction in a body's own frame → world */
export function dirOf(p: PersonDrive, x: number, y: number, z: number) {
  const c = Math.cos(p.yaw);
  const s = Math.sin(p.yaw);
  return new THREE.Vector3(x * c + z * s, y, -x * s + z * c).normalize();
}

/** hands held in front: both palms up, as if carrying something (a glass, a reel) */
export function carry(p: PersonDrive, h = 1.0, ahead = 0.32) {
  p.handR = goal(local(p, -0.08, h, ahead), dirOf(p, -1, -0.5, -0.3), dirOf(p, 0.2, 0, 1), V(0, 1, 0));
  p.handL = goal(local(p, 0.08, h, ahead), dirOf(p, 1, -0.5, -0.3), dirOf(p, -0.2, 0, 1), V(0, 1, 0));
}

/** the lens at Aditi's eyes, glancing (yaw, pitch) off where her face points */
export function eyes(w: World, yaw = 0, pitch = 0, fov = 55) {
  w.lens.mode = 'eyes';
  w.lens.bokeh = 0;
  w.lens.yaw = yaw;
  w.lens.pitch = pitch;
  w.lens.fov = fov;
}

/** a placed lens: from `pos` looking at `look` */
export function shot(w: World, pos: THREE.Vector3, look: THREE.Vector3, fov = 40, focus?: THREE.Vector3, bokeh = 0.6) {
  w.lens.mode = 'free';
  w.lens.pos.copy(pos);
  w.lens.look.copy(look);
  w.lens.fov = fov;
  w.lens.focus.copy(focus ?? look);
  w.lens.bokeh = bokeh;
}

/** everyone back to rest at the start of a frame: no hands, no props, no talking (scenes set what they use) */
export function rest(p: PersonDrive) {
  p.handR = p.handL = null;
  p.gripR = { grip: 'relax' };
  p.gripL = { grip: 'relax' };
  p.propR = p.propL = null;
  p.look = null;
  p.lean = 0;
  p.fear = 0;
  p.visible = true;
}

/** where Aditi is when a gate lets go: the cinematic picks up from there and eases her onto its mark */
export function fromPlayer(w: World, mark: THREE.Vector3, markYaw: number, k: number) {
  const a = w.aditi;
  a.pos.copy(w.player.pos).lerp(mark, ease(k));
  a.yaw = turnTo(w.player.yaw, markYaw, ease(k));
  a.sit = 0;
}
