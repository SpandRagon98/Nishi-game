import * as THREE from 'three';
import { ramp, window4, wobble } from '../../timeline';
import type { SceneDef } from '../engine';
import { HANDPRINT, REAR_GLASS, SEAT, WHEEL, carAt, rimPoint } from '../sets/car';
import { sound } from '../sound';
import type { PersonDrive, World } from '../world';
import { L, V, card, eyes, rest, seat, shot } from './common';

/**
 * 1 · DON'T LOOK BACK. 3:20 AM. Kabir drives Aditi home from the station through a Kolkata lane
 * drowned in mist. She tells him she saw her mother; he tells her someone knocked three times on his
 * window. In the quiet after, she looks back: on the inside of the fogged rear glass a small hand
 * presses, and fades. No jump: a low sound, and Kabir asking what she's looking at.
 */
const SPEED = 8.5;
const D = 86;

const tmp = new THREE.Vector3();
const C = new THREE.Vector3();

/** his hands on the wheel at ten and two, turning with it */
export function drive(w: World, k: PersonDrive, steer: number, car = { rimPoint, WHEEL, carAt }, wrap = false) {
  for (const [a, side] of [[-Math.PI / 3, 1], [Math.PI / 3, -1]] as const) {
    const P = car.rimPoint(a, steer);
    C.copy(car.WHEEL.c);
    const radial = tmp.subVectors(P, C).normalize().clone();
    // wrap: a real grip (the Road's cast has working fingers): the palm against the rim's outer side,
    // facing the hub, the fingers over its front and round it, the wrist behind it toward him
    const back = V(0, Math.sin(car.WHEEL.tilt), -Math.cos(car.WHEEL.tilt));
    const wrist = wrap
      ? P.clone().addScaledVector(radial, 0.03).addScaledVector(back, 0.07)
      : P.clone().addScaledVector(radial, 0.035).add(V(0, -0.015, -0.075));
    const g = {
      at: car.carAt(w, wrist.x, wrist.y, wrist.z),
      pole: V(side * 0.6, -1, -0.25).normalize(),
      fingers: wrap ? back.clone().negate().addScaledVector(radial, -0.35).normalize() : radial.clone().multiplyScalar(-0.5).add(V(0, 0, 0.85)).normalize(),
      palm: wrap ? radial.clone().negate().addScaledVector(back, 0.25).normalize() : V(0, 0, 1).addScaledVector(radial, -0.45).normalize(),
    };
    if (side < 0) k.handR = g;
    else k.handL = g;
  }
  k.gripR = { grip: 'fist', tense: 0.1 };
  k.gripL = { grip: 'fist', tense: 0.1 };
}

