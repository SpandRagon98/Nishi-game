import * as THREE from 'three';

/**
 * Surface detail for the cast. The models come with flat colours on their clothes and hair (only the
 * skin and Aditi's hair are textured), so up close they read as plastic. Each kind of surface gets a
 * tileable normal map made here at load (cloth: a weave over soft creases; skin: pores and fine
 * lines; hair: strands) and a physical material: a reddish sheen on skin for the light that passes
 * under it, a wet clear coat on the eyes, sheen on hair and silk, metal thread in the zari. (No
 * anisotropy: it takes its direction from the UVs, and the hair's are collapsed in places, which
 * shades NaN, and the bloom spreads that into black squares.)
 */

/** tileable value noise on an n×n lattice (wraps at the edges) */
function lattice(n: number, seed: number) {
  const v = new Float32Array(n * n);
  let s = seed * 9301 + 49297;
  for (let i = 0; i < v.length; i++) {
    s = (s * 9301 + 49297) % 233280;
    v[i] = s / 233280;
  }
  const at = (x: number, y: number) => v[(((y % n) + n) % n) * n + (((x % n) + n) % n)];
  return (u: number, w: number) => {
    // u, w in lattice cells
    const x0 = Math.floor(u);
    const y0 = Math.floor(w);
    const fx = u - x0;
    const fy = w - y0;
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const a = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * sx;
    const b = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * sx;
    return a + (b - a) * sy;
  };
}

/** a normal map from a height field h(u, v) on [0,1)² (tileable if h is) */
function normalMap(size: number, h: (u: number, v: number) => number, strength: number) {
  const H = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) H[y * size + x] = h(x / size, y / size);
  const at = (x: number, y: number) => H[((y + size) % size) * size + ((x + size) % size)];
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
      const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
      const l = Math.hypot(dx, dy, 1);
      const i = (y * size + x) * 4;
      data[i] = ((-dx / l) * 0.5 + 0.5) * 255;
      data[i + 1] = ((-dy / l) * 0.5 + 0.5) * 255;
      data[i + 2] = ((1 / l) * 0.5 + 0.5) * 255;
      data[i + 3] = 255;
    }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

/** the sum of octaves of tileable noise: `base` cells across the tile, doubling */
function fbm(base: number, octaves: number, seed: number) {
  const layers = Array.from({ length: octaves }, (_, i) => ({ n: lattice(base << i, seed + i * 17), f: base << i, a: 0.5 ** i }));
  return (u: number, v: number) => layers.reduce((s, L) => s + L.n(u * L.f, v * L.f) * L.a, 0);
}

let maps: { cloth: THREE.Texture; silk: THREE.Texture; skin: THREE.Texture; hair: THREE.Texture } | null = null;
function textures() {
  if (maps) return maps;
  const crease = fbm(3, 3, 1);
  const fibre = fbm(64, 2, 5);
  // cotton: a plain weave (warp and weft) under slow creases
  const cloth = normalMap(
    512,
    (u, v) => {
      const w = Math.sin(u * Math.PI * 2 * 192) * Math.sin(v * Math.PI * 2 * 192) * 0.0025 + fibre(u, v) * 0.006;
      return crease(u, v) * 0.6 + w;
    },
    9,
  );
  // silk: a fine satin weave (long floats along the warp), softer creases
  const silk = normalMap(
    512,
    (u, v) => crease(u + 0.37, v + 0.11) * 0.45 + Math.sin(u * Math.PI * 2 * 160 + Math.sin(v * Math.PI * 2 * 20) * 0.6) * 0.004,
    9,
  );
  // skin: pores (small pits) and the faint criss-cross of fine lines
  const pore = fbm(48, 2, 9);
  const lines = fbm(12, 2, 21);
  const skin = normalMap(
    512,
    (u, v) => {
      const p = pore(u, v);
      return -Math.max(0, p - 0.62) * 0.9 + Math.abs(lines(u, v) - 0.55) * 0.08 + p * 0.02;
    },
    14,
  );
  // hair: strands along v, a little wavy, in clumps
  const clump = lattice(24, 31);
  const strand = lattice(220, 37);
  const hair = normalMap(
    512,
    (u, v) => {
      const wave = Math.sin(v * Math.PI * 2 * 3 + u * 6) * 0.004;
      return strand((u + wave) * 220, v * 6) * 0.5 + clump((u + wave) * 24, v * 2) * 0.8;
    },
    6,
  );
  maps = { cloth, silk, skin, hair };
  return maps;
}

