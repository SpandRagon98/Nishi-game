import { useFrame, useThree } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { paint } from './kit';
import type { World } from './world';

/**
 * Things she picks up and turns over: the last photograph of her and her mother (its back dated in
 * pen), and the reel from the station with its typed label. Shown in front of the lens while
 * inspecting; the reel's shapes are also the recorder's.
 */

/** the photograph's face: a faded print, white border, a woman and a small girl before a colonnade */
function photoFront() {
  return paint(520, 680, (c, w, h) => {
    c.fillStyle = '#efe9dc';
    c.fillRect(0, 0, w, h);
    const x0 = 26, y0 = 26, pw = w - 52, ph = h - 120;
    const g = c.createLinearGradient(0, y0, 0, y0 + ph);
    g.addColorStop(0, '#b9a37f');
    g.addColorStop(0.55, '#a08965');
    g.addColorStop(1, '#6f5c42');
    c.fillStyle = g;
    c.fillRect(x0, y0, pw, ph);
    // a colonnade of arches behind them
    c.fillStyle = '#c7b48f';
    c.fillRect(x0, y0 + ph * 0.18, pw, ph * 0.5);
    c.fillStyle = '#4e4031';
    for (let i = 0; i < 5; i++) {
      const ax = x0 + 20 + i * (pw - 40) / 5 + 10;
      const aw = (pw - 40) / 5 - 22;
      c.beginPath();
      c.moveTo(ax, y0 + ph * 0.66);
      c.lineTo(ax, y0 + ph * 0.34);
      c.arc(ax + aw / 2, y0 + ph * 0.34, aw / 2, Math.PI, 0);
      c.lineTo(ax + aw, y0 + ph * 0.66);
      c.fill();
    }
    c.fillStyle = '#8f7b5b';
    c.fillRect(x0, y0 + ph * 0.66, pw, ph * 0.34);
    // the mother in a pale sari, the child at her side holding her hand
    c.fillStyle = '#e6dcc7';
    c.beginPath();
    c.ellipse(x0 + pw * 0.56, y0 + ph * 0.32, 20, 25, 0, 0, Math.PI * 2);
    c.fill();
    c.beginPath();
    c.moveTo(x0 + pw * 0.5, y0 + ph * 0.37);
    c.quadraticCurveTo(x0 + pw * 0.43, y0 + ph * 0.6, x0 + pw * 0.45, y0 + ph * 0.93);
    c.lineTo(x0 + pw * 0.68, y0 + ph * 0.93);
    c.quadraticCurveTo(x0 + pw * 0.66, y0 + ph * 0.6, x0 + pw * 0.62, y0 + ph * 0.37);
    c.fill();
    c.fillStyle = '#2a2018';
    c.beginPath();
    c.ellipse(x0 + pw * 0.56, y0 + ph * 0.3, 21, 17, 0, Math.PI, 0);
    c.fill();
    c.fillStyle = '#d8cbb0';
    c.beginPath();
    c.ellipse(x0 + pw * 0.38, y0 + ph * 0.62, 13, 16, 0, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#7a3b30';
    c.beginPath();
    c.moveTo(x0 + pw * 0.34, y0 + ph * 0.66);
    c.lineTo(x0 + pw * 0.31, y0 + ph * 0.86);
    c.lineTo(x0 + pw * 0.45, y0 + ph * 0.86);
    c.lineTo(x0 + pw * 0.42, y0 + ph * 0.66);
    c.fill();
    c.fillStyle = '#d8cbb0';
    c.fillRect(x0 + pw * 0.34, y0 + ph * 0.86, 6, ph * 0.07);
    c.fillRect(x0 + pw * 0.4, y0 + ph * 0.86, 6, ph * 0.07);
    c.fillStyle = '#1f1812';
    c.beginPath();
    c.ellipse(x0 + pw * 0.38, y0 + ph * 0.6, 14, 11, 0, Math.PI, 0);
    c.fill();
    // age: a warm fade, grain, scratches, a corner crease
    const img = c.getImageData(x0, y0, pw, ph);
    for (let i = 0; i < img.data.length; i += 4) {
      const n = (Math.random() - 0.5) * 26;
      img.data[i] = Math.min(255, img.data[i] * 0.95 + 18 + n);
      img.data[i + 1] = Math.min(255, img.data[i + 1] * 0.9 + 10 + n);
      img.data[i + 2] = Math.min(255, img.data[i + 2] * 0.78 + n);
    }
    c.putImageData(img, x0, y0);
    c.strokeStyle = '#f3ecdd88';
    c.lineWidth = 1;
    for (let i = 0; i < 14; i++) {
      c.beginPath();
      const sx = x0 + Math.random() * pw;
      c.moveTo(sx, y0 + Math.random() * ph);
      c.lineTo(sx + (Math.random() - 0.5) * 60, y0 + Math.random() * ph);
      c.stroke();
    }
    const v = c.createRadialGradient(w / 2, y0 + ph / 2, ph * 0.2, w / 2, y0 + ph / 2, ph * 0.75);
    v.addColorStop(0, '#0000');
    v.addColorStop(1, '#2a1a0a88');
    c.fillStyle = v;
    c.fillRect(x0, y0, pw, ph);
    c.strokeStyle = '#ffffff55';
    c.beginPath();
    c.moveTo(w - 120, h);
    c.lineTo(w, h - 140);
    c.stroke();
  });
}

/** the back: card stock, a lab's faint print, and the date in her mother's pen */
function photoBack() {
  return paint(520, 680, (c, w, h) => {
    c.fillStyle = '#e9e2d1';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#c9bfa944';
    c.font = '500 16px "IBM Plex Mono"';
    for (let y = 60; y < h; y += 70) c.fillText('KONICA  ·  KONICA  ·  KONICA', 40, y);
    c.save();
    c.translate(w / 2, h / 2 - 20);
    c.rotate(-0.06);
    c.fillStyle = '#1d2a55';
    c.font = 'italic 500 54px "Cormorant Garamond", serif';
    c.textAlign = 'center';
    c.fillText('13 JULY 1999', 0, 0);
    c.font = 'italic 400 30px "Cormorant Garamond", serif';
    c.fillStyle = '#1d2a55cc';
    c.fillText('Ma & Aditi', 0, 56);
    c.restore();
    c.fillStyle = '#7a6a4f33';
    c.fillRect(w - 90, 20, 60, 30);
  });
}

/** the reel's label, typed: SUBJECT 047 — ADITI SEN */
let labelTex: THREE.Texture | null = null;
export function reelLabel() {
  if (!labelTex)
    labelTex = paint(512, 128, (c, w, h) => {
      c.fillStyle = '#efe6cf';
      c.fillRect(0, 0, w, h);
      c.strokeStyle = '#a5927088';
      c.strokeRect(6, 6, w - 12, h - 12);
      c.fillStyle = '#7d2a22';
      c.font = '500 18px "IBM Plex Mono"';
      c.fillText('PROJECT SHUNYA · FIELD TRANSFER', 22, 34);
      c.fillStyle = '#1b1b1b';
      c.font = '600 33px "IBM Plex Mono"';
      c.fillText('SUBJECT 047 — ADITI SEN', 22, 82);
      c.fillStyle = '#555';
      c.font = '500 16px "IBM Plex Mono"';
      c.fillText('SITE 2 · REEL 1 OF 1', 22, 112);
    });
  return labelTex;
}

/** a 7-inch reel: two aluminium flanges with windows cut in them, the tape pack, the hub, the label. Axis along z. */
let flangeTex: THREE.Texture | null = null;
export function makeReel(pack = 0.066) {
  if (!flangeTex)
    flangeTex = paint(256, 256, (c, w, h) => {
      c.fillStyle = '#fff';
      c.beginPath();
      c.arc(w / 2, h / 2, w / 2, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#000';
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + 0.5;
        c.beginPath();
        c.arc(w / 2, h / 2, w * 0.4, a - 0.62, a + 0.62);
        c.arc(w / 2, h / 2, w * 0.2, a + 0.62, a - 0.62, true);
        c.fill();
      }
      c.beginPath();
      c.arc(w / 2, h / 2, w * 0.035, 0, Math.PI * 2);
      c.fill();
    }, false);
  const g = new THREE.Group();
  const flange = new THREE.MeshStandardMaterial({ color: '#c3c1bb', roughness: 0.32, metalness: 0.85, alphaMap: flangeTex, alphaTest: 0.5, side: THREE.DoubleSide });
  for (const z of [-0.0075, 0.0075]) {
    const f = new THREE.Mesh(new THREE.CircleGeometry(0.089, 64), flange);
    f.position.z = z;
    f.castShadow = true;
    g.add(f);
  }
  const tape = new THREE.Mesh(new THREE.CylinderGeometry(pack, pack, 0.0128, 48, 1, false), new THREE.MeshStandardMaterial({ color: '#3a281b', roughness: 0.45, metalness: 0.1 }));
  tape.rotation.x = Math.PI / 2;
  tape.name = 'pack';
  g.add(tape);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.016, 24), new THREE.MeshStandardMaterial({ color: '#d8d6d0', roughness: 0.4, metalness: 0.7 }));
  hub.rotation.x = Math.PI / 2;
  g.add(hub);
  const label = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.025), new THREE.MeshStandardMaterial({ map: reelLabel(), roughness: 0.8 }));
  label.position.set(0, -0.045, 0.0083);
  label.name = 'label';
  g.add(label);
  return g;
}