export const S1: SceneDef = {
  n: 1,
  title: "Don't Look Back",
  where: '3:20 AM · Kabir’s car, a lane in north Kolkata',
  set: 'car',
  duration: D,
  lines: [
    L(9, 's1_kabir_what', 'KABIR', 'Aditi… ki hoyechhilo okhane?', 'Aditi… what happened back there?'),
    L(12.6, 's1_aditi_dunno', 'ADITI', 'Ami jani na, Kabir.', "I don't know, Kabir."),
    L(15.6, 's1_kabir_phone', 'KABIR', 'Tui phone-e bolchhili keu tor pechhone achhe.', 'On the phone you said someone was behind you.'),
    L(19.8, 's1_aditi_someone', 'ADITI', 'Keu chhilo.', 'Someone was.'),
    L(22.3, 's1_kabir_see', 'KABIR', 'Kichhu dekhte peyechhili?', 'Did you see anything?'),
    L(25.4, 's1_aditi_ma', 'ADITI', 'Ami Ma-ke dekhechhi.', 'I saw Ma.'),
    L(28, 's1_kabir_aditi', 'KABIR', 'Aditi…', 'Aditi…'),
    L(29.8, 's1_aditi_believe', 'ADITI', 'Ami jani tui bishwas korbi na. Kintu ami oke dekhechhi.', "I know you won't believe me. But I saw her."),
    L(40.6, 's1_kabir_tell', 'KABIR', 'Aditi, ekta kotha bolbo?', 'Aditi… can I tell you something?'),
    L(43.4, 's1_aditi_bol', 'ADITI', 'Bol.', 'Tell me.'),
    L(45, 's1_kabir_knock', 'KABIR', 'Toke gaarite tolar aage… keu amar janlay tinbar toka merechhilo.', 'Before I picked you up… someone knocked on my window. Three times.'),
    L(51.2, 's1_aditi_who', 'ADITI', 'Ke?', 'Who?'),
    L(52.8, 's1_kabir_noone', 'KABIR', 'Kauke dekhini.', "I didn't see anyone."),
    L(64.2, 's1_kabir_looking', 'KABIR', 'Ki dekhchhis?', 'What are you looking at?'),
    L(70.2, 's1_aditi_nothing', 'ADITI', 'Kichhu na. Chol, bari jai.', "Nothing. Let's go home."),
  ],
  cues: [{ at: 60.6, run: () => sound.low(6, 0.8) }],
  gates: [],
  start: (w) => {
    w.set.carZ = 0;
    w.set.dash = 1;
    w.set.lamps = 1;
  },
  direct: (t, w) => {
    const a = w.aditi;
    const k = w.kabir;
    rest(a);
    rest(k);
    // the car: slow in the mist, the wheel never quite still, the body over the joins in the road
    w.set.carZ = SPEED * t;
    const steer = wobble(t * 0.13, 4) * 0.06 + Math.sin(t * 0.21) * 0.025;
    w.set.steer = steer;
    w.set.carBob = wobble(t * 3.1, 7) * 0.004 + (Math.sin(t * 5.3) > 0.97 ? 0.006 : 0);
    w.set.fog = 0.055;
    w.set.rearMist = ramp(t, 56, 60.5);
    w.set.handprint = window4(t, 61, 63.2, 66, 69.5) * 0.95;
    seat(k, carAt(w, SEAT.kabir.x, SEAT.kabir.y, SEAT.kabir.z), 0, SEAT.seatH);
    seat(a, carAt(w, SEAT.aditi.x, SEAT.aditi.y, SEAT.aditi.z), 0, SEAT.seatH);
    a.fp = true;
    a.fear = 0.35;
    a.breathRate = 0.3;
    k.breathRate = 0.22;
    drive(w, k, steer);

    // who looks where
    const road = carAt(w, -0.4, 1.15, 22);
    const herHead = carAt(w, SEAT.aditi.x, 1.3, SEAT.aditi.z + 0.05);
    const glanceAt = window4(t, 9.2, 9.7, 11, 11.6) + window4(t, 15.8, 16.3, 17.6, 18.2) + window4(t, 27.9, 28.3, 30.5, 31.2) + window4(t, 40.6, 41, 42.6, 43.2) + window4(t, 64.1, 64.5, 66.8, 67.4);
    k.look = glanceAt > 0.5 ? herHead : road;
    k.lean = 0.06;

    const kHead = carAt(w, SEAT.kabir.x, 1.33, SEAT.kabir.z + 0.05);
    const ahead = carAt(w, 0.3, 1.05, 18);
    const lap = carAt(w, SEAT.aditi.x, 0.62, 0.0);
    const sideWin = carAt(w, 1.6, 1.12, 0.1);
    const looks: [number, THREE.Vector3][] = [
      [0, ahead], [10.4, kHead], [12.3, lap], [16.6, kHead], [19.3, sideWin], [27.6, ahead], [29.6, kHead], [34, ahead],
      [41.6, kHead], [45.6, ahead], [51, kHead], [54.6, ahead], [69.6, ahead], [70.4, lap], [73, ahead],
    ];
    let look = ahead;
    for (const [at, p] of looks) if (t >= at) look = p;
    a.look = look;
    a.lean = t > 70 && t < 73 ? 0.12 : 0;

    // she looks back: turning in her seat, leaning between the headrests
    const back = ramp(t, 56.4, 59.4) * (1 - ramp(t, 68.4, 69.6));
    if (back > 0) {
      a.yaw = -0.55 * back;
      a.look = carAt(w, REAR_GLASS.x, REAR_GLASS.y, REAR_GLASS.z);
      a.fear = 0.35 + 0.4 * back;
      a.breathRate = 0.3 + back * 0.15;
    }

    w.black = 1 - ramp(t, 2, 5) + ramp(t, 77.5, 79.4);
    card(w, t, 2.6, 6.6, '3:20 AM', 'North Kolkata');
    card(w, t, 79.6, 84.6, 'KOLKATA — 4:07 AM', undefined, 'place');

    // the shots: mostly through her eyes
    if (t < 7) {
      // the car comes up the lane out of the mist, its lamps first
      shot(w, V(4.1, 1.15, 63), carAt(w, 0, 0.9, 0), 34, undefined, 0);
    } else if (t >= 34 && t < 40) {
      // alongside, the lamps passing over the roof
      const s = (t - 34) / 6;
      shot(w, carAt(w, -3.3, 1.45 + s * 0.3, 5.5 - s * 3.5), carAt(w, 0, 0.95, 0.2), 34, undefined, 0);
    } else if (back > 0.02 && t < 69.5) {
      // over the seat to the back glass (her eyes, the head turned further than the lens can follow)
      const eye = w.aditiEyes.eye;
      const glass = carAt(w, REAR_GLASS.x, REAR_GLASS.y, REAR_GLASS.z);
      const to = glass.lerp(carAt(w, HANDPRINT.x, HANDPRINT.y, HANDPRINT.z), ramp(t, 60.5, 64));
      const fwd = carAt(w, 0.25, 1.2, 4);
      shot(w, eye.clone().lerp(carAt(w, 0.1, 1.3, -0.52), back), fwd.lerp(to, back), 50 - 16 * ramp(t, 60.5, 66), to, 0.9);
    } else if (t >= 73) {
      // left behind: the tail lights going into the mist
      const z = SPEED * 73 - 7;
      shot(w, V(2.6, 1.3, z), carAt(w, 0, 0.9, 0), 36, undefined, 0);
    } else {
      eyes(w, 0, -0.04, 56);
    }
    w.lens.shake = a.fear * 0.004;

    // the car's sound: engine and tyres (quieter outside), the indicator never on
    const inside = w.lens.mode === 'eyes' || (back > 0.02 && t < 69.5);
    sound.bed('engine', inside ? 0.55 : 0.3, 0.25 + Math.sin(t * 0.21) * 0.03);
    sound.bed('road', inside ? 0.45 : 0.6);
    sound.bed('drone', ramp(t, 55, 60) * (1 - ramp(t, 68, 72)) * 0.8);
  },
};
