import * as THREE from 'three';
import { NM, SUN_DIR } from '../dream/shared';
import { blob, paint } from '../kit';

/**
 * The opening dream's soft things, made here (no models): the blanket on Aditi's bed (a smooth draped
 * cloth with a printed kantha pattern, two poses: over her legs, and thrown back), the Indian rug outside
 * her front door, the mist low in the nightmare's corridor, and the dust floating in the morning's
 * sunbeams. sets/dream.tsx places and drives them.
 */

/* ───────────────────────────── the blanket ───────────────────────────── */

/** the mattress (sets/dream.tsx's flat, scripts/dream/apt_build.py): its top, its edges, the footboard's top */
const TOP = 0.605;
const ZN = 1.62;
const ZS = 3.18;
const XF = -1.6;
const FOOT_TOP = 0.675;

/** the pattern: an indigo-teal ground, a lattice of lozenges with a flower in each, a border of bands */
function blanketTexture() {
  const tex = paint(2048, 1536, (c, W, H) => {
    const BASE = '#2a414d';
    const CREAM = '#d9cfb7';
    const MUST = '#b38a42';
    const RUST = '#8a4232';
    const DEEP = '#1a2a33';
    c.fillStyle = BASE;
    c.fillRect(0, 0, W, H);
    // the field: a diamond lattice in a fine cream line
    const s = 150;
    c.strokeStyle = 'rgba(217,207,183,0.42)';
    c.lineWidth = 3;
    for (let k = -H; k < W + H; k += s) {
      c.beginPath();
      c.moveTo(k, 0);
      c.lineTo(k + H, H);
      c.moveTo(k, 0);
      c.lineTo(k - H, H);
      c.stroke();
    }
    const flower = (x: number, y: number, r: number) => {
      for (let i = 0; i < 8; i++) {
        c.save();
        c.translate(x, y);
        c.rotate((i * Math.PI) / 4);
        c.beginPath();
        c.ellipse(0, -r * 0.55, r * 0.2, r * 0.48, 0, 0, Math.PI * 2);
        c.fillStyle = i % 2 ? MUST : '#c79c55';
        c.fill();
        c.lineWidth = 1.5;
        c.strokeStyle = RUST;
        c.stroke();
        c.restore();
      }
      c.beginPath();
      c.arc(x, y, r * 0.2, 0, Math.PI * 2);
      c.fillStyle = CREAM;
      c.fill();
    };
    const n = Math.ceil((W + H) / s) + 2;
    for (let i = -n; i < n; i++) {
      for (let j = -n; j < n; j++) {
        // cell centres (x − y and x + y half a step off the lines) and the lattice's crossings
        const cx = ((i + j + 1) * s) / 2;
        const cy = ((j - i) * s) / 2;
        if (cx > -s && cx < W + s && cy > -s && cy < H + s) flower(cx, cy, 30);
        const nx = ((i + j) * s) / 2;
        const ny = ((j - i) * s) / 2;
        if (nx > -10 && nx < W + 10 && ny > -10 && ny < H + 10) {
          c.beginPath();
          c.arc(nx, ny, 6, 0, Math.PI * 2);
          c.fillStyle = CREAM;
          c.fill();
        }
      }
    }
    // the border, all round: a deep band; cream with a rust zigzag; a mustard line; small diamonds; a running stitch
    const band = (inset: number, w: number, fill: string) => {
      c.fillStyle = fill;
      c.fillRect(inset, inset, W - 2 * inset, w);
      c.fillRect(inset, H - inset - w, W - 2 * inset, w);
      c.fillRect(inset, inset, w, H - 2 * inset);
      c.fillRect(W - inset - w, inset, w, H - 2 * inset);
    };
    band(0, 70, DEEP);
    band(70, 64, CREAM);
    band(134, 8, MUST);
    band(142, 56, DEEP);
    // (the zigzag in the cream band, along each side)
    const zig = (x0: number, y0: number, x1: number, y1: number) => {
      const len = Math.hypot(x1 - x0, y1 - y0);
      const ux = (x1 - x0) / len;
      const uy = (y1 - y0) / len;
      c.beginPath();
      for (let d = 0, k = 0; d <= len; d += 32, k++) {
        const o = k % 2 ? 20 : -20;
        const x = x0 + ux * d - uy * o;
        const y = y0 + uy * d + ux * o;
        if (d === 0) c.moveTo(x, y);
        else c.lineTo(x, y);
      }
      c.strokeStyle = RUST;
      c.lineWidth = 7;
      c.lineJoin = 'round';
      c.stroke();
    };
    zig(102, 102, W - 102, 102);
    zig(102, H - 102, W - 102, H - 102);
    zig(102, 102, 102, H - 102);
    zig(W - 102, 102, W - 102, H - 102);
    // (diamonds in the deep band)
    const diamond = (x: number, y: number, r: number, fill: string) => {
      c.beginPath();
      c.moveTo(x, y - r);
      c.lineTo(x + r, y);
      c.lineTo(x, y + r);
      c.lineTo(x - r, y);
      c.closePath();
      c.fillStyle = fill;
      c.fill();
    };
    for (let x = 200; x < W - 180; x += 48) {
      diamond(x, 170, 13, x % 96 ? MUST : CREAM);
      diamond(x, H - 170, 13, x % 96 ? MUST : CREAM);
    }
    for (let y = 200; y < H - 180; y += 48) {
      diamond(170, y, 13, y % 96 ? MUST : CREAM);
      diamond(W - 170, y, 13, y % 96 ? MUST : CREAM);
    }
    // the kantha's running stitch, just inside the border
    c.setLineDash([18, 12]);
    c.strokeStyle = 'rgba(217,207,183,0.75)';
    c.lineWidth = 3;
    c.strokeRect(222, 222, W - 444, H - 444);
    c.setLineDash([]);
  });
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  return tex;
}

