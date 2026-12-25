/**
 * The sky over the drive: a dome of low monsoon cloud lit from below by the city, a real moon (seas, craters and
 * their rays, a little out of full) that the clouds cross and silver at their edges, and the storm going away over
 * the river: lightning inside the cloud, now and then a fork down behind the roofs, its light on the whole street
 * for a tenth of a second, the thunder after it.
 */
import * as THREE from 'three';
import { NOISE, uNoise } from './road';

let z = 5150;
const r = (a = 0, b = 1) => a + (b - a) * ((z = (z * 16807) % 2147483647) / 2147483647);
const V3 = THREE.Vector3;

/** the full moon's face, drawn: pale highlands, the dark seas about where they lie, craters, Tycho's rays */
function moonFace(N: number) {
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const g = c.getContext('2d')!;
  const u = N / 512;
  g.fillStyle = '#cfcac0';
  g.fillRect(0, 0, N, N);
  const dot = (x: number, y: number, R: number, col: string, soft = 1) => {
    const gr = g.createRadialGradient(x, y, 0, x, y, R);
    gr.addColorStop(0, col);
    gr.addColorStop(1 - 0.6 * soft, col);
    gr.addColorStop(1, col.replace(/[\d.]+\)$/, '0)'));
    g.fillStyle = gr;
    g.beginPath();
    g.arc(x, y, R, 0, 7);
    g.fill();
  };
  // the ground's mottling
  for (let i = 0; i < 1500; i++) dot(r(0, N), r(0, N), r(3, 26) * u, r() < 0.5 ? `rgba(150,146,138,${r(0.03, 0.12)})` : `rgba(240,236,226,${r(0.03, 0.12)})`);
  // the seas: Imbrium, Serenitatis, Tranquillitatis, Crisium, Fecunditatis, Nectaris, Procellarum, Nubium, Humorum
  const seas = [[190, 150, 74], [300, 160, 48], [335, 215, 56], [415, 175, 27], [395, 265, 42], [345, 280, 27], [105, 215, 74], [90, 150, 46], [215, 330, 50], [140, 320, 32], [215, 235, 40], [255, 95, 26]];
  for (const [x, y, R] of seas)
    // (many small soft washes, so a sea has a ragged shore, not a rim)
    for (let k = 0; k < 90; k++) {
      const a = r(0, 6.28);
      const d = R * Math.sqrt(r()) * (1.05 + 0.35 * Math.sin(a * 3 + x) + 0.2 * Math.sin(a * 7 + y));
      dot((x + Math.cos(a) * d) * u, (y + Math.sin(a) * d) * u, R * r(0.18, 0.5) * u, `rgba(104,103,104,${r(0.03, 0.085)})`, 1);
    }
  // craters: a lit rim, a shaded floor
  const crater = (x: number, y: number, R: number) => {
    dot(x, y, R * 1.4, 'rgba(238,233,222,0.2)', 1);
    dot(x - R * 0.12, y - R * 0.1, R * 0.8, 'rgba(120,117,112,0.26)', 0.8);
    g.strokeStyle = 'rgba(250,246,236,0.35)';
    g.lineWidth = Math.max(0.7, R * 0.14);
    g.beginPath();
    g.arc(x, y, R, 0.3, 2.9);
    g.stroke();
  };
  for (let i = 0; i < 260; i++) crater(r(20, 492) * u, (r() < 0.65 ? r(300, 500) : r(20, 300)) * u, (r() < 0.9 ? r(1.2, 5) : r(5, 12)) * u);
  // Tycho, Copernicus, Kepler: bright, with their rays
  for (const [x, y, R, n, L] of [[245, 425, 9, 26, 230], [160, 215, 8, 16, 60], [95, 212, 5, 12, 40]] as const) {
    for (let i = 0; i < n; i++) {
      const a = r(0, 6.28);
      const l = L * r(0.35, 1) * u;
      const gr = g.createLinearGradient(x * u, y * u, x * u + Math.cos(a) * l, y * u + Math.sin(a) * l);
      gr.addColorStop(0, 'rgba(250,246,238,0.3)');
      gr.addColorStop(1, 'rgba(250,246,238,0)');
      g.strokeStyle = gr;
      g.lineWidth = r(1.5, 5) * u;
      g.beginPath();
      g.moveTo(x * u, y * u);
      g.lineTo(x * u + Math.cos(a) * l, y * u + Math.sin(a) * l);
      g.stroke();
    }
    crater(x * u, y * u, R * u);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export type SkyCtx = {
  scene: THREE.Scene;
  fog: THREE.Color;
  hemi: THREE.HemisphereLight;
  /** the moon's own light on the street */
  light: THREE.DirectionalLight;
  /** where the moon hangs (a direction) */
  moon: THREE.Vector3;
  /** Settings: reduced flashing. The lightning becomes one slow, dim swell */
  gentle: boolean;
  /** octaves of cloud */
  detail: number;
  /** the thunder: how near (0..1), seconds until it is heard */
  thunder: (near: number, delay: number) => void;
};

export function makeSky(ctx: SkyCtx) {
  const fogBase = ctx.fog.clone();
  const hemiBase = ctx.hemi.intensity;
  const lightBase = { i: ctx.light.intensity, c: ctx.light.color.clone() };
  const moonDir = ctx.moon.clone().normalize();
  const right = new V3().crossVectors(new V3(0, 1, 0), moonDir).normalize();
  const up = new V3().crossVectors(moonDir, right);
  const uni = {
    uNoise,
    uT: { value: 0 },
    uMoon: { value: moonFace(512) },
    uDir: { value: moonDir },
    uR: { value: right },
    uU: { value: up },
    uFog: { value: ctx.fog },
    uFlash: { value: 0 },
    uBolt: { value: new V3(0, 0.3, 1).normalize() },
    uClear: { value: 0 }, // 1: the haze thins and the moon comes out (the market)
  };
  // always as far away as can be, whatever the camera's range: only the pixels nothing else covers are paid for
  const FAR = 'gl_Position.z = gl_Position.w * 0.99995;';
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(50, 32, 20),
    new THREE.ShaderMaterial({
      uniforms: uni,
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: `varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); ${FAR} }`,
      fragmentShader: /* glsl */ `
        varying vec3 vD; uniform float uT, uFlash, uClear; uniform sampler2D uMoon; uniform vec3 uDir, uR, uU, uFog, uBolt;
        ${NOISE}
        float fbm(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < ${ctx.detail}; i++) { s += a * n2(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.3; a *= 0.5; } return s; }
        void main(){
          vec3 d = normalize(vD);
          float h = max(d.y, 0.0);
          // the cloud deck, seen from under it: rolling slowly, bent toward the horizon
          vec2 p = d.xz / (h + 0.22) * 1.5;
          vec2 q = p + vec2(uT * 0.012, uT * 0.005);
          float warp = fbm(q * 0.8 + 3.0);
          float c = fbm(q * 1.3 + warp * 1.5);
          float cloud = smoothstep(0.36, 0.72, c);
          float thick = smoothstep(0.5, 0.85, c);
          // night above; the city's sodium on the cloud's belly
          vec3 col = mix(vec3(0.0035, 0.0065, 0.013), vec3(0.002, 0.003, 0.007), h);
          col = mix(col, mix(vec3(0.016, 0.019, 0.026), vec3(0.021, 0.019, 0.019), n2(q * 0.5)), cloud * 0.85);
          col *= 1.0 - 0.35 * thick;
          // a few stars in the gaps
          vec2 sp = d.xz / (h + 0.4) * 90.0; vec2 si = floor(sp);
          float sh = fract(sin(dot(si, vec2(127.1, 311.7))) * 43758.5);
          col += vec3(0.5, 0.55, 0.65) * step(0.991, sh) * smoothstep(0.22, 0.0, length(fract(sp) - 0.5)) * sh * pow(1.0 - cloud, 3.0) * smoothstep(0.2, 0.5, h) * 0.45;

          // the moon
          float ca = dot(d, uDir);
          vec2 m = vec2(dot(d, uR), dot(d, uU)) / 0.075;
          float mr = length(m);
          float ang = acos(clamp(ca, -1.0, 1.0));
          float veil = cloud * (0.55 + 0.4 * thick) * mix(1.0, 0.8, uClear);
          if (ca > 0.0) {
            // the glow through wet air, a brown ring close in (the corona), the clouds round it lit
            float glow = exp(-ang * 13.0) * 0.26 + exp(-ang * 4.0) * 0.06;
            vec3 ring = mix(vec3(0.86, 0.92, 1.0), vec3(1.0, 0.8, 0.58), smoothstep(0.07, 0.13, ang) * smoothstep(0.24, 0.14, ang));
            col += ring * glow * (0.35 + 0.65 * uClear) * (0.55 + 0.9 * cloud * (1.0 - thick * 0.7));
            // silver where a cloud's edge passes near it
            float edge = smoothstep(0.34, 0.46, c) * smoothstep(0.64, 0.48, c);
            col += vec3(0.8, 0.88, 1.0) * edge * exp(-ang * 7.0) * 0.22 * (0.4 + 0.6 * uClear);
            float disc = smoothstep(1.0, 0.965, mr);
            if (disc > 0.0) {
              vec3 face = texture2D(uMoon, m * 0.49 + 0.5).rgb;
              // a ball, a day past full: the shadow just eating into one side
              vec3 n = vec3(m, sqrt(max(0.0, 1.0 - mr * mr)));
              float lam = clamp(dot(n, normalize(vec3(-0.5, 0.22, 0.84))), 0.0, 1.0);
              face = face * face * face * 1.55 * pow(lam, 0.6) * vec3(1.0, 0.96, 0.88);
              col = mix(col, face * (0.35 + 0.65 * uClear) + col * 0.4, disc * smoothstep(0.02, 0.3, lam) * (1.0 - veil * 0.86));
            }
          }
          // the storm: light inside the cloud, from where it struck
          float fa = acos(clamp(dot(d, uBolt), -1.0, 1.0));
          col += vec3(0.55, 0.66, 1.0) * uFlash * (0.05 + (0.25 + 0.9 * cloud * (1.0 - 0.6 * thick)) * exp(-fa * 1.7));
          // down into the mist over the roofs
          col = mix(uFog, col, smoothstep(0.015, mix(0.42, 0.2, uClear), h));
          gl_FragColor = vec4(col, 1.0);
        }`,
    }),
  );
  dome.frustumCulled = false;
  dome.renderOrder = 10; // after everything solid
  ctx.scene.add(dome);

  // the fork: ribbons facing the lens, rebuilt at each strike
  const boltM = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: { uK: { value: 0 } },
    vertexShader: `attribute float aW; varying float vX; varying float vW; void main(){ vX = uv.x * 2.0 - 1.0; vW = aW; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); ${FAR} }`,
    fragmentShader: 'uniform float uK; varying float vX; varying float vW; void main(){ float c = exp(-vX * vX * 60.0) * 6.0 + exp(-vX * vX * 5.0) * 0.35 * (1.0 - vX * vX); gl_FragColor = vec4(mix(vec3(0.5, 0.6, 1.0), vec3(1.0), exp(-vX * vX * 60.0)) * c * uK * vW, 1.0); }',
  });
  const bolt = new THREE.Mesh(new THREE.BufferGeometry(), boltM);
  bolt.frustumCulled = false;
  bolt.visible = false;
  bolt.renderOrder = 11;
  ctx.scene.add(bolt);
  /** a jagged path down the sky at this bearing, with its branches */
  function fork(yaw: number) {
    const pos: number[] = [];
    const uv: number[] = [];
    const w: number[] = [];
    const D = 48;
    const at = (a: number, e: number) => new V3(Math.sin(a) * Math.cos(e) * D, Math.sin(e) * D, Math.cos(a) * Math.cos(e) * D);
    const run = (a: number, e: number, e1: number, step: number, lean: number, width: number, k: number) => {
      let p = at(a, e);
      let drift = lean;
      while (e > e1) {
        drift = drift * 0.7 + lean * 0.3 + (Math.random() - 0.5) * 1.1;
        const e2 = e - step * (0.5 + Math.random());
        const a2 = a + drift * step;
        const q = at(a2, e2);
        const side = q.clone().sub(p).cross(p).normalize().multiplyScalar(width);
        const P = [p.clone().sub(side), p.clone().add(side), q.clone().sub(side), q.clone().add(side)];
        for (const i of [0, 1, 2, 2, 1, 3]) pos.push(P[i].x, P[i].y, P[i].z), uv.push(i % 2, 0), w.push(k);
        if (k > 0.5 && Math.random() < 0.2) run(a2, e2, e2 - 0.05 - Math.random() * 0.16, step * 0.8, (Math.random() < 0.5 ? -1 : 1) * (0.8 + Math.random()), width * 0.55, k * 0.4);
        (a = a2), (e = e2), (p = q);
      }
    };
    run(yaw, 0.75, 0.0, 0.022, (Math.random() - 0.5) * 0.6, 0.62, 1);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('aW', new THREE.Float32BufferAttribute(w, 1));
    bolt.geometry.dispose();
    bolt.geometry = g;
  }

  // a strike: a leader, the stroke, one or two more down the same path
  let t = 0;
  let struck = -99;
  let next = 7;
  let power = 1;
  let forked = false;
  let pulses: [number, number, number][] = [];
  const flashNow = () => pulses.reduce((m, [at, a, fade]) => (t < struck + at ? m : Math.max(m, a * Math.exp(-(t - struck - at) / fade))), 0);
  const pale = new THREE.Color(0.2, 0.26, 0.4);
  const white = new THREE.Color('#cfdcff');
  const moonPos = moonDir.clone().multiplyScalar(100);
  return {
    uni,
    /** strike now: `yaw` the bearing (0 = +z), `k` how bright, with or without a fork to see */
    strike(yaw: number, k = 1, withFork = true) {
      struck = t;
      power = k;
      forked = withFork && !ctx.gentle;
      pulses = ctx.gentle ? [[0, 0.22, 0.5]] : [[0, 0.45, 0.05], [0.09, 1, 0.09], [0.24 + Math.random() * 0.08, 0.6, 0.08], ...(Math.random() < 0.5 ? ([[0.46, 0.75, 0.12]] as [number, number, number][]) : [])];
      uni.uBolt.value.set(Math.sin(yaw), 0.32, Math.cos(yaw)).normalize();
      if (forked) fork(yaw);
      next = t + 9 + Math.random() * 13;
      const near = Math.min(1, 0.35 + 0.65 * k * Math.random());
      ctx.thunder(near, 0.5 + (1 - near) * 4);
    },
    /** each frame: `ahead` is the bearing the lens looks along (most strikes come where they will be seen) */
    tick(dt: number, cam: THREE.Vector3, ahead: number, storm = true) {
      t += dt;
      uni.uT.value = t;
      dome.position.copy(cam);
      bolt.position.copy(cam);
      if (storm && t > next) this.strike(ahead + (Math.random() - 0.5) * 1.3, 0.55 + Math.random() * 0.45, Math.random() < 0.6);
      const f = flashNow() * power;
      uni.uFlash.value = f;
      bolt.visible = forked && f > 0.02 && t - struck < 0.9;
      boltM.uniforms.uK.value = f;
      // the whole street jumps out of the dark, then it is darker than before
      ctx.fog.copy(fogBase).lerp(pale, f * 0.55);
      ctx.hemi.intensity = hemiBase + f * 1.9;
      ctx.light.intensity = lightBase.i * (1 + 3.5 * uni.uClear.value) + f * 0.9;
      ctx.light.color.copy(lightBase.c).lerp(white, Math.min(1, f * 2));
      ctx.light.position.copy(f > 0.05 ? uni.uBolt.value : moonPos).multiplyScalar(f > 0.05 ? 100 : 1);
      // (lit from high in the cloud: low down, the wet road mirrors it straight into the lens)
      if (f > 0.05) ctx.light.position.y = 260;
      return f;
    },
  };
}
