import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { blob, noiseTex, paint, std, tint, wrap, boxGeo } from '../kit';
import type { World } from '../world';

/**
 * Kabir's car: a small Indian saloon, right-hand drive. Car space: the origin on the road under the
 * middle of the cabin, +z forward, +x the car's left (Aditi's side), y up. Kabir sits on the right
 * (x −0.37), Aditi on the left (x +0.37).
 *
 * World keys (w.set): carZ (the car's distance along the road), steer (wheel turn, rad), handprint
 * (0..1 the small hand on the rear glass), rearMist (0..1 the rear glass fogged inside), doorL (her
 * door open, rad), lamps (0..1 headlights), dash (0..1 the gauges lit), fill (the street's light at the windows, 1 = normal), street (the lamps' real light, 1 = normal), bag (her sling bag in her lap).
 */
export const SEAT = { kabir: new THREE.Vector3(-0.37, 0.3, -0.4), aditi: new THREE.Vector3(0.37, 0.3, -0.4), seatH: 0.3 };
export const WHEEL = { c: new THREE.Vector3(-0.37, 0.97, 0.06), r: 0.185, tilt: 0.42 };
export const REAR_GLASS = new THREE.Vector3(0, 1.25, -1.43);
/** the small hand on the glass (car space) */
export const HANDPRINT = new THREE.Vector3(0.044, 1.32, -1.375);
/** the rear glass leans forward at the top: turned about x so its face looks into the cabin */
const REAR_TILT = 0.72;

/** a point on the steering wheel's rim at clock angle `a` (0 = 12 o'clock, clockwise as Kabir sees it), car space */
export function rimPoint(a: number, steer: number, out = new THREE.Vector3()) {
  const ang = a + steer;
  // the wheel faces back towards him, leaning back at the top by `tilt`
  out.set(-Math.sin(ang) * WHEEL.r, Math.cos(ang) * WHEEL.r, 0);
  out.applyAxisAngle(new THREE.Vector3(1, 0, 0), WHEEL.tilt);
  return out.add(WHEEL.c);
}

function gaugeTexture() {
  return paint(512, 160, (c, w, h) => {
    c.fillStyle = '#05070a';
    c.fillRect(0, 0, w, h);
    const dial = (x: number, r: number, label: string, max: number, val: number) => {
      c.strokeStyle = '#e6b25c';
      c.lineWidth = 2;
      c.beginPath();
      c.arc(x, h / 2, r, Math.PI * 0.75, Math.PI * 2.25);
      c.stroke();
      c.fillStyle = '#e8c27a';
      c.font = '13px "IBM Plex Mono"';
      c.textAlign = 'center';
      for (let i = 0; i <= 8; i++) {
        const a = Math.PI * 0.75 + (i / 8) * Math.PI * 1.5;
        c.beginPath();
        c.moveTo(x + Math.cos(a) * r * 0.86, h / 2 + Math.sin(a) * r * 0.86);
        c.lineTo(x + Math.cos(a) * r, h / 2 + Math.sin(a) * r);
        c.stroke();
        c.fillText(String(Math.round((max * i) / 8)), x + Math.cos(a) * r * 0.68, h / 2 + Math.sin(a) * r * 0.68 + 4);
      }
      const a = Math.PI * 0.75 + val * Math.PI * 1.5;
      c.strokeStyle = '#ff9a3c';
      c.lineWidth = 3;
      c.beginPath();
      c.moveTo(x, h / 2);
      c.lineTo(x + Math.cos(a) * r * 0.8, h / 2 + Math.sin(a) * r * 0.8);
      c.stroke();
      c.fillStyle = '#a88a55';
      c.font = '10px "IBM Plex Mono"';
      c.fillText(label, x, h / 2 + r * 0.55);
    };
    dial(110, 62, 'RPM x1000', 7, 0.22);
    dial(400, 62, 'km/h', 160, 0.2);
    c.fillStyle = '#e8c27a';
    c.font = '12px "IBM Plex Mono"';
    c.textAlign = 'center';
    c.fillText('03:20', 256, 70);
    c.fillStyle = '#7d6a45';
    c.fillText('E ▮▮▮▯▯ F', 256, 100);
  });
}