/** a rounded turn of the cloth over an edge: `d` metres past it → [out, down] */
function overEdge(d: number) {
  const r = 0.045;
  const arc = (r * Math.PI) / 2;
  if (d <= arc) {
    const a = d / r;
    return [r * Math.sin(a), r * (1 - Math.cos(a))];
  }
  const down = r + (d - arc);
  return [r + 0.035 * (d - arc), down];
}

/**
 * one pose of the blanket: (p, q) over [0, 1]² (p along the bed toward its foot, q across it from the
 * north) → where that point of the cloth is. `place` gives the flat cloth's point on the bed's plane (it
 * may run off an edge), `top` the height of the cloth there; past an edge it turns over and hangs
 */
function drape(p: number, q: number, place: (p: number, q: number) => [number, number], top: (x: number, z: number) => number) {
  const [x, z] = place(p, q);
  const cx = Math.min(x, XF);
  const cz = THREE.MathUtils.clamp(z, ZN, ZS);
  const dx = Math.max(0, x - XF);
  const dn = Math.max(0, ZN - z);
  const ds = Math.max(0, z - ZS);
  const d = Math.hypot(dx, dn + ds);
  let y = top(cx, cz);
  if (d <= 0) return new THREE.Vector3(x, y, z);
  const [out, down] = overEdge(d);
  y = Math.max(0.035, y - down);
  return new THREE.Vector3(cx + (out * dx) / d, y, cz + (out * (ds - dn)) / d);
}
const g2 = (v: number, w: number) => Math.exp(-(v * v) / (w * w));
const smooth = THREE.MathUtils.smoothstep;

/** over her legs: from her waist to past the footboard, hanging over the sides */
const coverPlace = (p: number, q: number): [number, number] => [-2.62 + p * 1.34, 1.3 + q * 2.2];
function coverTop(x: number, z: number) {
  // two legs lying side by side under it: thighs, shins, the feet standing up near the end
  const along = THREE.MathUtils.lerp(0.15, 0.115, smooth(x, -2.6, -2.05)) + 0.07 * g2(x + 1.93, 0.07);
  const legs = along * g2(z - 2.66, 0.21) * (1 - 0.85 * smooth(x, -1.9, -1.66));
  // (a wide soft tent of cloth off the legs, and a slow fold or two: nothing small)
  const tent = 0.035 * g2(z - 2.66, 0.45) * (1 - smooth(x, -1.9, -1.66));
  const folds = 0.012 * Math.sin(x * 6.1 + z * 2.3) * smooth(z, 1.7, 2.2) + 0.008 * Math.sin(z * 9.0 - x * 3.0);
  const y = TOP + Math.max(legs, tent) + folds;
  return THREE.MathUtils.lerp(y, Math.max(y, FOOT_TOP), smooth(x, -1.76, -1.62));
}
/** thrown back: pushed toward the foot and the window side, its top edge rolled, the rest in loose folds */
const thrownPlace = (p: number, q: number): [number, number] => [-2.42 + p * 1.15, 1.98 + q * 1.72];
function thrownTop(x: number, z: number) {
  const roll = 0.085 * g2(x + 2.34, 0.08) * (1 - 0.3 * Math.sin(z * 3));
  const edge = 0.03 * g2(z - 2.0, 0.06);
  const folds = 0.045 * g2(z - 2.45 - 0.15 * Math.sin(x * 4), 0.13) + 0.012 * Math.sin(x * 5.0 + z * 3.0);
  const y = TOP + 0.006 + roll + edge + Math.max(0, folds);
  return THREE.MathUtils.lerp(y, Math.max(y, FOOT_TOP), smooth(x, -1.76, -1.62));
}

