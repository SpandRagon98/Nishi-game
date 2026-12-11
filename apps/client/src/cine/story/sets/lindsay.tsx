import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { blob } from '../kit';
import city from '../road/assets/lindsay.json';
import { roadAsset } from '../road/assets';
import type { World } from '../world';
import { rearMistMaterial } from './car';

/**
 * Lindsay Street, Kolkata, 3:20 AM: the real district (the Esplanade build) from Hogg Market's
 * corner, the clock tower rising out of the mist on the left, and Kabir's old saloon crawling east in
 * the left lane. World = the street's frame: its centreline along +z, +x the north kerb (the car's
 * left), y up. Car space as in ./car (+z forward, +x the car's left, origin on the road under the
 * middle of the wheelbase); this car is the right-hand-drive saloon, scaled 1.1 (the model's cabin is
 * small for its people).
 *
 * World keys (w.set): carZ, carBob, steer, handprint, rearMist, bag, dash, street (lamps ×), fog,
 * flicker (0..1 the tower's lamp dying).
 */
const K = 1.1;
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
// (measured in the car: cushion top 0.51, backrest face z -0.27, roof lining 1.50)
export const SEAT = { kabir: V(-0.34, 0, -0.07), aditi: V(0.34, 0, -0.07), seatH: 0.6 };
export const WHEEL = { c: V(-0.386, 0.781, 0.359).multiplyScalar(K), r: 0.171 * K, tilt: 0.3 };
const REAR_TILT = 0.89;
const REAR_N = V(0, -Math.sin(REAR_TILT), Math.cos(REAR_TILT));
const REAR_UP = V(0, Math.cos(REAR_TILT), Math.sin(REAR_TILT));
export const REAR_GLASS = V(0.002, 1.162, -1.329).multiplyScalar(K).addScaledVector(REAR_N, -0.012);
/** the small hand on the glass (car space): where the mist texture's print sits */
export const HANDPRINT = REAR_GLASS.clone().add(V(0.033, 0, 0)).addScaledVector(REAR_UP, 0.061);
export const TOWER = V(city.tower[0], 0, city.tower[1]);

export function rimPoint(a: number, steer: number, out = new THREE.Vector3()) {
  const ang = a + steer;
  out.set(-Math.sin(ang) * WHEEL.r, Math.cos(ang) * WHEEL.r, 0);
  out.applyAxisAngle(V(1, 0, 0), WHEEL.tilt);
  return out.add(WHEEL.c);
}

/** the left lane: 1.85 m left of the street's centreline (which wanders a little) */
const LINE = city.centre.map(([x, z]) => ({ x, z })).sort((a, b) => a.z - b.z);
export function laneX(z: number) {
  let i = 0;
  while (i < LINE.length - 2 && LINE[i + 1].z < z) i++;
  const a = LINE[i];
  const b = LINE[i + 1];
  return THREE.MathUtils.lerp(a.x, b.x, THREE.MathUtils.clamp((z - a.z) / (b.z - a.z), 0, 1)) + 1.85;
}
/** a point in car space → world */
export const carAt = (w: World, x: number, y: number, z: number, out = new THREE.Vector3()) => {
  const cz = w.set.carZ ?? 0;
  return out.set(laneX(cz) + x, y + (w.set.carBob ?? 0), cz + z);
};

// ───────────────────────── the street ─────────────────────────