/** the condensation on the rear glass, with a child's handprint pressed into it from inside */
function rearGlassTextures() {
  // (the alpha map reads the green channel: the density is written into the colour)
  const mist = paint(512, 256, (c, w, h) => {
    // a film, thicker low down and at the edges, uneven where the warm air met the glass
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#7c7c7c');
    g.addColorStop(1, '#b4b4b4');
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    c.filter = 'blur(16px)';
    for (let i = 0; i < 46; i++) {
      c.fillStyle = Math.random() < 0.5 ? 'rgba(70,70,70,0.22)' : 'rgba(225,225,225,0.22)';
      c.beginPath();
      c.ellipse(Math.random() * w, Math.random() * h, 20 + Math.random() * 70, 10 + Math.random() * 30, Math.random() * 3, 0, 7);
      c.fill();
    }
    c.filter = 'none';
    const edge = c.createRadialGradient(w / 2, h / 2, h * 0.45, w / 2, h / 2, w * 0.6);
    edge.addColorStop(0, 'rgba(255,255,255,0)');
    edge.addColorStop(1, 'rgba(255,255,255,0.3)');
    c.fillStyle = edge;
    c.fillRect(0, 0, w, h);
    // the beads: many fine, a few large
    for (let i = 0; i < 6000; i++) {
      c.fillStyle = `rgba(255,255,255,${0.12 + Math.random() * 0.3})`;
      c.beginPath();
      c.arc(Math.random() * w, Math.random() * h, Math.random() ** 3 * 2.4 + 0.35, 0, 7);
      c.fill();
    }
  }, false);
  // where the hand pressed: how hard (white = the glass wiped clear). A child's left hand, about 12 cm
  // long (the top 256 px, 1 cm ≈ 19 px), heel and finger pads hardest, and below it the runs where
  // the wiped water beaded and dripped
  const hand = paint(256, 384, (c) => {
    c.fillStyle = '#000';
    c.fillRect(0, 0, 256, 384);
    // the shape: palm, four fingers fanned a little apart, the thumb out to the side
    c.fillStyle = c.strokeStyle = '#fff';
    c.lineCap = 'round';
    c.filter = 'blur(1.5px)';
    c.beginPath();
    c.ellipse(132, 186, 47, 52, 0.06, 0, Math.PI * 2);
    c.fill();
    const capsule = (x0: number, y0: number, x1: number, y1: number, r: number) => {
      c.lineWidth = r * 2;
      c.beginPath();
      c.moveTo(x0, y0);
      c.lineTo(x1, y1);
      c.stroke();
    };
    for (const [x, ang, len, r] of [[98, 0.22, 84, 10], [123, 0.07, 96, 10.5], [147, -0.07, 90, 10], [169, -0.24, 70, 9]]) {
      capsule(x, 150, x + Math.sin(ang) * -len, 150 - Math.cos(ang) * len, r);
    }
    capsule(96, 198, 60, 140, 11.5);
    // pressure: the hollow of the palm and the finger joints barely touched (the fog stays thin there)
    c.filter = 'none';
    const hollow = c.createRadialGradient(136, 176, 0, 136, 176, 30);
    hollow.addColorStop(0, 'rgba(0,0,0,0.5)');
    hollow.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = hollow;
    c.fillRect(100, 140, 72, 72);
    for (const [x, ang, len] of [[98, 0.22, 84], [123, 0.07, 96], [147, -0.07, 90], [169, -0.24, 70]]) {
      const k = 0.55;
      c.fillStyle = 'rgba(0,0,0,0.3)';
      c.beginPath();
      c.ellipse(x - Math.sin(ang) * len * k, 150 - Math.cos(ang) * len * k, 9, 2.5, -ang, 0, Math.PI * 2);
      c.fill();
    }
    // skin ridges and gaps where it barely touched
    c.filter = 'none';
    for (let i = 0; i < 1400; i++) {
      c.fillStyle = `rgba(0,0,0,${Math.random() * 0.6})`;
      c.beginPath();
      c.arc(40 + Math.random() * 180, 40 + Math.random() * 200, Math.random() * 2.2 + 0.5, 0, 7);
      c.fill();
    }
    // runs: the water gathered at the print's lower edge and ran
    c.filter = 'blur(1px)';
    for (const x of [96, 112, 131, 150, 166]) {
      const len = 40 + Math.random() * 90;
      const g = c.createLinearGradient(0, 228, 0, 228 + len);
      g.addColorStop(0, 'rgba(255,255,255,0.55)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = g;
      c.fillRect(x + Math.random() * 6, 228, 2.2, len);
    }
  }, false);
  return { mist, hand };
}


/**
 * A real print in condensation (r = how clear the glass was wiped, g = the water it pushed aside): a
 * child's hand, 12 cm, 1 cm ≈ 38 px in the top 512 px. Only what touched clears: the finger pads with
 * the creases between them, the pads across the top of the palm, the thumb's ball and the heel; the
 * hollow of the palm barely. The edge is ragged where skin met water unevenly, beaded with the water
 * squeezed out, a little re-fogged inside; below it, the runs where that water dripped, a bead at each end.
 */
function realHandTexture() {
  return paint(512, 768, (c, W, H) => {
    c.fillStyle = '#000';
    c.fillRect(0, 0, W, H);
    c.globalCompositeOperation = 'lighter';
    const pad = (x: number, y: number, rx: number, ry: number, rot: number, v: number) => {
      c.fillStyle = `rgb(${v},${v},${v})`;
      c.beginPath();
      c.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
      c.fill();
    };
    c.filter = 'blur(3px)';
    const FINGERS = [[196, 0.22, 168, 19], [246, 0.07, 192, 20], [294, -0.07, 180, 19], [338, -0.24, 140, 17]];
    const along = (bx: number, ang: number, d: number): [number, number] => [bx - Math.sin(ang) * d, 300 - Math.cos(ang) * d];
    // the palm, all of it lightly (the hollow hardly touches), then its pads pressed harder
    c.fillStyle = 'rgb(88,88,88)';
    c.beginPath();
    c.moveTo(184, 300);
    c.bezierCurveTo(240, 284, 310, 286, 352, 306);
    c.bezierCurveTo(362, 380, 352, 450, 318, 492);
    c.bezierCurveTo(286, 510, 236, 508, 214, 486);
    c.bezierCurveTo(180, 450, 176, 380, 184, 300);
    c.fill();
    for (const [bx, ang] of FINGERS) pad(bx + 2, 320, 27, 21, ang, 70);
    pad(216, 420, 38, 54, 0.4, 62);
    pad(322, 428, 28, 58, -0.1, 70);
    pad(266, 482, 50, 20, 0, 55);
    // the fingers: one stroke each, the tips pressed hardest
    c.lineCap = 'round';
    for (const [bx, ang, len, r] of FINGERS) {
      const [x1, y1] = along(bx, ang, len);
      const gr = c.createLinearGradient(bx, 300, x1, y1);
      gr.addColorStop(0, 'rgb(105,105,105)');
      gr.addColorStop(0.75, 'rgb(165,165,165)');
      gr.addColorStop(1, 'rgb(215,215,215)');
      c.strokeStyle = gr;
      c.lineWidth = r * 1.85;
      c.beginPath();
      c.moveTo(bx, 300);
      c.lineTo(...along(bx, ang, len - r * 0.9));
      c.stroke();
    }
    // the thumb
    {
      const gr = c.createLinearGradient(196, 404, 118, 282);
      gr.addColorStop(0, 'rgb(120,120,120)');
      gr.addColorStop(1, 'rgb(200,200,200)');
      c.strokeStyle = gr;
      c.lineWidth = 42;
      c.beginPath();
      c.moveTo(200, 410);
      c.lineTo(128, 298);
      c.stroke();
    }
    // the creases: where the finger bends the skin lifts off the glass
    c.globalCompositeOperation = 'source-over';
    c.filter = 'blur(2px)';
    c.strokeStyle = 'rgba(0,0,0,0.55)';
    c.lineWidth = 4;
    for (const [bx, ang, len, r] of FINGERS) {
      for (const f of [0.4, 0.68]) {
        const [x, y] = along(bx, ang, len * f);
        const nx = Math.cos(ang) * r * 1.1;
        const ny = -Math.sin(ang) * r * 1.1;
        c.beginPath();
        c.moveTo(x - nx, y - ny);
        c.quadraticCurveTo(x, y + 3, x + nx, y + ny);
        c.stroke();
      }
    }
    c.beginPath();
    c.moveTo(150, 330);
    c.lineTo(178, 342);
    c.stroke();
    c.globalCompositeOperation = 'source-over';
    c.filter = 'none';
    const img = c.getImageData(0, 0, W, H);
    const px = img.data;
    // value noise, a few octaves: where the edge falls, and where the skin missed the glass
    const hash = (x: number, y: number) => {
      const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
      return s - Math.floor(s);
    };
    const vnoise = (x: number, y: number) => {
      const xi = Math.floor(x);
      const yi = Math.floor(y);
      const fx = x - xi;
      const fy = y - yi;
      const sx = fx * fx * (3 - 2 * fx);
      const sy = fy * fy * (3 - 2 * fy);
      const a = hash(xi, yi) + (hash(xi + 1, yi) - hash(xi, yi)) * sx;
      const b = hash(xi, yi + 1) + (hash(xi + 1, yi + 1) - hash(xi, yi + 1)) * sx;
      return a + (b - a) * sy;
    };
    const clear = new Float32Array(W * H);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        const m = px[i * 4] / 255;
        if (m <= 0.01) continue;
        const n = vnoise(x / 34, y / 34) * 0.45 + vnoise(x / 11, y / 11) * 0.3 + vnoise(x / 3.5, y / 3.5) * 0.25;
        const t = 0.26 + 0.42 * n;
        let k = Math.min(1, Math.max(0, (m - t + 0.08) / 0.16));
        k = k * k * (3 - 2 * k);
        // re-fogging inside: fine specks, more where it pressed least
        if (hash(x * 1.31, y * 0.77) > 0.55 + 0.4 * m) k *= 0.55;
        clear[i] = k * (0.7 + 0.3 * m);
      }
    }
    // the water: beads crowd the print's edge (where the blurred print is partly, not fully, clear)
    const cv = document.createElement('canvas');
    cv.width = W;
    cv.height = H;
    const g = cv.getContext('2d')!;
    const edge = new Uint8ClampedArray(W * H * 4);
    for (let i = 0; i < W * H; i++) edge[i * 4] = edge[i * 4 + 3] = clear[i] * 255;
    g.putImageData(new ImageData(edge, W, H), 0, 0);
    g.filter = 'blur(7px)';
    g.drawImage(cv, 0, 0);
    const wide = g.getImageData(0, 0, W, H).data;
    g.filter = 'none';
    g.globalCompositeOperation = 'copy';
    g.fillStyle = '#000';
    g.fillRect(0, 0, W, H);
    g.globalCompositeOperation = 'lighter';
    const bead = (x: number, y: number, r: number, v: number) => {
      const gr = g.createRadialGradient(x - r * 0.3, y - r * 0.3, 0, x, y, r);
      gr.addColorStop(0, `rgba(255,255,255,${v})`);
      gr.addColorStop(0.7, `rgba(255,255,255,${v * 0.55})`);
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr;
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    };
    for (let n = 0; n < 26000; n++) {
      const x = Math.random() * W;
      const y = Math.random() * 560;
      const i = (y | 0) * W + (x | 0);
      const b = wide[i * 4] / 255;
      if (b > 0.05 && b < 0.75 && clear[i] < 0.45 && Math.random() < 0.3) bead(x, y, 0.8 + Math.random() ** 2.5 * 3.2, 0.35 + Math.random() * 0.5);
      else if (clear[i] > 0.6 && Math.random() < 0.012) bead(x, y, 0.6 + Math.random() * 1.2, 0.3);
    }
    // the runs: from the heel's lower edge and the thumb's, down the glass, wandering a little
    const drips: [number, number][] = [[226, 488], [250, 500], [279, 499], [301, 492], [324, 478], [160, 352], [342, 452]];
    for (const [x0, y0] of drips) {
      if (Math.random() < 0.15) continue;
      const len = 50 + Math.random() * 190;
      const w = 2.8 + Math.random() * 1.8;
      const ph = Math.random() * 6;
      let x = x0 + (Math.random() - 0.5) * 8;
      for (let y = y0; y < Math.min(H - 8, y0 + len); y++) {
        x += Math.sin(y * 0.045 + ph) * 0.12 + (Math.random() - 0.5) * 0.25;
        const fade = 1 - (0.35 * (y - y0)) / len;
        for (let dx = -Math.ceil(w); dx <= Math.ceil(w); dx++) {
          const xi = Math.round(x + dx);
          if (xi < 0 || xi >= W) continue;
          const i = y * W + xi;
          clear[i] = Math.max(clear[i], 0.85 * fade * Math.min(1, w + 0.5 - Math.abs(dx)));
        }
        if (Math.random() < 0.025) bead(x + (Math.random() - 0.5) * 3, y, 1 + Math.random() * 1.5, 0.45);
      }
      bead(x, y0 + len, w + 2 + Math.random() * 1.5, 0.95);
    }
    const water = g.getImageData(0, 0, W, H).data;
    for (let i = 0; i < W * H; i++) {
      px[i * 4] = clear[i] * 255;
      px[i * 4 + 1] = water[i * 4];
      px[i * 4 + 2] = 0;
      px[i * 4 + 3] = 255;
    }
    c.putImageData(img, 0, 0);
  }, false);
}

