import * as THREE from 'three';
import type { HandPose } from '../notalone/hand';

/**
 * Everything a frame of the story preview is posed from. Scenes write it (their `direct`), the
 * people, sets and lens read it. One `World` per scene start: a restart builds a fresh one, so a
 * replay never inherits a door left open or a prop left in a hand.
 */

/** a wrist goal in world space */
export interface Goal {
  at: THREE.Vector3;
  /** which way the elbow bulges (world direction) */
  pole: THREE.Vector3;
  /** fingers point along this (world); default: on from the forearm */
  fingers?: THREE.Vector3;
  /** the palm faces this way (world) */
  palm?: THREE.Vector3;
}

export type Prop = 'phone' | 'reel' | 'glass' | 'torch' | 'photo' | 'keys' | null;

export interface PersonDrive {
  /** feet (or, seated, the floor under the hips) */
  pos: THREE.Vector3;
  yaw: number;
  /** 0..1 seated: hips down on a seat `seatH` above `pos.y`, thighs forward */
  sit: number;
  seatH: number;
  /** seated over a raised floor (a car's footwell): its world height, the legs reach along it */
  floor?: number;
  /** a dream's pull: moves the body without the feet walking it (world metres; optional) */
  drift?: THREE.Vector3;
  /** pitched back about the hips (rad; lying in bed is about π/2, optional) */
  recline?: number;
  /** how far the neck may turn from the body (rad; default 1.45, a dream's further; optional) */
  neckMax?: number;
  /** the head goes straight to where it looks this frame, no easing (a cut; optional) */
  snapHead?: boolean;
  /**
   * the head alone turned round the upright through the top of the neck, exactly (rad; then the neck
   * takes no turn from `look`, only its pitch: the skull stays on the shoulders however far it goes; optional)
   */
  headTurn?: number;
  /** the head tilted sideways (rad, optional) */
  tilt?: number;
  /** forward lean of the spine (rad) */
  lean: number;
  breathRate: number;
  breathDepth: number;
  /** 0..1 fear: wide eyes, raised brows, a tremble in the hands and head */
  fear: number;
  /** 0..1 speaking (jaw and lips move) */
  talk: number;
  look: THREE.Vector3 | null;
  handR: Goal | null;
  handL: Goal | null;
  gripR: HandPose;
  gripL: HandPose;
  propR: Prop;
  propL: Prop;
  /** the lens is their eyes: the head is not drawn */
  fp: boolean;
  /** only the hands are drawn (a first-person lens that must show nothing else of them; optional) */
  handsOnly?: boolean;
  visible: boolean;
  /** the scene clock (breathing stops when paused) */
  time: number;
}

export const makePerson = (): PersonDrive => ({
  pos: new THREE.Vector3(), yaw: 0, sit: 0, seatH: 0.45, lean: 0, breathRate: 0.25, breathDepth: 0.3, fear: 0, talk: 0, look: null,
  handR: null, handL: null, gripR: { grip: 'relax' }, gripL: { grip: 'relax' }, propR: null, propL: null, fp: false, visible: true, time: 0,
});

/** where a person's eyes are this frame and which way the face points (written by the person) */
export interface Eyes {
  eye: THREE.Vector3;
  gaze: THREE.Vector3;
  head: THREE.Vector3;
  /** each hand's prop, in the world (the lens frames on them) */
  propR: THREE.Vector3;
  propL: THREE.Vector3;
}
export const makeEyes = (): Eyes => ({
  eye: new THREE.Vector3(0, 1.5, 0), gaze: new THREE.Vector3(0, 0, 1), head: new THREE.Vector3(0, 1.6, 0),
  propR: new THREE.Vector3(), propL: new THREE.Vector3(),
});

export interface Lens {
  /** 'eyes': at Aditi's eyes, turned by `yaw`/`pitch` from where her face points; 'free': `pos` → `look` */
  mode: 'eyes' | 'free' | 'player';
  pos: THREE.Vector3;
  look: THREE.Vector3;
  /** eyes mode: extra turn of the gaze (rad) on top of her head (for a glance the neck doesn't make) */
  yaw: number;
  pitch: number;
  fov: number;
  focus: THREE.Vector3;
  bokeh: number;
  /** shake (rad), applied after aiming */
  shake: number;
  /** a hard cut this frame (no glide) */
  cut: boolean;
}

export interface Player {
  pos: THREE.Vector3;
  yaw: number;
  pitch: number;
  /** walking speed this frame (m/s) */
  speed: number;
  /** the torch in her hand is on */
  torch: boolean;
}

export interface Inspect {
  kind: 'photo' | 'phone' | 'notes' | 'reel' | 'plaque';
  /** turntable angles set by dragging */
  rotX: number;
  rotY: number;
  /** a caption under the object (what she notices) */
  note: string;
}

export interface World {
  /** scene clock (script seconds) */
  t: number;
  aditi: PersonDrive;
  kabir: PersonDrive;
  aditiEyes: Eyes;
  kabirEyes: Eyes;
  lens: Lens;
  player: Player;
  /** 'cine': the scene directs everything; 'play': the player walks and acts */
  mode: 'cine' | 'play';
  /** completed objective steps and one-off story flags */
  done: Set<string>;
  inspect: Inspect | null;
  /** 0..1 black over the frame; a caption card in the middle */
  black: number;
  card: { text: string; sub?: string; alpha: number; style?: 'title' | 'place' | 'chapter' | 'discover' };
  /** per-set state, free-form (each set documents its keys) */
  set: Record<string, number>;
  /** the phone call overlay (scene 5) */
  call: { who: string; secs: number; alpha: number; state: 'ringing' | 'live' | 'ended' } | null;
  /** the audio workstation overlay (scene 5) */
  daw: boolean;
  /** a short line of what she notices (an inspected door, a print), shown for a few seconds from `at` (scene clock) */
  toast: { text: string; at: number } | null;
}

export function makeWorld(): World {
  return {
    t: 0,
    aditi: { ...makePerson(), fp: true },
    kabir: makePerson(),
    aditiEyes: makeEyes(),
    kabirEyes: makeEyes(),
    lens: { mode: 'eyes', pos: new THREE.Vector3(), look: new THREE.Vector3(), yaw: 0, pitch: 0, fov: 50, focus: new THREE.Vector3(), bokeh: 0, shake: 0, cut: true },
    player: { pos: new THREE.Vector3(), yaw: 0, pitch: 0, speed: 0, torch: false },
    mode: 'cine',
    done: new Set(),
    inspect: null,
    black: 1,
    card: { text: '', alpha: 0 },
    set: {},
    call: null,
    daw: false,
    toast: null,
  };
}
