import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { wobble } from '../../timeline';
import { makeReel } from '../inspect';
import { Slab, blob, boxGeo, paint, std, tint } from '../kit';
import type { World } from '../world';

/**
 * Aditi's flat: an old Kolkata flat on the second floor, high ceilings, mosaic floors, pale green
 * plaster. A hall runs from the front door (north) to the living room (south); off it the studio
 * (east) where she transfers old reels, and her bedroom (west); the kitchen opens off the living
 * room. Plan (metres, y up, the front door at z = −6.2):
 *
 *   bedroom x −4.2…−0.65, z −6.2…−1.4      hall x −0.65…0.65, z −6.2…0
 *   studio  x 0.65…4.2,  z −4.6…0          living x −3.2…3.2, z 0…5.2     kitchen x 3.2…5.8, z 0.6…5.2
 *
 * World keys (w.set): lights (0..1 every lamp; 0 the blackout), hall (0..1 the hall bulb), flicker,
 * morning (0..1 day through the windows), mainDoor / studioDoor (open, rad), bolt (0..1 thrown),
 * reelOn, threaded, takeup, power, playing (the deck), reelDesk (the reel lying on the desk),
 * reelFloor (the reel on the hall floor), bagReel (still in the bag), prints (0..1 the footprints),
 * writing (0..1 the note being written), fan (0..1 the ceiling fan turning).
 */
export const H = 3.05;
const T = 0.12;

/** the walls as boxes [x0, z0, x1, z1] (door gaps left open); the player keeps out of them */
export const WALLS: [number, number, number, number][] = (() => {
  const out: [number, number, number, number][] = [];
  const wx = (x: number, z0: number, z1: number, gaps: [number, number][] = []) => {
    let z = z0;
    for (const [a, b] of gaps) {
      if (a > z) out.push([x - T / 2, z, x + T / 2, a]);
      z = b;
    }
    if (z < z1) out.push([x - T / 2, z, x + T / 2, z1]);
  };
  const wz = (z: number, x0: number, x1: number, gaps: [number, number][] = []) => {
    let x = x0;
    for (const [a, b] of gaps) {
      if (a > x) out.push([x, z - T / 2, a, z + T / 2]);
      x = b;
    }
    if (x < x1) out.push([x, z - T / 2, x1, z + T / 2]);
  };
  wx(-0.65, -6.2, 0, [[-3.6, -2.7]]); // hall west (bedroom door)
  wx(0.65, -6.2, 0, [[-1.9, -1.0]]); // hall east (studio door)
  wz(-6.2, -4.2, 4.2, [[-0.5, 0.5]]); // the front wall (front door)
  wx(-4.2, -6.2, -1.4);
  wz(-1.4, -4.2, -0.65);
  wz(-4.6, 0.65, 4.2);
  wx(4.2, -4.6, 0);
  wz(0, -3.2, 4.2, [[-0.65, 0.65]]); // the living room's north wall, the studio's south
  wx(-3.2, 0, 5.2);
  wz(5.2, -3.2, 5.8);
  wx(3.2, 0, 5.2, [[1.6, 3.2]]); // the kitchen arch
  wx(5.8, 0.6, 5.2);
  wz(0.6, 3.2, 5.8);
  return out;
})();

/** furniture the player walks round */
export const FURNITURE: [number, number, number, number][] = [
  [-3.15, 1.4, -2.3, 3.6], // sofa
  [-1.9, 2.0, -1.1, 3.0], // coffee table
  [-2.9, 0.05, -1.3, 0.45], // bookshelf
  [0.8, 3.4, 2.2, 4.4], // dining table
  [5.2, 1.0, 5.8, 5.0], // kitchen counter
  [3.6, 4.5, 4.2, 5.15], // fridge
  [3.45, -3.9, 4.15, -1.3], // studio desk
  [0.75, -4.55, 2.6, -4.15], // reel shelves
  [-4.1, -6.1, -2.6, -4.1], // bed
  [-4.15, -2.4, -3.5, -1.5], // almirah
  [0.25, -5.9, 0.6, -5.2], // hall console
];
export const FLAT_AREA: [number, number, number, number] = [-4.2, -6.2, 5.8, 5.2];

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
/** where things are */
export const FLAT = {
  deck: V(3.95, 0.76, -2.65),
  chair: V(3.08, 0, -2.65),
  bag: V(0.43, 0.9, -5.6),
  phone: V(0.42, 0.87, -5.3),
  photo: V(-2.1, 1.17, 0.3),
  notes: V(3.62, 0.77, -3.45),
  pad: V(3.62, 0.77, -2.0),
  screen: V(4.02, 1.06, -1.75),
  mainDoor: V(0, 1.1, -6.2),
  lock: V(0.38, 1.12, -6.12),
  studioDoor: V(0.65, 1.1, -1.45),
  reelFloor: V(0.28, 0.01, -2.15),
  kitchen: V(4.9, 0, 3.0),
  sofa: V(-2.75, 0, 2.5),
};

/** a point on the deck's front (local: x along the panel to its right, y up from the desk, z out of it) → world */
export const deckAt = (x: number, y: number, z: number) => V(FLAT.deck.x - z, FLAT.deck.y + y, FLAT.deck.z + x);

/** the footprints: small, bare, from the studio doorway down the hall to the front door, and no further */
export const PRINTS: { x: number; z: number; yaw: number; left: boolean }[] = (() => {
  const out: { x: number; z: number; yaw: number; left: boolean }[] = [];
  const path = [V(0.62, 0, -1.4), V(0.15, 0, -1.9), V(0.02, 0, -3.5), V(0.0, 0, -5.95)];
  let along = 0;
  let i = 0;
  for (let s = 0; s < path.length - 1; s++) {
    const a = path[s];
    const b = path[s + 1];
    const len = a.distanceTo(b);
    const yaw = Math.atan2(b.x - a.x, b.z - a.z);
    for (; along < len; along += 0.24, i++) {
      const p = a.clone().lerp(b, along / len);
      const side = i % 2 ? 1 : -1;
      out.push({ x: p.x + Math.cos(yaw) * side * 0.06, z: p.z - Math.sin(yaw) * side * 0.06, yaw, left: side > 0 });
    }
    along -= len;
  }
  return out;
})();