/** the blanket: one smooth cloth, its two poses as a morph (`morphTargetInfluences[0]`: 0 over her, 1 thrown back) */
export function makeBlanket() {
  const NX = 110;
  const NZ = 90;
  const build = (place: typeof coverPlace, top: typeof coverTop) => {
    const g = new THREE.PlaneGeometry(1, 1, NX, NZ);
    const pos = g.attributes.position as THREE.BufferAttribute;
    const uv = g.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      // (the plane's u runs along the bed, v across it: the cloth's p and q)
      const v = drape(uv.getX(i), 1 - uv.getY(i), place, top);
      pos.setXYZ(i, v.x, v.y, v.z);
    }
    g.computeVertexNormals();
    return g;
  };
  const geo = build(coverPlace, coverTop);
  const thrown = build(thrownPlace, thrownTop);
  geo.morphAttributes.position = [thrown.attributes.position];
  geo.morphAttributes.normal = [thrown.attributes.normal];
  geo.computeBoundingSphere();
  // (the face the plane's winding calls front looks down: draw both sides, the normals flipped below)
  const mat = new THREE.MeshPhysicalMaterial({
    map: blanketTexture(),
    roughness: 0.88,
    sheen: 0.55,
    sheenRoughness: 0.55,
    sheenColor: new THREE.Color('#c9d2d8'),
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  mesh.updateMorphTargets();
  return mesh;
}

/* ───────────────────────────── the rug ───────────────────────────── */

/** a small Indian rug: madder-red field, an indigo border of paisleys, a medallion in the middle, fringe at the ends */
function rugTexture() {
  return paint(1600, 960, (c, W, H) => {
    const F = 80; // the fringe, each end
    const RED = '#7d1f26';
    const INDIGO = '#1f2b57';
    const CREAM = '#e3d6b6';
    const SAFF = '#c88a2e';
    const GREEN = '#355b4a';
    c.clearRect(0, 0, W, H);
    // the fringe: cotton warp threads out of each end
    c.strokeStyle = '#e8e0cc';
    c.lineWidth = 4;
    for (let y = 8; y < H - 4; y += 9) {
      for (const [x0, x1] of [[F, 6 + (y % 27) * 0.4], [W - F, W - 6 - (y % 27) * 0.4]]) {
        c.beginPath();
        c.moveTo(x0, y);
        c.quadraticCurveTo((x0 + x1) / 2, y + 3, x1, y + ((y * 7) % 5) - 2);
        c.stroke();
      }
    }
    const x0 = F;
    const x1 = W - F;
    const w = x1 - x0;
    // the field
    c.fillStyle = RED;
    c.fillRect(x0, 0, w, H);
    const rect = (inset: number, width: number, fill: string) => {
      c.fillStyle = fill;
      c.fillRect(x0 + inset, inset, w - 2 * inset, width);
      c.fillRect(x0 + inset, H - inset - width, w - 2 * inset, width);
      c.fillRect(x0 + inset, inset, width, H - 2 * inset);
      c.fillRect(x1 - inset - width, inset, width, H - 2 * inset);
    };
    // the borders: a guard of reciprocal triangles, the main indigo band, an inner guard
    rect(0, 22, CREAM);
    rect(22, 6, INDIGO);
    rect(28, 92, INDIGO);
    rect(120, 6, SAFF);
    rect(126, 14, CREAM);
    rect(140, 6, INDIGO);
    const tri = (y: number, flip: number) => {
      for (let x = x0 + 4; x < x1 - 10; x += 22) {
        c.beginPath();
        c.moveTo(x, y);
        c.lineTo(x + 11, y + 14 * flip);
        c.lineTo(x + 22, y);
        c.closePath();
        c.fillStyle = RED;
        c.fill();
      }
    };
    tri(4, 1);
    tri(H - 4, -1);
    // paisleys (boteh) along the main band, nodding alternately
    const boteh = (x: number, y: number, r: number, rot: number) => {
      c.save();
      c.translate(x, y);
      c.rotate(rot);
      c.beginPath();
      c.moveTo(0, r);
      c.bezierCurveTo(r * 1.15, r * 0.95, r * 1.05, -r * 0.55, r * 0.15, -r * 0.95);
      c.bezierCurveTo(-r * 0.25, -r * 1.25, -r * 0.55, -r * 0.95, -r * 0.35, -r * 0.65);
      c.bezierCurveTo(-r * 0.95, -r * 0.2, -r * 0.95, r * 0.75, 0, r);
      c.fillStyle = SAFF;
      c.fill();
      c.lineWidth = 3;
      c.strokeStyle = CREAM;
      c.stroke();
      c.beginPath();
      c.ellipse(r * 0.08, r * 0.3, r * 0.38, r * 0.45, 0, 0, Math.PI * 2);
      c.fillStyle = RED;
      c.fill();
      c.beginPath();
      c.arc(r * 0.08, r * 0.3, r * 0.15, 0, Math.PI * 2);
      c.fillStyle = CREAM;
      c.fill();
      c.restore();
    };
    for (let x = x0 + 120, k = 0; x < x1 - 100; x += 92, k++) {
      boteh(x, 74, 30, k % 2 ? 0.5 : -0.5 + Math.PI);
      boteh(x, H - 74, 30, k % 2 ? -0.5 + Math.PI : 0.5);
    }
    for (let y = 175, k = 0; y < H - 150; y += 92, k++) {
      boteh(x0 + 74, y, 30, k % 2 ? 1.1 : -2.0);
      boteh(x1 - 74, y, 30, k % 2 ? -1.1 : 2.0);
    }
    // the medallion: a sixteen-point star, a lobed ring, a lotus, a heart
    const cx = (x0 + x1) / 2;
    const cy = H / 2;
    const star = (r0: number, r1: number, n: number, fill: string, rot = 0) => {
      c.beginPath();
      for (let i = 0; i <= n * 2; i++) {
        const a = rot + (i * Math.PI) / n;
        const r = i % 2 ? r0 : r1;
        c.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
      }
      c.closePath();
      c.fillStyle = fill;
      c.fill();
    };
    // (the pendants, above and below: a diamond and a finial each, and the long diamond the medallion sits in)
    c.beginPath();
    c.moveTo(cx - 420, cy);
    c.lineTo(cx, cy - 300);
    c.lineTo(cx + 420, cy);
    c.lineTo(cx, cy + 300);
    c.closePath();
    c.fillStyle = '#6a1a20';
    c.fill();
    c.lineWidth = 5;
    c.strokeStyle = SAFF;
    c.stroke();
    star(150, 205, 16, INDIGO);
    star(150, 190, 16, CREAM, Math.PI / 16);
    star(140, 180, 16, INDIGO, Math.PI / 16);
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 6;
      c.beginPath();
      c.arc(cx + Math.cos(a) * 105, cy + Math.sin(a) * 105, 30, 0, Math.PI * 2);
      c.fillStyle = i % 2 ? SAFF : GREEN;
      c.fill();
    }
    c.beginPath();
    c.arc(cx, cy, 100, 0, Math.PI * 2);
    c.fillStyle = RED;
    c.fill();
    for (let i = 0; i < 8; i++) {
      c.save();
      c.translate(cx, cy);
      c.rotate((i * Math.PI) / 4);
      c.beginPath();
      c.ellipse(0, -50, 18, 42, 0, 0, Math.PI * 2);
      c.fillStyle = CREAM;
      c.fill();
      c.restore();
    }
    c.beginPath();
    c.arc(cx, cy, 22, 0, Math.PI * 2);
    c.fillStyle = SAFF;
    c.fill();
    for (const s of [-1, 1]) {
      c.beginPath();
      c.moveTo(cx, cy + s * 300);
      c.lineTo(cx + 40, cy + s * 345);
      c.lineTo(cx, cy + s * 390);
      c.lineTo(cx - 40, cy + s * 345);
      c.closePath();
      c.fillStyle = INDIGO;
      c.fill();
      c.lineWidth = 4;
      c.strokeStyle = CREAM;
      c.stroke();
    }
    // the corners of the field: quarter medallions
    for (const [qx, qy, a] of [[x0 + 146, 146, 0], [x1 - 146, 146, Math.PI / 2], [x1 - 146, H - 146, Math.PI], [x0 + 146, H - 146, -Math.PI / 2]] as const) {
      c.save();
      c.beginPath();
      c.rect(x0 + 146, 146, w - 292, H - 292);
      c.clip();
      for (const [r, f] of [[170, INDIGO], [150, CREAM], [140, GREEN], [95, SAFF], [80, RED]] as const) {
        c.beginPath();
        c.arc(qx, qy, r, a, a + Math.PI / 2);
        c.lineTo(qx, qy);
        c.closePath();
        c.fillStyle = f;
        c.fill();
      }
      c.restore();
    }
    // small flowers scattered over the field, off the medallion
    for (let gx = x0 + 230; gx < x1 - 200; gx += 120) {
      for (let gy = 230; gy < H - 200; gy += 120) {
        const dx = (gx - cx) / 440;
        const dy = (gy - cy) / 320;
        if (Math.abs(dx) + Math.abs(dy) < 1.08) continue;
        for (let i = 0; i < 4; i++) {
          c.beginPath();
          c.arc(gx + Math.cos((i * Math.PI) / 2) * 10, gy + Math.sin((i * Math.PI) / 2) * 10, 7, 0, Math.PI * 2);
          c.fillStyle = (gx + gy) % 240 ? CREAM : SAFF;
          c.fill();
        }
        c.beginPath();
        c.arc(gx, gy, 5, 0, Math.PI * 2);
        c.fillStyle = INDIGO;
        c.fill();
      }
    }
    // (worn a little darker toward its edges, where feet don't go: a soft gradient, not a texture)
    const v = c.createRadialGradient(cx, cy, H * 0.25, cx, cy, W * 0.55);
    v.addColorStop(0, 'rgba(0,0,0,0)');
    v.addColorStop(1, 'rgba(0,0,0,0.22)');
    c.globalCompositeOperation = 'source-atop';
    c.fillStyle = v;
    c.fillRect(0, 0, W, H);
    c.globalCompositeOperation = 'source-over';
  });
}

