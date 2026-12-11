import { ramp, window4 } from '../../timeline';
import type { SceneDef } from '../engine';
import { FLAT } from '../sets/flat';
import { sound } from '../sound';
import type { World } from '../world';
import { L, V, card, dirOf, eyes, goal, local, rest, seat, shot, stand, walk, yawTo } from './common';
import { FLAT_WALK, nightBeds, routeTo, timed } from './flat';

/**
 * 5 · SITE NUMBER TWO. 9:18 AM, the next morning. Kabir asleep sitting up on the sofa. She takes the
 * transfer apart at the workstation until the researcher's voice comes clear of the noise: “Rai
 * Bari… Kalsora… Site Two.” and “All further investigations have been suspended.” She writes it
 * down. Meera calls: she has found the house. Seven people, one night, seven doors locked from the
 * inside; her mother's name in the files. A new place on the map. She wakes Kabir; they leave.
 */
const G1 = 8;
const RING = G1 + 8;
const G2 = RING + 1.5;
const C = G2 + 0.6; // the call connects
const END = C + 39;
const G3 = END + 7.8;
const D = G3 + 3.5;
const DESK = V(3.0, 0, -2.0);
const KABIR = V(-2.62, 0, 2.5);

const meeraLines = [
  L(C + 0.6, 's5_meera_found', 'MEERA', undefined, 'Aditi, I found the house.', 'phone'),
  L(C + 2.9, 's5_aditi_where', 'ADITI', undefined, 'Where?'),
  L(C + 4.2, 's5_meera_estate', 'MEERA', undefined, 'An old zamindar estate, in a village called Kalsora. The property was abandoned in 1999.', 'phone'),
  L(C + 11.2, 's5_aditi_what', 'ADITI', undefined, 'What happened there?'),
  L(C + 13.0, 's5_meera_seven', 'MEERA', undefined, 'Seven people disappeared in one night.', 'phone'),
  L(C + 16.0, 's5_meera_police', 'MEERA', undefined, 'The police report says they found all seven doors locked from the inside. Nobody could explain how the family disappeared.', 'phone'),
  L(C + 24.2, 's5_aditi_shunya', 'ADITI', undefined, 'And Project Shunya?'),
  L(C + 26.0, 's5_meera_records', 'MEERA', undefined, "Their records mention the estate. There's something else.", 'phone'),
  L(C + 30.0, 's5_meera_mother', 'MEERA', undefined, "Your mother's name appears in the investigation files.", 'phone'),
  L(C + 33.6, 's5_meera_alone', 'MEERA', undefined, "Aditi, I don't think you should go there alone.", 'phone'),
  L(C + 36.4, 's5_aditi_wont', 'ADITI', undefined, "I won't."),
  L(C + 37.6, 's5_aditi_kabir', 'ADITI', undefined, "Kabir's coming with me."),
];

const phoneAtEar = (w: World) => {
  const a = w.aditi;
  a.propR = 'phone';
  // at her right ear, wherever her head is turned (last frame's head and gaze)
  const e = w.aditiEyes;
  const g = V(e.gaze.x, 0, e.gaze.z).normalize();
  const right = V(-g.z, 0, g.x);
  const ear = e.head.clone().addScaledVector(right, 0.1).addScaledVector(g, -0.03).add(V(0, -0.05, 0));
  a.handR = goal(ear, right.clone().add(V(0, -1, 0)).normalize(), V(0, 1, 0).addScaledVector(g, 0.2).normalize(), right.clone().negate());
  a.gripR = { grip: 'phone' };
};

