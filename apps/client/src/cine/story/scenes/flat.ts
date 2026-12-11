import * as THREE from 'three';
import type { Act, Interactable, SceneDef } from '../engine';
import { FLAT, FLAT_AREA, FURNITURE, WALLS } from '../sets/flat';
import { sound } from '../sound';
import type { PersonDrive, World } from '../world';
import { V, turnTo, yawTo } from './common';

/** where the player can walk in the flat */
export const FLAT_WALK: NonNullable<SceneDef['walk']> = { area: FLAT_AREA, walls: [...WALLS, ...FURNITURE] };

/** the lens's eye height in play (Stage) */
const EYE = 1.52;

/** is she looking at `p` from within `dist` (play mode)? */
export function sees(w: World, p: THREE.Vector3, dist: number, cone = 0.45) {
  const pl = w.player;
  const eye = V(pl.pos.x, EYE, pl.pos.z);
  const to = p.clone().sub(eye);
  if (to.length() > dist) return false;
  const fwd = V(Math.sin(pl.yaw) * Math.cos(pl.pitch), Math.sin(pl.pitch), Math.cos(pl.yaw) * Math.cos(pl.pitch));
  return to.normalize().angleTo(fwd) < cone;
}

/** Kabir keeps near her without crowding (play mode): walks to a point behind her and turns to her */
export function follow(k: PersonDrive, w: World, dt: number, keep = 1.5) {
  const p = w.player.pos;
  const to = V(p.x - k.pos.x, 0, p.z - k.pos.z);
  const d = to.length();
  if (d > keep + 0.3 && dt > 0) {
    const step = Math.min(d - keep, 1.15 * dt * Math.min(1, (d - keep) * 2));
    k.pos.addScaledVector(to.normalize(), step);
  }
  k.yaw = turnTo(k.yaw, yawTo(k.pos, p), Math.min(1, dt * 4));
  k.sit = 0;
  k.look = V(p.x, 1.5, p.z);
}

/** the walk from wherever she was when the gate let go to a mark, through the doorways in between */
export function routeTo(from: THREE.Vector3, mark: THREE.Vector3) {
  const pts: THREE.Vector3[] = [from.clone()];
  const room = (p: THREE.Vector3) => (p.x < -0.65 ? 'bed' : p.x > 0.65 && p.z < 0 ? 'studio' : p.z > 0 ? (p.x > 3.2 ? 'kitchen' : 'living') : 'hall');
  const a = room(from);
  const b = room(mark);
  if (a !== b) {
    if (a === 'kitchen') pts.push(V(3.0, 0, 2.4));
    if (a === 'kitchen' || a === 'living') pts.push(V(0, 0, 0.4));
    if (a === 'bed') pts.push(V(-1.1, 0, -3.15), V(-0.1, 0, -3.15));
    if (b === 'studio') pts.push(V(0.2, 0, -1.45), V(1.2, 0, -1.45));
    if (b === 'hall' && a === 'studio') pts.push(V(1.2, 0, -1.45), V(0.2, 0, -1.45));
  }
  pts.push(mark.clone());
  return pts;
}

/** keyed walk points [t, x, z] along a route, starting at t0 and taking at most `most` seconds */
export function timed(pts: THREE.Vector3[], t0: number, most: number, speed = 1.15): [number, number, number][] {
  let len = 0;
  for (let i = 1; i < pts.length; i++) len += pts[i].distanceTo(pts[i - 1]);
  const v = Math.max(speed, len / most);
  const out: [number, number, number][] = [[t0, pts[0].x, pts[0].z]];
  let t = t0;
  for (let i = 1; i < pts.length; i++) {
    t += Math.max(0.05, pts[i].distanceTo(pts[i - 1]) / v);
    out.push([t, pts[i].x, pts[i].z]);
  }
  return out;
}

/** the optional things in the flat: the photograph, her phone, the studio notes */
export function looks(): Interactable[] {
  return [
    {
      id: 'photo',
      at: FLAT.photo,
      label: 'Look at the photograph',
      when: (w) => !w.inspect,
      act: (w: World, x: Act) => {
        w.inspect = { kind: 'photo', rotX: 0, rotY: 0, note: 'Ma and me. The last one.' };
        if (!w.done.has('saw-photo')) x.say('s2_aditi_photo');
        x.complete('saw-photo');
        sound.ui();
      },
    },
    {
      id: 'phone',
      at: FLAT.phone,
      label: 'Check your phone',
      when: (w) => !w.inspect,
      act: (w: World, x: Act) => {
        w.inspect = { kind: 'phone', rotX: 0, rotY: 0, note: 'Her call is not in the list.' };
        if (!w.done.has('saw-phone')) x.say('s2_aditi_call');
        x.complete('saw-phone');
        sound.ui();
      },
    },
    {
      id: 'notes',
      at: FLAT.notes,
      label: 'Read your transfer notes',
      when: (w) => !w.inspect,
      act: (w: World, x: Act) => {
        w.inspect = { kind: 'notes', rotX: 0, rotY: 0, note: 'Her own handwriting, from before.' };
        x.complete('saw-notes');
        sound.ui();
      },
    },
  ];
}

/** the flat's sound at night: the room, the fan, the fridge in the kitchen */
export function nightBeds(w: World, quiet = 1) {
  sound.bed('room', 0.55 * quiet);
  sound.bed('fan', 0.22 * (w.set.lights ?? 1) * quiet);
  sound.bed('fridge', 0.12 * (w.set.lights ?? 1) * quiet);
}

/** Kabir at the kitchen counter, a glass in his hand */
export function kabirKitchen(k: PersonDrive) {
  k.pos.copy(FLAT.kitchen);
  k.yaw = Math.PI / 2;
  k.sit = 0;
  k.look = V(5.6, 1.0, 3.1);
  k.lean = 0.15;
}