/** the rear glass's inside mist with the small hand pressed in it (uniform uPrint 0..1 via userData.sh);
 * `real`: the print from realHandTexture, wiped glass beaded with water, in place of the stamped hand */
export function rearMistMaterial(real = false) {
  const { mist, hand: stamp } = rearGlassTextures();
  const hand = real ? realHandTexture() : stamp;
  // (real: the glass's depth is written, so the lens focuses on the print and the motion blur, which
  // reads depth, takes it for the cabin it rides with instead of smearing it with the street behind)
  const rearMist = new THREE.MeshStandardMaterial({ map: mist, alphaMap: mist, color: '#c9d3d6', emissive: '#3a4448', transparent: true, opacity: 0, roughness: 0.5, depthWrite: real });
  rearMist.onBeforeCompile = (sh) => {
    sh.uniforms.uHand = { value: hand };
    sh.uniforms.uPrint = { value: 0 };
    rearMist.userData.sh = sh;
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uHand; uniform float uPrint;')
      .replace('#include <alphamap_fragment>', `#include <alphamap_fragment>
        // the hand (its top-left at uv 0.47, 0.81): the pressed glass is wiped clear and shows the
        // dark behind it; at the print's edge the pushed-aside water beads thicker and brighter
        vec2 hu = (vAlphaMapUv - vec2(0.47, 0.42)) * vec2(8.5, 2.54);
        vec2 ht = (hu.x > 0.0 && hu.x < 1.0 && hu.y > 0.0 && hu.y < 1.0) ? texture2D(uHand, hu).rg : vec2(0.0);
        float hp = ht.r;
        ${real ? `
        // (real: r is the wiped glass, g the beads of water around and below it, catching the light)
        float hk = hp * uPrint;
        float rim = ht.g * uPrint;
        // (the fog film glows with the light it scatters; wiped glass doesn't, so the print reads dark)
        diffuseColor.rgb *= (1.0 - hk * 0.88) * (1.0 + rim * 0.5);
        diffuseColor.a = min(1.0, diffuseColor.a * (1.0 - hk * 0.45) + hk * 0.25 + rim * 0.12);` : `
        float hk = smoothstep(0.1, 0.95, hp) * uPrint;
        float rim = (smoothstep(0.03, 0.14, hp) - smoothstep(0.14, 0.4, hp)) * uPrint;
        diffuseColor.rgb *= (1.0 - hk * 0.55) * (1.0 + rim * 0.5);
        diffuseColor.a = diffuseColor.a * (1.0 - hk * 0.82) + rim * 0.22;`}`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= (1.0 - hk * 0.9) * (1.0 + rim * 0.6);');
  };
  return rearMist;
}

export function CarInterior({ w }: { w: React.MutableRefObject<World> }) {
  const m = useMemo(() => {
    const plastic = std('#16171a', 0.72, 0, { envMapIntensity: 0.4 });
    const softTop = std('#1f2023', 0.85);
    const fabric = new THREE.MeshStandardMaterial({ color: '#2b2a2c', roughness: 0.95, normalMap: noiseTex(256, 3, 0.5), normalScale: new THREE.Vector2(0.25, 0.25) });
    fabric.normalMap!.wrapS = fabric.normalMap!.wrapT = THREE.RepeatWrapping;
    fabric.normalMap!.repeat.set(6, 6);
    const liner = std('#5e5a52', 0.95);
    const chrome = std('#9aa0a6', 0.25, 0.9);
    const glass = new THREE.MeshPhysicalMaterial({ color: '#9fb2b8', roughness: 0.04, metalness: 0, transparent: true, opacity: 0.1, envMapIntensity: 0.9, depthWrite: false, side: THREE.DoubleSide });
    const gauge = new THREE.MeshBasicMaterial({ map: gaugeTexture(), toneMapped: false, color: '#5a5a5a' });
    const rubber = std('#0d0d0e', 0.8);
    const leather = std('#3a281c', 0.62);
    const rearMist = rearMistMaterial();
    return { plastic, softTop, fabric, liner, chrome, glass, gauge, rubber, rearMist, leather };
  }, []);

  const geo = useMemo(() => {
    // the dashboard: a deep, rounded slab under the windscreen, the instrument binnacle on the right
    const dash = new RoundedBoxGeometry(1.38, 0.3, 0.42, 4, 0.06);
    const binnacle = new RoundedBoxGeometry(0.36, 0.13, 0.16, 3, 0.04);
    // the wheel: rim, three spokes, the boss
    const rim = new THREE.TorusGeometry(WHEEL.r, 0.016, 12, 48);
    const spoke = new THREE.BoxGeometry(0.15, 0.03, 0.014);
    const boss = new THREE.CylinderGeometry(0.055, 0.06, 0.05, 24);
    const column = new THREE.CylinderGeometry(0.03, 0.035, 0.32, 12);
    // a seat: cushion, back, headrest
    const cushion = new RoundedBoxGeometry(0.5, 0.13, 0.52, 4, 0.05);
    const back = new RoundedBoxGeometry(0.5, 0.66, 0.13, 4, 0.05);
    const headrest = new RoundedBoxGeometry(0.26, 0.17, 0.09, 4, 0.04);
    return { dash, binnacle, rim, spoke, boss, column, cushion, back, headrest };
  }, []);

  const wheel = useRef<THREE.Group>(null);
  const doorL = useRef<THREE.Group>(null);
  const dashLight = useRef<THREE.PointLight>(null);
  const fillLight = useRef<THREE.PointLight>(null);
  const bag = useRef<THREE.Group>(null);
  useFrame(() => {
    const s = w.current.set;
    if (bag.current) bag.current.visible = !!s.bag;
    if (wheel.current) wheel.current.rotation.z = -(s.steer ?? 0);
    if (doorL.current) doorL.current.rotation.y = s.doorL ?? 0;
    const sh = m.rearMist.userData.sh as { uniforms: Record<string, { value: number }> } | undefined;
    m.rearMist.opacity = 0.55 * (s.rearMist ?? 0);
    if (sh) sh.uniforms.uPrint.value = s.handprint ?? 0;
    const dash = s.dash ?? 1;
    m.gauge.color.setScalar(0.25 + 0.3 * dash);
    if (dashLight.current) dashLight.current.intensity = 0.35 * dash;
    if (fillLight.current) fillLight.current.intensity = 0.5 * (s.fill ?? 1);
  });

  const seat = (x: number, z: number, rear = false) => (
    <group position={[x, rear ? -0.14 : 0, z]}>
      <mesh geometry={geo.cushion} material={m.fabric} position={[0, SEAT.aditi.y + SEAT.seatH - 0.05, 0.04]} rotation={[0.08, 0, 0]} castShadow receiveShadow />
      <mesh geometry={geo.back} material={m.fabric} position={[0, SEAT.aditi.y + SEAT.seatH + 0.3, -0.24]} rotation={[-0.2, 0, 0]} castShadow receiveShadow />
      {!rear && <mesh geometry={geo.headrest} material={m.fabric} position={[0, SEAT.aditi.y + SEAT.seatH + 0.72, -0.33]} rotation={[-0.15, 0, 0]} castShadow />}
    </group>
  );

  return (
    <group>
      {/* floor, tunnel and the cabin's sides, roof liner */}
      <mesh geometry={boxGeo(1.42, 0.04, 2.6)} material={m.rubber} position={[0, 0.29, -0.35]} receiveShadow />
      <mesh geometry={boxGeo(0.22, 0.2, 1.5)} material={m.plastic} position={[0, 0.4, 0.05]} castShadow receiveShadow />
      <mesh geometry={boxGeo(1.42, 0.03, 2.25)} material={m.liner} position={[0, 1.46, -0.55]} receiveShadow />
      {/* the dashboard and the binnacle, the gauges glowing faintly in it */}
      <mesh geometry={geo.dash} material={m.plastic} position={[0, 0.86, 0.78]} castShadow receiveShadow />
      <mesh geometry={geo.binnacle} material={m.softTop} position={[-0.37, 1.02, 0.62]} rotation={[-0.25, 0, 0]} castShadow />
      <mesh material={m.gauge} position={[-0.37, 1.0, 0.55]} rotation={[-0.25 + Math.PI, 0, Math.PI]}>
        <planeGeometry args={[0.3, 0.094]} />
      </mesh>
      <pointLight ref={dashLight} color="#ffb35a" intensity={0.35} distance={1.4} decay={2} position={[-0.2, 1.05, 0.42]} />
      {/* the street's light, scattered by the mist, comes in at every window: a soft cold fill */}
      <pointLight ref={fillLight} color="#8aa0ab" intensity={0.5} distance={3.2} decay={1.6} position={[0, 1.35, -0.3]} />
      {/* the centre stack: a radio's faint display, the vents */}
      <mesh geometry={boxGeo(0.26, 0.22, 0.06)} material={m.softTop} position={[0, 0.8, 0.56]} rotation={[-0.3, 0, 0]} castShadow />
      <mesh position={[0, 0.84, 0.528]} rotation={[-0.3 + Math.PI, 0, Math.PI]}>
        <planeGeometry args={[0.12, 0.03]} />
        <meshBasicMaterial color="#3a2a12" toneMapped={false} />
      </mesh>
      {/* gear lever and handbrake on the tunnel */}
      <mesh material={m.chrome} position={[0, 0.62, 0.22]} rotation={[0.25, 0, 0]}>
        <cylinderGeometry args={[0.008, 0.01, 0.22, 10]} />
      </mesh>
      <mesh material={m.rubber} position={[0, 0.73, 0.25]}>
        <sphereGeometry args={[0.028, 16, 12]} />
      </mesh>
      {/* the steering wheel on the right, its column into the dash */}
      <mesh geometry={geo.column} material={m.plastic} position={[WHEEL.c.x, WHEEL.c.y - 0.09, WHEEL.c.z + 0.2]} rotation={[Math.PI / 2 + WHEEL.tilt, 0, 0]} />
      <group position={WHEEL.c} rotation={[WHEEL.tilt, 0, 0]}>
        <group ref={wheel}>
          <mesh geometry={geo.rim} material={m.rubber} castShadow />
          <mesh geometry={geo.boss} material={m.plastic} rotation={[Math.PI / 2, 0, 0]} position={[0, 0, 0.02]} castShadow />
          {[0, Math.PI * 0.7, -Math.PI * 0.7].map((a) => (
            <mesh key={a} geometry={geo.spoke} material={m.plastic} rotation={[0, 0, a - Math.PI / 2]} position={[Math.sin(a) * -0.09, Math.cos(a) * -0.09, 0.01]} />
          ))}
        </group>
      </group>
      {/* the seats: two in front, the bench behind */}
      {seat(SEAT.kabir.x, SEAT.kabir.z)}
      {seat(SEAT.aditi.x, SEAT.aditi.z)}
      {seat(0, -1.22, true)}
      {/* her sling bag, flat in her lap under her hands */}
      <group ref={bag} visible={false} position={[SEAT.aditi.x + 0.01, 0.752, -0.05]} rotation={[0.1, 0.08, 0]}>
        <mesh geometry={boxGeo(0.23, 0.055, 0.16)} material={m.leather} castShadow receiveShadow />
        <mesh geometry={boxGeo(0.235, 0.012, 0.11)} material={m.leather} position={[0, 0.031, 0.03]} rotation={[0.06, 0, 0]} castShadow />
        <mesh material={m.chrome} position={[0, 0.03, 0.084]}>
          <boxGeometry args={[0.03, 0.012, 0.006]} />
        </mesh>
      </group>
      <mesh geometry={boxGeo(1.3, 0.45, 0.12)} material={m.fabric} position={[0, 0.78, -1.52]} rotation={[-0.25, 0, 0]} receiveShadow />
      {/* the parcel shelf and the rear glass, misted on the inside */}
      <mesh geometry={boxGeo(1.3, 0.02, 0.36)} material={m.plastic} position={[0, 1.04, -1.7]} receiveShadow />
      {/* the firewall under the dash (no road showing through the footwells) */}
      <mesh geometry={boxGeo(1.42, 0.55, 0.04)} material={m.rubber} position={[0, 0.55, 0.95]} />
      <mesh material={m.glass} position={REAR_GLASS} rotation={[REAR_TILT, 0, 0]}>
        <planeGeometry args={[1.2, 0.56]} />
      </mesh>
      <mesh material={m.rearMist} position={[REAR_GLASS.x, REAR_GLASS.y - 0.007, REAR_GLASS.z + 0.008]} rotation={[REAR_TILT, 0, 0]} renderOrder={4}>
        <planeGeometry args={[1.16, 0.52]} />
      </mesh>
      {/* the windscreen, the A-pillars, the rear-view mirror, sun visors */}
      <mesh material={m.glass} position={[0, 1.2, 0.66]} rotation={[-0.95, 0, 0]}>
        <planeGeometry args={[1.32, 0.66]} />
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={s} geometry={boxGeo(0.07, 0.72, 0.08)} material={m.softTop} position={[s * 0.68, 1.18, 0.62]} rotation={[-0.95, 0, s * 0.05]} castShadow />
      ))}
      <group position={[0, 1.36, 0.42]}>
        <mesh geometry={boxGeo(0.24, 0.075, 0.03)} material={m.plastic} castShadow />
        <mesh position={[0, 0, -0.016]} rotation={[0, Math.PI, 0]}>
          <planeGeometry args={[0.22, 0.06]} />
          <meshStandardMaterial color="#0c1012" roughness={0.02} metalness={1} />
        </mesh>
      </group>
      {[-0.37, 0.37].map((x) => (
        <mesh key={x} geometry={boxGeo(0.36, 0.015, 0.16)} material={m.liner} position={[x, 1.43, 0.42]} rotation={[0.15, 0, 0]} />
      ))}
      {/* the doors: trim, armrests, window frames; her door (left) opens */}
      <mesh geometry={boxGeo(0.06, 0.55, 2.3)} material={m.softTop} position={[-0.7, 0.65, -0.4]} receiveShadow castShadow />
      <mesh geometry={boxGeo(0.08, 0.05, 0.5)} material={m.plastic} position={[-0.66, 0.78, -0.25]} />
      <group ref={doorL} position={[0.7, 0, 0.3]}>
        <mesh geometry={boxGeo(0.06, 0.55, 1.0)} material={m.softTop} position={[0, 0.65, -0.5]} receiveShadow castShadow />
        <mesh geometry={boxGeo(0.08, 0.05, 0.5)} material={m.plastic} position={[-0.04, 0.78, -0.55]} />
        <mesh material={m.glass} position={[0.02, 1.15, -0.5]} rotation={[0, Math.PI / 2, 0]}>
          <planeGeometry args={[0.95, 0.42]} />
        </mesh>
      </group>
      <mesh geometry={boxGeo(0.06, 0.55, 1.2)} material={m.softTop} position={[0.7, 0.65, -1.0]} receiveShadow castShadow />
      {[-1, 1].map((s) => (
        <group key={s}>
          <mesh material={m.glass} position={[s * 0.72, 1.15, -0.95]} rotation={[0, Math.PI / 2, 0]}>
            <planeGeometry args={[1.2, 0.42]} />
          </mesh>
          {/* B and C pillars */}
          <mesh geometry={boxGeo(0.06, 0.5, 0.09)} material={m.softTop} position={[s * 0.71, 1.18, -0.22]} castShadow />
          <mesh geometry={boxGeo(0.06, 0.5, 0.25)} material={m.softTop} position={[s * 0.68, 1.16, -1.62]} castShadow />
        </group>
      ))}
    </group>
  );
}