function footTex() {
  return paint(64, 128, (c, w, h) => {
    c.fillStyle = '#000';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#fff';
    c.filter = 'blur(2px)';
    c.beginPath();
    c.ellipse(w / 2, h * 0.68, 15, 26, 0, 0, Math.PI * 2);
    c.fill();
    c.beginPath();
    c.ellipse(w / 2 + 2, h * 0.36, 17, 18, 0, 0, Math.PI * 2);
    c.fill();
    for (const [x, y, r] of [[18, 22, 6], [28, 16, 5], [37, 15, 4.5], [45, 18, 4], [51, 24, 3.5]] as const) {
      c.beginPath();
      c.arc(x, y, r, 0, Math.PI * 2);
      c.fill();
    }
  }, false);
}

/** the deck: an open-reel recorder stood upright on the desk, two spindles, the head block, meters, keys */
function Deck({ w }: { w: React.MutableRefObject<World> }) {
  const parts = useMemo(() => {
    const face = paint(512, 512, (c, W, Hh) => {
      c.fillStyle = '#26282a';
      c.fillRect(0, 0, W, Hh);
      // brushed aluminium bands
      for (let y = 0; y < Hh; y++) {
        c.fillStyle = `rgba(255,255,255,${0.02 + Math.random() * 0.025})`;
        c.fillRect(0, y, W, 1);
      }
      c.fillStyle = '#a8a59d';
      c.font = '600 22px "IBM Plex Mono"';
      c.fillText('SONORA 7700', 26, 488);
      c.font = '500 13px "IBM Plex Mono"';
      c.fillStyle = '#8a877f';
      c.fillText('3-HEAD · 7½ / 3¾ IPS', 330, 488);
      c.fillText('SUPPLY', 70, 40);
      c.fillText('TAKE-UP', 380, 40);
      c.fillText('POWER', 435, 404);
      c.fillText('REW   PLAY   FF   STOP', 190, 404);
    });
    const vu = paint(128, 80, (c, W, Hh) => {
      c.fillStyle = '#e8d9a8';
      c.fillRect(0, 0, W, Hh);
      c.strokeStyle = '#3a3324';
      c.lineWidth = 1.5;
      c.beginPath();
      c.arc(W / 2, Hh * 1.05, Hh * 0.8, Math.PI * 1.2, Math.PI * 1.8);
      c.stroke();
      c.strokeStyle = '#a0261c';
      c.beginPath();
      c.arc(W / 2, Hh * 1.05, Hh * 0.8, Math.PI * 1.62, Math.PI * 1.8);
      c.stroke();
      c.fillStyle = '#3a3324';
      c.font = '600 11px "IBM Plex Mono"';
      c.fillText('VU', W / 2 - 8, Hh * 0.75);
    });
    const vuMat = new THREE.MeshStandardMaterial({ map: vu, emissive: '#ffb45a', emissiveMap: vu, emissiveIntensity: 0 });
    return { face, vu, vuMat };
  }, []);
  const supply = useMemo(() => makeReel(0.072), []);
  const take = useMemo(() => makeReel(0.034), []);
  const sup = useRef<THREE.Group>(null);
  const tk = useRef<THREE.Group>(null);
  const tape = useRef<THREE.Group>(null);
  const needles = useRef<THREE.Mesh[]>([]);
  const powerLed = useRef<THREE.MeshBasicMaterial>(null);
  const playKey = useRef<THREE.Mesh>(null);
  useFrame((_, dt) => {
    const s = w.current.set;
    if (sup.current) {
      sup.current.visible = (s.reelOn ?? 0) > 0.5;
      sup.current.position.z = 0.125 + (1 - Math.min(1, s.reelOn ?? 0)) * 0.05;
      if (s.playing) sup.current.rotation.z += dt * 2.2 * (s.playing ?? 0);
    }
    if (tk.current) {
      tk.current.visible = (s.takeup ?? 0) > 0.5;
      if (s.playing) tk.current.rotation.z += dt * 4.0 * (s.playing ?? 0);
    }
    if (tape.current) tape.current.visible = (s.threaded ?? 0) > 0.5;
    const on = s.power ?? 0;
    parts.vuMat.emissiveIntensity = on * 0.55;
    if (powerLed.current) powerLed.current.color.set(on > 0.5 ? '#ff4a2a' : '#3a1410');
    const t = w.current.aditi.time;
    needles.current.forEach((n, i) => {
      if (!n) return;
      const lvl = (s.playing ?? 0) * (0.35 + 0.3 * Math.abs(wobble(t * 3.3, i * 3)) + (s.vu ?? 0) * 0.4);
      n.rotation.z = 0.55 - lvl * 1.0;
    });
    if (playKey.current) playKey.current.position.z = 0.012 - (s.playing ? 0.006 : 0);
  });
  // tape path: off the supply reel, round the guide, across the heads, past the capstan, onto the take-up
  const path = useMemo(() => {
    const pts = [V(-0.18, 0.28, 0.125), V(-0.15, 0.15, 0.125), V(-0.06, 0.12, 0.13), V(0.06, 0.12, 0.13), V(0.15, 0.15, 0.125), V(0.13, 0.28, 0.125)];
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.0035, 4, false);
  }, []);
  const alu = useMemo(() => std('#b8b6b0', 0.35, 0.8), []);
  const black = useMemo(() => std('#121314', 0.5, 0.2), []);
  return (
    <group position={FLAT.deck} rotation={[0, -Math.PI / 2, 0]}>
      {/* the cabinet, wood sides, the aluminium face */}
      <mesh geometry={useMemo(() => new RoundedBoxGeometry(0.48, 0.5, 0.22, 3, 0.01), [])} material={tint('wood', '#4a2c18', { roughness: 0.5 })} position={[0, 0.25, 0]} castShadow receiveShadow />
      <mesh position={[0, 0.25, 0.111]}>
        <planeGeometry args={[0.44, 0.46]} />
        <meshStandardMaterial map={parts.face} roughness={0.38} metalness={0.7} />
      </mesh>
      {/* the spindles */}
      {[-0.11, 0.11].map((x) => (
        <mesh key={x} material={alu} position={[x, 0.31, 0.125]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.009, 0.009, 0.04, 12]} />
        </mesh>
      ))}
      <group ref={sup} position={[-0.11, 0.31, 0.125]}>
        <primitive object={supply} />
      </group>
      <group ref={tk} position={[0.11, 0.31, 0.135]}>
        <primitive object={take} />
      </group>
      {/* the head block, the guides, the capstan and its rubber roller */}
      <mesh geometry={boxGeo(0.16, 0.06, 0.03)} material={black} position={[0, 0.12, 0.125]} castShadow />
      {[-0.045, 0, 0.045].map((x) => (
        <mesh key={x} material={alu} position={[x, 0.128, 0.142]}>
          <boxGeometry args={[0.018, 0.022, 0.012]} />
        </mesh>
      ))}
      {[-0.15, 0.15].map((x) => (
        <mesh key={x} material={alu} position={[x, 0.15, 0.13]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.008, 0.008, 0.03, 12]} />
        </mesh>
      ))}
      <mesh material={black} position={[0.1, 0.12, 0.14]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.013, 0.013, 0.025, 16]} />
      </mesh>
      <group ref={tape}>
        <mesh geometry={path} material={useMemo(() => std('#3a281b', 0.45), [])} />
      </group>
      {/* the meters, their needles; the keys; power */}
      {[-0.16, -0.07].map((x, i) => (
        <group key={x} position={[x, 0.05, 0.113]}>
          <mesh material={parts.vuMat}>
            <planeGeometry args={[0.075, 0.047]} />
          </mesh>
          <mesh ref={(m) => void (m && (needles.current[i] = m))} position={[0, -0.022, 0.002]} rotation={[0, 0, 0.55]}>
            <planeGeometry args={[0.0016, 0.08]} />
            <meshBasicMaterial color="#1b1712" />
          </mesh>
        </group>
      ))}
      {[0.0, 0.035, 0.07, 0.105].map((x, i) => (
        <mesh key={x} ref={i === 1 ? playKey : undefined} geometry={boxGeo(0.028, 0.018, 0.012)} material={i === 1 ? alu : black} position={[x, 0.05, 0.12]} />
      ))}
      <mesh material={alu} position={[0.17, 0.05, 0.12]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.012, 0.012, 0.02, 16]} />
      </mesh>
      <mesh position={[0.2, 0.05, 0.113]}>
        <circleGeometry args={[0.004, 10]} />
        <meshBasicMaterial ref={powerLed} color="#3a1410" toneMapped={false} />
      </mesh>
    </group>
  );
}

