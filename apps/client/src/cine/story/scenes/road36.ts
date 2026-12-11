import * as THREE from 'three';
import { ramp, window4, wobble } from '../../timeline';
import type { SceneDef } from '../engine';
import { HANDPRINT, REAR_GLASS, SEAT, TOWER, WHEEL, carAt, laneX, rimPoint } from '../sets/lindsay';
import { sound } from '../sound';
import { L, V, goal, rest, seat, shot } from './common';
import { drive } from './s1road';

/**
 * SCENE 1 — THE ROAD (the 36-second cut, preview/the-road). 3:20 AM, Kabir drives Aditi away from
 * Platform Zero east along Lindsay Street, past Hogg Market's clock tower in the mist. Every frame is
 * through her eyes from the left front seat. Five lines; then a small hand on the inside of the fogged
 * rear glass, which fades. The voices are scene 1's; the street, the car and the cast are its own.
 */
const SPEED = 7.2;
// (set back so it reaches the market when it did at the old pace: the clock tower holds in the windscreen)
const Z0 = -6.6;
// he slows to a crawl past Hogg Market (the red-brick block and its clock tower stay in the windscreen
// while she looks up at them, and the dying lamp), then picks up again
// (full speed past the kerb camera; easing off as the market comes up, so the tower holds in the windscreen)
const speedAt = (t: number) => SPEED - 4.4 * window4(t, 12.4, 13.6, 18.8, 21);
function carZAt(t: number) {
  const n = Math.max(1, Math.ceil(t / 0.02));
  let z = Z0;
  for (let i = 0; i < n; i++) z += speedAt(((i + 0.5) * t) / n) * (t / n);
  return z;
}
const D = 37.6;

// breaths (hers): uneven at first, held through the reveal, quicker after it
const BREATHS = [0.4, 3.1, 5.4, 8.6, 13.6, 20.9, 28.9, 30.6, 32.3, 35.2];

// her eye in car space (measured, seated) and where it goes when she leans in between the headrests.
// The lens rides the car from these, never from last frame's head: the car covers 20 cm a frame.
const EYE = V(0.332, 1.252, 0.019);
const LEAN = V(0.14, 1.28, -0.5);
const EASE = (x: number) => x * x * (3 - 2 * x);
// the one shot outside: from the far kerb, low, the car crawling past in the mist toward Hogg Market
const OUT0 = 9.4;
const OUT1 = 13.4;
const ZCAM = carZAt(12.1);
// how far Kabir turns his head to her when he glances (from the road), radians
// (the chest takes about a sixth of a head turn along: 47° asked of the neck reads as ~55° in all)
const GLANCE = (47 * Math.PI) / 180;
// a look as yaw/pitch (yaw 0 = ahead, + toward the car's left): turns blend as angles, so a turn of
// 170° to the rear glass sweeps at the speed of a neck instead of snapping through the middle
const yawOf = (v: THREE.Vector3) => Math.atan2(v.x, v.z);
const pitchOf = (v: THREE.Vector3) => Math.asin(THREE.MathUtils.clamp(v.y / v.length(), -1, 1));
const toward = (from: number, to: number) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from));

