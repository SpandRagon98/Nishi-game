import type { MaterialId } from "@nishi/shared";
import { type ReactNode, useLayoutEffect, useRef } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { makeMaterials } from "../../three/Level";
import { TEXTURE_SCALE, cachedTextures } from "../../three/textures";

/**
 * Building blocks for the story's sets: the game's own PBR surfaces (plaster, brick, wood, stone,
 * tile, metal, rust; generated and weathered in world space by three/textures and three/Level),
 * boxes whose UVs are in metres so those textures keep their scale, and painted canvas textures.
 */
let mats: Record<MaterialId, THREE.Material> | null = null;
export function gameMats() {
  if (!mats) mats = makeMaterials(cachedTextures() ?? {}, true);
  return mats;
}

/** a tinted copy of a game surface (the same textures, another colour or roughness) */
const tinted = new Map<string, THREE.MeshStandardMaterial>();
export function tint(
  id: MaterialId,
  color: string,
  o: Partial<THREE.MeshStandardMaterialParameters> = {},
) {
  const key = `${id}|${color}|${JSON.stringify(o)}`;
  let m = tinted.get(key);
  if (!m) {
    m = (gameMats()[id] as THREE.MeshStandardMaterial).clone();
    m.color.set(color);
    Object.assign(m, o);
    m.onBeforeCompile = (
      gameMats()[id] as THREE.MeshStandardMaterial
    ).onBeforeCompile;
    tinted.set(key, m);
  }
  return m;
}

/** a box w×h×d whose UVs are in metres scaled for the surface `id` (so textures keep their size) */
export function boxGeo(
  w: number,
  h: number,
  d: number,
  id: MaterialId | null = null,
) {
  const g = new THREE.BoxGeometry(w, h, d);
  const [su, sv] = id ? TEXTURE_SCALE[id] : [1, 1];
  const uv = g.getAttribute("uv") as THREE.BufferAttribute;
  // BoxGeometry faces: +x, -x (d×h), +y, -y (w×d), +z, -z (w×h); 4 vertices each
  const size: [number, number][] = [
    [d, h],
    [d, h],
    [w, d],
    [w, d],
    [w, h],
    [w, h],
  ];
  for (let f = 0; f < 6; f++) {
    for (let i = 0; i < 4; i++) {
      const k = f * 4 + i;
      uv.setXY(
        k,
        (uv.getX(k) * size[f][0]) / su,
        (uv.getY(k) * size[f][1]) / sv,
      );
    }
  }
  return g;
}

export const std = (
  color: string,
  roughness = 0.6,
  metalness = 0,
  o: Partial<THREE.MeshStandardMaterialParameters> = {},
) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...o });

/** a box from corner (x0,y0,z0) to (x1,y1,z1) */
export function Slab({
  a,
  b,
  mat,
  id,
  shadow = true,
  rotY = 0,
}: {
  a: [number, number, number];
  b: [number, number, number];
  mat: THREE.Material;
  id?: MaterialId;
  shadow?: boolean;
  rotY?: number;
}) {
  const w = Math.abs(b[0] - a[0]);
  const h = Math.abs(b[1] - a[1]);
  const d = Math.abs(b[2] - a[2]);
  return (
    <mesh
      geometry={boxGeo(w, h, d, id ?? null)}
      material={mat}
      position={[(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]}
      rotation={[0, rotY, 0]}
      castShadow={shadow}
      receiveShadow
    />
  );
}

/** a canvas texture painted once */
export function paint(
  w: number,
  h: number,
  fn: (c: CanvasRenderingContext2D, w: number, h: number) => void,
  srgb = true,
) {
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  fn(cv.getContext("2d")!, w, h);
  const t = new THREE.CanvasTexture(cv);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** soft round blob (mist cards, glows) */
let blobTex: THREE.Texture | null = null;
export function blob() {
  if (!blobTex)
    blobTex = paint(
      128,
      128,
      (c, w, h) => {
        const g = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
        g.addColorStop(0, "rgba(255,255,255,1)");
        g.addColorStop(0.45, "rgba(255,255,255,0.45)");
        g.addColorStop(1, "rgba(255,255,255,0)");
        c.fillStyle = g;
        c.fillRect(0, 0, w, h);
      },
      false,
    );
  return blobTex;
}

/** fine film noise texture for grime, smudges and condensation */
export function noiseTex(size = 256, seed = 1, scale = 1) {
  return paint(
    size,
    size,
    (c, w, h) => {
      const img = c.createImageData(w, h);
      let s = seed * 9973;
      const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
      for (let i = 0; i < w * h; i++) {
        const v = Math.floor(128 + (rnd() - 0.5) * 255 * scale);
        img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v;
        img.data[i * 4 + 3] = 255;
      }
      c.putImageData(img, 0, 0);
    },
    false,
  );
}

/** a wrapped value in [lo, lo + span) (for scenery recycled round a moving car) */
export const wrap = (v: number, lo: number, span: number) =>
  ((((v - lo) % span) + span) % span) + lo;

/**
 * Scenery that never moves, drawn as one mesh per material: the children mount as usual, then are
 * merged (in this group's space) and hidden. Hundreds of palms, bunds and balusters become a handful
 * of draw calls, in the camera pass and every shadow pass. Nothing inside may move or change.
 */
export function Static({ children }: { children: ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  useLayoutEffect(() => {
    const g = ref.current!;
    g.updateWorldMatrix(true, true);
    const toLocal = g.matrixWorld.clone().invert();
    const sets = new Map<
      string,
      { mat: THREE.Material; cast: boolean; recv: boolean; src: THREE.Mesh[] }
    >();
    g.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || Array.isArray(m.material)) return;
      const geo = m.geometry;
      const key = `${m.material.uuid}|${m.castShadow}|${m.receiveShadow}|${geo.index ? "i" : "n"}|${Object.keys(geo.attributes).sort()}`;
      let set = sets.get(key);
      if (!set)
        sets.set(
          key,
          (set = {
            mat: m.material,
            cast: m.castShadow,
            recv: m.receiveShadow,
            src: [],
          }),
        );
      set.src.push(m);
    });
    const made: THREE.Mesh[] = [];
    for (const { mat, cast, recv, src } of sets.values()) {
      if (src.length < 2) continue;
      const geos = src.map((m) =>
        m.geometry
          .clone()
          .applyMatrix4(toLocal.clone().multiply(m.matrixWorld)),
      );
      const merged = mergeGeometries(geos);
      geos.forEach((x) => x.dispose());
      if (!merged) continue;
      const one = new THREE.Mesh(merged, mat);
      one.castShadow = cast;
      one.receiveShadow = recv;
      g.add(one);
      made.push(one);
      src.forEach((m) => (m.visible = false));
    }
    return () => {
      for (const one of made) (g.remove(one), one.geometry.dispose());
      g.traverse((o) => void ((o as THREE.Mesh).isMesh && (o.visible = true)));
    };
  }, []);
  return <group ref={ref}>{children}</group>;
}