/** a world-space grime layer for the district's flat colours: weathering, rain streaks, soot at the foot */
function weather(m: THREE.MeshStandardMaterial, k = 1) {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uWeather = { value: k };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWW;\nvarying vec3 vWN;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWW = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvWN = normalize(mat3(modelMatrix) * objectNormal);');
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vWW; varying vec3 vWN; uniform float uWeather;
        float h3(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        float n3(vec3 x){ vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
                     mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        {
          vec3 p = vWW;
          float big = n3(p * 0.21) * 0.6 + n3(p * 0.93) * 0.3 + n3(p * 3.7) * 0.1;
          // rain streaks run down the walls from sills and parapets
          float wall = 1.0 - abs(vWN.y);
          float streak = n3(vec3(p.x * 2.3 + p.z * 2.3, p.y * 0.18, 0.0)) * n3(vec3(p.x * 0.7 - p.z * 0.7, p.y * 0.05, 3.0));
          // soot and damp at the foot of things
          float foot = 1.0 - smoothstep(0.0, 2.2, p.y);
          float g = mix(1.0, 0.55 + 0.6 * big, 0.75) * (1.0 - wall * smoothstep(0.25, 0.6, streak) * 0.45) * (1.0 - foot * 0.35);
          diffuseColor.rgb *= mix(1.0, g, uWeather);
        }`,
      );
  };
  m.customProgramCacheKey = () => 'weather';
}

function useCity() {
  return useMemo(() => {
    const root = roadAsset('city');
    const glow: Record<string, [string, number]> = { 'Lamp cream': ['#ffb066', 5], 'Warm window': ['#ff9a4a', 1.4], 'Tail red': ['#ff2010', 1] };
    const done = new Set<THREE.Material>();
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.castShadow = false;
      m.receiveShadow = false;
      m.matrixAutoUpdate = false;
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      for (const mat of mats as THREE.MeshStandardMaterial[]) {
        if (done.has(mat)) continue;
        done.add(mat);
        const name = mat.name.replace(/\.\d+$/, '');
        mat.envMapIntensity = 0.35;
        if (glow[name]) {
          mat.emissive.set(glow[name][0]);
          mat.emissiveIntensity = glow[name][1];
          mat.toneMapped = false;
          continue;
        }
        if (/^Asphalt|^Patch|^Ground|^Walk|^Curb/.test(name)) mat.roughness = Math.min(mat.roughness, 0.62); // damp after the evening
        if (/Wet asphalt|Puddle|Water/.test(name)) mat.roughness = 0.08;
        if (/glass/i.test(name)) Object.assign(mat, { roughness: 0.12, metalness: 0.6, color: mat.color.multiplyScalar(0.6) });
        if (/^Sign/.test(name)) {
          mat.emissive.set('#ffffff');
          mat.emissiveMap = mat.map;
          mat.emissiveIntensity = 0.05;
          continue;
        }
        weather(mat, /Leaf|Bark|Moss|Fabric|Skin|Hair/.test(name) ? 0.4 : 1);
      }
    });
    root.updateMatrixWorld(true);
    return root;
  }, []);
}

/** the street's lamps: halos in the mist for all of them, real light from the few nearest the car */
function Lamps({ w }: { w: React.MutableRefObject<World> }) {
  const bulbs = useMemo(() => {
    let s = 11;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    // a third of them dead at this hour; the rest sodium, one in eight a cold mercury lamp
    return city.bulbs
      .filter(([x, y]) => Math.abs(x) < 40 && y > 2.2)
      .map(([x, y, z]) => ({ p: V(x, y, z), on: rnd() > 0.33, cold: rnd() < 0.12 }));
  }, []);
  const halo = useMemo(() => {
    const on = bulbs.filter((b) => b.on);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(on.flatMap((b) => [b.p.x, b.p.y, b.p.z]), 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(on.flatMap((b) => (b.cold ? [0.55, 0.85, 0.8] : [1, 0.62, 0.28])), 3));
    const m = new THREE.PointsMaterial({ map: blob(), size: 2.3, sizeAttenuation: true, vertexColors: true, transparent: true, opacity: 0.42, depthWrite: false, blending: THREE.AdditiveBlending, fog: true });
    return new THREE.Points(g, m);
  }, [bulbs]);
  const lit = useRef<THREE.SpotLight[]>([]);
  const targets = useMemo(() => [0, 1, 2].map(() => new THREE.Object3D()), []);
  const tower = useMemo(() => bulbs.filter((b) => b.on).sort((a, b) => a.p.distanceTo(TOWER) - b.p.distanceTo(TOWER))[0], [bulbs]);
  useFrame(() => {
    const s = w.current.set;
    const cz = s.carZ ?? 0;
    const cx = laneX(cz);
    const near = bulbs
      .filter((b) => b.on)
      .map((b) => ({ b, d: Math.hypot(b.p.x - cx, b.p.z - cz - 3) }))
      .sort((a, b) => a.d - b.d)
      .slice(0, 3);
    near.forEach(({ b }, i) => {
      const l = lit.current[i];
      if (!l) return;
      const flick = b === tower ? 1 - (s.flicker ?? 0) : 1;
      l.color.set(b.cold ? '#a8e0d6' : '#ffa552');
      l.intensity = (i === 0 ? 60 : 38) * (s.street ?? 1) * flick;
      l.position.copy(b.p);
      targets[i].position.set(b.p.x * 0.6 + cx * 0.4, 0, b.p.z);
      targets[i].updateMatrixWorld();
    });
  });
  return (
    <>
      <primitive object={halo} />
      {targets.map((t, i) => (
        <primitive key={i} object={t} />
      ))}
      {[0, 1, 2].map((i) => (
        <spotLight
          key={i}
          ref={(l) => void (l && (lit.current[i] = l))}
          intensity={0}
          distance={26}
          angle={1.05}
          penumbra={0.8}
          decay={1.7}
          castShadow={i === 0}
          shadow-mapSize={[1024, 1024]}
          shadow-bias={-0.0004}
          shadow-camera-near={0.5}
          target={targets[i]}
        />
      ))}
    </>
  );
}

/** slow banks of mist drifting across the street, thicker low down and ahead of the car */
function Mist({ w }: { w: React.MutableRefObject<World> }) {
  const N = 260;
  const pts = useMemo(() => {
    let s = 5;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const base = Array.from({ length: N }, () => [(rnd() - 0.5) * 34, 0.4 + rnd() * rnd() * 5, rnd() * 140, rnd()]);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(N * 3), 3));
    // soft round puffs (the falloff is computed, so a puff clamped at the GPU's largest point never
    // shows an edge), fading out as they come near the lens and far into the fog
    const m = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uColor: { value: new THREE.Color('#7f9396') }, uScale: { value: 400 } },
      vertexShader: `uniform float uScale; varying float vA;
        void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); float d = -mv.z;
          vA = smoothstep(3.0, 10.0, d) * (1.0 - smoothstep(45.0, 80.0, d));
          gl_PointSize = 11.0 * uScale / max(d, 0.1); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform vec3 uColor; varying float vA;
        void main(){ float r = length(gl_PointCoord - 0.5) * 2.0; float a = (1.0 - smoothstep(0.0, 1.0, r)); a = a * a * 0.085 * vA;
          if (a < 0.002) discard; gl_FragColor = vec4(uColor, a); }`,
    });
    return { base, points: new THREE.Points(g, m) };
  }, []);
  const size = useThree((s) => s.size.height);
  useFrame(() => {
    const t = w.current.t;
    const cz = w.current.set.carZ ?? 0;
    (pts.points.material as THREE.ShaderMaterial).uniforms.uScale.value = size * 0.9;
    const pos = pts.points.geometry.getAttribute('position') as THREE.BufferAttribute;
    pts.base.forEach(([x, y, z, r], i) => {
      const zz = cz - 30 + ((((z - cz * 0.92 + t * (0.5 + r)) % 140) + 140) % 140);
      pos.setXYZ(i, x + Math.sin(t * 0.07 + r * 9) * 3 + t * 0.35 * (r - 0.5), y, zz);
    });
    pos.needsUpdate = true;
    pts.points.geometry.computeBoundingSphere();
  });
  return <primitive object={pts.points} />;
}

// ───────────────────────── the car ─────────────────────────

function useCar() {
  return useMemo(() => {
    const root = roadAsset('car');
    root.scale.setScalar(K);
    const wheels: THREE.Object3D[] = [];
    root.traverse((o) => {
      if (/^Wheel/.test(o.name)) wheels.push(o);
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.castShadow = true;
      m.receiveShadow = true;
      for (const mat of (Array.isArray(m.material) ? m.material : [m.material]) as THREE.MeshStandardMaterial[]) {
        const n = mat.name;
        if (/glass/i.test(n)) {
          Object.assign(mat, { transparent: true, opacity: 0.16, roughness: 0.05, metalness: 0.1, depthWrite: false, envMapIntensity: 0.45 });
          mat.color.set('#a9bcc0');
          m.castShadow = false;
          m.renderOrder = 3;
        } else if (/TailLights/.test(n)) {
          mat.emissive.set('#ff1a0a');
          mat.emissiveIntensity = 1.5;
        } else {
          mat.envMapIntensity = 0.5;
        }
      }
    });
    return { root, wheels };
  }, []);
}

function Car({ w }: { w: React.MutableRefObject<World> }) {
  const { root, wheels } = useCar();
  const bag = useMemo(() => {
    const b = roadAsset('bag');
    b.traverse((o) => void ((o as THREE.Mesh).isMesh && ((o.castShadow = true), (o.receiveShadow = true))));
    return b;
  }, []);
  const mist = useMemo(() => rearMistMaterial(true), []);
  const beam = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        uniforms: { uK: { value: 1 } },
        // soft at its silhouette (facing) and where it sinks into the road (world height), so the cone
        // never shows an edge: only light hanging in the mist
        vertexShader:
          'varying vec2 vUv; varying float vY; varying float vFace; void main(){ vUv = uv; vec4 wp = modelMatrix * vec4(position,1.0); vY = wp.y; vec3 n = normalize(mat3(modelMatrix) * normal); vFace = abs(dot(n, normalize(cameraPosition - wp.xyz))); gl_Position = projectionMatrix * viewMatrix * wp; }',
        fragmentShader:
          'uniform float uK; varying vec2 vUv; varying float vY; varying float vFace; void main(){ float a = pow(vUv.y, 2.4) * smoothstep(1.0, 0.9, vUv.y) * 0.2 * uK * vFace * vFace * smoothstep(0.0, 0.6, vY); gl_FragColor = vec4(vec3(1.0,0.94,0.82) * a, a); }',
      }),
    [],
  );
  const aims = useMemo(() => [new THREE.Object3D(), new THREE.Object3D()], []);
  const dash = useRef<THREE.PointLight>(null);
  const group = useRef<THREE.Group>(null);
  const bagRef = useRef<THREE.Group>(null);
  const roll = useRef(0);
  useFrame((_, dt) => {
    const s = w.current.set;
    const cz = s.carZ ?? 0;
    group.current?.position.set(laneX(cz), s.carBob ?? 0, cz);
    // the wheels turn with the distance driven
    roll.current = cz / (0.29 * K);
    for (const wh of wheels) wh.rotation.x = roll.current;
    const sh = mist.userData.sh as { uniforms: Record<string, { value: number }> } | undefined;
    mist.opacity = 0.55 * (s.rearMist ?? 0);
    if (sh) sh.uniforms.uPrint.value = s.handprint ?? 0;
    if (dash.current) dash.current.intensity = 0.55 * (s.dash ?? 1);
    if (bagRef.current) {
      // drawn up off her lap toward her when she looks at it
      const k = s.bagLift ?? 0;
      bagRef.current.visible = !!s.bag;
      bagRef.current.position.set(SEAT.aditi.x + 0.01, 0.705 + 0.06 * k, 0.12 + 0.1 * k);
      bagRef.current.rotation.set(-1.42 + 0.12 * k, 0.12 - 0.08 * k, 0);
    }
    void dt;
  });
  return (
    <group ref={group}>
      <primitive object={root} />
      {/* the rear glass, misted on the inside */}
      <mesh material={mist} position={REAR_GLASS} rotation={[REAR_TILT, 0, 0]} renderOrder={4}>
        <planeGeometry args={[1.16, 0.52]} />
      </mesh>
      {/* her sling bag in her lap */}
      <group ref={bagRef} position={[SEAT.aditi.x + 0.01, 0.705, 0.12]} rotation={[-1.42, 0.12, 0]}>
        <primitive object={bag} />
      </group>
      {/* the street's spill through the glass: just enough that faces read between the lamps */}
      <pointLight color="#6f8a92" intensity={0.16} distance={1.8} decay={2} position={[0, 1.12, 0.3]} />
      {/* the instruments' glow, low on his face */}
      <pointLight ref={dash} color="#8fe3c2" intensity={0.55} distance={1.3} decay={2} position={[WHEEL.c.x + 0.05, WHEEL.c.y + 0.2, WHEEL.c.z - 0.12]} />
      {/* headlamps: their light on the road and their beams in the mist */}
      {[-0.55, 0.55].map((x, i) => (
        <group key={x}>
          <primitive object={aims[i]} position={[x * 1.8, 0, 22]} />
          <spotLight color="#fff0d2" intensity={340} distance={60} angle={0.42} penumbra={0.45} decay={1.4} position={[x, 0.72, 2.35]} target={aims[i]} />
          <mesh material={beam} position={[x, 0.62, 2.4 + 8]} rotation={[-Math.PI / 2 - 0.035, 0, 0]} renderOrder={5}>
            <coneGeometry args={[2.6, 16, 24, 1, true]} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

export function LindsaySet({ w }: { w: React.MutableRefObject<World> }) {
  const cityRoot = useCity();
  const scene = useThree((s) => s.scene);
  const fog = useMemo(() => new THREE.FogExp2('#1b2523', 0.034), []);
  useEffect(() => {
    scene.fog = fog;
    scene.background = new THREE.Color('#0d1416');
    return () => {
      scene.fog = null;
      scene.background = null;
    };
  }, [scene, fog]);
  useFrame(() => {
    fog.density = w.current.set.fog ?? 0.034;
  });
  return (
    <>
      <hemisphereLight args={['#33454e', '#0e0f0f', 0.4]} />
      <primitive object={cityRoot} />
      <Lamps w={w} />
      <Mist w={w} />
      <Trees />
      <Car w={w} />
      <TowerLight w={w} />
    </>
  );
}

// open ground on the kerbs, found by casting down onto the district (clear of roofs 3.2 m round);
// none on the north side where they would hide the clock tower as the car passes it
const TREE_SPOTS = [[-7.1,-8],[6.1,-8],[6.7,13],[6.7,20],[6.7,27],[-7.1,34],[8,34],[-7.7,41],[6.7,41],[-7.7,48],[6.7,48],[-7.7,55],[6.7,55],[-7.7,62],[6.7,62],[-7.5,69],[7,69],[-10.7,76],[-7.5,83],[6.3,83],[-7.2,90],[-7.2,97],[8.5,97],[-7.2,104],[-7.2,111],[-7.2,118],[-7.2,125],[-7.2,132],[-8.5,139],[-7.2,146],[-7.2,153],[7.2,160],[7.5,167],[7.5,174],[7.5,202],[-6.3,209],[7.5,209],[-7,216],[7.5,216],[-7,223],[-7.2,230],[-7.2,237],[-7.2,244],[-7.2,251],[7.2,251],[-7.2,258],[7.2,258],[7.2,265],[6.6,272],[6.6,279],[-7.2,286],[7.2,286],[-7.2,300],[7.2,300]];

/** old roadside trees along both kerbs: the district's own broadleaf, cloned, turned and sized at random */
function Trees() {
  const group = useMemo(() => {
    const root = roadAsset('city');
    const src = ['Broadleaf_|_planted_002', 'Broadleaf_|_planted_003', 'Broadleaf_|_planted_001']
      .map((n) => root.getObjectByName(n))
      .filter((o): o is THREE.Object3D => !!o)
      .map((o) => {
        // a clone pivoting at the foot of its trunk
        const box = new THREE.Box3().setFromObject(o);
        const c = o.clone();
        c.matrixAutoUpdate = false;
        c.matrix.copy(o.matrixWorld);
        const inner = new THREE.Group();
        inner.position.set(-(box.min.x + box.max.x) / 2, -0.1, -(box.min.z + box.max.z) / 2);
        inner.add(c);
        return { inner, big: box.max.y > 9 };
      });
    const g = new THREE.Group();
    let r = 23;
    const rnd = () => ((r = (r * 16807) % 2147483647) / 2147483647);
    for (const [x, z] of TREE_SPOTS) {
      if (rnd() < 0.2 || !src.length) continue;
      const pick = src[Math.floor(rnd() * src.length)];
      const t = new THREE.Group();
      t.add(pick.inner.clone());
      t.position.set(x, 0, z);
      t.rotation.y = rnd() * Math.PI * 2;
      t.scale.setScalar((pick.big ? 0.5 : 0.7) + rnd() * 0.25);
      g.add(t);
    }
    return g;
  }, []);
  return <primitive object={group} />;
}

/** the clock tower lit from below, a cold wash fading up its face into the mist */
function TowerLight({ w }: { w: React.MutableRefObject<World> }) {
  const aim = useMemo(() => {
    const o = new THREE.Object3D();
    o.position.set(TOWER.x, 18, TOWER.z);
    o.updateMatrixWorld();
    return o;
  }, []);
  const l = useRef<THREE.SpotLight>(null);
  useFrame(() => {
    if (l.current) l.current.intensity = 900 * (1 - 0.85 * (w.current.set.flicker ?? 0));
  });
  return (
    <>
      <primitive object={aim} />
      <spotLight ref={l} color="#b9d6cf" distance={45} angle={0.5} penumbra={0.9} decay={1.6} position={[TOWER.x - 9, 0.6, TOWER.z - 9]} target={aim} />
    </>
  );
}