/**
 * the rug, centred at `at` on the floor, its long side along x; drawn unlit like the flat's bake (at
 * `light`, its brightness against the baked floor's)
 */
export function makeRug(at: THREE.Vector3, light: number) {
  const g = new THREE.Group();
  const L = 0.96;
  const Wd = 0.64;
  const map = rugTexture();
  const top = new THREE.Mesh(new THREE.PlaneGeometry(L * 1.1, Wd), new THREE.MeshBasicMaterial({ map, alphaTest: 0.5, fog: false }));
  top.material.color.setScalar(light);
  top.rotation.x = -Math.PI / 2;
  top.position.y = 0.012;
  const body = new THREE.Mesh(new THREE.BoxGeometry(L, 0.011, Wd), new THREE.MeshBasicMaterial({ color: new THREE.Color('#3a1014').multiplyScalar(light), fog: false }));
  body.position.y = 0.0055;
  // (a contact shadow under it: the floor darker just round its edge)
  const shade = new THREE.Mesh(
    new THREE.PlaneGeometry(L + 0.1, Wd + 0.1),
    new THREE.MeshBasicMaterial({ map: blob(), color: '#000000', transparent: true, opacity: 0.35, depthWrite: false, fog: false }),
  );
  shade.rotation.x = -Math.PI / 2;
  shade.position.y = 0.002;
  g.add(shade, body, top);
  g.position.copy(at);
  return g;
}