/** the note pad on the desk: what she writes from the tape appears line by line */
function Pad({ w }: { w: React.MutableRefObject<World> }) {
  const cv = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 360;
    return c;
  }, []);
  const tex = useMemo(() => {
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  }, [cv]);
  const last = useRef(-1);
  useFrame(() => {
    const k = Math.round((w.current.set.writing ?? 0) * 60) / 60;
    if (k === last.current) return;
    last.current = k;
    const c = cv.getContext('2d')!;
    c.fillStyle = '#efe8d4';
    c.fillRect(0, 0, 512, 360);
    c.strokeStyle = '#b9c6d8';
    for (let y = 40; y < 360; y += 34) {
      c.beginPath();
      c.moveTo(0, y);
      c.lineTo(512, y);
      c.stroke();
    }
    const text = ['Rai Bari', 'Kalsora', 'Site Two', '"all further investigations', '  have been suspended"'];
    const total = text.join('').length;
    let n = Math.floor(k * total);
    c.fillStyle = '#1d2a55';
    c.font = 'italic 500 40px "Cormorant Garamond", serif';
    text.forEach((line, i) => {
      if (n <= 0) return;
      const s = line.slice(0, n);
      n -= line.length;
      c.font = i < 3 ? 'italic 500 44px "Cormorant Garamond", serif' : 'italic 400 30px "Cormorant Garamond", serif';
      c.fillText(s, 30, 70 + i * 60 - (i > 2 ? 20 * (i - 3) : 0));
    });
    if (k > 0.55) {
      c.strokeStyle = '#1d2a55';
      c.lineWidth = 2;
      c.beginPath();
      c.ellipse(120, 120, 110, 80, -0.05, 0, Math.PI * 2 * Math.min(1, (k - 0.55) * 4));
      c.stroke();
    }
    tex.needsUpdate = true;
  });
  return (
    <mesh position={FLAT.pad} rotation={[-Math.PI / 2, 0, -Math.PI / 2]} receiveShadow>
      <planeGeometry args={[0.21, 0.15]} />
      <meshStandardMaterial map={tex} roughness={0.85} />
    </mesh>
  );
}

/** a window on a wall: frame, grill, glass, and what's beyond (night city glow or morning sky) */
function Win({ at, rotY, w: ww, h, sky }: { at: [number, number, number]; rotY: number; w: number; h: number; sky: THREE.Material }) {
  const frame = tint('wood', '#5b3c24', { roughness: 0.6 });
  const iron = std('#1e2022', 0.6, 0.6);
  return (
    <group position={at} rotation={[0, rotY, 0]}>
      <mesh material={sky} position={[0, 0, -0.02]}>
        <planeGeometry args={[ww, h]} />
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={s} geometry={boxGeo(0.07, h + 0.1, 0.08)} material={frame} position={[(s * (ww + 0.07)) / 2, 0, 0]} />
      ))}
      {[-1, 1].map((s) => (
        <mesh key={s} geometry={boxGeo(ww + 0.14, 0.07, 0.08)} material={frame} position={[0, (s * (h + 0.07)) / 2, 0]} />
      ))}
      {Array.from({ length: Math.round(ww / 0.12) - 1 }, (_, i) => (
        <mesh key={i} material={iron} position={[-ww / 2 + (i + 1) * (ww / Math.round(ww / 0.12)), 0, 0.03]}>
          <cylinderGeometry args={[0.007, 0.007, h, 6]} />
        </mesh>
      ))}
      <mesh material={iron} position={[0, 0, 0.03]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.007, 0.007, ww, 6]} />
      </mesh>
    </group>
  );
}

