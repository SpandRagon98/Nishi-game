import * as THREE from 'three';
import { NO_MIRROR } from './road';

/**
 * Inside the car: the steering wheel cut loose from the body so it turns, the three dials lit and reading.
 * Nobody sits in it: Kabir and Aditi are only voices, in every view. Car space: +z ahead, +x left.
 */
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const WHEEL = { c: V(-0.41, 0.82, 0.377), r: 0.18, tilt: 0.3 };
const DIALS = [
  { x: -0.28, max: 100, big: 'C' },
  { x: -0.39, max: 120, big: 'km/h' },
  { x: -0.496, max: 1, big: 'F' },
];

export function makeCabin(body: THREE.Object3D, carRoot: THREE.Object3D) {
  /* the wheel: its triangles taken out of the car's body into a mesh that turns about the column */
  const column = new THREE.Group();
  column.position.copy(WHEEL.c);
  column.rotation.x = WHEEL.tilt;
  const wheel = new THREE.Group();
  column.add(wheel);
  body.add(column);
  carRoot.updateWorldMatrix(true, true);
  body.updateWorldMatrix(true, true);
  const toBody = body.matrixWorld.clone().invert();
  const box = new THREE.Box3(V(-0.595, 0.645, 0.312), V(-0.225, 0.995, 0.443));
  carRoot.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || Array.isArray(m.material) || m.material.name !== 'Body' || m.geometry.getAttribute('position').count < 20000) return;
    const M = toBody.clone().multiply(m.matrixWorld);
    const pos = m.geometry.getAttribute('position');
    const ix = m.geometry.index!;
    const inside = new Uint8Array(pos.count);
    const p = V();
    for (let i = 0; i < pos.count; i++) inside[i] = box.containsPoint(p.fromBufferAttribute(pos, i).applyMatrix4(M)) ? 1 : 0;
    const mine: number[] = [];
    const rest: number[] = [];
    for (let i = 0; i < ix.count; i += 3) {
      const [a, b, c] = [ix.getX(i), ix.getX(i + 1), ix.getX(i + 2)];
      (inside[a] && inside[b] && inside[c] ? mine : rest).push(a, b, c);
    }
    const g = m.geometry.clone();
    g.setIndex(mine);
    m.geometry.setIndex(rest);
    const w = new THREE.Mesh(g, m.material);
    column.updateMatrix();
    column.matrix.clone().invert().multiply(M).decompose(w.position, w.quaternion, w.scale);
    w.layers.set(NO_MIRROR);
    wheel.add(w);
  });

  /* the dials */
  const needles = DIALS.map(({ x, max, big }, k) => {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d')!;
    g.fillStyle = '#040606';
    g.fillRect(0, 0, 128, 128);
    g.translate(64, 64);
    g.strokeStyle = g.fillStyle = '#b9ffe2';
    g.font = '13px sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const n = k === 1 ? 12 : 4;
    for (let i = 0; i <= n; i++) {
      const a = -2.2 + (4.4 * i) / n;
      g.lineWidth = i % 2 ? 1.5 : 3;
      g.beginPath();
      g.moveTo(Math.sin(a) * 56, -Math.cos(a) * 56);
      g.lineTo(Math.sin(a) * 47, -Math.cos(a) * 47);
      g.stroke();
      if (k === 1 && i % 2 === 0) g.fillText(String((max / n) * i), Math.sin(a) * 36, -Math.cos(a) * 36);
    }
    g.fillText(big, 0, 26);
    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    const face = new THREE.Mesh(new THREE.CircleGeometry(0.044, 24), new THREE.MeshBasicMaterial({ map, color: '#7fa898', fog: false }));
    face.position.set(x, 0.89, 0.583);
    face.rotation.y = Math.PI;
    const hand = new THREE.Mesh(new THREE.PlaneGeometry(0.0022, 0.034).translate(0, 0.013, 0), new THREE.MeshBasicMaterial({ color: '#ff5a2a', fog: false }));
    hand.position.z = 0.001;
    face.add(hand);
    face.traverse((o) => o.layers.set(NO_MIRROR));
    body.add(face);
    return hand;
  });

  return {
    /** where the driver's eyes are, in the car's space */
    eye: V(-0.355, 1.2, -0.06),
    /** `steer`: the road wheels (+ left) */
    tick(t: number, steer: number, speed: number) {
      wheel.rotation.z = THREE.MathUtils.clamp(-steer * 3.2, -2, 2);
      const kmh = speed * 3.6;
      needles[0].rotation.z = 0.5;
      needles[1].rotation.z = 2.2 - (4.4 * Math.min(kmh, 120)) / 120 + Math.sin(t * 23) * 0.006 * Math.min(1, speed);
      needles[2].rotation.z = -0.35;
    },
  };
}
