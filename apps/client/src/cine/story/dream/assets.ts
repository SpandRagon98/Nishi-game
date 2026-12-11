import * as THREE from 'three';
import { DRACOLoader, DRACO_GLTF_CONFIG } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import childUrl from '../../notalone/cast/child.glb?url';
import { setCast } from '../person';
import aditiUrl from './assets/aditi4.glb?url';
import aptUrl from './assets/apt.glb?url';
import cassetteUrl from './assets/cassette.glb?url';
import ghostUrl from './assets/ghost.glb?url';
import maUrl from './assets/ma.glb?url';
import recorderUrl from './assets/recorder.glb?url';

/**
 * The opening dream's own cast (scripts/dream/): adult Aditi is aditi4 (aditi4_build.py: the downloaded
 * girl, dressed in a tee and pyjamas cut from her own body, on aditi2's skeleton; the Road keeps aditi2), her
 * mother is the saree avatar on the kit's bone names (ma_export.py; she takes the second person's slot,
 * which this preview never gives Kabir), the child is the CC0 child of "You're Not Alone", and the
 * ghost (ghost_export.py) keeps its own bones; the flat (apt_build.py) is baked. The cast is set by loadDreamAssets, which the preview calls before it loads people.
 */

const URL = { ghost: ghostUrl, apt: aptUrl, cassette: cassetteUrl, recorder: recorderUrl };
type Key = keyof typeof URL;
const got = new Map<Key, THREE.Group>();
let all: Promise<unknown> | null = null;

export function loadDreamAssets() {
  // (set here, not when this module loads: the Road's assets module, which the shared stage imports
  // for its street, sets its own cast as it loads, and would replace these)
  setCast('aditi', aditiUrl, 1);
  setCast('kabir', maUrl, 0.94);
  setCast('child', childUrl, 0.86);
  if (!all) {
    const loader = new GLTFLoader().setDRACOLoader(new DRACOLoader().setDecoderPath(DRACO_GLTF_CONFIG));
    all = Promise.all((Object.keys(URL) as Key[]).map((k) => loader.loadAsync(URL[k]).then((g) => void got.set(k, g.scene))));
  }
  return all;
}

/** a loaded asset (after loadDreamAssets resolved) */
export const dreamAsset = (k: Key) => got.get(k)!;