/** a hinged door: `open` is the angle the set keeps under `key` */
function Door({ w, hinge, width, rotY, k, dir = 1, color = '#6a4428' }: { w: React.MutableRefObject<World>; hinge: [number, number, number]; width: number; rotY: number; k: string; dir?: number; color?: string }) {
  const g = useRef<THREE.Group>(null);
  useFrame(() => {
    if (g.current) g.current.rotation.y = rotY + dir * (w.current.set[k] ?? 0);
  });
  const wood = tint('wood', color, { roughness: 0.55 });
  return (
    <group ref={g} position={hinge}>
      <mesh geometry={boxGeo(width - 0.02, 2.12, 0.045, 'wood')} material={wood} position={[width / 2, 1.07, 0]} castShadow receiveShadow />
      {[0.45, 1.5].map((y) => (
        <mesh key={y} geometry={boxGeo(width * 0.7, 0.62, 0.012)} material={wood} position={[width / 2, y, 0.028]} castShadow />
      ))}
      <mesh material={std('#b39553', 0.3, 0.9)} position={[width - 0.09, 1.02, 0.045]}>
        <sphereGeometry args={[0.026, 12, 10]} />
      </mesh>
    </group>
  );
}

export function FlatSet({ w }: { w: React.MutableRefObject<World> }) {
  const scene = useThree((s) => s.scene);
  const fog = useMemo(() => new THREE.FogExp2('#0c0d0e', 0.012), []);
  useEffect(() => {
    scene.fog = fog;
    scene.background = new THREE.Color('#050506');
    return () => {
      scene.fog = null;
      scene.background = null;
    };
  }, [scene, fog]);

  const m = useMemo(() => {
    const night = new THREE.MeshBasicMaterial({ color: '#141a24' });
    const day = new THREE.MeshBasicMaterial({ color: '#dfe8ee', toneMapped: true });
    const sky = new THREE.MeshBasicMaterial({ color: '#141a24' });
    return {
      floor: tint('mosaic', '#8a6c5c', { roughness: 0.5 }),
      hallFloor: tint('mosaic', '#7d6658', { roughness: 0.45 }),
      wall: tint('plaster', '#b5c2b1'),
      studioWall: tint('plaster', '#9ea39c'),
      bedWall: tint('plaster', '#c4b7a2'),
      ceiling: tint('ceiling', '#d9d4c6'),
      wood: tint('wood', '#5a3a22', { roughness: 0.55 }),
      dark: std('#1a1b1d', 0.7),
      foam: std('#2b2d30', 0.95),
      fabric: std('#5d4a3a', 0.9),
      cushion: std('#7a5f44', 0.92),
      steel: std('#a9adb0', 0.35, 0.8),
      white: std('#d9d7cf', 0.5),
      landing: tint('concrete', '#7c786e'),
      night, day, sky,
      bulb: new THREE.MeshBasicMaterial({ color: '#ffd9a0', toneMapped: false }),
      tube: new THREE.MeshBasicMaterial({ color: '#e8f4ff', toneMapped: false }),
      halo: new THREE.SpriteMaterial({ map: blob(), color: '#ffcf8a', transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending }),
      screen: new THREE.MeshBasicMaterial({ map: dawScreen(), toneMapped: false }),
      print: new THREE.MeshStandardMaterial({ color: '#1b1612', roughness: 0.15, metalness: 0, alphaMap: footTex(), transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }),
    };
  }, []);

  const L = useRef<Record<string, THREE.Light | null>>({});
  const bulbs = useRef<THREE.MeshBasicMaterial[]>([]);
  const fan = useRef<THREE.Group>(null);
  const deskReel = useRef<THREE.Group>(null);
  const floorReel = useRef<THREE.Group>(null);
  const bolt = useRef<THREE.Mesh>(null);
  const bagReel = useRef<THREE.Group>(null);
  const reelA = useMemo(() => makeReel(0.072), []);
  const reelB = useMemo(() => makeReel(0.072), []);
  const reelC = useMemo(() => makeReel(0.072), []);
  const studioAim = useMemo(() => new THREE.Object3D(), []);
  const sunAim = useMemo(() => new THREE.Object3D(), []);
  useFrame((_, dt) => {
    const s = w.current.set;
    const on = s.lights ?? 1;
    const fl = s.flicker ?? 0;
    const t = w.current.aditi.time;
    const flick = fl > 0 ? Math.max(0, 1 - fl * (wobble(t * 23, 3) > 0.2 ? 1 : 0)) : 1;
    const day = s.morning ?? 0;
    const lamp = on * (1 - day * 0.85);
    const set = (k: string, v: number) => {
      const l = L.current[k];
      if (l) l.intensity = v;
    };
    set('living', 4.2 * lamp * flick);
    set('hall', 4.2 * on * (s.hall ?? 1) * flick * (1 - day));
    set('studio', 1.5 * lamp * flick);
    set('studioCeil', 2.2 * lamp * flick);
    set('monitor', 0.6 * (on > 0.1 ? 1 : 0) * (0.6 + day * 0.4));
    set('kitchen', 3.0 * lamp);
    set('bedroom', 0.5 * lamp);
    set('landing', 1.6 * (1 - day));
    set('amb', 0.12 + day * 0.9 + on * 0.1);
    set('sun', day * 22);
    set('studioDay', day * 12);
    bulbs.current.forEach((b) => b && b.color.setScalar(0.15 + 0.85 * on * flick));
    m.sky.color.set(day > 0.5 ? '#e6eef2' : '#141a24');
    fog.color.set(day > 0.5 ? '#9aa3a6' : '#0c0d0e');
    fog.density = day > 0.5 ? 0.004 : 0.012;
    if (fan.current) fan.current.rotation.y += dt * 5.5 * (s.fan ?? 1) * on;
    if (deskReel.current) deskReel.current.visible = (s.reelDesk ?? 0) > 0.5;
    if (floorReel.current) floorReel.current.visible = (s.reelFloor ?? 0) > 0.5;
    if (bagReel.current) bagReel.current.visible = (s.bagReel ?? 0) > 0.5;
    if (bolt.current) bolt.current.position.x = 0.36 + (s.bolt ?? 1) * 0.07;
    const pk = s.prints ?? 0;
    m.print.opacity = pk * 0.75;
  });

  return (
    <>
      <hemisphereLight ref={(l) => void (L.current.amb = l)} args={['#b8c4cc', '#3a2e26', 0.14]} />
      {/* floors, ceilings */}
      <Slab a={[-4.2, -0.02, -6.2]} b={[5.8, 0, 5.2]} mat={m.floor} id="mosaic" shadow={false} />
      <Slab a={[-0.65, 0.0, -6.2]} b={[0.65, 0.004, 0]} mat={m.hallFloor} id="mosaic" shadow={false} />
      <Slab a={[-4.2, H, -6.2]} b={[5.8, H + 0.05, 5.2]} mat={m.ceiling} id="ceiling" shadow={false} />
      {/* walls, and the lintels over the doors */}
      {WALLS.map(([x0, z0, x1, z1], i) => {
        const studio = x0 >= 0.6 && z1 <= 0.07 && z0 >= -4.7;
        const bed = x1 <= -0.59 && z1 <= -1.3;
        return <Slab key={i} a={[x0, 0, z0]} b={[x1, H, z1]} mat={studio ? m.studioWall : bed ? m.bedWall : m.wall} id="plaster" />;
      })}
      {[[-0.71, -3.6, -0.59, -2.7], [0.59, -1.9, 0.71, -1.0], [-0.5, -6.26, 0.5, -6.14], [-0.65, -0.06, 0.65, 0.06], [3.14, 1.6, 3.26, 3.2]].map(([x0, z0, x1, z1], i) => (
        <Slab key={`l${i}`} a={[x0, 2.18, z0]} b={[x1, H, z1]} mat={m.wall} id="plaster" />
      ))}
      {/* a dado of darker paint along the hall */}
      {[-1, 1].map((s) => (
        <Slab key={s} a={[s * 0.585 - 0.004, 0, -6.14]} b={[s * 0.585 + 0.004, 0.12, -0.06]} mat={m.wood} shadow={false} />
      ))}

      {/* ── the landing outside the front door ── */}
      <Slab a={[-1.3, -0.02, -8.2]} b={[1.3, 0, -6.26]} mat={m.landing} id="concrete" shadow={false} />
      <Slab a={[-1.3, 0, -8.3]} b={[1.3, H, -8.2]} mat={m.landing} id="concrete" />
      <Slab a={[-1.4, 0, -8.2]} b={[-1.3, H, -6.26]} mat={m.landing} id="concrete" />
      <Slab a={[1.3, 0, -8.2]} b={[1.4, H, -6.26]} mat={m.landing} id="concrete" />
      <pointLight ref={(l) => void (L.current.landing = l)} color="#ffd6a0" intensity={1.6} distance={5} decay={2} position={[0.8, 2.6, -7.6]} />
      <mesh material={m.bulb} position={[0.8, 2.65, -7.6]}>
        <sphereGeometry args={[0.04, 10, 8]} />
      </mesh>

      {/* ── the front door, its bolt; the hall console with her bag and phone ── */}
      <Door w={w} hinge={[-0.5, 0, -6.2]} width={1.0} rotY={0} k="mainDoor" dir={-1} color="#4d2f1c" />
      <mesh geometry={boxGeo(0.14, 0.035, 0.03)} material={m.steel} position={[0.38, 1.12, -6.15]} />
      <mesh ref={bolt} geometry={boxGeo(0.1, 0.014, 0.014)} material={m.steel} position={[0.43, 1.12, -6.13]} />
      <mesh geometry={boxGeo(0.35, 0.03, 0.7)} material={m.wood} position={[0.43, 0.84, -5.55]} castShadow receiveShadow />
      {[[-0.14, -0.3], [0.14, -0.3], [-0.14, 0.3], [0.14, 0.3]].map(([x, z]) => (
        <mesh key={`${x}${z}`} geometry={boxGeo(0.03, 0.84, 0.03)} material={m.wood} position={[0.43 + x, 0.42, -5.55 + z]} />
      ))}
      <group position={FLAT.bag}>
        <mesh geometry={useMemo(() => new RoundedBoxGeometry(0.3, 0.1, 0.36, 3, 0.04), [])} material={m.fabric} rotation={[0, 0.3, 0]} castShadow />
        <group ref={bagReel} position={[0, 0.04, 0.05]} rotation={[-Math.PI / 2 + 0.2, 0, 0.4]}>
          <primitive object={reelC} />
        </group>
      </group>
      <mesh position={FLAT.phone} rotation={[-Math.PI / 2, 0, 0.3]}>
        <boxGeometry args={[0.072, 0.15, 0.009]} />
        <meshStandardMaterial color="#15171a" roughness={0.3} metalness={0.5} />
      </mesh>

      {/* ── the hall bulb ── */}
      <pointLight ref={(l) => void (L.current.hall = l)} color="#ffcf90" intensity={2.6} distance={8} decay={1.8} position={[0, 2.7, -3.3]} castShadow shadow-mapSize={[512, 512]} shadow-bias={-0.002} />
      <mesh position={[0, 2.78, -3.3]}>
        <sphereGeometry args={[0.05, 12, 10]} />
        <meshBasicMaterial ref={(b) => void (b && (bulbs.current[0] = b))} color="#ffd9a0" toneMapped={false} />
      </mesh>
      <mesh material={m.dark} position={[0, 2.92, -3.3]}>
        <cylinderGeometry args={[0.005, 0.005, 0.26, 6]} />
      </mesh>

      {/* ── the footprints ── */}
      {PRINTS.map((p, i) => (
        <mesh key={i} material={m.print} position={[p.x, 0.008, p.z]} rotation={[-Math.PI / 2, 0, p.yaw + Math.PI]} scale={[p.left ? -1 : 1, 1, 1]}>
          <planeGeometry args={[0.075, 0.15]} />
        </mesh>
      ))}

      {/* ── the studio door; the studio ── */}
      <Door w={w} hinge={[0.65, 0, -1.9]} width={0.9} rotY={-Math.PI / 2} k="studioDoor" dir={1} />
      <Door w={w} hinge={[-0.65, 0, -2.7]} width={0.9} rotY={Math.PI / 2} k="bedDoor" dir={1} color="#5d3b22" />
      {/* the desk along the east wall, the deck on it, the computer, the lamp, her notes */}
      <mesh geometry={boxGeo(0.7, 0.04, 2.6, 'wood')} material={m.wood} position={[3.8, 0.74, -2.6]} castShadow receiveShadow />
      {[-1.25, 1.25].map((z) => (
        <mesh key={z} geometry={boxGeo(0.66, 0.72, 0.04)} material={m.wood} position={[3.8, 0.36, -2.6 + z]} castShadow />
      ))}
      <Deck w={w} />
      <group ref={deskReel} position={[3.62, 0.775, -3.0]} rotation={[-Math.PI / 2, 0, -Math.PI / 2]}>
        <primitive object={reelA} />
      </group>
      <group ref={floorReel} position={FLAT.reelFloor} rotation={[-Math.PI / 2, 0, 1.1]}>
        <primitive object={reelB} />
      </group>
      <group position={[4.02, 0.76, -1.75]}>
        <mesh geometry={boxGeo(0.18, 0.02, 0.22)} material={m.dark} position={[0, 0.01, 0]} />
        <mesh geometry={boxGeo(0.04, 0.26, 0.04)} material={m.dark} position={[0, 0.14, 0]} />
        <mesh geometry={boxGeo(0.04, 0.34, 0.56)} material={m.dark} position={[-0.02, 0.36, 0]} castShadow />
        <mesh material={m.screen} position={[-0.041, 0.36, 0]} rotation={[0, -Math.PI / 2, 0]}>
          <planeGeometry args={[0.52, 0.3]} />
        </mesh>
      </group>
      <pointLight ref={(l) => void (L.current.monitor = l)} color="#a9c6e8" intensity={0.6} distance={2.2} decay={2} position={[3.75, 1.1, -1.75]} />
      <mesh geometry={boxGeo(0.16, 0.02, 0.42)} material={m.dark} position={[3.62, 0.77, -1.75]} />
      {/* the desk lamp: an anglepoise bent over the deck */}
      <group position={[4.05, 0.76, -3.6]}>
        <mesh material={m.dark} position={[0, 0.01, 0]}>
          <cylinderGeometry args={[0.07, 0.08, 0.02, 20]} />
        </mesh>
        <mesh material={m.dark} position={[-0.05, 0.22, 0.05]} rotation={[0.25, 0, 0.3]}>
          <cylinderGeometry args={[0.008, 0.008, 0.44, 8]} />
        </mesh>
        <mesh material={m.dark} position={[-0.2, 0.45, 0.25]} rotation={[-0.8, 0, 0.6]}>
          <cylinderGeometry args={[0.008, 0.008, 0.4, 8]} />
        </mesh>
        <mesh material={m.dark} position={[-0.28, 0.42, 0.45]} rotation={[0.9, 0, 0.5]}>
          <coneGeometry args={[0.07, 0.12, 20, 1, true]} />
        </mesh>
      </group>
      <primitive object={studioAim} position={[3.7, 0.8, -2.7]} />
      <spotLight ref={(l) => void (L.current.studio = l)} target={studioAim} color="#ffd8a0" intensity={7} distance={6} angle={0.85} penumbra={0.7} decay={1.6} position={[3.78, 1.18, -3.15]} castShadow shadow-mapSize={[1024, 1024]} shadow-bias={-0.0006} />
      <pointLight ref={(l) => void (L.current.studioCeil = l)} color="#ffd3a0" intensity={2.2} distance={6} decay={1.8} position={[2.3, 2.75, -2.3]} />
      <mesh position={[2.3, 2.85, -2.3]}>
        <sphereGeometry args={[0.05, 12, 10]} />
        <meshBasicMaterial ref={(b) => void (b && (bulbs.current[1] = b))} color="#ffd9a0" toneMapped={false} />
      </mesh>
      <Pad w={w} />
      {/* her transfer log, the loose sheets */}
      <mesh position={FLAT.notes} rotation={[-Math.PI / 2, 0, 1.4]}>
        <planeGeometry args={[0.21, 0.29]} />
        <meshStandardMaterial map={notesTex()} roughness={0.85} />
      </mesh>
      {/* the chair */}
      <group position={FLAT.chair} rotation={[0, Math.PI / 2, 0]}>
        <mesh geometry={useMemo(() => new RoundedBoxGeometry(0.48, 0.08, 0.46, 3, 0.03), [])} material={m.dark} position={[0, 0.48, 0]} castShadow />
        <mesh geometry={useMemo(() => new RoundedBoxGeometry(0.46, 0.5, 0.06, 3, 0.03), [])} material={m.dark} position={[0, 0.8, -0.24]} rotation={[-0.12, 0, 0]} castShadow />
        <mesh material={m.steel} position={[0, 0.24, 0]}>
          <cylinderGeometry args={[0.025, 0.025, 0.44, 10]} />
        </mesh>
        <mesh material={m.dark} position={[0, 0.03, 0]}>
          <cylinderGeometry args={[0.28, 0.28, 0.03, 5]} />
        </mesh>
      </group>
      {/* acoustic panels, the shelves of reel boxes, two speakers */}
      {[-3.9, -3.1, -2.3, -1.5, -0.7].map((z) => (
        <mesh key={z} geometry={boxGeo(0.05, 0.6, 0.6)} material={m.foam} position={[4.12, 1.75, z]} />
      ))}
      <mesh geometry={boxGeo(1.85, 1.9, 0.38, 'wood')} material={m.wood} position={[1.68, 0.95, -4.36]} castShadow receiveShadow />
      {Array.from({ length: 4 }, (_, row) =>
        Array.from({ length: 14 }, (_, i) => (
          <mesh key={`${row}-${i}`} geometry={boxGeo(0.1, 0.19, 0.2)} material={tint('wood', ['#c9b08a', '#a58e6c', '#d7c9a8', '#8b7a5c'][(i + row) % 4], { roughness: 0.9 })} position={[0.88 + i * 0.115, 0.25 + row * 0.46, -4.2]} />
        )),
      )}
      {[-3.85, -1.35].map((z) => (
        <mesh key={z} geometry={boxGeo(0.22, 0.34, 0.2)} material={m.dark} position={[4.0, 1.0, z]} castShadow />
      ))}
      {/* a high window in the studio's north wall: daylight in the morning */}
      <Win at={[2.9, 2.4, -4.53]} rotY={0} w={0.9} h={0.5} sky={m.sky} />
      <pointLight ref={(l) => void (L.current.studioDay = l)} color="#e9f0f4" intensity={0} distance={7} decay={1.4} position={[2.9, 2.3, -4.0]} />

      {/* ── the living room ── */}
      <group position={[-2.72, 0, 2.5]}>
        <mesh geometry={useMemo(() => new RoundedBoxGeometry(0.85, 0.42, 2.2, 4, 0.06), [])} material={m.cushion} position={[0, 0.25, 0]} castShadow receiveShadow />
        <mesh geometry={useMemo(() => new RoundedBoxGeometry(0.22, 0.5, 2.2, 4, 0.06), [])} material={m.cushion} position={[-0.32, 0.65, 0]} castShadow receiveShadow />
        {[-1, 1].map((s) => (
          <mesh key={s} geometry={boxGeo(0.85, 0.6, 0.1, 'wood')} material={m.wood} position={[0, 0.3, s * 1.12]} castShadow />
        ))}
      </group>
      <mesh geometry={boxGeo(0.8, 0.05, 1.0, 'wood')} material={m.wood} position={[-1.5, 0.42, 2.5]} castShadow receiveShadow />
      {[[-0.35, -0.45], [0.35, -0.45], [-0.35, 0.45], [0.35, 0.45]].map(([x, z]) => (
        <mesh key={`${x}${z}`} geometry={boxGeo(0.04, 0.4, 0.04)} material={m.wood} position={[-1.5 + x, 0.2, 2.5 + z]} />
      ))}
      {/* the bookcase: open shelves, books, the photograph on the middle shelf */}
      <group position={[-2.1, 0, 0.25]}>
        <mesh geometry={boxGeo(1.6, 2.0, 0.03, 'wood')} material={m.wood} position={[0, 1.0, -0.17]} receiveShadow />
        {[-0.785, 0.785].map((x) => (
          <mesh key={x} geometry={boxGeo(0.03, 2.0, 0.38, 'wood')} material={m.wood} position={[x, 1.0, 0]} castShadow receiveShadow />
        ))}
        {[0.05, 0.55, 1.05, 1.55, 1.98].map((y) => (
          <mesh key={y} geometry={boxGeo(1.57, 0.03, 0.36, 'wood')} material={m.wood} position={[0, y, 0]} castShadow receiveShadow />
        ))}
        {[0.55, 1.55, 0.05].map((y, row) =>
          Array.from({ length: row === 0 ? 14 : 20 }, (_, i) => {
            const hh = 0.26 + ((i * 7 + row) % 4) * 0.035;
            return (
              <mesh key={`${row}-${i}`} geometry={boxGeo(0.045 + ((i + row) % 3) * 0.01, hh, 0.22)} material={tint('wood', ['#6b2d22', '#2f3f5c', '#5a5a3a', '#7a6a4a', '#3d2a2a'][(i + row) % 5], { roughness: 0.8 })} position={[-0.72 + i * 0.07 + (row === 0 ? 0.5 : 0), y + 0.015 + hh / 2, 0.02]} rotation={[0, 0, i === 9 ? 0.25 : 0]} castShadow />
            );
          }),
        )}
      </group>
      {/* the photograph on the shelf, standing in its frame */}
      <group position={FLAT.photo} rotation={[-0.12, 0.15, 0]}>
        <mesh geometry={boxGeo(0.15, 0.19, 0.015, 'wood')} material={m.wood} castShadow />
        <mesh position={[0, 0, 0.008]}>
          <planeGeometry args={[0.11, 0.15]} />
          <meshStandardMaterial map={photoThumb()} roughness={0.3} />
        </mesh>
      </group>
      {/* the table lamp by the sofa; the ceiling fan; the dining table */}
      <group position={[-2.9, 0, 4.35]}>
        <mesh material={m.wood} position={[0, 0.3, 0]}>
          <cylinderGeometry args={[0.18, 0.18, 0.6, 16]} />
        </mesh>
        <mesh material={m.white} position={[0, 0.78, 0]}>
          <cylinderGeometry args={[0.03, 0.05, 0.36, 10]} />
        </mesh>
        <mesh position={[0, 1.04, 0]}>
          <cylinderGeometry args={[0.13, 0.2, 0.24, 20, 1, true]} />
          <meshStandardMaterial color="#e8d6b0" emissive="#ffb766" emissiveIntensity={0.6} side={THREE.DoubleSide} transparent opacity={0.92} />
        </mesh>
      </group>
      <pointLight ref={(l) => void (L.current.living = l)} color="#ffc27a" intensity={3.2} distance={8} decay={1.8} position={[-2.9, 1.05, 4.35]} castShadow shadow-mapSize={[512, 512]} shadow-bias={-0.002} />
      <group ref={fan} position={[0, H - 0.45, 2.6]}>
        <mesh material={m.white} position={[0, 0.25, 0]}>
          <cylinderGeometry args={[0.012, 0.012, 0.5, 6]} />
        </mesh>
        <mesh material={m.white}>
          <cylinderGeometry args={[0.12, 0.1, 0.12, 20]} />
        </mesh>
        {[0, 1, 2].map((i) => (
          <mesh key={i} geometry={boxGeo(0.62, 0.012, 0.12)} material={m.white} position={[Math.cos((i * Math.PI * 2) / 3) * 0.42, -0.02, Math.sin((i * Math.PI * 2) / 3) * 0.42]} rotation={[0.08, -(i * Math.PI * 2) / 3, 0]} castShadow />
        ))}
      </group>
      <mesh geometry={boxGeo(1.4, 0.05, 1.0, 'wood')} material={m.wood} position={[1.5, 0.76, 3.9]} castShadow receiveShadow />
      {[[-0.6, -0.4], [0.6, -0.4], [-0.6, 0.4], [0.6, 0.4]].map(([x, z]) => (
        <mesh key={`${x}${z}`} geometry={boxGeo(0.05, 0.74, 0.05)} material={m.wood} position={[1.5 + x, 0.37, 3.9 + z]} />
      ))}
      <Win at={[-1.2, 1.6, 5.13]} rotY={Math.PI} w={1.4} h={1.5} sky={m.sky} />
      <Win at={[1.5, 1.6, 5.13]} rotY={Math.PI} w={1.0} h={1.5} sky={m.sky} />
      <Win at={[-3.13, 1.6, 3.4]} rotY={Math.PI / 2} w={1.1} h={1.5} sky={m.sky} />
      <primitive object={sunAim} position={[-0.2, 0, 2.2]} />
      <spotLight ref={(l) => void (L.current.sun = l)} target={sunAim} color="#fff0d6" intensity={0} distance={12} angle={0.7} penumbra={0.9} decay={1.2} position={[-1.0, 2.6, 5.0]} />

      {/* ── the kitchen ── */}
      <mesh geometry={boxGeo(0.6, 0.9, 4.0, 'tile')} material={tint('tile', '#cfd2cc')} position={[5.5, 0.45, 3.0]} castShadow receiveShadow />
      <mesh geometry={boxGeo(0.62, 0.04, 4.02, 'stone')} material={tint('stone', '#2f302e', { roughness: 0.3 })} position={[5.5, 0.92, 3.0]} receiveShadow />
      <mesh geometry={boxGeo(0.6, 1.7, 0.6)} material={m.white} position={[3.9, 0.85, 4.82]} castShadow />
      <group position={[5.45, 0.95, 2.2]}>
        <mesh material={m.dark}>
          <boxGeometry args={[0.45, 0.06, 0.6]} />
        </mesh>
      </group>
      <mesh material={m.tube} position={[5.7, 2.6, 3.0]}>
        <boxGeometry args={[0.04, 0.04, 1.1]} />
      </mesh>
      <pointLight ref={(l) => void (L.current.kitchen = l)} color="#e6f0ff" intensity={2.2} distance={6} decay={1.8} position={[5.3, 2.5, 3.0]} />
      <Win at={[5.73, 1.7, 1.6]} rotY={-Math.PI / 2} w={0.8} h={0.9} sky={m.sky} />

      {/* ── the bedroom ── */}
      <mesh geometry={useMemo(() => new RoundedBoxGeometry(1.5, 0.5, 2.0, 3, 0.05), [])} material={tint('plaster', '#d8d0c2')} position={[-3.35, 0.25, -5.1]} castShadow receiveShadow />
      <mesh geometry={boxGeo(1.5, 1.0, 0.08, 'wood')} material={m.wood} position={[-3.35, 0.5, -6.1]} castShadow />
      <mesh geometry={boxGeo(0.62, 2.0, 0.9, 'wood')} material={m.wood} position={[-3.83, 1.0, -1.95]} castShadow />
      <pointLight ref={(l) => void (L.current.bedroom = l)} color="#9fb0c8" intensity={0.5} distance={5} decay={2} position={[-2.4, 2.2, -3.8]} />
      <Win at={[-4.13, 1.6, -3.8]} rotY={Math.PI / 2} w={1.1} h={1.4} sky={m.sky} />
    </>
  );
}

