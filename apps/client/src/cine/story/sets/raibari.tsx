import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { Static, boxGeo, paint, std, tint } from "../kit";
import type { World } from "../world";
import { CAR_X, CarBody, CarInterior } from "./car";

/**
 * Rai Bari, Kalsora, at dusk: a village road between paddy and palms, the estate's boundary wall
 * across the end of it, the iron gate between two pillars (the plaque on the one to her left), a weedy
 * courtyard and the old zamindar house behind it: an arcade of arches below, shuttered windows
 * above, a portico of tall columns round the front door. Kalsora is not a real place; no map here.
 *
 * World space: the road runs along +z and ends at the gate (x 0, z 14); the house's front is at
 * z 30. The car (car space as in ./car) sits at (CAR_X, 0, carZ).
 *
 * World keys (w.set): carZ, carBob, steer, doorL, lamps, dash (as in ./car); gate (0..1.4 rad the
 * gate's leaves open), frontDoor (0..1 the house's door ajar), nav (0..1 how far the dash phone's
 * route has run; it stops updating where it freezes), navLost (0..1 the phone has lost the way).
 */

export const GATE_Z = 14;
export const HOUSE_Z = 30;
export const PLAQUE = new THREE.Vector3(1.6, 1.75, GATE_Z - 0.415);
/** the dash phone, in car space */
export const NAV = new THREE.Vector3(0.12, 1.06, 0.66);

/** play-mode bounds outside the wall, and what she cannot walk through */
export const RAI_WALK: {
  area: [number, number, number, number];
  walls: [number, number, number, number][];
} = {
  area: [-12, -8, 12, GATE_Z - 0.45],
  walls: [
    [CAR_X - 0.9, -2.25, CAR_X + 0.9, 2.25],
    [-2.0, GATE_Z - 0.75, -1.2, GATE_Z + 0.4],
    [1.2, GATE_Z - 0.75, 2.0, GATE_Z + 0.4],
  ],
};

/** the dusk sky: deep blue overhead, rose and ember at the horizon, the sun just gone in the west (−x) */
function skyTex() {
  return paint(1024, 512, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "#141a2c");
    g.addColorStop(0.3, "#2c2c45");
    g.addColorStop(0.42, "#5b4458");
    g.addColorStop(0.48, "#a0625a");
    g.addColorStop(0.5, "#c98a62");
    g.addColorStop(0.52, "#3a3036");
    g.addColorStop(1, "#141214");
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    // the afterglow is strongest towards the west
    const r = c.createRadialGradient(
      w * 0.75,
      h * 0.5,
      10,
      w * 0.75,
      h * 0.5,
      w * 0.35,
    );
    r.addColorStop(0, "#e9a26a88");
    r.addColorStop(1, "#0000");
    c.fillStyle = r;
    c.fillRect(0, 0, w, h);
    // a few long clouds
    c.fillStyle = "#3c2f3a30";
    for (let i = 0; i < 9; i++) {
      c.beginPath();
      c.ellipse(
        Math.random() * w,
        h * (0.42 + Math.random() * 0.06),
        60 + Math.random() * 120,
        2 + Math.random() * 3,
        0,
        0,
        Math.PI * 2,
      );
      c.fill();
    }
  });
}

/** the marble plaque on the gate pillar (on her left as she faces the gate) */
function plaqueTex() {
  return paint(512, 256, (c, w, h) => {
    c.fillStyle = "#d9d3c4";
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < 40; i++) {
      c.strokeStyle = `rgba(120,110,95,${0.05 + Math.random() * 0.1})`;
      c.beginPath();
      c.moveTo(Math.random() * w, Math.random() * h);
      c.bezierCurveTo(
        Math.random() * w,
        Math.random() * h,
        Math.random() * w,
        Math.random() * h,
        Math.random() * w,
        Math.random() * h,
      );
      c.stroke();
    }
    c.strokeStyle = "#5c5446";
    c.lineWidth = 4;
    c.strokeRect(14, 14, w - 28, h - 28);
    c.fillStyle = "#2b2620";
    c.textAlign = "center";
    c.font = '600 46px "Noto Serif Bengali", "Nirmala UI", "Vrinda", serif';
    c.fillText("রায় বাড়ি", w / 2, 100);
    c.font = '600 58px "Cormorant Garamond", serif';
    c.fillText("RAI BARI", w / 2, 178);
    c.font = '500 18px "IBM Plex Mono"';
    c.fillStyle = "#4a4338";
    c.fillText("KALSORA", w / 2, 214);
    // black water stains down from the top
    for (let i = 0; i < 7; i++) {
      const x = Math.random() * w;
      const g = c.createLinearGradient(
        0,
        0,
        0,
        h * (0.4 + Math.random() * 0.6),
      );
      g.addColorStop(0, "#2a241c66");
      g.addColorStop(1, "#2a241c00");
      c.fillStyle = g;
      c.fillRect(x, 0, 6 + Math.random() * 14, h);
    }
  });
}

