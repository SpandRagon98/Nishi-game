import { ease, ramp, window4, wobble } from '../../timeline';
import type { SceneDef } from '../engine';
import { SEAT, carAt } from '../sets/car';
import { GATE_Z, HOUSE_Z, NAV, PLAQUE, RAI_WALK } from '../sets/raibari';
import { sound } from '../sound';
import type { World } from '../world';
import { L, V, card, eyes, rest, seat, shot, stand, walk, yawTo } from './common';
import { drive } from './s1road';

/**
 * 6 · THE HOUSE OF SEVEN LOCKS. 5:47 PM. A village road at dusk between paddy and palms; the phone
 * on the dash stops following them, then loses the way. The road ends at a wall and an iron gate,
 * and behind it the house. Engine off. “This is it?” “Yes.” She gets out and goes to the gate. When
 * she touches the name on the pillar, bells ring inside the house, one after another, seven; the
 * gate opens on its own. Far inside, a child: “Ma… open the door.” A door slams. Chapter 2.
 */
const T = 26; // the car stops
const G = 34;
const D = 69;
const BELLS = [34.6, 35.55, 36.45, 37.4, 38.3, 39.25, 40.15];

const carZ = (t: number) => -120 * (1 - Math.min(1, t / T)) ** 2;
const toast = (w: World, text: string) => void (w.toast = { text, at: w.aditi.time });
const DOOR = V(0, 1.8, HOUSE_Z + 2.1);
const GATE = V(0, 1.4, GATE_Z);