/** the car seen from outside: a pale saloon's body round the cabin, its lamps and their beams in the mist */
export function CarBody({ w }: { w: React.MutableRefObject<World> }) {
  const m = useMemo(() => {
    const paint = new THREE.MeshPhysicalMaterial({ color: '#7d8386', roughness: 0.3, metalness: 0.55, clearcoat: 0.8, clearcoatRoughness: 0.15 });
    const dark = std('#0e0f10', 0.6);
    const lamp = new THREE.MeshBasicMaterial({ color: '#fff5df', toneMapped: false });
    const tail = new THREE.MeshBasicMaterial({ color: '#ff2a12', toneMapped: false });
    const beam = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { uK: { value: 1 } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `uniform float uK; varying vec2 vUv;
        void main(){ float a = vUv.y * vUv.y * smoothstep(1.0, 0.8, vUv.y); a *= 0.16 * uK; gl_FragColor = vec4(vec3(1.0,0.95,0.85) * a, a); }`,
    });
    const rim = std('#8b8f92', 0.35, 0.8);
    const window = new THREE.MeshPhysicalMaterial({ color: '#0a0d0f', roughness: 0.08, metalness: 0.2, clearcoat: 1, polygonOffset: true, polygonOffsetFactor: -2 });
    const plate = new THREE.MeshStandardMaterial({ color: '#e8e4d6', roughness: 0.5 });
    return { paint, dark, lamp, tail, beam, rim, window, plate };
  }, []);
  const windows = useMemo(() => {
    // the side windows' outline in (z, y), front pillar to rear pillar, with the B-pillar between
    const s = new THREE.Shape();
    s.moveTo(0.88, 1.04);
    s.lineTo(0.36, 1.43);
    s.lineTo(-1.2, 1.43);
    s.lineTo(-1.56, 1.06);
    s.lineTo(0.88, 1.04);
    return new THREE.ShapeGeometry(s);
  }, []);
  const lamps = useRef<THREE.Group>(null);
  const aims = useMemo(() => [new THREE.Object3D(), new THREE.Object3D()], []);
  useFrame(() => {
    const k = w.current.set.lamps ?? 1;
    m.beam.uniforms.uK.value = k;
    if (lamps.current) lamps.current.visible = k > 0.01;
  });
  const shell = useMemo(() => {
    // the side profile (z forward, y up), extruded across the car's width
    const s = new THREE.Shape();
    s.moveTo(-2.15, 0.28);
    s.lineTo(-2.2, 0.7);
    s.quadraticCurveTo(-2.15, 0.98, -1.95, 1.02);
    s.lineTo(-1.62, 1.05);
    s.lineTo(-1.25, 1.47);
    s.lineTo(0.35, 1.5);
    s.lineTo(0.98, 0.98);
    s.lineTo(1.95, 0.88);
    s.quadraticCurveTo(2.2, 0.82, 2.22, 0.6);
    s.lineTo(2.18, 0.28);
    s.lineTo(-2.15, 0.28);
    const g = new THREE.ExtrudeGeometry(s, { depth: 1.62, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.08, bevelSegments: 4, steps: 1 });
    g.translate(0, 0, -0.81);
    g.rotateY(-Math.PI / 2);
    return g;
  }, []);
  return (
    <group>
      {/* (the body is drawn only outside: the cabin is cut out by its windows) */}
      <mesh geometry={shell} material={m.paint} castShadow receiveShadow>
        {/* drawn back faces only where the cabin is, so the lens inside sees through the glass */}
      </mesh>
      {[[-0.8, -1.3], [0.8, -1.3], [-0.8, 1.35], [0.8, 1.35]].map(([x, z]) => (
        <group key={`${x}${z}`} position={[x, 0.3, z]} rotation={[0, 0, Math.PI / 2]}>
          <mesh material={m.dark} castShadow>
            <cylinderGeometry args={[0.3, 0.3, 0.2, 24]} />
          </mesh>
          <mesh material={m.rim} position={[0, Math.sign(x) * 0.101, 0]}>
            <cylinderGeometry args={[0.17, 0.17, 0.01, 20]} />
          </mesh>
        </group>
      ))}
      {/* the greenhouse: dark glass down both sides, the rear and the windscreen seen from outside */}
      <mesh geometry={windows} material={m.window} position={[-0.895, 0, 0]} rotation={[0, -Math.PI / 2, 0]} />
      <mesh geometry={windows} material={m.window} position={[0.895, 0, 0]} rotation={[0, Math.PI / 2, 0]} scale={[-1, 1, 1]} />
      <mesh material={m.window} position={[0, 1.24, 0.655]} rotation={[-0.87, 0, 0]}>
        <planeGeometry args={[1.5, 0.66]} />
      </mesh>
      <mesh material={m.window} position={[0, 1.27, -1.45]} rotation={[0.72 + Math.PI, 0, 0]}>
        <planeGeometry args={[1.45, 0.52]} />
      </mesh>
      {/* the plate, the sill */}
      <mesh material={m.plate} position={[0, 0.5, -2.31]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[0.5, 0.12]} />
      </mesh>
      <mesh material={m.dark} position={[0, 0.33, 0]}>
        <boxGeometry args={[1.8, 0.1, 3.2]} />
      </mesh>
      <group ref={lamps}>
        {[-0.58, 0.58].map((x) => (
          <group key={x}>
            <mesh material={m.lamp} position={[x, 0.72, 2.22]}>
              <circleGeometry args={[0.08, 20]} />
            </mesh>
            {/* the beam in the mist: a long soft cone reaching forward and down */}
            <mesh material={m.beam} position={[x, 0.55, 2.2 + 7]} rotation={[-Math.PI / 2 - 0.05, 0, 0]} renderOrder={5}>
              <coneGeometry args={[2.4, 14, 24, 1, true]} />
            </mesh>
            <mesh material={m.tail} position={[x * 1.05, 0.82, -2.22]} rotation={[0, Math.PI, 0]}>
              <planeGeometry args={[0.22, 0.09]} />
            </mesh>
          </group>
        ))}
        {[-0.6, 0.6].map((x, i) => (
          <group key={x}>
            <primitive object={aims[i]} position={[x * 1.4, 0, 22]} />
            <spotLight color="#fff1d6" intensity={14} distance={35} angle={0.38} penumbra={0.6} decay={1.6} position={[x, 0.72, 2.3]} target={aims[i]} />
          </group>
        ))}
      </group>
    </group>
  );
}