export const ROAD: SceneDef = {
  n: 1,
  title: 'The Road',
  where: '3:20 AM · Kabir’s car, a deserted road in Kolkata',
  set: 'lindsay',
  film: true,
  // (the street from outside, and the rear glass with its mist and the print)
  warm: [11, 27],
  duration: D,
  lines: [
    L(5.6, 's1_kabir_what', 'KABIR', 'Aditi... ki hoyechhilo okhane?', 'Aditi... what happened in there?'),
    L(11.2, 's1_aditi_ma', 'ADITI', 'Ami Maa-ke dekhechhi.', 'I saw Ma.'),
    L(15.9, 's1_kabir_knock', 'KABIR', 'Toke gari-te tolar aage... keu amar janlay tinbar tokka merechhilo.', 'Before you got into the car... someone knocked on my window three times.'),
    L(32.0, 's1_kabir_looking', 'KABIR', 'Ki dekhchhish?', 'What are you looking at?'),
    L(33.8, 's1_aditi_nothing', 'ADITI', 'Kichhu na. Chol, bari jai.', "Nothing. Let's go home."),
  ],
  cues: [
    ...BREATHS.map((at, i) => ({ at, run: () => sound.breath(i >= 6 ? 1.2 : 0.9) })),
    // something shifts on the back seat; then only the low tone while the print fades
    { at: 21.9, run: () => sound.creak(0.15) },
    { at: 27.6, run: () => sound.low(6, 0.7) },
  ],
  gates: [],
  start: (w) => {
    w.set.carZ = Z0;
    // the gauges and the street's light at the windows a little brighter than the long cut: faces read
    w.set.dash = 2.2;
    w.set.fill = 2.2;
    w.set.lamps = 1;
    w.set.street = 0.5;
    w.set.bag = 1;
    w.set.rearMist = 1;
  },
  direct: (t, w) => {
    const a = w.aditi;
    const k = w.kabir;
    rest(a);
    rest(k);
    w.set.carZ = carZAt(t);
    const steer = wobble(t * 0.13, 4) * 0.06 + Math.sin(t * 0.21) * 0.025;
    w.set.steer = steer;
    // a slow float on the springs, and now and then a soft seam in the road (no steps: they read as shake)
    w.set.carBob = wobble(t * 1.3, 7) * 0.003 + Math.max(0, Math.sin(t * 2.65) - 0.96) * 0.12;
    // the mist closes in at the end
    // (the mist parts a little round the clock tower while she looks at it, then closes in at the end)
    w.set.fog = 0.034 - 0.009 * window4(t, 13.2, 14.4, 16.8, 18) + 0.05 * ramp(t, 33.5, 37.4);
    w.set.sat = 0.68;
    // the lamp by the clock tower dying while he tells it
    const fl = window4(t, 16.5, 17, 21.5, 23);
    w.set.flicker = fl * (wobble(t * 9, 3) > 0.1 ? 0.92 : Math.max(0, wobble(t * 23, 8)) * 0.4);
    w.set.rearMist = 1;
    // there before she turns (nobody makes it on screen); gone slowly, the fog closing back over it
    w.set.handprint = (t > 21.8 ? 0.95 : 0) * (1 - ramp(t, 28.2, 31.6));
    seat(k, carAt(w, SEAT.kabir.x, SEAT.kabir.y, SEAT.kabir.z), 0, SEAT.seatH);
    seat(a, carAt(w, SEAT.aditi.x, SEAT.aditi.y, SEAT.aditi.z), 0, SEAT.seatH);
    // (their feet on the footwell floor, not through it: it shows from the street)
    k.floor = a.floor = carAt(w, 0, 0.33, 0).y;
    const out = t >= OUT0 && t < OUT1;
    a.fp = !out;
    k.breathRate = 0.22;
    drive(w, k, steer, { rimPoint, WHEEL, carAt }, true);
    // his grip tightens through the knock, the fingers working on the rim
    const tight = window4(t, 15.4, 16.4, 21, 22.5);
    const fidget = 0.06 * Math.max(0, wobble(t * 0.9, 11));
    k.gripR = { grip: 'fist', tense: 0.1 + 0.45 * tight + fidget };
    k.gripL = { grip: 'fist', tense: 0.1 + 0.35 * tight + fidget * 0.7 };

    // her hands on the sling bag in her lap
    const lapY = 0.775;
    a.handR = goal(carAt(w, SEAT.aditi.x - 0.075, lapY, 0.14), V(-0.6, -0.5, -0.6).normalize(), V(-0.15, -0.2, 1).normalize(), V(0, -1, 0));
    a.handL = goal(carAt(w, SEAT.aditi.x + 0.09, lapY, 0.13), V(0.6, -0.5, -0.6).normalize(), V(0.2, -0.2, 1).normalize(), V(0, -1, 0));
    a.gripR = { grip: 'relax' };
    a.gripL = { grip: 'relax' };

    // Kabir: eyes on the road; a glance toward her (his head turned 55° from the road, not round to
    // face her) when he asks, mid-confession, and when she turns back; then back to the road
    const glance = window4(t, 5.3, 6.0, 7.5, 8.2) + window4(t, 18.5, 19.1, 19.8, 20.5) + window4(t, 31.5, 32.1, 33.3, 34);
    const ga = GLANCE * glance;
    k.look = carAt(w, SEAT.kabir.x + Math.sin(ga) * 4, 1.26 - 0.08 * glance, SEAT.kabir.z + Math.cos(ga) * 4);
    k.lean = 0.06 + 0.03 * tight;
    k.fear = 0.12 * tight;

    // Aditi: where she looks (her neck eases between marks)
    const kHead = carAt(w, SEAT.kabir.x, 1.33, SEAT.kabir.z + 0.05);
    const ahead = carAt(w, 0.05, 1.05, 18);
    // (the clock tower comes up out of the mist ahead-left)
    const tower = TOWER.clone().setY(7);
    const looks: [number, THREE.Vector3][] = [
      [0, ahead], [5.2, kHead], [8.6, ahead], [13.4, tower], [17.2, kHead], [20.8, ahead], [32.4, kHead], [33.7, ahead], [35.4, ahead],
    ];
    let look = ahead;
    for (const [at, p] of looks) if (t >= at) look = p;
    a.look = look;
    a.fear = 0.35 + 0.1 * ramp(t, 28, 31);
    a.breathRate = t > 28 ? 0.42 : 0.3;

    // she turns in her seat to the rear glass, leaning in between the headrests
    const back = ramp(t, 22.2, 24.4) * (1 - ramp(t, 30.3, 32.1));
    const glass = carAt(w, REAR_GLASS.x, REAR_GLASS.y, REAR_GLASS.z);
    if (back > 0) {
      a.yaw = -0.55 * back;
      a.look = glass;
      a.fear = 0.35 + 0.4 * back;
    }

    w.black = 1 - ramp(t, 0, 2.2) + ramp(t, 35.9, 37.2);

    // the lens: her eye riding the car, turning between marks on a clock (deterministic, scrubs exactly)
    // (leaning a little toward the windscreen to look up at the tower)
    const e3 = EYE.clone().lerp(LEAN, back).add(V(0.03, 0.02, 0.1).multiplyScalar(window4(t, 13.4, 14.6, 16.8, 17.6)));
    const eye = carAt(w, e3.x, e3.y, e3.z);
    const print = carAt(w, HANDPRINT.x, HANDPRINT.y, HANDPRINT.z);
    const marks: [number, THREE.Vector3, number][] = [
      [0, carAt(w, 0.1, 1.12, 20), 1], [5.2, carAt(w, SEAT.kabir.x, 1.3, 0.1), 0.9], [8.6, carAt(w, 0.1, 1.12, 20), 1.0],
      // (back inside from the street, on the market's clock tower through the windscreen, held as he starts to talk)
      [OUT1, tower, 0.01], [17.2, carAt(w, SEAT.kabir.x, 1.3, 0.1), 1.2], [20.8, carAt(w, 0.1, 1.12, 20), 1.0],
      [32.4, carAt(w, SEAT.kabir.x, 1.3, 0.1), 0.8], [33.7, carAt(w, 0.1, 1.12, 20), 1.0],
    ];
    let yaw = 0;
    let pitch = 0;
    for (const [at, p, dur] of marks) {
      const v = p.clone().sub(eye);
      const k = at === 0 ? 1 : EASE(THREE.MathUtils.clamp((t - at) / dur, 0, 1));
      if (k <= 0) continue;
      // a settled mark is where the look is now (the tower's angle keeps swinging as the car passes
      // it, so the next turn must start from where it is, not from a sum of old turns)
      if (k >= 1) (yaw = yawOf(v)), (pitch = pitchOf(v));
      else (yaw = THREE.MathUtils.lerp(yaw, toward(yaw, yawOf(v)), k)), (pitch = THREE.MathUtils.lerp(pitch, pitchOf(v), k));
    }
    // turned round (to her right, over the console): from the road to the rear glass, settling on the print
    const to = glass.clone().lerp(print, ramp(t, 23.6, 25.4));
    if (back > 0) {
      const v = to.clone().sub(eye);
      let ty = yawOf(v);
      if (ty > 0) ty -= Math.PI * 2;
      const kb = back; // (ramp is already eased)
      yaw = THREE.MathUtils.lerp(yaw, ty, kb);
      pitch = THREE.MathUtils.lerp(pitch, pitchOf(v), kb);
    }
    const dir = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
    const up = window4(t, OUT1, OUT1 + 1, 16.6, 17.4);
    const fov = THREE.MathUtils.lerp(56 - 12 * up, 52 - 31 * ramp(t, 23.8, 26.8), back);
    const focus = back > 0.02 ? to : eye.clone().addScaledVector(dir, 6);
    shot(w, eye, eye.clone().add(dir), fov, focus, back > 0.02 ? 0.7 * back : 0);
    if (out) {
      // outside: a low lens on the far kerb, drifting a little, panning with the car as it crawls past it
      // and away toward the market (the operator a beat behind: it frames where the car was 0.12 s ago)
      const k = (t - OUT0) / (OUT1 - OUT0);
      const cx = laneX(ZCAM) - 1.85 - 3.3;
      const pos = V(cx + 0.3 * k, 0.72 + 0.1 * k, ZCAM - 1.5 + 2.2 * k);
      const cz = carZAt(t - 0.12);
      const car = V(laneX(cz), 0.85, cz + 0.3);
      shot(w, pos, car, 44, car, 0.3);
    }
    w.lens.cut = true;
    w.lens.shake = 0;
    // (the lens blur leaves alone what rides with the lens: the cabin inside, the car itself outside)
    w.set.blurNear = out ? 6.5 : 3;

    sound.bed('engine', out ? 0.35 : 0.55 * (1 - 0.5 * back), (0.25 + Math.sin(t * 0.21) * 0.03) * (0.75 + 0.25 * speedAt(t) / SPEED));
    sound.bed('road', out ? 0.5 : 0.45 * (1 - 0.6 * back));
    sound.bed('wind', out ? 0.3 : 0.12);
  },
};