export const S5: SceneDef = {
  n: 5,
  title: 'Site Number Two',
  where: '9:18 AM · The flat, next morning',
  set: 'flat',
  duration: D,
  lines: meeraLines,
  cues: [
    { at: G1 + 2.8, run: () => sound.scribble() },
    { at: G1 + 4.2, run: () => sound.scribble() },
    { at: G1 + 5.6, run: () => sound.scribble() },
    { at: RING, run: () => sound.ring() },
    { at: RING + 1.4, run: () => sound.ring() },
    { at: C, run: () => sound.whoosh() },
    { at: END, run: () => sound.ui() },
    { at: G3 + 0.6, run: () => sound.door(true) },
  ],
  gates: [
    {
      at: G1,
      objective: 'ANALYSE THE RECORDING',
      steps: [
        { id: 'open', label: 'Open the transfer on the workstation', ordered: true },
        { id: 'filter', label: 'Filter out the rumble and the hiss', ordered: true },
        { id: 'noise', label: 'Reduce the mains hum', ordered: true },
        { id: 'find', label: 'Find the damaged section and play it', ordered: true },
        { id: 'listen', label: 'Listen to it through, clean', ordered: true },
      ],
    },
    { at: G2, objective: 'ANSWER THE CALL', steps: [{ id: 'answer', label: 'Answer Meera  (E)' }] },
    {
      at: G3,
      objective: 'TRAVEL TO RAI BARI',
      steps: [
        { id: 'wake', label: 'Wake Kabir', ordered: true },
        { id: 'leave', label: 'Leave the flat', ordered: true },
      ],
    },
  ],
  walk: FLAT_WALK,
  interact: [
    {
      id: 'open',
      at: FLAT.screen,
      reach: 1.8,
      label: 'Open the transfer',
      when: (w) => w.t < G2 && !w.daw && !w.done.has('listen'),
      act: (w, x) => {
        w.daw = true;
        if (document.pointerLockElement) document.exitPointerLock();
        sound.ui();
        x.complete('open');
      },
    },
    {
      id: 'answer',
      at: FLAT.screen,
      anywhere: true,
      label: 'Answer Meera',
      when: (w) => w.t >= G2 - 0.01 && !w.done.has('answer'),
      act: (_, x) => x.complete('answer'),
    },
    {
      id: 'wake',
      at: V(KABIR.x, 1.0, KABIR.z),
      reach: 1.9,
      label: 'Wake Kabir',
      when: (w) => w.t >= G3 - 0.01 && !w.done.has('wake'),
      act: (w, x) => {
        w.toast = { text: 'Kabir. Get up. We are going.', at: w.aditi.time };
        x.complete('wake');
      },
    },
    {
      id: 'leave',
      at: FLAT.mainDoor,
      reach: 1.6,
      label: 'Leave for Rai Bari',
      when: (w) => w.done.has('wake') && !w.done.has('leave'),
      act: (_, x) => x.complete('leave'),
    },
  ],
  start: (w) => {
    Object.assign(w.set, { morning: 1, lights: 1, hall: 0, reelOn: 1, threaded: 1, takeup: 1, power: 1, playing: 0, studioDoor: 1.3, bolt: 1, bedDoor: 0.5, writing: 0, fan: 0 });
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
    a.fear = 0.15;
    const d = w.done;
    s.morning = 1;
    s.lights = 1;
    s.playing = w.daw ? 0.6 : 0;
    s.writing = d.has('listen') ? ramp(t, G1 + 2.4, G1 + 6.6) : 0;
    nightBeds(w, 0.6);
    sound.bed('fan', 0);

    // Kabir asleep sitting up on the sofa; he stirs when she says his name; awake once woken
    const woke = d.has('wake');
    seat(k, KABIR, Math.PI / 2, 0.42);
    k.lean = woke ? 0.05 : -0.28 + 0.12 * window4(t, C + 37.4, C + 38.2, C + 40, C + 42);
    k.breathRate = woke ? 0.25 : 0.14;
    k.breathDepth = woke ? 0.3 : 0.55;
    k.look = woke || window4(t, C + 37.6, C + 38.2, C + 40, C + 41) > 0.5 ? V(a.pos.x, 1.5, a.pos.z) : V(-1.4, 2.6, 2.5);
    k.handL = goal(local(k, 0.18, 0.5, 0.25), dirOf(k, 1, -0.5, 0), dirOf(k, 0, -0.3, 1), V(0, -1, 0));
    k.handR = goal(local(k, -0.18, 0.5, 0.25), dirOf(k, -1, -0.5, 0), dirOf(k, 0, -0.3, 1), V(0, -1, 0));
    if (woke) {
      // up, and behind her to the door
      const up = ramp(a.time, s.wokeAt ?? 0, (s.wokeAt ?? 0) + 1.5);
      if (s.wokeAt === undefined) s.wokeAt = a.time;
      k.sit = 1 - up;
      k.handL = k.handR = null;
      if (up >= 1) {
        stand(k, k.pos, k.yaw);
        const p = w.player.pos;
        const to = V(p.x - k.pos.x, 0, p.z - k.pos.z);
        if (to.length() > 1.6 && dt > 0) k.pos.addScaledVector(to.normalize(), Math.min(to.length() - 1.6, 1.2 * dt));
        k.yaw = yawTo(k.pos, p);
      }
    }

    if (play) {
      if (w.call?.state === 'ringing') a.propR = null;
      if (t >= G2 - 0.01 && !d.has('answer')) {
        w.call = { who: 'Meera', secs: 0, alpha: 1, state: 'ringing' };
        // it keeps ringing until she answers
        if (s.ringAt === undefined || a.time - s.ringAt > 1.6) (s.ringAt = a.time), sound.ring();
      }
      return;
    }
    // the transfer stays up a moment once the voice is clear, then she turns to her notepad
    if (t < G1 || t > G1 + 2.2) w.daw = false;

    // the call: ringing (in her pocket), live, ended
    if (t >= RING && t < C) w.call = { who: 'Meera', secs: 0, alpha: ramp(t, RING, RING + 0.4), state: 'ringing' };
    else if (t >= C && t < END + 2.5) w.call = { who: 'Meera', secs: Math.max(0, t - C), alpha: 1 - ramp(t, END + 1.5, END + 2.5), state: t < END ? 'live' : 'ended' };
    else w.call = null;

    // ── morning: the light through the high window; she sits back down at the desk ──
    if (t < G1) {
      w.black = 1 - ramp(t, 0.4, 3);
      card(w, t, 0.8, 5.2, '9:18 AM', 'The next morning');
      stand(a, V(1.25, 0, -1.6), yawTo(V(1.25, 0, -1.6), FLAT.screen));
      walk(a, t, [[3.2, 1.25, -1.6], [7.4, DESK.x - 0.2, DESK.z]]);
      a.look = t < 3.2 ? V(-1.4, 1.0, 2.5) : FLAT.screen.clone();
      eyes(w, 0, 0, 56);
      return;
    }

    // ── she writes it down ──
    if (t < RING) {
      const from = d.has('open') ? w.player.pos : DESK;
      walk(a, t, timed(routeTo(from, DESK), G1, 1.2));
      if (t > G1 + 1.2 || !d.has('open')) a.yaw = Math.PI / 2;
      a.lean = 0.3 * ramp(t, G1 + 1.6, G1 + 2.3);
      a.look = FLAT.pad.clone();
      const k2 = (t - G1) * 9;
      const wr = ramp(t, G1 + 2.4, G1 + 6.6);
      a.handR = goal(V(FLAT.pad.x - 0.06 + 0.025 * Math.sin(k2 * 0.7), FLAT.pad.y + 0.05, FLAT.pad.z - 0.12 + 0.06 * wr), dirOf(a, -1, -0.6, -0.2), dirOf(a, 0, -0.5, 1), V(0, -1, 0));
      a.gripR = { grip: 'pinch' };
      if (t > G1 + 2.2 && t < G1 + 7) {
        const pad = FLAT.pad.clone().add(V(0, 0, 0.02));
        shot(w, pad.clone().add(V(-0.07, 0.46, -0.09)), pad.clone().add(V(0.02, 0, -0.03)), 36, pad, 0.6);
      } else eyes(w, 0, 0, 54);
      return;
    }

    // ── Meera ──
    if (t < END + 3) {
      const past = Math.max(0, t - C);
      walk(a, t, [[C + 3, DESK.x, DESK.z], [C + 12, 1.3, -1.5], [C + 20, 0.25, -1.0], [C + 35, 0.15, -0.2]]);
      if (t < C + 3) a.yaw = Math.PI / 2;
      if (t >= C - 0.4) phoneAtEar(w);
      a.look = past < 3 ? V(4.1, 2.3, -4.0) : past < 20 ? null : past < 36.5 ? V(-0.8, 1.45, 3.5) : V(KABIR.x, 1.1, KABIR.z);
      a.fear = 0.15 + 0.35 * ramp(t, C + 13, C + 16) + 0.15 * ramp(t, C + 30, C + 32);
      eyes(w, 0, 0, 54);
      return;
    }

    // ── a new place ──
    card(w, t, END + 2.6, END + 7.6, 'THE HOUSE OF SEVEN LOCKS', 'Rai Bari — Kalsora, Rural Bengal', 'discover');
    stand(a, V(0.15, 0, -0.2), yawTo(V(0.15, 0, -0.2), KABIR));
    a.look = V(KABIR.x, 1.1, KABIR.z);
    eyes(w, 0, 0, 54);
    if (t >= G3 - 0.01) {
      // out of the door; black
      a.pos.copy(w.player.pos);
      a.yaw = Math.PI;
      a.look = V(0, 1.4, -8);
      w.black = ramp(t, G3 + 0.4, G3 + 3);
      s.mainDoor = ramp(t, G3 + 0.6, G3 + 1.8) * 1.5;
      s.bolt = 1 - ramp(t, G3 + 0.2, G3 + 0.6);
    }
    void x;
  },
};