/**
 * The road at 3:20 AM: a narrow Kolkata lane of old two- and three-storey houses close to the kerb,
 * shutters down, overhead wires, sodium lamps on poles, a parked taxi and a few bare trees, all
 * swallowed by mist. The scenery is recycled round the car as it drives (`carZ`), so the road never
 * ends; a real sodium light sits under the nearest lamps and sweeps through the cabin as they pass.
 */
export function CityRoad({ w }: { w: React.MutableRefObject<World> }) {
  const SPAN = 180;
  const items = useMemo(() => {
    const rnd = (() => {
      let s = 7;
      return () => ((s = (s * 16807) % 2147483647) / 2147483647);
    })();
    const houses: { z: number; side: 1 | -1; w: number; h: number; d: number; tone: string; mat: 'plaster' | 'brick' }[] = [];
    for (let side of [-1, 1] as const) {
      let z = 0;
      while (z < SPAN) {
        const wd = 6 + rnd() * 7;
        houses.push({ z: z + wd / 2, side, w: wd, h: 6.5 + rnd() * 5, d: 8, tone: ['#b9ab8d', '#9fa9a0', '#c2a38b', '#a39c8c', '#8e8a7e'][Math.floor(rnd() * 5)], mat: rnd() < 0.25 ? 'brick' : 'plaster' });
        z += wd + (rnd() < 0.2 ? 2 + rnd() * 3 : 0.1);
      }
    }
    const lamps = Array.from({ length: Math.floor(SPAN / 26) }, (_, i) => ({ z: i * 26 + 8, side: (i % 2 ? 1 : -1) as 1 | -1 }));
    const trees = Array.from({ length: 9 }, () => ({ z: rnd() * SPAN, side: (rnd() < 0.5 ? 1 : -1) as 1 | -1 }));
    return { houses, lamps, trees };
  }, []);

  const mats = useMemo(() => ({
    road: tint('concrete', '#4a4b4c', { roughness: 0.85 }),
    kerb: tint('stone', '#8a8678'),
    path: tint('platform', '#6e6a62'),
    pole: std('#3a3c3c', 0.7, 0.4),
    head: new THREE.MeshBasicMaterial({ color: '#ffb35c', toneMapped: false }),
    halo: new THREE.SpriteMaterial({ map: blob(), color: '#ffa94a', transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }),
    line: new THREE.MeshBasicMaterial({ color: '#d8d2c0' }),
    shutter: tint('corrugated', '#6b6255'),
    wire: new THREE.LineBasicMaterial({ color: '#111' }),
    bark: std('#2a241d', 0.95),
    taxi: new THREE.MeshPhysicalMaterial({ color: '#d9b018', roughness: 0.35, metalness: 0.3, clearcoat: 0.6 }),
  }), []);
  const root = useRef<THREE.Group>(null);
  const lit = useRef<THREE.SpotLight[]>([]);
  const target = useMemo(() => [new THREE.Object3D(), new THREE.Object3D()], []);
  useFrame(() => {
    const cz = w.current.set.carZ ?? 0;
    const r = root.current;
    if (!r) return;
    // every piece of scenery placed round the car: from 50 m behind to 130 m ahead
    for (const c of r.children) {
      const base = c.userData.z as number | undefined;
      if (base === undefined) continue;
      c.position.z = wrap(base, cz - 50, SPAN);
    }
    // the two lamps nearest the car carry real light
    const near = items.lamps.map((l) => ({ l, z: wrap(l.z, cz - 50, SPAN) })).sort((a, b) => Math.abs(a.z - cz - 2) - Math.abs(b.z - cz - 2)).slice(0, 2);
    near.forEach((n, i) => {
      const s = lit.current[i];
      if (!s) return;
      s.intensity = 34 * (w.current.set.street ?? 1);
      s.position.set(n.l.side * 4.2, 6.8, n.z);
      target[i].position.set(n.l.side * 2.2, 0, n.z);
      target[i].updateMatrixWorld();
    });
  });
  return (
    <group>
      {/* the road itself is long enough not to recycle */}
      <mesh geometry={boxGeo(7, 0.1, 4000, 'concrete')} material={mats.road} position={[0, -0.05, 1000]} receiveShadow />
      {[-1, 1].map((s) => (
        <group key={s}>
          <mesh geometry={boxGeo(0.25, 0.16, 4000, 'stone')} material={mats.kerb} position={[s * 3.6, 0.03, 1000]} receiveShadow />
          <mesh geometry={boxGeo(2.2, 0.14, 4000, 'platform')} material={mats.path} position={[s * 4.8, 0.05, 1000]} receiveShadow />
        </group>
      ))}
      {target.map((t, i) => (
        <primitive key={i} object={t} />
      ))}
      {[0, 1].map((i) => (
        <spotLight
          key={i}
          ref={(s) => void (s && (lit.current[i] = s))}
          color="#ffad55"
          intensity={34}
          distance={20}
          angle={0.95}
          penumbra={0.75}
          decay={1.8}
          castShadow={i === 0}
          shadow-mapSize={[1024, 1024]}
          shadow-bias={-0.0005}
          target={target[i]}
        />
      ))}
      <group ref={root}>
        {/* the centre line, dashed */}
        {Array.from({ length: Math.floor(SPAN / 6) }, (_, i) => (
          <mesh key={`l${i}`} userData={{ z: i * 6 }} material={mats.line} position={[0, 0.006, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[0.12, 2.6]} />
          </mesh>
        ))}
        {items.houses.map((h, i) => (
          <group key={`h${i}`} userData={{ z: h.z }}>
            <mesh geometry={boxGeo(h.d, h.h, h.w, h.mat)} material={tint(h.mat, h.tone)} position={[h.side * (5.9 + h.d / 2), h.h / 2, 0]} castShadow receiveShadow />
            {/* the ground-floor shutter, the balconies and their railings, the windows */}
            <mesh geometry={boxGeo(0.06, 2.5, Math.min(3.2, h.w - 1), 'corrugated')} material={mats.shutter} position={[h.side * 5.88, 1.3, 0]} />
            {[3.6, 6.6].filter((y) => y < h.h - 1).map((y) => (
              <group key={y}>
                <mesh geometry={boxGeo(0.9, 0.12, h.w * 0.6, 'concrete')} material={tint('concrete', '#8c877b')} position={[h.side * 5.45, y, 0]} castShadow />
                <mesh geometry={boxGeo(0.04, 0.9, h.w * 0.6)} material={mats.pole} position={[h.side * 5.02, y + 0.5, 0]} />
                {[-1, 1].map((k) => (
                  <mesh key={k} position={[h.side * 5.89, y + 1.1, (k * h.w) / 4]} rotation={[0, h.side > 0 ? -Math.PI / 2 : Math.PI / 2, 0]}>
                    <planeGeometry args={[1, 1.4]} />
                    <meshStandardMaterial color={(i + k) % 7 === 0 ? '#5a4524' : '#121519'} emissive={(i + k) % 7 === 0 ? '#4a2e0c' : '#000'} roughness={0.2} />
                  </mesh>
                ))}
              </group>
            ))}
          </group>
        ))}
        {items.lamps.map((l, i) => (
          <group key={`p${i}`} userData={{ z: l.z }}>
            <mesh material={mats.pole} position={[l.side * 4.6, 3.6, 0]} castShadow>
              <cylinderGeometry args={[0.06, 0.09, 7.2, 10]} />
            </mesh>
            <mesh material={mats.pole} position={[l.side * 4.0, 7.05, 0]} rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[0.035, 0.035, 1.3, 8]} />
            </mesh>
            <mesh material={mats.head} position={[l.side * 3.4, 6.95, 0]}>
              <boxGeometry args={[0.36, 0.06, 0.2]} />
            </mesh>
            <sprite material={mats.halo} position={[l.side * 3.4, 6.8, 0]} scale={[3.4, 3.4, 1]} />
          </group>
        ))}
        {items.trees.map((t, i) => (
          <group key={`t${i}`} userData={{ z: t.z }} position={[t.side * 4.3, 0, 0]}>
            <mesh material={mats.bark} position={[0, 2.2, 0]} castShadow>
              <cylinderGeometry args={[0.1, 0.2, 4.4, 8]} />
            </mesh>
            {[0, 1, 2, 3, 4].map((k) => (
              <mesh key={k} material={mats.bark} position={[Math.sin(k * 2.3) * 0.7, 4.4 + k * 0.35, Math.cos(k * 2.3) * 0.7]} rotation={[Math.cos(k) * 0.7, 0, Math.sin(k * 2.3) * 0.8]} castShadow>
                <cylinderGeometry args={[0.02, 0.06, 2.2, 6]} />
              </mesh>
            ))}
          </group>
        ))}
        {/* a yellow taxi parked against the kerb, and the parked van further on */}
        <group userData={{ z: 64 }} position={[-2.6, 0, 0]}>
          <mesh geometry={boxGeo(1.6, 0.75, 4)} material={mats.taxi} position={[0, 0.65, 0]} castShadow receiveShadow />
          <mesh geometry={boxGeo(1.45, 0.55, 2.1)} material={mats.taxi} position={[0, 1.3, -0.2]} castShadow />
          <mesh geometry={boxGeo(1.6, 0.4, 4)} material={std('#0d0d0d', 0.6)} position={[0, 0.25, 0]} />
        </group>
        {/* (half up on the pavement, clear of the car's lane) */}
        <group userData={{ z: 132 }} position={[3.9, 0.12, 0]}>
          <mesh geometry={boxGeo(1.8, 1.9, 4.6)} material={std('#9a9d98', 0.6, 0.15)} position={[0, 1.2, 0]} castShadow receiveShadow />
          <mesh geometry={boxGeo(1.84, 0.22, 0.16)} material={std('#1a1a1a', 0.7)} position={[0, 0.36, -2.3]} />
          <mesh position={[0, 1.62, -2.31]} rotation={[0, Math.PI, 0]}>
            <planeGeometry args={[1.4, 0.62]} />
            <meshStandardMaterial color="#0c1013" roughness={0.15} metalness={0.4} />
          </mesh>
          {[-0.76, 0.76].map((x) => (
            <mesh key={x} position={[x, 0.85, -2.31]} rotation={[0, Math.PI, 0]}>
              <planeGeometry args={[0.13, 0.26]} />
              <meshStandardMaterial color="#3a0808" emissive="#4a0606" roughness={0.3} />
            </mesh>
          ))}
        </group>
        {/* overhead wires along the lane */}
        {[-1, 1].map((s) =>
          [5.8, 6.4, 6.1].map((y, k) => (
            <mesh key={`w${s}${k}`} userData={{ z: 26 * k }} position={[s * (4.4 - k * 0.4), y, 0]} rotation={[Math.PI / 2, 0, 0]} material={std('#0b0b0b', 0.9)}>
              <cylinderGeometry args={[0.008, 0.008, SPAN, 4]} />
            </mesh>
          )),
        )}
      </group>
    </group>
  );
}

