import { audio } from '../../audio/engine';

/** the drive's own sounds: an engine with gears, and the night outside the car */

const GEARS = [0, 3.6, 7.2, 10.6, 99];
let gear = 0;
let rev = 0;
/** what the engine note does at this speed: up through each gear, and down as the next one takes */
export function revs(speed: number, thr: number, dt: number) {
  while (speed > GEARS[gear + 1] + 0.3) gear++;
  while (gear && speed < GEARS[gear] - 0.5) gear--;
  const span = gear === 3 ? 5 : GEARS[gear + 1] - GEARS[gear];
  const want = 0.35 + gear * 0.22 + 1.5 * Math.min(1, Math.max(0, speed - GEARS[gear]) / span) + thr * 0.45;
  rev += (want - rev) * (1 - Math.exp(-dt * 7));
  return rev;
}

let chirp = 0;
let far = 14;
let bird = 9;
/** crickets in the Maidan, a dog a long way off, a night bird. When she is there they all stop */
export function nightAir(t: number, park: boolean, quiet: boolean, k: number) {
  const ctx = audio.ctx;
  if (!ctx) return;
  const out = audio.buses.ambience;
  const at = ctx.currentTime + 0.01;
  if (quiet) {
    chirp = Math.max(chirp, t + 2.5);
    far = Math.max(far, t + 6);
    bird = Math.max(bird, t + 6);
    return;
  }
  if (t > chirp) {
    chirp = t + 0.35 + Math.random() * 0.5;
    const f = 4100 + Math.random() * 500;
    const g = (park ? 0.022 : 0.005) * k * (0.6 + 0.4 * Math.random());
    for (let i = 0; i < 4; i++) audio.tone(f, 'sine', at + i * 0.042, 0.008, g, 0.026, out);
  }
  if (t > far) {
    far = t + 24 + Math.random() * 22;
    // a howl taken up, and a second one under it
    for (const [d, f0, g] of [[0, 410, 0.03], [1.3, 352, 0.018]] as const) {
      const o = ctx.createOscillator();
      const v = ctx.createGain();
      const lp = ctx.createBiquadFilter();
      o.type = 'triangle';
      lp.type = 'lowpass';
      lp.frequency.value = 900;
      o.frequency.setValueAtTime(f0, at + d);
      o.frequency.linearRampToValueAtTime(f0 * 1.5, at + d + 0.5);
      o.frequency.setValueAtTime(f0 * 1.5, at + d + 1.3);
      o.frequency.linearRampToValueAtTime(f0 * 1.15, at + d + 2.3);
      v.gain.setValueAtTime(0.0001, at + d);
      v.gain.exponentialRampToValueAtTime(g * k, at + d + 0.45);
      v.gain.setValueAtTime(g * k, at + d + 1.3);
      v.gain.exponentialRampToValueAtTime(0.0001, at + d + 2.4);
      o.connect(lp).connect(v).connect(out);
      o.start(at + d);
      o.stop(at + d + 2.5);
    }
  }
  if (park && t > bird) {
    bird = t + 11 + Math.random() * 12;
    for (let i = 0; i < 3; i++) audio.tone(i === 1 ? 560 : 505, 'sine', at + i * 0.34, 0.05, 0.026 * k, 0.24, out);
  }
}
