import * as THREE from 'three';
import { DRACOLoader, DRACO_GLTF_CONFIG } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { setCast } from '../person';
import aditiUrl from './assets/aditi2.glb?url';
import bagUrl from './assets/aditi2_bag.glb?url';
import carUrl from './assets/car.glb?url';
import kabirUrl from './assets/kabir2.glb?url';
import cityUrl from './assets/lindsay.glb?url';

/**
 * The Road preview's own assets (scripts in scripts/road/): Lindsay Street past Hogg Market from the
 * Esplanade district file, Kabir's old saloon (right-hand drive), and the new cast on the kit's bone
 * names. Imported first by main.tsx, so the cast is swapped before anything loads people.
 */
setCast('aditi', aditiUrl, 0.965);
setCast('kabir', kabirUrl, 0.955);

const URL = { city: cityUrl, car: carUrl, bag: bagUrl };
type Key = keyof typeof URL;
const got = new Map<Key, THREE.Group>();
let all: Promise<unknown> | null = null;

export function loadRoadAssets() {
  if (!all) {
    const loader = new GLTFLoader().setDRACOLoader(new DRACOLoader().setDecoderPath(DRACO_GLTF_CONFIG));
    all = Promise.all((Object.keys(URL) as Key[]).map((k) => loader.loadAsync(URL[k]).then((g) => void got.set(k, g.scene))));
  }
  return all;
}

/** a loaded asset (after loadRoadAssets resolved) */
export const roadAsset = (k: Key) => got.get(k)!;