/** a physical copy of a standard material (sheen, clear coat and anisotropy need it) */
function physical(m: THREE.MeshStandardMaterial) {
  if ((m as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial) return m as THREE.MeshPhysicalMaterial;
  const p = new THREE.MeshPhysicalMaterial();
  THREE.MeshStandardMaterial.prototype.copy.call(p, m);
  p.defines = { STANDARD: '', PHYSICAL: '' };
  return p;
}

/** the material for this surface, with its detail (may be a new material) */
export function surface(m: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  const n = m.name;
  const T = textures();
  const withMap = (t: THREE.Texture, repeat: number, scale: number) => {
    const c = t.clone();
    c.repeat.set(repeat, repeat);
    c.needsUpdate = true;
    return { normalMap: c, normalScale: new THREE.Vector2(scale, scale) };
  };
  if (/Skin/.test(n)) {
    const p = physical(m);
    // the light under the skin: a warm glow at grazing angles; a little oil on it
    return Object.assign(p, {
      roughness: 0.5, metalness: 0, sheen: 0.35, sheenRoughness: 0.55, sheenColor: new THREE.Color('#b65a44'),
      clearcoat: 0.08, clearcoatRoughness: 0.42, specularIntensity: 0.55, ...withMap(T.skin, 64, 0.07),
    });
  }
  if (/Eyes/.test(n)) {
    const p = physical(m);
    // a wet cornea over the iris; the white kept dim (nothing here shades the sockets, so a true white glows)
    p.color.setScalar(0.42);
    return Object.assign(p, { roughness: 0.32, clearcoat: 0.6, clearcoatRoughness: 0.03, envMapIntensity: 0.25 });
  }
  if (/Hair/.test(n) && !/Parting/.test(n)) {
    const p = physical(m);
    // Aditi's strand texture is almost black: lift it to a deep espresso
    if (p.map) p.color.setScalar(6);
    return Object.assign(p, {
      roughness: 0.42, metalness: 0, sheen: 0.4, sheenRoughness: 0.32, sheenColor: new THREE.Color(/Silver/.test(n) ? '#b0aaa0' : '#3a2a20'),
      specularIntensity: 0.7, side: THREE.DoubleSide, alphaTest: 0, transparent: false, depthWrite: true,
      ...withMap(T.hair, 1, 0.6),
    });
  }
  if (/Silk|Saree_Pallu|Saree_Wrap/.test(n)) {
    const p = physical(m);
    const sheen = p.color.clone().lerp(new THREE.Color('#ffd8c8'), 0.45);
    return Object.assign(p, { roughness: 0.42, metalness: 0, sheen: 1, sheenRoughness: 0.3, sheenColor: sheen, ...withMap(T.silk, 6, 0.55) });
  }
  if (/Zari|Embroidery|Gold/.test(n)) {
    // metal thread, woven: bright where it catches
    return Object.assign(m, { metalness: /Red/.test(n) ? 0.35 : 0.85, roughness: 0.38, ...withMap(T.silk, 14, 0.8) });
  }
  if (/Cotton|Kurti|Kurta|Trousers|Blouse/.test(n)) {
    const p = physical(m);
    // brushed cotton: matt, a soft pale fuzz at grazing angles
    const sheen = p.color.clone().lerp(new THREE.Color('#9aa0a8'), 0.5);
    return Object.assign(p, { roughness: 0.86, metalness: 0, sheen: 0.45, sheenRoughness: 0.75, sheenColor: sheen, ...withMap(T.cloth, 5, 0.7) });
  }
  if (/Leather|Bag|Shoe|Flats/.test(n)) return Object.assign(m, { roughness: 0.5, ...withMap(T.skin, 10, 0.35) });
  return m;
}