function dawScreen() {
  return paint(512, 296, (c, w, h) => {
    c.fillStyle = '#0c0f13';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#1b2129';
    c.fillRect(0, 0, w, 22);
    c.fillStyle = '#8fa0ad';
    c.font = '500 12px "IBM Plex Mono"';
    c.fillText('SHUNYA_047_TRANSFER.wav   48 kHz / 24-bit', 10, 15);
    for (let tr = 0; tr < 2; tr++) {
      const y0 = 40 + tr * 120;
      c.fillStyle = '#12171d';
      c.fillRect(8, y0, w - 16, 104);
      c.strokeStyle = tr ? '#7fbf7f' : '#c9b37e';
      c.beginPath();
      for (let x = 8; x < w - 8; x++) {
        const a = (0.25 + 0.6 * Math.abs(Math.sin(x * 0.013 + tr) * Math.sin(x * 0.051))) * 46 * (Math.random() * 0.6 + 0.4);
        c.moveTo(x, y0 + 52 - a);
        c.lineTo(x, y0 + 52 + a);
      }
      c.stroke();
    }
  });
}

function notesTex() {
  return paint(256, 350, (c, w, h) => {
    c.fillStyle = '#ece4cf';
    c.fillRect(0, 0, w, h);
    c.strokeStyle = '#c9d3e0';
    for (let y = 30; y < h; y += 18) {
      c.beginPath();
      c.moveTo(0, y);
      c.lineTo(w, y);
      c.stroke();
    }
    c.fillStyle = '#2b2418';
    c.font = '600 12px "IBM Plex Mono"';
    c.fillText('REEL TRANSFER — LOG', 14, 24);
    c.font = '500 10px "IBM Plex Mono"';
    ['12 Nov · Bhowanipore, 14 reels', 'Bake 54°C · 8 hrs', 'Heads cleaned · 7½ ips'].forEach((l, i) => c.fillText(l, 14, 44 + i * 18));
    c.fillStyle = '#1d2a55';
    c.font = 'italic 500 16px "Cormorant Garamond", serif';
    c.fillText('Ask Meera — Shunya boxes?', 14, 120);
  });
}

let thumb: THREE.Texture | null = null;
function photoThumb() {
  if (!thumb)
    thumb = paint(110, 150, (c, w, h) => {
      const g = c.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#b9a37f');
      g.addColorStop(1, '#6f5c42');
      c.fillStyle = g;
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#e6dcc7';
      c.fillRect(w * 0.5, h * 0.3, 18, 60);
      c.fillStyle = '#7a3b30';
      c.fillRect(w * 0.3, h * 0.55, 12, 34);
    });
  return thumb;
}