/** where the car is: it drives up the road (+z) in the left-hand lane */
export const CAR_X = 1.75;
/** a point in car space → world */
export const carAt = (w: World, x: number, y: number, z: number, out = new THREE.Vector3()) =>
  out.set(CAR_X + x, y + (w.set.carBob ?? 0), (w.set.carZ ?? 0) + z);

/** the whole of scene 1's set: the car on the night lane, the mist */
export function CarSet({ w }: { w: React.MutableRefObject<World> }) {
  const car = useRef<THREE.Group>(null);
  const scene = useThree((s) => s.scene);
  const fog = useMemo(() => new THREE.FogExp2('#2a3134', 0.055), []);
  useEffect(() => {
    scene.fog = fog;
    scene.background = new THREE.Color('#1c2326');
    return () => {
      scene.fog = null;
      scene.background = null;
    };
  }, [scene, fog]);
  useFrame(() => {
    const s = w.current.set;
    car.current?.position.set(CAR_X, s.carBob ?? 0, s.carZ ?? 0);
    fog.density = s.fog ?? 0.055;
  });
  return (
    <>
      <hemisphereLight args={['#3a4a54', '#121314', 0.45]} />
      <group ref={car}>
        <CarInterior w={w} />
        <CarBody w={w} />
      </group>
      <CityRoad w={w} />
    </>
  );
}
