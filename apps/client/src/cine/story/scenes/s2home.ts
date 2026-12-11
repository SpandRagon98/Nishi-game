import * as THREE from 'three';
import { ramp, track } from '../../timeline';
import type { Act, Interactable, SceneDef } from '../engine';
import { FLAT, deckAt } from '../sets/flat';
import { sound } from '../sound';
import type { World } from '../world';
import { L, V, card, carry, eyes, goal, local, dirOf, rest, shot, stand, walk, yawTo } from './common';
import { FLAT_WALK, kabirKitchen, looks, nightBeds, routeTo, sees, timed } from './flat';

/**
 * 2 · SAFE AT HOME. 4:31 AM. Kabir lets them into her flat and bolts the door behind them; he goes
 * for water. She walks her own rooms (the photograph on the shelf, her phone's calls, her notes) and
 * finds the deck in the studio, takes the reel out of her bag. Kabir sees the label: her name is on
 * it. She mounts the reel, threads it, switches the deck on and presses PLAY.
 */
const G1 = 18;
const G2 = 38;
const D = 42.5;
const MARK = V(3.18, 0, -2.25);

function deckStep(id: string, prev: string | null, at: THREE.Vector3, label: string, act: (w: World, x: Act) => void): Interactable {
  return {
    id,
    at,
    reach: 1.5,
    label,
    when: (w) => w.done.has('reel') && w.t >= G2 - 0.01 && (!prev || w.done.has(prev)) && !w.done.has(id),
    act: (w, x) => {
      act(w, x);
      x.complete(id);
    },
  };
}

