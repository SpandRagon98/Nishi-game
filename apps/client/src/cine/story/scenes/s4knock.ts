import { ramp, window4, wobble } from '../../timeline';
import type { SceneDef } from '../engine';
import type { World } from '../world';
import { FLAT, PRINTS } from '../sets/flat';
import { sound } from '../sound';
import { L, V, eyes, rest, seat, shot, walk, yawTo } from './common';
import { FLAT_WALK, follow, nightBeds } from './flat';

/**
 * 4 · THE THIRD KNOCK. Two knocks at the front door. Kabir: “Who's there?” Something small runs
 * through the flat; the lights die; a child whispers close to her ear: “I'm still here.” When the
 * lights come back the studio door stands open and the reel is gone from the deck: small bare
 * footprints run from the studio down the hall to the front door, and stop. She goes to look. No
 * chase: the flat only creaks and settles around her.
 */
const G = 27;
const D = 33;

const toast = (w: World, text: string) => void (w.toast = { text, at: w.aditi.time });
const MID = PRINTS[Math.floor(PRINTS.length * 0.55)];
const LAST = PRINTS[PRINTS.length - 1];

export const S4: SceneDef = {
  n: 4,
  title: 'The Third Knock',
  where: '5:06 AM · The flat',
  set: 'flat',
  duration: D,
  lines: [
    L(6.4, 's4_kabir_whos', 'KABIR', 'Ke okhane?', "Who's there?"),
    L(12.6, 's4_c_still', 'CHILD', 'Ami ekhono ekhane achhi.', "I'm still here.", 'whisper'),
    L(16.8, 's4_kabir_aditi', 'KABIR', 'Aditi!', 'Aditi!'),
    L(22.2, 's4_kabir_tape', 'KABIR', 'Aditi… oi station theke tui shudhu tape-ta niye ashishni.', "Aditi… you didn't just bring the tape back from that station."),
  ],
  cues: [
    { at: 3.0, run: () => sound.knock(-0.35, 1, true) },
    { at: 3.85, run: () => sound.knock(-0.35, 1, true) },
    { at: 9.0, run: () => sound.childRun(0.7, -0.7, 9, 0.15, 0.8) },
    { at: 11.0, run: () => sound.lightsOut() },
    { at: 15.5, run: () => sound.buzz(0.4) },
  ],
  gates: [
    {
      at: G,
      objective: 'INVESTIGATE THE HALLWAY',
      steps: [
        { id: 'reel', label: 'Pick up the reel', ordered: true },
        { id: 'torch', label: 'Turn on your torch  (F)', ordered: true },
        { id: 'door', label: 'Look at the studio door', ordered: true },
        { id: 'prints', label: 'Examine the footprints', ordered: true },
        { id: 'entrance', label: 'Go to the front door', ordered: true },
        { id: 'lock', label: 'Check the lock', ordered: true },
      ],
    },
  ],
  walk: FLAT_WALK,
  interact: [
    {
      id: 'reel',
      at: FLAT.reelFloor.clone().setY(0.05),
      reach: 1.9,
      label: 'Pick up the reel',
      when: (w) => !w.done.has('reel'),
      act: (_, x) => (sound.ui(), x.complete('reel')),
    },
    {
      id: 'door',
      at: V(0.7, 1.1, -1.0),
      reach: 1.6,
      label: 'Look at the door',
      when: (w) => w.done.has('torch') && !w.done.has('door'),
      act: (w, x) => {
        toast(w, 'The latch is up. It was opened from inside the studio.');
        sound.creak(0.2);
        x.complete('door');
      },
    },
    {
      id: 'prints',
      at: V(MID.x, 0.05, MID.z),
      reach: 2.0,
      label: 'Crouch and look at the prints',
      when: (w) => w.done.has('door') && !w.done.has('prints'),
      act: (w, x) => {
        toast(w, 'Small. Bare feet. Still wet.');
        x.complete('prints');
      },
    },
    {
      id: 'lock',
      at: FLAT.lock,
      reach: 1.3,
      label: 'Check the bolt',
      when: (w) => w.done.has('entrance') && !w.done.has('lock'),
      act: (w, x) => {
        toast(w, 'Bolted. From the inside.');
        sound.lock(0, 0.35);
        x.complete('lock');
      },
    },
  ],
  start: (w) => {
    Object.assign(w.set, { lights: 1, hall: 1, reelOn: 1, threaded: 1, takeup: 1, power: 1, playing: 0, studioDoor: 0, bolt: 1, bedDoor: 0.5, prints: 0 });
  },
  direct: (t, w, dt, x) => {
    const a = w.aditi;
    const k = w.kabir;
    const s = w.set;
    const play = w.mode === 'play';
    rest(k);
    if (!play) rest(a);
    else a.handR = a.handL = null;
    const d = w.done;
    // the blackout and after: the door open, the reel gone, the prints, the hall bulb dead
    const after = t >= 15.5;
    s.lights = t < 11 ? 1 : t < 15.5 ? 0 : 1;
    s.flicker = window4(t, 15.5, 15.6, 16.4, 16.8) * 0.8;
    s.hall = after ? 0 : 1;
    s.studioDoor = after ? 1.3 : 0;
    s.prints = after ? 1 : 0;
    s.reelOn = after ? 0 : 1;
    s.threaded = after ? 0 : 1;
    s.takeup = 1;
    s.power = after ? 0 : 1;
    s.playing = 0;
    s.reelFloor = after && !d.has('reel') ? 1 : 0;
    s.torchOk = d.has('reel') ? 1 : 0;
    s.fan = t < 11 ? 1 : 0;
    nightBeds(w, t < 11 ? 0.9 : 0.6);
    sound.bed('drone', ramp(t, 9, 12) * 0.7);
    a.fp = true;

    if (play) {
      a.fear = 0.55;
      if (d.has('reel')) {
        a.propL = 'reel';
        a.handL = { at: V(a.pos.x, 0.86, a.pos.z).add(V(Math.cos(a.yaw) * 0.22, 0, -Math.sin(a.yaw) * 0.22)).add(V(Math.sin(a.yaw) * 0.08, 0, Math.cos(a.yaw) * 0.08)), pole: V(Math.cos(a.yaw), -1, -Math.sin(a.yaw)).normalize(), fingers: V(0, -1, 0), palm: V(-Math.cos(a.yaw), 0, Math.sin(a.yaw)) };
        a.gripL = { grip: 'reel' };
      }
      if (d.has('prints') && !d.has('entrance') && w.player.pos.distanceTo(V(0, 0, -6.2)) < 1.35) x.complete('entrance');
      // Kabir stays near her, a step behind
      follow(k, w, dt, 1.6);
      k.fear = 0.4;
      // the flat settles round her: now and then a creak, a far tap, a bulb that ticks; nothing comes
      const clock = a.time;
      if (s.nextEv === undefined || s.nextEv < clock - 60) s.nextEv = clock + 6;
      if (clock >= s.nextEv) {
        const n = (s.evN = (s.evN ?? 0) + 1);
        const kind = n % 4;
        if (kind === 0) sound.creak(wobble(clock, 3) * 0.8);
        else if (kind === 1) sound.knock(0.5 * wobble(clock, 5), 0.25, true);
        else if (kind === 2) sound.buzz(0.15);
        else sound.childRun(-0.4, -0.6, 2, 0.17, 0.25);
        s.nextEv = clock + 8 + Math.abs(wobble(clock * 3, 7)) * 6;
        if (kind === 2) s.blip = clock;
      }
      s.flicker = s.blip !== undefined && clock - s.blip < 0.5 ? 0.7 : 0;
      return;
    }

    // ── in the studio: knocks, the running feet, the blackout, the whisper ──
    if (t < G) {
      seat(a, FLAT.chair, Math.PI / 2, 0.5);
      const toDoor = ramp(t, 4.2, 5.4);
      a.yaw = Math.PI / 2 + toDoor * 0.9;
      a.fear = 0.35 + 0.4 * ramp(t, 3, 5) + 0.25 * ramp(t, 11, 13);
      a.breathRate = 0.3 + a.fear * 0.2;
      const kStart = V(2.45, 0, -1.75);
      if (t < 17) {
        k.pos.copy(kStart);
        k.yaw = t < 4.5 ? yawTo(kStart, FLAT.deck) : yawTo(kStart, V(0.65, 0, -1.45));
      } else walk(k, t, [[17, kStart.x, kStart.z], [18.6, 1.15, -1.5]]);
      if (t > 18.6) k.yaw = Math.PI * 1.5;
      k.fear = 0.3 + 0.4 * ramp(t, 9, 11);
      k.look = V(0.65, 1.5, -1.45);
      // she looks at the door; after the blackout down the hall where the prints go
      const studioDoor = V(0.7, 1.4, -1.45);
      a.look = t < 4.2 ? FLAT.deck.clone().setY(1.0) : t < 19 ? studioDoor : t < 22 ? V(LAST.x, 0.1, LAST.z) : V(k.pos.x, 1.6, k.pos.z);
      if (t >= 18.6 && t < 22) {
        // her eyes down the hall: the small prints to the front door, the deck empty behind her
        a.sit = 1 - ramp(t, 18.6, 19.4);
        a.pos.lerp(V(1.3, 0, -1.7), ramp(t, 18.6, 19.6));
      }
      if (t >= 19.6 && t < 22) {
        const p0 = V(0.95, 1.5, -1.45);
        shot(w, p0, V(0.05, 0.05, -4.6), 46, V(0.05, 0.05, -3.4), 0.5);
      } else eyes(w, 0, 0, 54);
      // in the dark: black but not quite
      w.black = 1 - ramp(t, 0.3, 2.6) + (t >= 11 && t < 15.5 ? 0.93 : 0);
      w.lens.shake = 0.002 + a.fear * 0.003 + (t >= 11 && t < 15.5 ? 0.004 : 0);
      return;
    }

    // ── at the front door: the prints stop at the threshold ──
    a.fear = 0.6;
    a.pos.copy(w.player.pos);
    a.yaw = Math.PI;
    a.look = t < 29.5 ? FLAT.lock.clone() : V(LAST.x, 0.02, LAST.z);
    follow(k, w, 0, 1.6);
    eyes(w, 0, 0, 52);
    w.black = ramp(t, 30.2, 32.6);
  },
};