export function InspectView({ w }: { w: React.MutableRefObject<World> }) {
  const camera = useThree((s) => s.camera);
  const built = useMemo(() => {
    const photo = new THREE.Group();
    const card = new THREE.BoxGeometry(0.1, 0.13, 0.0012);
    const edge = new THREE.MeshStandardMaterial({ color: '#efe9dc', roughness: 0.8 });
    const front = new THREE.MeshStandardMaterial({ map: photoFront(), roughness: 0.35 });
    const back = new THREE.MeshStandardMaterial({ map: photoBack(), roughness: 0.85 });
    photo.add(new THREE.Mesh(card, [edge, edge, edge, edge, front, back]));
    const reel = makeReel();
    const root = new THREE.Group();
    root.add(photo, reel);
    const light = new THREE.PointLight('#fff1dc', 0.6, 2, 2);
    light.position.set(0.12, 0.15, 0.35);
    const lit = new THREE.Group();
    lit.add(root, light);
    lit.visible = false; // (hidden from the start: a light counted once and then gone recompiles every material)
    return { lit, root, photo, reel };
  }, []);
  const q = useRef(new THREE.Quaternion());
  useFrame(() => {
    const i = w.current.inspect;
    const show = !!i && (i.kind === 'photo' || i.kind === 'reel');
    built.lit.visible = show;
    if (!show || !i) return;
    built.photo.visible = i.kind === 'photo';
    built.reel.visible = i.kind === 'reel';
    const dist = i.kind === 'photo' ? 0.24 : 0.3;
    built.lit.position.copy(camera.position).add(new THREE.Vector3(0, 0, -dist).applyQuaternion(camera.quaternion));
    built.lit.quaternion.copy(camera.quaternion);
    q.current.setFromEuler(new THREE.Euler(i.rotX, i.rotY, 0, 'YXZ'));
    built.root.quaternion.copy(q.current);
  }, 0.7);
  return <primitive object={built.lit} />;
}
