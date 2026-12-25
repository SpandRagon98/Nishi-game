import * as THREE from 'three';

/**
 * The kitchen sink: a steel basin let into the counter, two fingers of grey water in it, and over it a pillar
 * tap whose washer has gone. The drop swells at the spout, falls, and lands when it is heard.
 */
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const W = 0.5;
const D = 0.4;
const DEEP = 0.17;
const WATER = 0.045;
const G = 9.81;

/** `at`: the middle of the basin on the counter's top; `counter`: what it is cut into */
export function makeSink(at: THREE.Vector3, counter: THREE.Mesh | undefined) {
  const root = new THREE.Group();
  root.position.copy(at);
  const steel = new THREE.MeshStandardMaterial({ color: '#9ea09c', roughness: 0.34, metalness: 0.75, side: THREE.DoubleSide });
  const chrome = new THREE.MeshStandardMaterial({ color: '#c4c6c4', roughness: 0.2, metalness: 0.85 });
  const dark = new THREE.MeshStandardMaterial({ color: '#0b0b0a', roughness: 0.7 });
  const add = (g: THREE.BufferGeometry, m: THREE.Material, p = V(0, 0, 0), to: THREE.Object3D = root) => {
    const o = new THREE.Mesh(g, m);
    o.position.copy(p);
    o.castShadow = o.receiveShadow = true;
    to.add(o);
    return o;
  };

  // the hole in the counter for it
  if (counter) {
    const m = (counter.material as THREE.MeshStandardMaterial).clone();
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uHole = { value: new THREE.Vector4(at.x, at.z, W / 2 - 0.004, D / 2 - 0.004) };
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vHole;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvHole = (modelMatrix * vec4(position, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vHole; uniform vec4 uHole;')
        .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
          if (vHole.y > ${(at.y - 0.12).toFixed(3)} && abs(vHole.x - uHole.x) < uHole.z && abs(vHole.z - uHole.y) < uHole.w) discard;`);
    };
    m.customProgramCacheKey = () => 'sink-hole';
    counter.material = m;
  }

  // the basin: rounded rings from the rim down to the floor of it
  {
    const N = 48;
    const ring = (w: number, d: number, r: number, y: number) =>
      Array.from({ length: N }, (_, i) => {
        const a = (i / N) * Math.PI * 2;
        const [c, s] = [Math.cos(a), Math.sin(a)];
        // a rounded rectangle, by a superellipse: squarer the smaller r is
        const n = 2 / r;
        return V(Math.sign(c) * Math.abs(c) ** n * (w / 2), y, Math.sign(s) * Math.abs(s) ** n * (d / 2));
      });
    const rings = [ring(W + 0.05, D + 0.05, 9, 0.001), ring(W + 0.045, D + 0.045, 9, 0.006), ring(W, D, 8, 0.006), ring(W - 0.012, D - 0.012, 8, -0.004), ring(W - 0.03, D - 0.03, 7, -DEEP + 0.03), ring(W - 0.07, D - 0.07, 6, -DEEP), ring(0.05, 0.05, 2, -DEEP - 0.004)];
    const pos = rings.flat().flatMap((p) => [p.x, p.y, p.z]);
    const idx: number[] = [];
    for (let k = 0; k < rings.length - 1; k++)
      for (let i = 0; i < N; i++) {
        const [a, b] = [k * N + i, k * N + ((i + 1) % N)];
        idx.push(a, b, a + N, b, b + N, a + N);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    add(g, steel).castShadow = false;
    add(new THREE.CircleGeometry(0.026, 20).rotateX(-Math.PI / 2), dark, V(0, -DEEP - 0.002, 0));
    add(new THREE.TorusGeometry(0.028, 0.003, 6, 24).rotateX(Math.PI / 2), chrome, V(0, -DEEP, 0));
  }
  const water = add(
    new THREE.PlaneGeometry(W - 0.03, D - 0.03).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: '#2b3230', roughness: 0.06, metalness: 0, transparent: true, opacity: 0.72, depthWrite: false }),
    V(0, -DEEP + WATER, 0),
  );
  water.castShadow = false;

  // the tap: a pillar behind the basin, its neck bent over, a cross head on top
  const back = -D / 2 - 0.055;
  const spout = V(0, 0.155, -0.03);
  add(new THREE.CylinderGeometry(0.03, 0.034, 0.014, 24), chrome, V(0, 0.007, back));
  add(new THREE.CylinderGeometry(0.0165, 0.0195, 0.13, 20), chrome, V(0, 0.075, back));
  add(new THREE.CylinderGeometry(0.0205, 0.0205, 0.026, 6), chrome, V(0, 0.148, back));
  const neck = new THREE.CatmullRomCurve3([V(0, 0.105, back), V(0, 0.15, back + 0.045), V(0, 0.195, back + 0.1), V(0, 0.2, -0.075), V(0, 0.187, -0.04), V(0, 0.16, -0.03)]);
  add(new THREE.TubeGeometry(neck, 40, 0.0105, 14), chrome);
  add(new THREE.CylinderGeometry(0.0135, 0.0125, 0.02, 18, 1, true), chrome, V(0, 0.163, -0.03));
  add(new THREE.CircleGeometry(0.0095, 16).rotateX(Math.PI / 2), dark, V(0, 0.156, -0.03));
  const head = new THREE.Group();
  head.position.set(0, 0.176, back);
  root.add(head);
  add(new THREE.CylinderGeometry(0.008, 0.01, 0.03, 14), chrome, V(0, 0, 0), head);
  for (const r of [0, Math.PI / 2]) {
    add(new THREE.CapsuleGeometry(0.0062, 0.056, 4, 12).rotateZ(Math.PI / 2).rotateY(r), chrome, V(0, 0.014, 0), head);
  }
  add(new THREE.SphereGeometry(0.0105, 14, 10), chrome, V(0, 0.019, 0), head);

  // the drop, and the rings it leaves
  const wet = new THREE.MeshStandardMaterial({ color: '#dfe9ec', roughness: 0.04, metalness: 0, emissive: '#8fa9b4', emissiveIntensity: 0.12, transparent: true, opacity: 0.85 });
  const drop = add(new THREE.SphereGeometry(0.0046, 12, 10), wet);
  drop.castShadow = false;
  const rings = [0, 1].map(() => {
    const r = add(new THREE.RingGeometry(0.9, 1, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#9fb4bd', transparent: true, opacity: 0, depthWrite: false }), V(0, -DEEP + WATER + 0.001, -0.03));
    r.castShadow = r.receiveShadow = false;
    return r;
  });
  const H = spout.y - (-DEEP + WATER);
  /** how long a drop takes to fall: what is heard is heard then */
  const FALL = Math.sqrt((2 * H) / G);
  let let0 = -9;
  let turn = 0;
  return {
    root,
    FALL,
    /** a drop lets go */
    fall: (t: number) => (let0 = t),
    /** `next`: when the next one goes; `shut`: she has turned it off (it drips all the same) */
    tick(t: number, dt: number, next: number, shut: boolean) {
      turn += ((shut ? 1 : 0) - turn) * (1 - Math.exp(-dt * 7));
      head.rotation.y = 0.5 + turn * 1.9;
      const f = t - let0;
      if (f < FALL) {
        drop.position.set(0, spout.y - 0.5 * G * f * f, -0.03);
        drop.scale.set(0.92, 1.25, 0.92);
      } else {
        // swelling at the lip of the spout until it is too heavy to hold
        const k = Math.min(1, Math.max(0, 1 - (next - t) / 1.1));
        drop.position.set(0, spout.y - 0.003 * k, -0.03);
        drop.scale.set(0.2 + 0.72 * k, 0.15 + 1.05 * k, 0.2 + 0.72 * k);
      }
      rings.forEach((r, i) => {
        const u = (f - FALL - i * 0.12) / 0.75;
        const on = u > 0 && u < 1;
        r.visible = on;
        if (!on) return;
        r.scale.setScalar(0.008 + u * 0.13);
        (r.material as THREE.MeshBasicMaterial).opacity = 0.34 * (1 - u) ** 2;
      });
    },
  };
}