/** the ground-floor arcade's face: plaster with the arches cut out (alpha), for a plane in front of a dark recess */
function arcadeAlpha(n: number) {
  return paint(
    1024,
    256,
    (c, w, h) => {
      c.fillStyle = "#fff";
      c.fillRect(0, 0, w, h);
      c.fillStyle = "#000";
      const bay = w / n;
      for (let i = 0; i < n; i++) {
        const aw = bay * 0.62;
        const x = i * bay + (bay - aw) / 2;
        c.beginPath();
        c.moveTo(x, h);
        c.lineTo(x, h * 0.42);
        c.arc(x + aw / 2, h * 0.42, aw / 2, Math.PI, 0);
        c.lineTo(x + aw, h);
        c.fill();
      }
    },
    false,
  );
}

/** the dash phone's map: a pale route through blank country, a dot that stops, then no signal */
function useNav(w: React.MutableRefObject<World>) {
  const cv = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 448;
    return c;
  }, []);
  const tex = useMemo(() => {
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, [cv]);
  const last = useRef("");
  useFrame(() => {
    const s = w.current.set;
    const k = Math.min(s.nav ?? 0, 1);
    const lost = s.navLost ?? 0;
    const key = `${k.toFixed(3)}|${lost > 0.5}|${Math.floor((w.current.aditi.time ?? 0) * 2) % 2}`;
    if (key === last.current) return;
    last.current = key;
    const c = cv.getContext("2d")!;
    c.fillStyle = "#e9e6de";
    c.fillRect(0, 0, 256, 448);
    // fields, a canal, the road winding north
    c.fillStyle = "#d6dccb";
    for (let i = 0; i < 12; i++)
      c.fillRect((i * 53) % 256, (i * 97) % 448, 60, 40);
    c.strokeStyle = "#a9c6d6";
    c.lineWidth = 6;
    c.beginPath();
    c.moveTo(0, 300);
    c.bezierCurveTo(90, 260, 160, 360, 256, 320);
    c.stroke();
    const pt = (u: number) =>
      [128 + Math.sin(u * 5) * 40, 420 - u * 380] as const;
    c.strokeStyle = "#4b7bd8";
    c.lineWidth = 8;
    c.beginPath();
    for (let u = 0; u <= 1; u += 0.02) c.lineTo(...pt(u));
    c.stroke();
    const [x, y] = pt(k);
    c.fillStyle = "#ffffff";
    c.beginPath();
    c.arc(x, y, 11, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = lost > 0.5 ? "#9a9a9a" : "#2f6ce0";
    c.beginPath();
    c.arc(x, y, 7, 0, Math.PI * 2);
    c.fill();
    // the strip at the top
    c.fillStyle = "#1f3a2a";
    c.fillRect(0, 0, 256, 64);
    c.fillStyle = "#fff";
    c.font = '600 20px "IBM Plex Sans", sans-serif';
    c.fillText(lost > 0.5 ? "Recalculating…" : "Continue straight", 14, 30);
    c.font = '400 14px "IBM Plex Sans", sans-serif';
    c.fillText(
      lost > 0.5
        ? "No GPS signal"
        : `Kalsora · ${(2.4 * (1 - k)).toFixed(1)} km`,
      14,
      52,
    );
    if (lost > 0.5 && Math.floor((w.current.aditi.time ?? 0) * 2) % 2) {
      c.fillStyle = "#b5543c";
      c.fillRect(220, 18, 18, 18);
    }
    tex.needsUpdate = true;
  });
  return tex;
}

export function RaiBariSet({ w }: { w: React.MutableRefObject<World> }) {
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const sky = useRef<THREE.Mesh>(null);
  const fog = useMemo(() => new THREE.FogExp2("#5e5262", 0.02), []);
  useEffect(() => {
    scene.fog = fog;
    scene.background = new THREE.Color("#2a2530");
    return () => {
      scene.fog = null;
      scene.background = null;
    };
  }, [scene, fog]);

  const m = useMemo(() => {
    const sky = new THREE.MeshBasicMaterial({
      map: skyTex(),
      side: THREE.BackSide,
      fog: false,
      depthWrite: false,
    });
    const field = std("#2f3326", 1);
    const paddy = std("#3d4630", 0.95);
    const bund = std("#4a3f33", 1);
    const road = tint("concrete", "#57534c", { roughness: 0.95 });
    const verge = std("#3b3a2c", 1);
    const palm = std("#2f2a24", 0.95);
    const frond = std("#1f2a1c", 0.9, 0, { side: THREE.DoubleSide });
    const pole = std("#5b5750", 0.9);
    const wall = tint("plaster", "#9c8f78", { roughness: 0.95 });
    const moss = tint("plaster", "#5e6448", { roughness: 1 });
    const pillar = tint("plaster", "#b2a488");
    const iron = std("#1b1a19", 0.55, 0.7);
    const facade = tint("plaster", "#b9a88a", { roughness: 0.95 });
    const trim = tint("plaster", "#cfc2a6");
    const dark = std("#0b0a0a", 1);
    const shutter = std("#2e4a3d", 0.8);
    const wood = tint("wood", "#3a2a1e");
    const flag = tint("stone", "#6d665a");
    const weed = std("#3a432c", 1, 0, { side: THREE.DoubleSide });
    const plaque = new THREE.MeshStandardMaterial({
      map: plaqueTex(),
      roughness: 0.4,
    });
    const arcade = tint("plaster", "#b9a88a", { roughness: 0.95 }).clone();
    arcade.alphaMap = arcadeAlpha(9);
    arcade.alphaTest = 0.5;
    arcade.side = THREE.DoubleSide;
    return {
      sky,
      field,
      paddy,
      bund,
      road,
      verge,
      palm,
      frond,
      pole,
      wall,
      moss,
      pillar,
      iron,
      facade,
      trim,
      dark,
      shutter,
      wood,
      flag,
      weed,
      plaque,
      arcade,
    };
  }, []);

  // country either side of the road: palms, a bamboo clump or two, poles and their sagging wire
  const country = useMemo(() => {
    let s = 11;
    const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const palms = Array.from({ length: 46 }, () => {
      const side = rnd() < 0.5 ? -1 : 1;
      return {
        x: side * (6 + rnd() * 40),
        z: -260 + rnd() * 258,
        h: 7 + rnd() * 6,
        lean: (rnd() - 0.5) * 0.25,
        rot: rnd() * 6,
      };
    });
    const poles = Array.from({ length: 12 }, (_, i) => ({ z: -250 + i * 22 }));
    const bunds = Array.from({ length: 30 }, () => ({
      x: (rnd() < 0.5 ? -1 : 1) * (8 + rnd() * 60),
      z: -280 + rnd() * 270,
      w: 20 + rnd() * 30,
      r: rnd() * 0.3,
    }));
    return { palms, poles, bunds };
  }, []);

  const nav = useNav(w);
  const car = useRef<THREE.Group>(null);
  const gateL = useRef<THREE.Group>(null);
  const gateR = useRef<THREE.Group>(null);
  const doorL = useRef<THREE.Group>(null);
  const doorR = useRef<THREE.Group>(null);
  useFrame(() => {
    const s = w.current.set;
    car.current?.position.set(CAR_X, s.carBob ?? 0, s.carZ ?? 0);
    // the sky goes wherever the lens goes (inside the far plane)
    sky.current?.position.copy(camera.position);
    const g = s.gate ?? 0;
    // the leaves swing inward, into the courtyard
    if (gateL.current) gateL.current.rotation.y = -g;
    if (gateR.current) gateR.current.rotation.y = g;
    const dr = (s.frontDoor ?? 0) * 0.9;
    if (doorL.current) doorL.current.rotation.y = -dr;
    if (doorR.current) doorR.current.rotation.y = dr * 0.4;
    fog.density = s.fog ?? 0.02;
  });

  const leaf = (side: -1 | 1) => (
    // one leaf of the gate, hinged at its pillar (x = side*1.2), 1.2 m wide
    <group ref={side < 0 ? gateL : gateR} position={[side * 1.2, 0, GATE_Z]}>
      {Array.from({ length: 9 }, (_, i) => {
        const x = -side * (0.08 + i * 0.13);
        return (
          <group key={i}>
            <mesh
              geometry={boxGeo(0.03, 2.5, 0.03)}
              material={m.iron}
              position={[x, 1.35, 0]}
              castShadow
            />
            <mesh material={m.iron} position={[x, 2.66, 0]}>
              <coneGeometry args={[0.035, 0.14, 4]} />
            </mesh>
          </group>
        );
      })}
      {[0.25, 1.3, 2.4].map((y) => (
        <mesh
          key={y}
          geometry={boxGeo(1.2, 0.05, 0.04)}
          material={m.iron}
          position={[-side * 0.6, y, 0]}
          castShadow
        />
      ))}
      {/* a ring of scrollwork in the middle of each leaf */}
      <mesh material={m.iron} position={[-side * 0.6, 1.85, 0]}>
        <torusGeometry args={[0.22, 0.015, 6, 28]} />
      </mesh>
    </group>
  );

  const W = 28;
  return (
    <>
      <hemisphereLight args={["#7a7592", "#2e2620", 0.95]} />
      {/* the last of the day low in the west, warm; the house's face in shadow, its west side lit */}
      <directionalLight
        color="#e0956a"
        intensity={1.5}
        position={[-60, 9, 20]}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-40}
        shadow-camera-right={40}
        shadow-camera-top={30}
        shadow-camera-bottom={-30}
        shadow-camera-far={150}
        shadow-bias={-0.0004}
      />
      <mesh ref={sky} material={m.sky} scale={200} renderOrder={-1}>
        <sphereGeometry args={[1, 32, 16]} />
      </mesh>

      {/* the car */}
      <group ref={car}>
        <CarInterior w={w} />
        <CarBody w={w} />
        {/* the phone on the dash, its map */}
        <group position={NAV} rotation={[-0.35, Math.PI - 0.4, 0, "YXZ"]}>
          <mesh geometry={boxGeo(0.075, 0.15, 0.009)} material={m.dark} />
          <mesh position={[0, 0, 0.0047]}>
            <planeGeometry args={[0.066, 0.138]} />
            <meshBasicMaterial map={nav} toneMapped={false} color="#9a9a9a" />
          </mesh>
        </group>
      </group>

      {/* the ground: fields, low earth banks between paddies, the road and its verges */}
      <mesh
        material={m.field}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, -0.04, -120]}
        receiveShadow
      >
        <planeGeometry args={[600, 600]} />
      </mesh>
      <Static>
        {country.bunds.map((b, i) => (
          <mesh
            key={i}
            geometry={boxGeo(b.w, 0.25, 0.6)}
            material={i % 3 ? m.bund : m.paddy}
            position={[b.x, 0.05, b.z]}
            rotation={[0, b.r, 0]}
            receiveShadow
          />
        ))}
        <mesh
          geometry={boxGeo(5.2, 0.1, 280, "concrete")}
          material={m.road}
          position={[0.6, -0.02, -126]}
          receiveShadow
        />
        {[-1, 1].map((sd) => (
          <mesh
            key={sd}
            geometry={boxGeo(1.6, 0.06, 280)}
            material={m.verge}
            position={[0.6 + sd * 3.4, -0.03, -126]}
            receiveShadow
          />
        ))}
        {/* the forecourt before the gate: beaten earth */}
        <mesh
          geometry={boxGeo(30, 0.08, 14)}
          material={m.verge}
          position={[0, -0.03, 7]}
          receiveShadow
        />

        {country.palms.map((p, i) => (
          <group key={i} position={[p.x, 0, p.z]} rotation={[0, p.rot, p.lean]}>
            <mesh material={m.palm} position={[0, p.h / 2, 0]} castShadow>
              <cylinderGeometry args={[0.13, 0.2, p.h, 7]} />
            </mesh>
            {Array.from({ length: 8 }, (_, k) => (
              <mesh
                key={k}
                material={m.frond}
                position={[
                  Math.sin(k * 0.785) * 1.1,
                  p.h - 0.3,
                  Math.cos(k * 0.785) * 1.1,
                ]}
                rotation={[
                  0.9 * Math.cos(k * 0.785),
                  k * 0.785,
                  -0.9 * Math.sin(k * 0.785),
                ]}
                castShadow
              >
                <planeGeometry args={[0.5, 2.6]} />
              </mesh>
            ))}
          </group>
        ))}
        {country.poles.map((p, i) => (
          <group key={i} position={[-3.2, 0, p.z]}>
            <mesh material={m.pole} position={[0, 4, 0]} castShadow>
              <cylinderGeometry args={[0.08, 0.12, 8, 8]} />
            </mesh>
            <mesh
              geometry={boxGeo(1.4, 0.08, 0.08)}
              material={m.pole}
              position={[0, 7.6, 0]}
            />
          </group>
        ))}
        {[-0.6, 0.6].map((x) => (
          <mesh
            key={x}
            material={m.iron}
            position={[-3.2 + x, 7.5, -126]}
            rotation={[Math.PI / 2, 0, 0]}
          >
            <cylinderGeometry args={[0.01, 0.01, 250, 4]} />
          </mesh>
        ))}

        {/* the boundary wall across the end of the road, and back along both sides */}
        {[-1, 1].map((sd) => (
          <group key={sd}>
            <mesh
              geometry={boxGeo(W - 2, 2.8, 0.5, "plaster")}
              material={m.wall}
              position={[sd * (2 + (W - 2) / 2), 1.4, GATE_Z]}
              castShadow
              receiveShadow
            />
            <mesh
              geometry={boxGeo(W - 2, 0.9, 0.52, "plaster")}
              material={m.moss}
              position={[sd * (2 + (W - 2) / 2), 0.45, GATE_Z]}
            />
            <mesh
              geometry={boxGeo(W - 2, 0.12, 0.62)}
              material={m.trim}
              position={[sd * (2 + (W - 2) / 2), 2.86, GATE_Z]}
              castShadow
            />
            <mesh
              geometry={boxGeo(0.5, 2.8, HOUSE_Z - GATE_Z + 6, "plaster")}
              material={m.wall}
              position={[sd * W, 1.4, (GATE_Z + HOUSE_Z + 6) / 2]}
              castShadow
              receiveShadow
            />
            {/* the gate pillars, their caps, an urn on each */}
            <mesh
              geometry={boxGeo(0.8, 3.4, 0.8, "plaster")}
              material={m.pillar}
              position={[sd * 1.6, 1.7, GATE_Z]}
              castShadow
              receiveShadow
            />
            <mesh
              geometry={boxGeo(1.0, 0.18, 1.0)}
              material={m.trim}
              position={[sd * 1.6, 3.49, GATE_Z]}
              castShadow
            />
            <mesh
              material={m.trim}
              position={[sd * 1.6, 3.82, GATE_Z]}
              castShadow
            >
              <sphereGeometry args={[0.22, 14, 10]} />
            </mesh>
          </group>
        ))}
      </Static>
      <mesh
        geometry={boxGeo(0.5, 0.36, 0.02)}
        material={m.plaque}
        position={PLAQUE}
        rotation={[0, Math.PI, 0]}
      />
      {leaf(-1)}
      {leaf(1)}

      {/* the courtyard: flagstones gone to weeds, a tulsi pedestal in the middle */}
      <Static>
        <mesh
          geometry={boxGeo(2 * W, 0.08, HOUSE_Z - GATE_Z, "stone")}
          material={m.flag}
          position={[0, -0.02, (GATE_Z + HOUSE_Z) / 2]}
          receiveShadow
        />
        {Array.from({ length: 60 }, (_, i) => (
          <mesh
            key={i}
            material={m.weed}
            position={[
              Math.sin(i * 12.9898) * 11,
              0.18,
              GATE_Z + 1 + ((i * 7.31) % (HOUSE_Z - GATE_Z - 3)),
            ]}
            rotation={[0, i, 0]}
          >
            <planeGeometry args={[0.5, 0.4]} />
          </mesh>
        ))}
        <mesh
          geometry={boxGeo(1.1, 0.9, 1.1, "brick")}
          material={tint("brick", "#8a5a45")}
          position={[0, 0.45, (GATE_Z + HOUSE_Z) / 2]}
          castShadow
          receiveShadow
        />
      </Static>

      {/* the house */}
      <group position={[0, 0, HOUSE_Z]}>
        <Static>
          {/* its body: the upper floor out to the front, the ground floor set back behind a verandah */}
          <mesh
            geometry={boxGeo(26, 5.1, 12, "plaster")}
            material={m.facade}
            position={[0, 6.65, 6.5]}
            castShadow
            receiveShadow
          />
          <mesh
            geometry={boxGeo(26, 4.1, 10.4, "plaster")}
            material={m.facade}
            position={[0, 2.05, 7.4]}
            castShadow
            receiveShadow
          />
          {/* ground floor: the arcade in front of the dark verandah */}
          <mesh
            geometry={boxGeo(24.6, 3.9, 0.1)}
            material={m.dark}
            position={[0, 1.95, 2.12]}
          />
          <mesh material={m.arcade} position={[0, 2.0, 0]} castShadow>
            <planeGeometry args={[24.6, 4.0]} />
          </mesh>
          <mesh
            geometry={boxGeo(26, 0.3, 1.4)}
            material={m.trim}
            position={[0, 4.15, 0.5]}
            castShadow
          />
          <mesh
            geometry={boxGeo(26, 0.4, 1.6)}
            material={m.flag}
            position={[0, 0.2, 0.3]}
            receiveShadow
          />
          {/* upper floor: tall windows, green shutters closed */}
          {Array.from({ length: 9 }, (_, i) => {
            const x = -11 + i * 2.75;
            return (
              <group key={i} position={[x, 6.3, 0.58]}>
                <mesh geometry={boxGeo(1.25, 2.3, 0.12)} material={m.trim} />
                <mesh
                  geometry={boxGeo(1.0, 2.0, 0.1)}
                  material={m.shutter}
                  position={[0, 0, 0.04]}
                />
                <mesh
                  geometry={boxGeo(0.02, 2.0, 0.12)}
                  material={m.dark}
                  position={[0, 0, 0.05]}
                />
                <mesh
                  geometry={boxGeo(1.4, 0.16, 0.3)}
                  material={m.trim}
                  position={[0, 1.25, 0.1]}
                  castShadow
                />
              </group>
            );
          })}
          {/* cornice, parapet and its balusters */}
          <mesh
            geometry={boxGeo(26.4, 0.35, 1.2)}
            material={m.trim}
            position={[0, 8.0, 0.4]}
            castShadow
          />
          <mesh
            geometry={boxGeo(26, 0.14, 0.5)}
            material={m.trim}
            position={[0, 9.0, 0.6]}
          />
          {Array.from({ length: 64 }, (_, i) => (
            <mesh
              key={i}
              material={m.trim}
              position={[-12.6 + i * 0.4, 8.6, 0.6]}
            >
              <cylinderGeometry args={[0.07, 0.09, 0.7, 6]} />
            </mesh>
          ))}
          {/* the portico: four tall columns to the cornice, a pediment, the front door behind */}
          {[-2.7, -0.95, 0.95, 2.7].map((x) => (
            <group key={x} position={[x, 0, -2.4]}>
              <mesh
                geometry={boxGeo(0.8, 0.5, 0.8)}
                material={m.trim}
                position={[0, 0.25, 0]}
                castShadow
              />
              <mesh
                material={m.trim}
                position={[0, 4.1, 0]}
                castShadow
                receiveShadow
              >
                <cylinderGeometry args={[0.3, 0.36, 7.2, 16]} />
              </mesh>
              <mesh
                geometry={boxGeo(0.8, 0.35, 0.8)}
                material={m.trim}
                position={[0, 7.8, 0]}
                castShadow
              />
            </group>
          ))}
          <mesh
            geometry={boxGeo(7.0, 0.6, 3.2)}
            material={m.trim}
            position={[0, 8.2, -1.0]}
            castShadow
          />
          <mesh
            material={m.facade}
            position={[0, 9.13, -2.55]}
            rotation={[Math.PI / 2, 0, 0]}
            scale={[1, 1, 0.35]}
            castShadow
          >
            <cylinderGeometry
              args={[3.6, 3.6, 0.3, 3, 1, false, Math.PI, 2 * Math.PI]}
            />
          </mesh>
          <mesh
            geometry={boxGeo(7.4, 0.3, 3.8)}
            material={m.flag}
            position={[0, 0.15, -1.2]}
            receiveShadow
          />
        </Static>
        {/* the front door: two heavy leaves in a stone frame, ajar */}
        <mesh
          geometry={boxGeo(2.6, 3.6, 0.2)}
          material={m.trim}
          position={[0, 1.8, 2.12]}
        />
        <mesh
          geometry={boxGeo(2.0, 3.2, 0.1)}
          material={m.dark}
          position={[0, 1.6, 2.3]}
        />
        <group ref={doorL} position={[-1.0, 0, 2.02]}>
          <mesh
            geometry={boxGeo(1.0, 3.2, 0.1, "wood")}
            material={m.wood}
            position={[0.5, 1.6, 0]}
            castShadow
          />
        </group>
        <group ref={doorR} position={[1.0, 0, 2.02]}>
          <mesh
            geometry={boxGeo(1.0, 3.2, 0.1, "wood")}
            material={m.wood}
            position={[-0.5, 1.6, 0]}
            castShadow
          />
        </group>
      </group>
    </>
  );
}