/* ───────────────────────────── the nightmare's mist ───────────────────────────── */

const NOISE = /* glsl */ `
float h13(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float vn(vec3 p) {
  vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h13(i), h13(i + vec3(1,0,0)), f.x), mix(h13(i + vec3(0,1,0)), h13(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h13(i + vec3(0,0,1)), h13(i + vec3(1,0,1)), f.x), mix(h13(i + vec3(0,1,1)), h13(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm(vec3 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * vn(p); p = p * 2.07 + 1.3; a *= 0.5; } return s; }
`;

/**
 * mist lying along the corridor floor and rising to the child's knees: a few horizontal sheets of slow
 * noise, lit toward the far glow, fading near the lens (so it never draws its own edges) and into the haze
 */
export function makeMist() {
  const g = new THREE.Group();
  const mats: THREE.ShaderMaterial[] = [];
  for (const [i, y] of [0.06, 0.2, 0.36, 0.56, 0.85].entries()) {
    const m = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uGlow: { value: 1 },
        uGlowZ: { value: 30 },
        uDensity: { value: 0.05 },
        uFog: { value: new THREE.Color() },
        uK: { value: 1 },
        uLayer: { value: i * 3.7 },
        uThin: { value: 1 - i * 0.16 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vW;
        varying float vDepth;
        void main() {
          vec4 w = modelMatrix * vec4(position, 1.0);
          vW = w.xyz;
          vec4 v = viewMatrix * w;
          vDepth = -v.z;
          gl_Position = projectionMatrix * v;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uTime, uGlow, uGlowZ, uDensity, uK, uLayer, uThin;
        uniform vec3 uFog;
        varying vec3 vW;
        varying float vDepth;
        ${NOISE}
        void main() {
          vec3 q = vec3(vW.x * 0.9 + uTime * 0.05, vW.z * 0.32 - uTime * 0.11, uLayer + uTime * 0.03);
          float n = fbm(q) + 0.5 * fbm(q * 2.3 + vec3(5.2, 1.3, uTime * 0.05));
          float a = smoothstep(0.55, 1.15, n) * 0.28 * uThin;
          // (thinner toward the walls; never at the lens)
          a *= 1.0 - smoothstep(1.6, 3.1, abs(vW.x - ${NM.x.toFixed(1)}));
          a *= smoothstep(0.25, 1.6, vDepth);
          float toward = exp(-abs(vW.z - uGlowZ) * 0.06);
          vec3 c = vec3(0.56, 0.66, 0.74) * (0.16 + 0.4 * toward) * uGlow;
          float fogK = 1.0 - exp(-uDensity * uDensity * vDepth * vDepth);
          gl_FragColor = vec4(mix(c, uFog, fogK), a * uK);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    mats.push(m);
    const p = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 110), m);
    p.rotation.x = -Math.PI / 2;
    p.position.set(NM.x, y, NM.z + 48);
    p.frustumCulled = false;
    p.renderOrder = 2;
    g.add(p);
  }
  return { g, mats };
}

/* ───────────────────────────── dust in the sunbeams ───────────────────────────── */

/**
 * motes in a window's beam (the same box as sets/dream.tsx's sunBeam: the window's opening on its wall,
 * carried along the sun): slow, turning, catching the light as they drift through it
 */
export function makeBeamDust(x0: number, x1: number, y0: number, y1: number, z: number, len: number, n = 900) {
  const pos = new Float32Array(n * 3);
  const seed = new Float32Array(n);
  let s = 11 + Math.floor(x0 * 100);
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < n; i++) {
    const k = 0.04 + r() * 0.85;
    const p = new THREE.Vector3(x0 + r() * (x1 - x0), y0 + r() * (y1 - y0), z).addScaledVector(SUN_DIR, k * len);
    pos.set([p.x, p.y, p.z], i * 3);
    seed[i] = r();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
  const m = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uK: { value: 1 }, uMap: { value: blob() }, uScale: { value: 1 } },
    vertexShader: /* glsl */ `
      uniform float uTime, uScale;
      attribute float seed;
      varying float vA;
      void main() {
        vec3 p = position;
        float t = uTime * (0.6 + 0.8 * seed);
        p += vec3(sin(t * 0.21 + seed * 31.0), sin(t * 0.17 + seed * 17.0) * 0.6 - 0.15 * fract(uTime * 0.003 + seed), cos(t * 0.19 + seed * 11.0)) * 0.05;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        // (a speck turns and catches the light, and loses it)
        vA = (0.35 + 0.65 * pow(0.5 + 0.5 * sin(uTime * (1.2 + 2.5 * seed) + seed * 60.0), 3.0)) * smoothstep(0.7, 1.6, -mv.z);
        // (never a blot on the lens: a speck stays a speck however long the lens is)
        gl_PointSize = min(uScale * (0.0025 + 0.004 * seed) / -mv.z, 2.0 + 4.0 * seed);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform float uK;
      varying float vA;
      void main() {
        float a = texture2D(uMap, gl_PointCoord).a * vA * uK;
        gl_FragColor = vec4(vec3(0.93, 0.96, 1.0) * a * 0.9, a);
      }`,
  });
  const pts = new THREE.Points(g, m);
  pts.frustumCulled = false;
  return pts;
}