export const S2: SceneDef = {
  n: 2,
  title: 'Safe at Home',
  where: '4:31 AM · Aditi’s flat, Bhowanipore',
  set: 'flat',
  duration: D,
  lines: [
    L(10.1, 's2_kabir_sit', 'KABIR', 'Tui bosh. Ami jol niye aschhi.', "Sit down. I'll get you some water."),
    L(25.2, 's2_kabir_what', 'KABIR', 'Eta ki?', "What's that?"),
    L(26.9, 's2_aditi_station', 'ADITI', 'Station theke peyechhi.', 'I found it at the station.'),
    L(29.1, 's2_kabir_brought', 'KABIR', 'Eta niye eshechhis?', 'You brought it back with you?'),
    L(32.6, 's2_kabir_name', 'KABIR', 'Tor naam ekhane keno?', 'Why is your name on it?'),
    L(35.4, 's2_aditi_find', 'ADITI', 'Setai jante chai.', "That's what I want to find out."),
  ],
  extra: [
    L(0, 's2_aditi_photo', 'ADITI', 'Amader shesh chhobi…', 'Our last photograph…'),
    L(0, 's2_aditi_call', 'ADITI', 'Kol-ta kothay gelo?', 'Where did the call go?'),
  ],
  cues: [
    { at: 1.8, run: () => sound.lock(0, 0.7) },
    { at: 2.4, run: () => sound.door(true) },
    { at: 8.1, run: () => sound.door(false, 0) },
    { at: 9.1, run: () => sound.lock(0, 1) },
    { at: 30.9, run: () => sound.clunk() },
  ],
  gates: [
    {
      at: G1,
      objective: 'EXAMINE THE RECORDING',
      steps: [
        { id: 'find', label: 'Find the reel-to-reel player', ordered: true },
        { id: 'reel', label: 'Take the reel from your bag', ordered: true },
      ],
    },
    {
      at: G2,
      objective: 'PLAY THE RECORDING',
      steps: [
        { id: 'spindle', label: 'Mount the reel on the left spindle', ordered: true },
        { id: 'thread', label: 'Thread the tape past the heads', ordered: true },
        { id: 'takeup', label: 'Fix the tape to the empty take-up reel', ordered: true },
        { id: 'power', label: 'Switch the deck on', ordered: true },
        { id: 'play', label: 'Press PLAY', ordered: true },
      ],
    },
  ],
  walk: FLAT_WALK,
  interact: [
    ...looks(),
    {
      id: 'reel',
      at: FLAT.bag,
      label: 'Take the reel from your bag',
      when: (w) => w.done.has('find') && !w.done.has('reel'),
      act: (_, x) => {
        sound.ui();
        x.complete('reel');
      },
    },
    deckStep('spindle', null, deckAt(-0.11, 0.31, 0.13), 'Mount the reel on the spindle', () => sound.clunk()),
    deckStep('thread', 'spindle', deckAt(0, 0.13, 0.14), 'Thread the tape past the heads', () => sound.ui()),
    deckStep('takeup', 'thread', deckAt(0.11, 0.31, 0.13), 'Fix the tape to the take-up reel', () => sound.ui()),
    deckStep('power', 'takeup', deckAt(0.17, 0.05, 0.12), 'Switch the deck on', () => (sound.clunk(), sound.buzz(0.15))),
    deckStep('play', 'power', deckAt(0.035, 0.05, 0.12), 'Press PLAY', () => sound.clunk()),
  ],
  start: (w) => {
    w.set.lights = 1;
    w.set.hall = 1;
    w.set.bolt = 0;
    w.set.bedDoor = 0.5;
  },
  direct: (t, w, dt, x) => {
    const a = w.aditi;
    const k = w.kabir;
    const s = w.set;
    const play = w.mode === 'play';
    rest(k);
    if (!play) rest(a);
    else {
      a.handR = a.handL = null;
      a.propR = a.propL = null;
    }
    a.fp = true;
    a.fear = 0.2;
    a.breathRate = 0.28;
    const d = w.done;

    // the set's state follows the story so far
    s.mainDoor = track(t, [[2.3, 0], [3.4, 1.55], [7.9, 1.55], [8.8, 0]]);
    s.bolt = ramp(t, 9.0, 9.35);
    s.studioDoor = 1.35;
    s.bagReel = d.has('reel') ? 0 : 1;
    s.reelDesk = t >= 30.8 && !d.has('spindle') ? 1 : 0;
    s.reelOn = d.has('spindle') ? 1 : 0;
    s.threaded = d.has('thread') ? 1 : 0;
    s.takeup = d.has('takeup') ? 1 : 0;
    s.power = d.has('power') ? 1 : 0;
    s.playing = d.has('play') ? Math.min(1, 0.2 + ramp(t, G2, G2 + 1.2)) : 0;
    s.lights = 1;
    s.fan = 1;
    nightBeds(w);
    sound.bed('hiss', s.playing * 0.5);

    if (play) {
      // she walks her flat; finding the deck is looking at it from close by
      if (!d.has('find') && sees(w, FLAT.deck.clone().setY(0.95), 2.4)) x.complete('find');
      if (d.has('reel') && !d.has('spindle')) {
        a.propR = 'reel';
        carry(a, 1.02, 0.3);
        a.gripR = { grip: 'reel' };
        a.handL = null;
      }
      if (t < G2) kabirKitchen(k);
      else {
        k.pos.set(1.05, 0, -1.6);
        k.yaw = yawTo(k.pos, w.player.pos);
        k.look = V(w.player.pos.x, 1.4, w.player.pos.z);
        k.propR = 'glass';
        k.handR = goal(local(k, -0.17, 1.0, 0.22), dirOf(k, -1, -0.6, -0.4), dirOf(k, 0, 0, 1), V(0, 1, 0).add(dirOf(k, 1, 0, 0)).normalize());
        k.gripR = { grip: 'clutch' };
      }
      return;
    }

    // ── the entry: the landing, the door, Kabir bolts it behind them ──
    if (t < G1) {
      w.black = 1 - ramp(t, 3.4, 5.4);
      card(w, t, 0.6, 4.2, '4:31 AM', 'Aditi’s flat · Bhowanipore, Kolkata');
      walk(a, t, [[3.4, 0, -7.3], [7.0, 0.05, -4.7], [8.0, -0.3, -4.35]]);
      if (t < 3.4) a.yaw = 0;
      if (t > 7.4) a.yaw = Math.PI - 0.15;
      walk(k, t, [[4.0, 0, -7.7], [7.4, 0, -5.85]]);
      if (t > 7.4 && t < 11) k.yaw = Math.PI;
      if (t >= 11) walk(k, t, [[11, 0, -5.85], [12.4, 0.3, -4.5], [14.6, 0.15, -0.6], [16.0, 1.7, 1.3], [17.6, 4.4, 2.6], [18, FLAT.kitchen.x, FLAT.kitchen.z]]);
      if (t < 2.3) a.look = V(0, 1.3, -6.2);
      else if (t < 7.5) a.look = V(0, 1.45, 0);
      else a.look = k.pos.clone().setY(1.6);
      // her hand on the door as it swings
      if (t > 2.0 && t < 3.2) {
        a.handR = goal(V(0.25, 1.1, -6.15 + ramp(t, 2.3, 3.2) * 0.4), dirOf(a, -1, -0.5, -0.5), dirOf(a, 0, 0.2, 1), dirOf(a, 0, 0, 1));
        a.gripR = { grip: 'flat' };
      }
      // he reaches back for the bolt
      if (t > 8.6 && t < 9.6) {
        k.handR = goal(V(0.36, 1.12, -6.1), dirOf(k, -1, -0.5, -0.4), dirOf(k, -1, 0, 0), dirOf(k, 0, 0, 1));
        k.gripR = { grip: 'pinch' };
      }
      if (t > 9.6 && t < 11) k.look = V(a.pos.x, 1.55, a.pos.z);
      eyes(w, 0, -0.03, 58);
      return;
    }

    // ── to the deck with the reel; Kabir comes in with the water and sees the label ──
    const route = timed(routeTo(w.player.pos, MARK), G1, 5);
    walk(a, t, route);
    const there = t >= route[route.length - 1][0];
    if (there) a.yaw = yawTo(MARK, FLAT.deck);
    a.propR = t < 30.8 ? 'reel' : null;
    if (t < 30.8) {
      carry(a, 1.02, 0.3);
      a.gripR = { grip: 'reel' };
      a.handL = null;
    }
    walk(k, t, [[18.5, FLAT.kitchen.x, FLAT.kitchen.z], [19.4, 4.3, 2.6], [21.4, 1.6, 1.2], [22.6, 0.15, 0.3], [24.0, 0.2, -1.45], [24.9, 1.05, -1.6]]);
    k.propR = 'glass';
    k.handR = goal(local(k, -0.17, 1.0, 0.22), dirOf(k, -1, -0.6, -0.4), dirOf(k, 0, 0, 1), V(0, 1, 0).add(dirOf(k, 1, 0, 0)).normalize());
    k.gripR = { grip: 'clutch' };
    if (t > 24.9) k.yaw = yawTo(k.pos, a.pos);
    k.look = t > 24.6 ? (t > 30.5 && t < 36 ? V(3.62, 0.8, -3.0) : V(a.pos.x, 1.55, a.pos.z)) : null;
    const kHead = V(k.pos.x, 1.62, k.pos.z);
    if (t < 25) a.look = there ? FLAT.deck.clone().setY(1.0) : null;
    else if (t < 30.2) a.look = kHead;
    else if (t < 36.5) a.look = V(3.62, 0.78, -3.0);
    else a.look = FLAT.deck.clone().setY(1.0);
    // she lays the reel on the desk
    if (t > 30.2 && t < 31) {
      a.propR = 'reel';
      a.handR = goal(V(3.62, 0.84 + (31 - t) * 0.15, -2.95), dirOf(a, -1, -0.8, -0.2), dirOf(a, 0, -0.6, 1), V(0, -1, 0));
      a.gripR = { grip: 'reel' };
    }
    if (t >= 31.2 && t < 36.4) {
      // the label, close: SUBJECT 047 — ADITI SEN
      const r = V(3.62, 0.79, -3.0);
      const label = r.clone().add(V(-0.045, 0, 0));
      shot(w, r.clone().add(V(-0.24, 0.27, 0.01)), label, 24 - ramp(t, 31.2, 36) * 5, label, 1.2);
    } else eyes(w, 0, 0, 56);
    if (t >= G2) {
      // PLAY: the reels turn; she steps back a little; black
      w.black = ramp(t, G2 + 1.2, G2 + 3.8);
      a.lean = -0.05;
    }
    stand(k, k.pos, k.yaw);
    void dt;
  },
};
