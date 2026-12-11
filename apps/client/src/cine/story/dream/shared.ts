import * as THREE from 'three';
import { makePerson } from '../world';

/**
 * What the opening dream's scene (scenes/dream50.ts) and its set (sets/dream.tsx) share: where things
 * are in the flat (the numbers of scripts/dream/apt_build.py, three.js metres: x east, y up, z south),
 * and the child, a third person the set draws and the scene poses.
 */
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export const APT = {
  /** the mattress top, and her pillow's middle */
  bedTop: 0.6,
  pillow: V(-3.47, 0.7, 2.66),
  /** where her hips are in bed */
  hips: V(-2.82, 0, 2.66),
  fan: V(-2.2, 2.66, 1.9),
  winBed: V(-2.3, 1.6, 3.6),
  bedDoor: V(0, 1.0, 0.8),
  /** the front door: closed in its frame; its hinge (east jamb), its lever handle */
  front: V(2.85, 1.05, -0.04),
  hinge: V(3.29, 0, -0.04),
  handle: V(2.52, 1.0, 0.0),
  mat: V(2.85, 0.018, -0.49),
  /** where the cassette lies on the mat */
  tape: V(2.78, 0.026, -0.45),
  /** the desk top, the deck's front face centre (the deck faces west, toward her chair), her chair */
  deskTop: 0.76,
  deck: V(3.86, 0.76, 2.2),
  chair: V(3.12, 0, 2.2),
};

/** the sun as baked (its light's direction of travel, scripts/dream/apt_build.py SUN) */
export const SUN_DIR = V(-0.62, -0.42, -0.66).normalize();

/** where the dream is: its corridor runs from here toward +z, well away from the flat */
export const NM = V(60, 0, 0);

/**
 * the cassette this frame (the scene places it, the set draws it): where, turned how, and whether it
 * is anywhere at all. Its frame: x along the long side, y the short side (label up), z out of the label.
 */
export const TAPE = { show: false, pos: V(0, 0, 0), quat: new THREE.Quaternion(), reel: 0 };

/** the child in the dream (drawn by the set, posed by the scene; her eyes are the lens) */
export const KID = makePerson();
KID.fp = true;
KID.visible = false;
