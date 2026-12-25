import * as THREE from 'three';
import { NOISE, WORLD_VARYING } from './road';

/**
 * Esplanade's own buildings (scripts/drive/esplanade.py): the Metropolitan and its clock tower, Metro Cinema,
 * Chowringhee Hotel, the Tipu Sultan mosque, Shaheed Minar out on the grass, and what stands at the crossing.
 * Big and lit from below, they come up through the mist long before the street does: their fog is thinner, and they
 * are never cut off by the camera's range. Soot, rain streaks and damp as on the rest of the city.
 */
const GLOW: Record<string, [string, number]> = {
  'LM lit': ['#ff9f4e', 0.75],
  'LM lamp': ['#fff0cf', 3.2],
  'LM letter': ['#fff6e6', 0.4],
  'LM sign': ['#1b4fa8', 0.1],
  'LM red': ['#ff2a16', 0.1],
  'LM blue': ['#2050c8', 0.06],
};
export function makeLandmarks(root: THREE.Object3D) {
  const done = new Set<THREE.Material>();
  const parts: { m: THREE.Mesh; at: THREE.Vector3; r: number }[] = [];
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    m.matrixAutoUpdate = false;
    m.frustumCulled = true;
    m.castShadow = m.receiveShadow = false;
    m.geometry.computeBoundingSphere();
    const b = m.geometry.boundingSphere!.clone().applyMatrix4(m.matrixWorld);
    parts.push({ m, at: b.center, r: b.radius });
    const mat = m.material as THREE.MeshStandardMaterial;
    if (done.has(mat)) return;
    done.add(mat);
    const name = mat.name.replace(/\.\d+$/, '');
    mat.vertexColors = true;
    mat.envMapIntensity = 0.5;
    mat.metalness = 0;
    if (name === 'LM glass') Object.assign(mat, { roughness: 0.12, metalness: 0.5 });
    if (/tarp/.test(name)) mat.roughness = 0.42;
    if (GLOW[name]) mat.emissive.set(GLOW[name][0]), (mat.emissiveIntensity = GLOW[name][1]);
    if (name === 'LM lamp') mat.toneMapped = false;
    const stone = /plaster|white|brick|green/.test(name);
    mat.onBeforeCompile = (sh) => {
      WORLD_VARYING(sh);
      // past the camera's range they are drawn at its very edge, not cut
      sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\ngl_Position.z = min(gl_Position.z, gl_Position.w * 0.9998);');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying vec3 vWW; varying vec3 vWN;\n${NOISE}`)
        .replace(
          '#include <color_fragment>',
          `{
            float ao = vColor.r;
            vec3 p = vWW;
            float big = n3(p * 0.23) * 0.6 + n3(p * 1.1) * 0.4;
            float wall = 1.0 - abs(vWN.y);
            float along = p.x * 1.7 + p.z * 1.9;
            float streak = n3(vec3(along, p.y * 0.13, 0.0)) * n3(vec3(along * 0.31, p.y * 0.05, 4.0));
            diffuseColor.rgb *= mix(0.32, 1.0, ao * ao) * (0.62 + 0.55 * big);
            ${stone ? 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.035, 0.036, 0.032), wall * smoothstep(0.2, 0.52, streak) * 0.62);\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.04, 0.05, 0.03), (1.0 - ao) * smoothstep(0.35, 0.7, big) * 0.7);' : ''}
          }`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          ${
            stone
              ? `{
            // Shaheed Minar has its floodlights; the rest take the street's sodium on their lower floors, the sky's grey above
            float minar = step(distance(vWW.xz, vec2(-309.0, -281.0)), 14.0);
            vec3 street = vec3(1.0, 0.56, 0.24) * exp(-vWW.y / 15.0) * 0.36 + vec3(0.62, 0.7, 0.8) * 0.05;
            vec3 flood = vec3(1.0, 0.88, 0.66) * (0.75 * exp(-vWW.y / 30.0) + 0.08);
            totalEmissiveRadiance += diffuseColor.rgb * mix(street, flood, minar) * (0.55 + 0.45 * abs(vWN.x * 0.6 + vWN.z * 0.8)) * mix(0.35, 1.0, vColor.r);
          }`
              : ''
          }`,
        )
        .replace('#include <fog_fragment>', `float fogFactor = 1.0 - exp(- fogDensity * fogDensity * vFogDepth * vFogDepth * 0.2);\ngl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, fogFactor);`);
    };
    mat.customProgramCacheKey = () => 'lm' + name;
  });
  boards(root);
  return {
    root,
    /** only what the mist would let through */
    tick(cam: THREE.Vector3, reach: number) {
      for (const p of parts) p.m.visible = p.at.distanceTo(cam) - p.r < reach;
    },
  };
}

/** the painted boards: the road sign, the metro gate, the two hoardings, the police kiosks' neighbours (x, y, bearing as in the build) */
function boards(root: THREE.Object3D) {
  const board = (x: number, y: number, deg: number, lx: number, out: number, z: number, w: number, h: number, glow: number, draw: (g: CanvasRenderingContext2D, W: number, H: number) => void) => {
    const c = document.createElement('canvas');
    c.width = 768;
    c.height = Math.round((768 * h) / w);
    const g = c.getContext('2d')!;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    draw(g, c.width, c.height);
    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map, roughness: 0.5, emissive: '#fff', emissiveMap: map, emissiveIntensity: glow }));
    const a = (deg * Math.PI) / 180;
    m.position.set(x + Math.cos(a) * lx + Math.sin(a) * out, z, -(y + Math.sin(a) * lx - Math.cos(a) * out));
    m.rotation.y = a;
    root.add(m);
  };
  const say = (g: CanvasRenderingContext2D, t: string, x: number, y: number, font: string, color: string) => ((g.font = font), (g.fillStyle = color), g.fillText(t, x, y));
  const BN = '"Noto Sans Bengali", "Nirmala UI", "Bangla Sangam MN", sans-serif';
  board(-165, 340.5, -84, -0.3, 0.215, 6.45, 7.7, 2.4, 0.28, (g, W, H) => {
    g.fillStyle = '#0b3b86';
    g.fillRect(0, 0, W, H);
    g.strokeStyle = '#eef3f4';
    g.lineWidth = 6;
    g.strokeRect(9, 9, W - 18, H - 18);
    say(g, 'এসপ্ল্যানেড', W / 2, H * 0.24, `700 56px ${BN}`, '#eef3f4');
    say(g, 'ESPLANADE', W / 2, H * 0.52, '700 50px Arial, sans-serif', '#eef3f4');
    say(g, '↑ S. N. BANERJEE RD     PARK STREET →', W / 2, H * 0.79, '700 29px Arial, sans-serif', '#f4d35e');
  });
  board(-94.5, 329.5, -97, 0, 0.965, 3.4, 5.3, 1.05, 0.4, (g, W, H) => {
    g.fillStyle = '#0a4a9c';
    g.fillRect(0, 0, W, H);
    g.fillStyle = '#fff';
    g.beginPath();
    g.arc(78, H / 2, 52, 0, 7);
    g.fill();
    say(g, 'M', 78, H / 2 + 3, '900 66px Arial, sans-serif', '#c8102e');
    say(g, 'এসপ্ল্যানেড মেট্রো', W / 2 + 60, H * 0.31, `700 48px ${BN}`, '#fff');
    say(g, 'ESPLANADE METRO · GATE 4', W / 2 + 60, H * 0.72, '700 32px Arial, sans-serif', '#fff');
  });
  // hoardings: a sari shop's winter sale, a tea's; both long out of date
  board(-126, 322, -70, 0, 0.255, 10.2, 7.7, 4.1, 0.16, (g, W, H) => {
    const q = g.createLinearGradient(0, 0, W, H);
    q.addColorStop(0, '#7a1020');
    q.addColorStop(1, '#c4501c');
    g.fillStyle = q;
    g.fillRect(0, 0, W, H);
    for (let i = 0; i < 26; i++) (g.strokeStyle = `rgba(255,205,110,${0.1 + (i % 4) * 0.06})`), (g.lineWidth = 3), g.beginPath(), g.arc(W * 0.82, H * 0.5, 14 + i * 9, 0, 7), g.stroke();
    say(g, 'শাড়ির মেলা', W * 0.38, H * 0.36, `700 100px ${BN}`, '#ffe9b8');
    say(g, 'গড়িয়াহাট · হাতিবাগান', W * 0.38, H * 0.66, `600 42px ${BN}`, '#ffd27a');
  });
  board(-76, 331, -100, 0, 0.255, 10.2, 7.7, 4.1, 0.16, (g, W, H) => {
    g.fillStyle = '#d9d2bd';
    g.fillRect(0, 0, W, H);
    g.fillStyle = '#1d5b3a';
    g.fillRect(0, H * 0.68, W, H * 0.32);
    say(g, 'এক কাপ চা', W * 0.5, H * 0.35, `700 112px ${BN}`, '#1d5b3a');
    say(g, 'আর একটু আড্ডা', W * 0.5, H * 0.84, `600 56px ${BN}`, '#f3ecd6');
    g.fillStyle = 'rgba(40,36,28,0.35)';
    for (let i = 0; i < 40; i++) g.fillRect((i * 197) % W, 0, 2 + (i % 5), (H * ((i * 37) % 100)) / 100);
  });
}