export const S6: SceneDef = {
  n: 6,
  title: 'The House of Seven Locks',
  where: '5:47 PM · Kalsora, rural Bengal',
  set: 'raibari',
  duration: D,
  lines: [
    L(27.6, 's6_kabir_this', 'KABIR', 'Eta-i?', 'This is it?'),
    L(29.2, 's6_aditi_haan', 'ADITI', 'Haan.', 'Yes.'),
    L(46.6, 's6_kabir_inside', 'KABIR', 'Bhetore keu achhe?', 'Is someone inside?'),
    L(49.2, 's6_c_door', 'CHILD', 'Maa… dorja khol.', 'Ma… open the door.'),
    L(52.4, 's6_kabir_what', 'KABIR', 'Ki holo?', 'What is it?'),
    L(54.0, 's6_aditi_again', 'ADITI', 'Oi golata abar shunlam.', 'I heard that voice again.'),
  ],
  cues: [
    { at: 26.3, run: () => sound.engineOff() },
    { at: 30.6, run: () => sound.carDoor(false, 0.5) },
    { at: 37.6, run: () => sound.carDoor(false, -0.4) },
    { at: 38.6, run: () => sound.carDoor(true, -0.4) },
    ...BELLS.map((at, i) => ({ at, run: () => sound.bell([-0.5, 0.3, -0.2, 0.55, -0.6, 0.1, 0][i], 1 - i * 0.025, 0.8 + i * 0.03) })),
    { at: 41.2, run: () => sound.gate() },
    { at: 56.8, run: () => sound.slam() },
  ],
  gates: [
    {
      at: G,
      objective: 'APPROACH THE ENTRANCE',
      steps: [
        { id: 'gate', label: 'Walk up to the gate', ordered: true },
        { id: 'walls', label: 'Look along the boundary wall', ordered: true },
        { id: 'courtyard', label: 'Look through the bars into the courtyard', ordered: true },
        { id: 'plaque', label: 'Read the name on the pillar', ordered: true },
      ],
    },
  ],
  walk: RAI_WALK,
  interact: [
    {
      id: 'walls',
      at: V(-5.5, 1.4, GATE_Z - 0.3),
      reach: 2.6,
      label: 'Look along the wall',
      when: (w) => w.done.has('gate') && !w.done.has('walls'),
      act: (w, x) => (toast(w, 'Lime plaster, black with damp. Moss to the knee.'), x.complete('walls')),
    },
    {
      id: 'courtyard',
      at: GATE.clone(),
      reach: 2.2,
      label: 'Look through the bars',
      when: (w) => w.done.has('walls') && !w.done.has('courtyard'),
      act: (w, x) => (toast(w, 'Weeds through the flagstones. Every shutter closed.'), x.complete('courtyard')),
    },
    {
      id: 'plaque',
      at: PLAQUE.clone(),
      reach: 1.7,
      label: 'Touch the plaque',
      when: (w) => w.done.has('courtyard') && !w.done.has('plaque'),
      act: (_, x) => x.complete('plaque'),
    },
  ],
  start: (w) => {
    Object.assign(w.set, { carZ: carZ(0), lamps: 1, dash: 1, gate: 0, frontDoor: 0.55, nav: 0, navLost: 0, doorL: 0 });
  },
  direct: (t, w, dt, x) => {
    const a = w.aditi;
    const k = w.kabir;
    const s = w.set;
    const play = w.mode === 'play';
    rest(k);
    if (!play) rest(a);
    else a.handR = a.handL = null;
    a.fp = true;
    a.fear = 0.3;
    const d = w.done;

    // the car up the road and to a stop; its lamps and the engine off at the gate
    const moving = t < T;
    s.carZ = carZ(t);
    const steer = moving ? wobble(t * 0.13, 4) * 0.05 : 0;
    s.steer = steer;
    s.carBob = moving ? wobble(t * 3.1, 7) * 0.006 * (1 - t / T) : 0;
    s.lamps = 1 - ramp(t, 26.3, 26.8);
    s.dash = 1 - ramp(t, 26.3, 27);
    s.doorL = -1.05 * ramp(t, 30.7, 31.4);
    s.fog = 0.036 - 0.016 * ramp(t, 15, 25);
    // the phone stops following them, then loses the way
    s.nav = Math.min(0.3 + t * 0.035, 0.3 + 13.5 * 0.035);
    s.navLost = t > 14.6 ? 1 : 0;
    // the house: its door ajar; the gate opens by itself; the door slams
    s.gate = 1.25 * ease(ramp(t, 41.4, 46.6));
    s.frontDoor = 0.55 * (1 - ramp(t, 56.75, 56.95));

    sound.bed('engine', moving ? 0.5 : t < 26.4 ? 0.3 : 0, 0.2 + 0.1 * (1 - t / T));
    sound.bed('road', moving ? 0.4 * (1 - t / T) + 0.1 : 0);
    sound.bed('dusk', 0.25 + 0.4 * ramp(t, 26, 31));
    sound.bed('wind', 0.2 + 0.15 * ramp(t, 40, 46));
    sound.bed('drone', 0.5 * ramp(t, 34, 41) + 0.3 * window4(t, 48.5, 49.5, 56, 58));

    // ── Kabir: drives, then sits looking at the house, then gets out and comes up behind her ──
    const house = DOOR.clone().setY(3);
    if (t < 37.6) {
      seat(k, carAt(w, SEAT.kabir.x, SEAT.kabir.y, SEAT.kabir.z), 0, SEAT.seatH);
      if (t < 26.6) drive(w, k, steer);
      k.look = t < 26.6 ? carAt(w, -0.4, 1.15, 20) : t > 27.2 && t < 29 ? carAt(w, SEAT.aditi.x, 1.3, SEAT.aditi.z) : house;
      k.lean = 0.06 + (t > 26.6 ? 0.08 : 0);
      k.breathRate = 0.22;
    } else {
      const her = play ? w.player.pos : a.pos;
      const behind = V(her.x - 0.9, 0, her.z - 1.3);
      const out = V(carAt(w, -1.15, 0, 0).x, 0, 0.1);
      k.sit = 1 - ramp(t, 37.6, 38.4);
      if (t < 38.4) {
        k.pos.copy(carAt(w, SEAT.kabir.x, SEAT.kabir.y, SEAT.kabir.z)).lerp(out, ramp(t, 37.6, 38.4));
        k.pos.y = 0;
        k.yaw = -Math.PI / 2;
      } else walk(k, t, [[38.4, out.x, out.z], [42.6, behind.x, behind.z]]);
      if (t > 42.6) k.yaw = yawTo(k.pos, t > 51.8 && t < 55.6 ? her : DOOR);
      k.look = t > 51.8 && t < 55.6 ? V(her.x, 1.5, her.z) : house;
      k.fear = 0.2 + 0.4 * ramp(t, 49, 51) + 0.3 * ramp(t, 56.8, 57.2);
    }

    if (play) {
      a.sit = 0;
      a.fear = 0.35;
      if (!d.has('gate') && w.player.pos.distanceTo(V(0, 0, GATE_Z - 1.2)) < 2.6) {
        toast(w, 'Shut. No lock on it, only rust holding it.');
        x.complete('gate');
      }
      return;
    }

    w.black = 1 - ramp(t, 0.4, 3.2) + ramp(t, 57.3, 57.9);
    card(w, t, 1.2, 5.6, '5:47 PM', 'Kalsora · Rural Bengal');
    card(w, t, 59, 67.4, 'CHAPTER 2\nTHE HOUSE OF SEVEN LOCKS', 'Some doors are locked to keep people out. Others are locked to keep memories inside.', 'chapter');

    // ── in the car ──
    if (t < 31.3) {
      seat(a, carAt(w, SEAT.aditi.x, SEAT.aditi.y, SEAT.aditi.z), 0, SEAT.seatH);
      a.fear = 0.25 + 0.2 * ramp(t, 14, 16) + 0.15 * ramp(t, 20, 26);
      a.breathRate = 0.28;
      const nav = carAt(w, NAV.x, NAV.y, NAV.z);
      const ahead = carAt(w, 0.2, 1.1, 20);
      const kHead = carAt(w, SEAT.kabir.x, 1.33, SEAT.kabir.z + 0.05);
      a.look = t > 11.6 && t < 16.4 ? nav : t > 27.4 && t < 28.6 ? kHead : t > 16.4 && t < 26 ? ahead.clone().lerp(house, ramp(t, 19, 24)) : t >= 26 ? house : ahead;
      if (t > 30.4) {
        // her hand to the door handle
        a.handR = { at: carAt(w, 0.66, 0.92, 0.12), pole: V(1, -1, -0.3).normalize(), fingers: V(0, 0, 1), palm: V(1, 0, 0) };
        a.gripR = { grip: 'clutch' };
      }
      if (t < 7.6) {
        // dusk over the paddy: the car comes up the road with its lamps on
        shot(w, V(-5.2, 2.0, -64), carAt(w, 0, 0.9, 0), 32, undefined, 0);
      } else if (t > 12.3 && t < 16.2) {
        // the map on the dash: the dot stops; then “No GPS signal”
        const p = carAt(w, NAV.x, NAV.y, NAV.z);
        shot(w, carAt(w, 0.3, 1.24, 0.28), p, 30, p, 1.0);
      } else eyes(w, 0, -0.03, 56);
      w.lens.shake = moving ? 0.0012 : 0;
      return;
    }

    // ── she gets out and walks to the gate (from outside: she is seen) ──
    if (t < G) {
      a.fp = false;
      const door = V(carAt(w, 1.15, 0, 0.1).x, 0, 0.15);
      if (t < 32.3) {
        a.sit = 1 - ramp(t, 31.3, 32.3);
        a.seatH = SEAT.seatH;
        a.pos.copy(carAt(w, SEAT.aditi.x, SEAT.aditi.y, SEAT.aditi.z)).lerp(door, ramp(t, 31.3, 32.3));
        a.pos.y = (1 - ramp(t, 31.3, 32.3)) * SEAT.aditi.y;
        a.yaw = Math.PI / 2 * (1 - ramp(t, 31.9, 32.4));
      } else walk(a, t, [[32.3, door.x, door.z], [34, 2.2, 2.9]]);
      a.look = house;
      shot(w, V(6.2, 1.55, 6.8), V(2.2, 1.15, 0.9), 40, V(2.4, 1.1, 1.2), 0.4);
      return;
    }

    // ── the bells; the gate; the child; the door ──
    // where she stood when she touched the plaque (or, before she has played it, where the walk left her)
    // and she steps back from the gate as the bells start, to see the whole of it
    const from = d.has('plaque') ? w.player.pos : V(2.2, 0, 2.9);
    stand(a, from.clone().lerp(V(0.9, 0, 10.2), ease(ramp(t, 34.2, 38.4))), 0);
    a.yaw = yawTo(a.pos, DOOR);
    const kHead = V(k.pos.x, 1.6, k.pos.z);
    a.look = t < 41.2 ? house : t < 46.4 ? GATE.clone().setY(1.2) : t > 52.2 && t < 55.8 ? kHead : DOOR;
    a.fear = 0.35 + 0.3 * ramp(t, 34.6, 40) + 0.25 * ramp(t, 49, 51) + 0.1 * ramp(t, 56.8, 57.1);
    a.breathRate = 0.3 + a.fear * 0.2;
    eyes(w, 0, 0, 54 - 6 * ramp(t, 46, 56));
    w.lens.shake = 0.0015 + a.fear * 0.002 + 0.006 * window4(t, 56.8, 56.85, 57.0, 57.3);
    void dt;
  },
};
