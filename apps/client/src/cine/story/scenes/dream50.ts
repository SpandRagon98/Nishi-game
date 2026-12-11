import * as THREE from 'three';
import { easeOut, ramp, window4, wobble } from '../../timeline';
import type { SceneDef } from '../engine';
import { APT, KID, NM, TAPE } from '../dream/shared';
import { sfx } from '../dream/sfx';
import { sound } from '../sound';
import type { Goal, PersonDrive, World } from '../world';
import { L, V, card, dirOf, goal, local, rest, shot } from './common';

/**
 * NISHI: THE THIRD CALL — the prologue, "The Recurring Dream" (preview/opening-dream, about two minutes
 * and the title). Through a child's eyes: Aditi at six, running after her mother down a corridor
 * of cold dark and mist that will not let her close the distance. Her mother stops; her head turns, slowly,
 * all the way round, and her face goes wrong; then it is right in front of her. Smash to morning: Aditi,
 * grown, awake in her Kolkata flat; she gets up the way a body does after a nightmare; on the edge of her
 * bed, her own voice says who she is. The doorbell: the player takes her to the front door (a gate). An
 * empty landing, a cassette on the tiles with her name on it: the player picks it up and plays it on the old
 * recorder (a second gate), and her mother's voice is on the tape: Platform Zero, 3:14 at night, don't answer
 * it the third time. Black: "I need to call Kabir." Her phone on the desk, on speaker, the recorder by it: she
 * tells him; he'll drive her. Black, the title.
 *
 * The dream is the child's eyes (only her hands are ever drawn) and two blinks. The morning is shot on
 * Aditi: her eyes as they open, her face half in the sun, sitting up, sitting on the bed's edge; then her
 * eyes at the door, the cassette, and at the desk her eyes and the recorder. Her hands are never in a shot
 * (in play she is not drawn at all; at the desk they stay in her lap). The child is KID
 * (dream/shared.ts, drawn by the set); her mother is the second person (`w.kabir`); Aditi is the first.
 * Every pose is a function of t.
 */
const SMASH = 20.9;

/* ── the chase: the child's run, her mother's walk, and the distance the dream decides ── */
const integrate = (t: number, v: (t: number) => number) => {
  const n = Math.max(1, Math.ceil(t / 0.025));
  let z = 0;
  for (let i = 0; i < n; i++) z += v(((i + 0.5) * t) / n) * (t / n);
  return z;
};
/** the child: frozen, one unsure step, then running, then slowing to a stop as she cries out */
const runV = (t: number) => 3.4 * ramp(t, 4.5, 5.4) * (1 - ramp(t, 12.6, 14.8));
const kidZ = (t: number) => 0.35 * ramp(t, 3.4, 4.4) + integrate(t, runV);
/** her mother: an unhurried walk away, stopping */
const maV = (t: number) => 0.6 * (1 - ramp(t, 15.5, 16.2));
const maWalkZ = (t: number) => 20 + integrate(t, maV);
/** how far ahead she is: closing to a hand's breadth, then the corridor stretches (continuous, never a jump) */
const GAP: [number, number][] = [
  [0, 20], [4.6, 19.4], [9.8, 0.95], [10.4, 1.2], [12, 8.5], [14.4, 12], [16.2, 12.4],
];
function keyed(t: number, keys: [number, number][]) {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 0; i < keys.length - 1; i++) {
    const [t0, a] = keys[i];
    const [t1, b] = keys[i + 1];
    if (t <= t1) {
      const k = (t - t0) / (t1 - t0);
      return a + (b - a) * k * k * (3 - 2 * k);
    }
  }
  return keys[keys.length - 1][1];
}
const KID_X = NM.x - 0.22;
const MA_X = NM.x + 0.12;

/* ── the flat ── */
/** her eyes on the pillow (measured from the posed model) */
const BED_EYE = V(-3.3, 0.84, 2.66);
const DOOR_AT = V(2.68, 0, 0.78);
const THRESH = V(2.8, 0, -0.02);
const DOOR_OPEN = 1.35;
/** a point on the front door (door space: x along it from the hinge, west), as the door stands at `a` */
const onDoor = (a: number, x: number, y: number, z = 0.07) =>
  V(APT.hinge.x - x * Math.cos(a) + z * Math.sin(a), y, APT.hinge.z + x * Math.sin(a) + z * Math.cos(a));
/**
 * the recorder (sets/dream.tsx, from scripts/dream/props_export.py's recorder.json): its flap (hinged at
 * its foot, tipping toward her by `a`), where a cassette in it is, its keys along its foot (Record, Rewind,
 * FFwd, PLAY, Stop/Eject, south to north... the model's left to right, which is +z here)
 */
const DECK_PIVOT = V(APT.deck.x - 0.048, APT.deck.y + 0.0556, APT.deck.z + 0.0015);
const inDoor = (a: number, lift: number) => {
  const ang = a * 0.55;
  const off = V(0.0044, 0.0343 + lift, 0).applyAxisAngle(V(0, 0, 1), ang);
  return { pos: DECK_PIVOT.clone().add(off), quat: tapeFacing(V(-1, 0, 0).applyAxisAngle(V(0, 0, 1), ang), V(0, 1, 0).applyAxisAngle(V(0, 0, 1), ang)) };
};
const PLAY_KEY = V(APT.deck.x - 0.047, APT.deck.y + 0.026, APT.deck.z + 0.0092);

/** a cassette turned so its label faces `n` with its top toward `up` */
function tapeFacing(n: THREE.Vector3, up: THREE.Vector3) {
  const z = n.clone().normalize();
  const y = up.clone().addScaledVector(z, -up.dot(z)).normalize();
  const x = new THREE.Vector3().crossVectors(y, z);
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
}
/** the cassette on the landing's bare tiles, outside the door */
const ON_MAT = { pos: V(2.86, 0.009, -0.62), quat: new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0.14, 0, 'YXZ')) };

/** her eyes this frame, if the person has them there (else where they will be: a cut's first frame) */
const eyeOr = (w: World, fb: THREE.Vector3) => (w.aditiEyes.eye.distanceTo(fb) < 0.8 ? w.aditiEyes.eye.clone() : fb.clone());
/** the lens at her eyes, on a point */
function pov(w: World, eye: THREE.Vector3, at: THREE.Vector3, fov: number, focusOn = false) {
  shot(w, eye, at, fov, focusOn ? at : eye.clone().add(at.clone().sub(eye).normalize().multiplyScalar(4)), focusOn ? 0.35 : 0);
}
/** marks [t, point] eased one into the next over `dur` */
function along(t: number, marks: [number, THREE.Vector3][], dur = 0.7) {
  const p = marks[0][1].clone();
  for (const [at, q] of marks) {
    const k = THREE.MathUtils.clamp((t - at) / dur, 0, 1);
    if (k <= 0) break;
    p.lerp(q, k * k * (3 - 2 * k));
  }
  return p;
}
/** a wrist goal part way to another */
function toward(a: Goal, b: Goal, k: number): Goal {
  if (k <= 0) return a;
  if (k >= 1) return b;
  const v = (p?: THREE.Vector3, q?: THREE.Vector3) => (p && q ? p.clone().lerp(q, k).normalize() : (k < 0.5 ? p : q));
  return { at: a.at.clone().lerp(b.at, k), pole: v(a.pole, b.pole)!, fingers: v(a.fingers, b.fingers), palm: v(a.palm, b.palm) };
}
/** a hand lying on her thigh, seated (x: their left) */
const onLap = (p: PersonDrive, side: -1 | 1) =>
  goal(local(p, 0.1 * side, p.seatH + 0.14, 0.3), dirOf(p, side, -0.4, -1), dirOf(p, -0.25 * side, -0.2, 1), V(0, -1, 0));

/** the child's two blinks (lids shut over ~0.06 s at +0.12); what she sees changes behind the second half */
const B1 = 17.35;
const B2 = 19.55;
const TURNED = B1 + 0.15;
const FACE = B2 + 0.15;
/** her mother's head comes round, slowly, on her neck (the first blink falls in the middle of it) */
const TURN0 = 16.7;
const TURN1 = 18.9;
const blinkK = (t: number, t0: number) => window4(t, t0, t0 + 0.12, t0 + 0.18, t0 + 0.42);

/* ── the morning's shots (scene seconds) ── */
const ECU = SMASH;
/** her face on the pillow, half in the sun */
const SIDE1 = 22.8;
/** she gets up: the head first, onto her hands, a breath, up, curled over */
const RISE = 24.4;
/** sitting up, her face in the sun from the side: the dream again */
const SIDE2 = 28.0;
/** on the edge of her bed, wide: who she is (her voice over) */
const EDGE = 30.4;
/** closer; the bell; again; she gets up */
const EDGE2 = 34.4;
/** the bell has rung, she is up: the player walks her to the front door (the first gate) */
const WALK = 39.6;
/** from the door on, the shots run on their own clock: u = t − O */
const O = WALK - 31;
const DOOR = 31;
const MACRO = 35;
const DESK = 38;
/** her eyes on the recorder, from the side */
const EYES = 39.6;
/** the recorder, close, never her hands: the flap springs open; her face as the cassette goes in; the flap shut */
const REC = 41.0;
const INS = 41.55;
const SHUT = 42.45;
const KEY = 43.4;
const PLAY = 43.9;
const REELS = 44.6;
const OTS = 47.3;
/** the hubs again, close: "Platform Zero" */
const HUBS = 52.1;
/** her face from the side, in the deck's light */
const PROFILE = 54.0;
/** the deck, low, its speaker: "it copies voices" */
const GRILLE = 58.4;
/** her face, slowly in to her eyes, to the end of the tape and "Maa?" */
const PUSH = 61.7;
const STOP = 67.6;
/** black: "I need to call Kabir." */
const END = 70.0;
/** the call: her phone on the desk, calling; he answers; her face, the deck by it; the phone and the deck; her face, close */
const CALL = 74.4;
const PICK = 80.4;
const HER = 83.4;
const HIS = 90.9;
const LAST = 96.4;
const HANG = 100.6;
const D = 106 + O;
const CUTS = [TURNED, FACE, 20.3, 20.36, 20.62, 20.67, SMASH, SIDE1, RISE, SIDE2, EDGE, EDGE2, WALK, ...[DOOR, MACRO, DESK, EYES, REC, INS, SHUT, KEY, REELS, OTS, HUBS, PROFILE, GRILLE, PUSH, END, CALL, HER, HIS, LAST].map((u) => u + O)];
/** on the edge of the bed (the floor under her hips), turned a little to the bedroom door; on the way to the front door */
const EDGE_AT = V(-2.12, 0, 1.71);
/** the hip joint above what she sits or lies on (the depth of her seat under it; measured on the posed model) */
const SEAT_UP = 0.09;
/** lying: how far back from sitting, the curl of her back up over the pillow, her head rolled */
const LIE = 1.34;
const LIE_CURL = 0.09;
/** (down the bed from where the old pose lay: her shoulders below the pillow's edge, only her head on it) */
const LIE_DOWN = 0.13;
const LIE_TILT = 0.12;
const EDGE_YAW = Math.PI - 0.45;
const EDGE_FEET = 0.2;
const BED_DOORWAY = V(-0.25, 0, 0.8);

/* ── the gates: where she can walk (xz boxes: walls, doorways between them, the furniture) ── */
const WALLS: [number, number, number, number][] = [
  [-3.9, -1.9, 0.7, 0], // (north of the flat, west of the landing)
  [0.7, -0.15, 2.4, 0], // the front wall, the front door's opening between
  [3.3, -0.15, 5.1, 0],
  [-0.075, 0, 0.075, 0.35], // the partition, the bedroom door between
  [-0.075, 1.25, 0.075, 3.7],
  [4.2, 0, 5.1, 3.7], // (east of the flat: the landing runs on)
  [-3.8, 1.62, -1.59, 3.18], // her bed
  [-3.8, 1.07, -3.32, 1.45], // the nightstand
  [-3.31, 0, -2.29, 0.56], // the wardrobe
  [-1.5, 2.82, -1.0, 3.36], // the chair by the window
  [0.08, 1.38, 0.86, 3.17], // the sofa
  [0.15, 3.22, 1.0, 3.6], // the low bookshelf
  [1.6, 2.5, 2.5, 3.4], // the armchair
  [1.55, 0, 2.25, 0.38], // the shoe rack
  [3.5, 1.35, 4.2, 3.05], // her desk
  [2.78, 1.92, 3.4, 2.48], // her chair
  [4.62, -1.63, 4.88, -1.37], // the tulsi pot on the landing
];
const AREA: [number, number, number, number] = [-3.8, -1.8, 5.0, 3.6];
/** the front door shut in its frame; open, against the wall inside */
const WALK_SHUT = { area: AREA, walls: [...WALLS, [2.4, -0.15, 3.3, 0] as [number, number, number, number]] };
const WALK_OPEN = { area: AREA, walls: [...WALLS, [3.05, 0, 3.35, 0.85] as [number, number, number, number]] };
const DECK_FACE = V(APT.deck.x - 0.05, APT.deck.y + 0.09, APT.deck.z);

/* ── the cues ── */
const kidSteps: number[] = [3.65, 4.3];
for (let t = 4.75; t < 14.7; ) {
  kidSteps.push(t);
  // (as she slows, the steps spread out)
  t += 0.29 + 0.25 * ramp(t, 12.6, 14.8);
}
const pants = [5.2, 5.9, 7.3, 8.0, 8.7, 9.4, 10.8, 11.5, 12.3, 15.0, 15.9];
const at = (u: number) => u + O;

export const DREAM: SceneDef = {
  n: 0,
  title: 'The Recurring Dream',
  where: 'Kolkata · the same dream, again',
  set: 'dream',
  film: true,
  // (the corridor; her head turning; the thing in front of her; the bed; the bed's edge; the landing; the desk; the call)
  warm: [8, 17.0, 17.8, 19.95, 20.4, 21.5, 23.5, 25.5, 28.5, 31, 36, 40, at(30.3), at(33.5), at(36.5), at(39), at(40.2), at(42), at(44), at(46), at(48.5), at(51), at(53), at(56), at(60), at(63), at(78), at(86), at(93), at(98)],
  duration: D,
  lines: [
    L(2.0, 'd_c_darao', 'CHILD', 'Maa... darao!', 'Ma... wait!'),
    L(6.2, 'd_c_maamaa', 'CHILD', 'Maa! Maa!', 'Ma! Ma!'),
    L(13.3, 'd_c_chhere', 'CHILD', 'Maa... amake chhere jeyo na!', 'Ma... don’t leave me!'),
    L(28.35, 'd_aditi_abar', 'ADITI', 'Abar shei shopno...', 'That same dream again...', 'whisper'),
    L(30.9, 'd_aditi_intro', 'ADITI', undefined, 'I’m Aditi. Twenty-seven years ago, my mother disappeared. And every night, she comes back.', 'vo'),
    L(at(45.1), 'd_m_aditi', 'MA', undefined, 'Aditi...', 'tape'),
    L(at(46.5), 'd_m_shunte', 'MA', 'Amar kotha shunte pachchhish?', 'Can you hear me?', 'tape'),
    L(at(48.9), 'd_m_station', 'MA', 'Jodi tui eta shunish... ami ekhono station-e achhi.', 'If you’re hearing this... I’m still at the station.', 'tape'),
    L(at(52.3), 'd_m_platform', 'MA', undefined, 'Platform Zero...', 'tape'),
    L(at(54.4), 'd_m_map', 'MA', 'Ota kono map-e nei. Ora ota recording-er jonno baniyechhilo.', 'It isn’t on any map. They built it for the recordings.', 'tape'),
    L(at(58.6), 'd_m_copies', 'MA', 'O gola nokol kore. Amar-tao korechhe.', 'It copies voices. It copied mine.', 'tape'),
    { ...L(at(61.9), 'd_m_314', 'MA', 'Raat tintey choddo...', '3:14 at night...', 'tape'), dur: 2.3 },
    L(at(64.6), 'd_m_third', 'MA', 'Tin-barer bar dakle... sara dish na.', 'When it calls the third time... don’t answer.', 'tape'),
    L(at(68.9), 'd_aditi_maa', 'ADITI', 'Maa?', 'Ma?', 'whisper'),
    L(at(PICK + 0.5), 'd_k_what', 'KABIR', undefined, 'Aditi? What happened? Are you okay?', 'phone'),
    L(at(HER + 0.3), 'd_aditi_her', 'ADITI', undefined, 'It’s her, Kabir. Ma’s voice, on a tape. She says she’s at Nishipur Junction. I’m going tonight.'),
    L(at(HIS + 0.3), 'd_k_drive', 'KABIR', undefined, 'Then I’m driving you. I’ll wait in the car outside with the radio on. No arguments.', 'phone'),
    L(at(LAST + 0.8), 'd_aditi_thanks', 'ADITI', undefined, 'Okay. Thank you, Kabir.'),
  ],
  cues: [
    ...kidSteps.map((at, i) => ({ at, run: () => sfx.foot(i < 2 ? 0.5 : 1 - 0.4 * ramp(at, 12.6, 14.8), i % 2 ? 0.25 : -0.25) })),
    ...pants.map((at) => ({ at, run: () => sfx.pant(at > 14 ? 0.7 : 1) })),
    // the first blink: her mother is looking at her
    { at: TURNED + 0.08, run: () => sound.low(2.5, 0.5) },
    // the second: the thing, the burst, everything at once; the child's scream; awake
    { at: FACE + 0.16, run: () => (sfx.sting(), sound.voice('d_g_burst', { gain: 1.1 })) },
    { at: FACE + 0.33, run: () => sound.voice('d_c_scream', { gain: 0.95 }) },
    // (the smash cut: the scream, the burst, the nightmare's beds, all gone in one frame)
    { at: SMASH, run: () => { sound.hush(); sfx.hush(); } },
    { at: SMASH + 0.02, run: () => sfx.gasp() },
    { at: 22.0, run: () => sound.breath(1.1) },
    { at: 23.2, run: () => sound.breath(1.0) },
    { at: 24.9, run: () => sound.breath(1.1) },
    { at: 26.5, run: () => sound.breath(0.9) },
    { at: 27.6, run: () => sound.breath(0.7) },
    // the bell, twice (after her voice has said it)
    { at: 37.45, run: () => sfx.bell() },
    { at: 38.55, run: () => sfx.bell() },
    { at: at(31.45), run: () => sfx.handle() },
    { at: at(31.75), run: () => sound.door(true, 0.1, 0.8) },
    { at: at(32.75), run: () => sound.step('tile', 0.4) },
    { at: at(34.75), run: () => sound.low(3, 0.45) },
    { at: at(MACRO + 0.05), run: () => sound.low(2.2, 0.35) },
    // the deck: eject (the flap springs), the cassette in, the flap pushed shut, PLAY; the hiss; the voice; the auto-stop
    { at: at(41.32), run: () => sound.clunk() },
    { at: at(42.35), run: () => sfx.insert() },
    { at: at(42.88), run: () => sfx.shut() },
    { at: at(PLAY), run: () => sfx.play() },
    { at: at(44.85), run: () => sound.static(0.5, 0.45) },
    { at: at(51.2), run: () => sound.voice('d_pa', { gain: 0.32 }) },
    { at: at(51.9), run: () => sound.static(0.35, 0.4) },
    { at: at(61.6), run: () => sound.static(0.4, 0.5) },
    { at: at(64.3), run: () => sound.static(0.3, 0.45) },
    { at: at(STOP), run: () => sfx.stop() },
    // black: her voice, "I need to call Kabir."; the call goes out on speaker, rings twice, and he picks up
    { at: at(END + 1.3), run: () => sound.voice('d_aditi_callk', { gain: 0.9 }) },
    { at: at(CALL + 1.2), run: () => sfx.ringback(2) },
    { at: at(PICK), run: () => sfx.pickup() },
    { at: at(HANG - 0.3), run: () => sfx.pickup() },
  ],
  gates: [
    { at: WALK, objective: 'THE DOORBELL', steps: [{ id: 'door', label: 'Answer the front door' }] },
    {
      at: at(DESK),
      objective: 'FOR ADITI',
      steps: [
        { id: 'tape', label: 'Pick up the cassette', ordered: true },
        { id: 'deck', label: 'Play it on the recorder', ordered: true },
      ],
    },
  ],
  walk: WALK_SHUT,
  interact: [
    { id: 'door', at: APT.front.clone(), reach: 1.7, label: 'Open the door', when: (w) => w.t < WALK + 0.5 && !w.done.has('door'), act: (_, x) => x.complete('door') },
    {
      id: 'tape',
      at: ON_MAT.pos.clone(),
      reach: 2.0,
      label: 'Pick up the cassette',
      when: (w) => w.t > WALK + 0.5 && !w.done.has('tape'),
      act: (_, x) => {
        sfx.cassette();
        x.complete('tape');
      },
    },
    { id: 'deck', at: DECK_FACE, reach: 1.9, label: 'Play the cassette', when: (w) => w.done.has('tape') && !w.done.has('deck'), act: (_, x) => x.complete('deck') },
  ],
  start: (w) => {
    w.set.dream = 1;
    w.set.glow = 0;
    w.set.spawn = 0;
    TAPE.show = false;
  },
  direct: (t, w) => {
    const a = w.aditi;
    const m = w.kabir;
    rest(a);
    rest(m);
    rest(KID);
    KID.fp = true;
    KID.time = a.time;
    a.fp = true;
    a.drift = undefined;
    a.recline = undefined;
    a.floor = undefined;
    a.headTurn = undefined;
    m.drift = undefined;
    m.neckMax = undefined;
    m.tilt = undefined;
    m.headTurn = undefined;
    const s = w.set;
    TAPE.show = false;
    w.lens.cut = CUTS.some((c) => t >= c && t < c + 0.06);
    w.lens.shake = 0;
    s.ghost = 0;
    s.corrupt = 0;
    s.jaw = 0;
    s.sweat = 0;
    w.black = 0;
    // the look: cold, grainy, everywhere
    s.cool = 1;
    s.grain = 1.4;
    s.amb = 1;
    s.key = 0;
    s.blanket = 0;
    s.phone = 0;
    s.phoneLit = 0;

    s.blink = 0;
    s.blinkV = 0;
    s.aditiLid = 0;
    s.aditiBlinks = 1;
    KID.handsOnly = true;
    a.snapHead = w.lens.cut;
    m.snapHead = false;
    // the score, quiet, under all of it (it drops out at the smash and comes back with the morning)
    sfx.bed('score', t < 1 ? 0 : 0.05 * (1 - window4(t, FACE, FACE + 0.1, SMASH + 1.5, SMASH + 5)) * (1 - ramp(t, at(END) - 0.4, at(END) + 2.5)));
    // (after the bed, the kantha stays thrown back)
    if (t >= WALK) s.blanket = 1;

    if (w.mode === 'play') {
      /* ═══════════════════ the player: to the door; the cassette; the recorder ═══════════════════ */
      // (first person, and no body at all: her hands are never seen)
      a.visible = false;
      m.visible = false;
      s.blanket = 1;
      // (the second gate, however it was reached: a scrub past the first one included)
      const landing = t > WALK + 0.5;
      // (each gate puts her where it begins: by her bed, facing the bedroom door; on the threshold, over the cassette)
      if (s.spawn !== (landing ? 2 : 1)) {
        s.spawn = landing ? 2 : 1;
        if (landing) {
          w.player.pos.set(2.85, 0, 0.12);
          w.player.yaw = Math.PI;
          w.player.pitch = -0.72;
        } else {
          w.player.pos.set(-1.95, 0, 1.3);
          w.player.yaw = Math.atan2(BED_DOORWAY.x + 1.95, BED_DOORWAY.z - 1.3);
          w.player.pitch = -0.05;
        }
      }
      DREAM.walk = landing ? WALK_OPEN : WALK_SHUT;
      s.door = landing ? DOOR_OPEN : 0;
      TAPE.show = landing && !w.done.has('tape');
      TAPE.pos.copy(ON_MAT.pos);
      TAPE.quat.copy(ON_MAT.quat);
      TAPE.reel = 0;
      s.deckDoor = 0;
      s.playKey = 0;
      s.deckLit = 0.35;
      s.amb = 1;
      w.lens.shake = 0;
      sound.bed('fan', 0.22);
      sfx.bed('morning', landing ? 0.5 : 0.35);
      sound.bed('hiss', 0);
      sfx.bed('void', 0);
      sound.bed('drone', 0);
      return;
    }

    if (t < SMASH) {
      /* ═══════════════════ the dream ═══════════════════ */
      s.dream = 1;
      s.sat = 0.78;
      s.blurNear = 0.6;
      s.fogD = 0.045 + 0.012 * ramp(t, 10.4, 14);
      s.mist = 1;
      a.visible = false;
      w.black = 1 - ramp(t, 0.9, 2.7);
      const lids = (u: number) => Math.max(blinkK(u, B1), blinkK(u, B2));
      s.blink = lids(t);
      s.blinkV = (lids(t + 0.005) - lids(t - 0.005)) / 0.01;
      s.glow = ramp(t, 1.0, 2.8) * (1 - 0.25 * window4(t, 16.2, 16.6, 17.2, 18)) * (t > FACE ? 0.5 + 0.5 * Math.max(0, wobble(t * 31, 2)) : 1);

      // the child, running
      const zc = kidZ(t);
      KID.pos.set(KID_X, 0, NM.z + zc);
      KID.yaw = 0.0;
      KID.sit = 0;
      KID.breathRate = t < 4.5 ? 0.45 : 0.9;
      KID.breathDepth = 0.8;
      KID.fear = 0.3 + 0.4 * ramp(t, 9.8, 12) + 0.3 * ramp(t, TURNED, 19);

      // her mother: walking, the dream pulling her along
      const zw = maWalkZ(t);
      const zm = zc + keyed(t, GAP);
      m.pos.set(MA_X, 0, NM.z + zw);
      m.yaw = 0;
      m.sit = 0;
      m.drift = V(0, 0, zm - zw);
      m.breathRate = 0.2;
      m.breathDepth = 0.3;
      const maHead = V(MA_X, 1.56, NM.z + zm);
      const maBack = V(MA_X - 0.04, 1.12, NM.z + zm - 0.2);
      s.glowZ = zm + 18;
      // (a soft light over the child: her mother's sari and hair read against the glow, not only her outline)
      // (and, once she stops, a light on her face from the child's side: what her face does must be seen)
      const onFace = ramp(t, 15.8, 17);
      s.fillZ = THREE.MathUtils.lerp(zc + 0.8, zm - 1.4, onFace);
      s.fill = 3.5 + 18 * onFace;

      // she stops, her back to the child; her head drops a little to one side; then it turns: slowly,
      // on her neck, with a catch in it, past where a head goes, all the way round to the child
      const kidEye = eyeOr(w, V(KID_X, 1.0, NM.z + zc + 0.05));
      m.tilt = 0.1 * ramp(t, 16.2, 16.9) + 0.08 * ramp(t, 18.4, 19.5);
      if (t >= TURN0) {
        const k = ramp(t, TURN0, TURN1);
        m.headTurn = Math.PI * (k + 0.03 * Math.sin(k * 38) * Math.sin(Math.PI * k));
        // (the pitch only: down at the child)
        m.look = kidEye.clone();
      }
      if (t >= TURNED) {
        s.corrupt = 0.12 + 0.22 * ramp(t, 17.9, 19.5);
        s.jaw = 0.18 * ramp(t, 18.6, 19.5);
      }
      m.fear = 0;

      // the child's hands: one held out as she calls, then reaching for her mother's sari
      // (the arms are drawn from the elbow out: always long, never a hand alone in the air)
      const call = window4(t, 2.3, 2.9, 3.9, 4.6);
      // running, she reaches for her: the right arm out from the first strides, both as she nearly has her,
      // stretching after her as the corridor pulls her away, sinking as she gives up
      const reachR = window4(t, 4.8, 5.6, 13.4, 15.6);
      const reachL = window4(t, 7.9, 8.8, 11.6, 13.2);
      const stride = runV(t) / 3.4;
      const arm = (side: -1 | 1, k: number, phase: number) => {
        const sh = local(KID, 0.1 * side, 0.82, 0.05);
        const dir = V(MA_X - 0.06 * side, 1.42, maBack.z).sub(sh).normalize();
        // (a child's arm at full stretch, bobbing with her steps; lower as it tires)
        const len = 0.36 * k;
        const bob = Math.sin(t * Math.PI * 2 * 1.72 + phase) * stride;
        const at = sh.clone().addScaledVector(dir, Math.max(0.1, len - 0.04 * Math.max(0, bob))).add(V(0.02 * side, 0.03 * bob - 0.12 * (1 - k), 0));
        return goal(at, dirOf(KID, side, -0.8, -0.3), dir.clone().add(V(0, 0.08, 0)), dirOf(KID, -0.25 * side, -1, 0.15));
      };
      if (call > 0.01 && reachR < 0.01) {
        KID.handR = goal(local(KID, -0.1, 0.78 + 0.08 * call, 0.18 + 0.2 * call), dirOf(KID, -1, -0.6, -0.4), dirOf(KID, 0.05, 0.1, 1), dirOf(KID, 0, -1, 0));
        KID.gripR = { grip: 'relax', to: 'flat', k: call };
      }
      if (reachR > 0.01) {
        KID.handR = arm(-1, reachR, 0);
        KID.gripR = { grip: 'relax', to: 'flat', k: reachR, tense: 0.15 * reachR };
      }
      if (reachL > 0.01) {
        KID.handL = arm(1, reachL, Math.PI);
        KID.gripL = { grip: 'relax', to: 'flat', k: reachL, tense: 0.15 * reachL };
      }

      if (t < FACE) {
        // the lens: her eyes on her mother; wider as the corridor stretches; in on her as she stops;
        // after the blink, slowly in on the face that is looking back
        KID.look = maHead;
        // her head as the model has it (last frame's), once it is near where it should be
        const head = w.kabirEyes.head.distanceTo(maHead) < 0.5 ? w.kabirEyes.head.clone() : maHead.clone();
        const stretch = window4(t, 10.3, 12.4, 14.2, 16);
        const push = ramp(t, 15.6, 17.3);
        const creep = ramp(t, TURNED, 19.5);
        const fov = t < TURNED ? THREE.MathUtils.lerp(58 + 24 * stretch, 9, push) : THREE.MathUtils.lerp(6.5, 2.6, creep * creep * (3 - 2 * creep));
        const bob = t > 4.6 && t < 14.8 ? 0.012 : 0;
        const wander = maHead.clone().add(V(wobble(t * 2.2, 3) * 0.25, -0.35 + wobble(t * 2.6, 5) * 0.2 + bob * Math.sin(t * 19), 0));
        const look = t < TURNED ? wander.lerp(head.clone().add(V(0, -0.12, 0)), push) : head.add(V(0, -0.04, 0));
        pov(w, kidEye, look, fov);
        w.lens.shake = (0.004 * runV(t) + 0.005 * creep + (t > 13.2 && t < 14.6 ? 0.004 : 0)) * Math.min(1, fov / 40) + (t >= TURNED ? 0.0006 : 0);
      } else {
        // it is right in front of her: lunging, the arms coming up; two frames of her mother's face cut in
        s.ghost = 1;
        const k = ramp(t, FACE, 20.5);
        s.ghostAt = 0.5 - 0.34 * k * k;
        s.ghostReach = ramp(t, FACE + 0.1, 20.4);
        s.fillZ = zc + 0.9;
        s.fill = 6;
        m.visible = false;
        KID.fear = 1;
        // the child's hands come up in front of her face
        const up = ramp(t, 20.0, 20.4);
        KID.handR = goal(local(KID, -0.1, 0.78 + 0.25 * up, 0.12 + 0.1 * up), dirOf(KID, -1, -0.8, -0.3), dirOf(KID, 0.2, 0.9, 0.3), dirOf(KID, 0, 0, 1));
        KID.handL = goal(local(KID, 0.1, 0.78 + 0.25 * up, 0.12 + 0.1 * up), dirOf(KID, 1, -0.8, -0.3), dirOf(KID, -0.2, 0.9, 0.3), dirOf(KID, 0, 0, 1));
        KID.gripR = KID.gripL = { grip: 'flat', tense: 0.4 };
        pov(w, kidEye, kidEye.clone().add(V(0, 0, 1)), 68);
        w.lens.shake = 0.02;
        const flash = (t >= 20.3 && t < 20.36) || (t >= 20.62 && t < 20.67);
        if (flash) {
          // her mother's face, gone wrong, almost touching the lens
          m.visible = true;
          m.headTurn = Math.PI;
          s.ghost = 0;
          s.corrupt = 1;
          s.jaw = 1.35;
          s.fillZ = zm - 1.1;
          s.fill = 14;
          const face = w.kabirEyes.head.clone();
          const toward = kidEye.clone().sub(face).setY(0).normalize();
          shot(w, face.clone().addScaledVector(toward, 0.42).add(V(0, 0.02, 0)), face.clone().add(V(0, -0.02, 0)), 30, face, 0);
          w.lens.shake = 0.03;
        }
      }

      sfx.bed('void', t < 1 ? 0 : 0.85 * (1 - 0.8 * window4(t, 16.2, 16.5, 17.2, 18.6)));
      // what is wrong with her: a breath that isn't hers, a growl under it, from when her head starts to turn
      sfx.bed('ghost', 0.9 * ramp(t, TURN0 - 0.3, TURN1) + 0.3 * ramp(t, FACE, FACE + 0.3));
      sound.bed('drone', 0.25 + 0.35 * ramp(t, TURNED, 19.6));
      sfx.bed('morning', 0);
      sound.bed('fan', 0);
      sound.bed('hiss', 0);
      return;
    }

    /* ═══════════════════ the morning ═══════════════════ */
    const u = t - O;
    s.dream = 0;
    s.mist = 0;
    s.sat = 0.92;
    s.blurNear = 1.2;
    s.sun = 1;
    s.glow = 0;
    s.fan = t * 5.5;
    KID.visible = false;
    m.visible = false;
    s.door = DOOR_OPEN * ramp(u, 31.7, 32.6);
    s.deckDoor = 0;
    s.playKey = 0;
    s.deckLit = 0.35;
    a.fp = false;
    a.sit = 0;
    sfx.bed('ghost', 0);

    if (t < EDGE) {
      /* ── in bed: her eyes, opening; her face in the sun; getting up; the dream again ── */
      // (as a body gets up from a nightmare: the head lifts first; onto her hands behind her; a breath,
      // looking about the room; then up, curling forward over her knees, a hand to her chest)
      const prop = ramp(t, 24.9, 25.8);
      const up = ramp(t, 26.5, 27.5);
      a.pos.copy(APT.hips).add(V(LIE_DOWN, 0, 0));
      a.yaw = Math.PI / 2;
      a.sit = 1;
      // (lying ON the mattress, not in it: the hip joint a hip's depth above the sheet; her back a little
      // curled up over the pillow, the head rolled a touch toward the room, as a body sleeps)
      a.seatH = APT.bedTop + SEAT_UP;
      a.recline = LIE - (LIE - 0.78) * prop - 0.76 * up;
      a.lean = LIE_CURL * (1 - prop) + 0.14 * prop * (1 - up) + 0.34 * up - 0.1 * ramp(t, 29.2, 30.4);
      a.tilt = LIE_TILT * (1 - prop);
      a.breathRate = 0.75 - 0.35 * ramp(t, 26, 30);
      a.breathDepth = 1.0 - 0.4 * ramp(t, 27, 30);
      a.fear = 0.6 - 0.4 * ramp(t, 25, 30);
      s.sweat = 1 - 0.3 * ramp(t, 26, 30);
      const fan = V(APT.fan.x, APT.fan.y - 0.05, APT.fan.z);
      const feet = V(-1.9, 0.75, 2.66);
      // her hands never show: at her sides under the blanket, flat on the mattress; pushing on it, still
      // under the blanket, as she props herself up and sits up
      for (const side of [-1, 1] as const) {
        const lying = goal(local(a, 0.2 * side, APT.bedTop + 0.03, 0.14), dirOf(a, side, 0.3, -1), dirOf(a, 0.1 * side, 0, 1), V(0, -1, 0));
        const push = goal(local(a, 0.23 * side, APT.bedTop + 0.04, 0.09), dirOf(a, side, 0.2, -1), dirOf(a, 0.15 * side, 0, 1), V(0, -1, 0));
        const g = toward(lying, push, ramp(t, 24.6, 25.3));
        if (side < 0) a.handR = g;
        else a.handL = g;
      }
      a.gripR = { grip: 'flat' };
      a.gripL = { grip: 'flat' };
      const eyes = eyeOr(w, BED_EYE);
      // in close, the room's bounce falls away: her face is lit by the sun or it is in shadow
      if (t < SIDE1) {
        // close on her eyes: shut; then open, all at once, wide; staring up; one blink
        s.aditiBlinks = 0;
        const open = ramp(t, ECU + 0.1, ECU + 0.2);
        s.aditiLid = t < ECU + 0.1 ? 1 : 1 - 1.9 * open + 0.55 * ramp(t, 21.6, 22.6) + 1.65 * window4(t, 22.15, 22.24, 22.28, 22.42);
        a.look = fan;
        const push = ramp(t, ECU, SIDE1);
        // (from above her face, a little toward her feet: her brow at the top of the frame; a long lens)
        const cam = eyes.clone().add(V(0.14 - 0.02 * push, 0.5 - 0.06 * push, 0.0));
        shot(w, cam, eyes.clone().add(V(0.004, 0, 0)), 8.5, eyes, 0.9);
        w.lens.shake = 0.004 * (1 - ramp(t, ECU, 22.2)) + 0.0008;
        s.amb = 0.55;
      } else if (t < RISE) {
        // low across the pillow from the room's side: half her face in the window's sun, half not; she
        // turns her eyes to the light
        s.aditiLid = -0.25;
        a.look = along(t, [[SIDE1, fan], [23.4, APT.winBed.clone().add(V(-0.3, -0.5, 0))]], 0.9);
        const k = ramp(t, SIDE1, RISE);
        const head = w.aditiEyes.head.clone();
        shot(w, eyes.clone().add(V(0.12 - 0.03 * k, 0.1, -0.46 + 0.06 * k)), eyes.clone().lerp(head, 0.4), 17, eyes, 0.9);
        w.lens.shake = 0.0008;
        s.amb = 0.35;
      } else if (t < SIDE2) {
        // getting up, from the room's side, near her feet
        a.look = along(t, [[RISE, fan], [24.5, feet], [25.75, APT.winBed.clone().add(V(-0.4, -0.5, 0))], [26.25, BED_DOORWAY.clone().add(V(0, 1.2, 0))], [26.9, V(-1.6, 0.65, 2.75)]], 0.55);
        s.aditiLid = -0.3;
        const head = w.aditiEyes.head.clone();
        const k = ramp(t, RISE, SIDE2);
        const look = V(-2.85, 0.82, 2.66).lerp(head, 0.55);
        shot(w, V(-1.3, 1.02, 1.55).lerp(V(-1.6, 1.12, 1.75), k), look, 34 - 4 * k, head, 0.45);
        w.lens.shake = 0.0006;
        s.amb = 0.8;
      } else {
        // close, from in front of her and to her left: the sun on the other side of her face; her
        // head down; the whisper
        a.look = along(t, [[SIDE2, V(-1.6, 0.65, 2.6)], [28.9, V(-1.5, 0.58, 2.4)], [29.7, APT.winBed.clone().add(V(0.2, -0.6, 0))]], 0.9);
        const head = w.aditiEyes.head.clone();
        const k = ramp(t, SIDE2, EDGE);
        shot(w, head.clone().add(V(0.5 - 0.06 * k, -0.04, -0.34 + 0.04 * k)), head.clone().add(V(0.02, -0.03, 0)), 24, head, 0.7);
        w.lens.shake = 0.0006;
        s.amb = 0.35;
        // (the window's light from her right: the near half of her face in shadow, the far half lit)
        s.key = 2.2;
        s.keyX = head.x + 0.35;
        s.keyY = head.y + 0.25;
        s.keyZ = head.z + 0.75;
      }
      sound.bed('fan', 0.3);
      sfx.bed('morning', 0.35);
    } else if (t < WALK) {
      /* ── on the edge of the bed, wide; her voice over; closer; the bell; again; she gets up ── */
      s.blanket = 1;
      a.pos.copy(EDGE_AT);
      a.yaw = EDGE_YAW;
      a.sit = 1;
      a.seatH = APT.bedTop + SEAT_UP;
      // (the bed is high for her: her thighs lie along the mattress and her feet hang, toes near the floor)
      a.floor = EDGE_FEET;
      const rise = ramp(t, 38.7, 39.5);
      a.lean = 0.42 - 0.15 * ramp(t, 37.5, 37.9) + 0.3 * rise;
      a.breathRate = 0.32;
      a.breathDepth = 0.6;
      a.fear = 0.12 + 0.3 * ramp(t, 37.45, 37.9);
      s.sweat = 0.6;
      // sitting on her hands (tucked under her thighs, palms down on the mattress): they never show
      for (const side of [-1, 1] as const) {
        const g = goal(local(a, 0.1 * side, APT.bedTop + 0.02, 0.15), dirOf(a, side, -0.3, -0.6), dirOf(a, 0, 0, 1), V(0, -1, 0));
        if (side < 0) a.handR = g;
        else a.handL = g;
      }
      a.gripR = a.gripL = { grip: 'flat' };
      // (down at the floor; at the bell, her head comes up to the bedroom door)
      a.look = along(t, [[EDGE, local(a, 0.1, 0, 1.0)], [37.55, BED_DOORWAY.clone().add(V(0.4, 1.3, -0.3))]], 0.4);
      if (t < EDGE2) {
        // wide, from the bedroom doorway: the room, the bed, her on the edge of it
        const k = ramp(t, EDGE, EDGE2);
        shot(w, V(-0.38, 1.38, 0.66).lerp(V(-0.6, 1.32, 0.8), k), V(-2.35, 0.82, 1.95), 46, EDGE_AT.clone().add(V(0, 1.0, 0)), 0.3);
        s.amb = 0.9;
      } else {
        // in front of her, low, close: her bowed head; the bell; her eyes come up past the lens
        const head = w.aditiEyes.head.clone();
        const k = ramp(t, EDGE2, WALK);
        shot(w, local(a, -0.32 + 0.04 * k, 0.98, 1.0 - 0.12 * k), head.clone().add(V(0, -0.06, 0)), 30, head, 0.55);
        s.amb = 0.6;
      }
      w.lens.shake = 0.0006;
      sound.bed('fan', 0.3);
      sfx.bed('morning', 0.35);
    } else if (u < MACRO) {
      /* ── the front door: it opens; nobody; left, right; and down: something on the tiles ── */
      const step = ramp(u, 32.6, 33.1);
      a.pos.copy(DOOR_AT).lerp(THRESH, step);
      a.yaw = Math.PI - 0.12;
      a.fp = true;
      a.breathRate = 0.32;
      // (her eyes are the lens: no body under it, no hand on the door)
      a.visible = false;
      TAPE.show = true;
      TAPE.pos.copy(ON_MAT.pos);
      TAPE.quat.copy(ON_MAT.quat);
      const eye = eyeOr(w, a.pos.clone().add(V(0, 1.5, 0)));
      const marks: [number, THREE.Vector3][] = [
        [31, onDoor(0, 0.72, 1.12)], [31.85, V(2.85, 1.45, -1.6)], [32.95, V(1.0, 1.4, -1.0)], [33.6, V(4.7, 1.45, -1.0)],
        [34.3, ON_MAT.pos.clone().add(V(0, 0.02, 0))],
      ];
      const look = along(u, marks, 0.5);
      a.look = look;
      const notice = ramp(u, 34.45, 34.95);
      pov(w, eye, look, 60 - 26 * notice, notice > 0.5);
      w.lens.shake = 0.002;
      sfx.bed('morning', 0.5 + 0.2 * step);
      sound.bed('fan', 0.12);
    } else if (u < DESK) {
      /* ── on the tiles: a cassette; on its label, in ballpoint, her name ── */
      a.visible = false;
      TAPE.show = true;
      TAPE.pos.copy(ON_MAT.pos);
      TAPE.quat.copy(ON_MAT.quat);
      const k = ramp(u, MACRO, DESK);
      const on = ON_MAT.pos.clone().add(V(0.0, 0.004, 0));
      shot(w, on.clone().add(V(-0.05 + 0.03 * k, 0.24 - 0.08 * k, 0.2 - 0.07 * k)), on, 30 - 6 * k, on, 0.9);
      w.lens.shake = 0.0006;
      s.amb = 0.8;
      sfx.bed('morning', 0.55);
      sound.bed('fan', 0.08);
    } else if (u < END) {
      /* ── the desk: she looks at the recorder; her eyes; the flap springs, the cassette goes in, the flap shuts, PLAY; her mother's voice ── */
      a.pos.copy(APT.chair).add(V(0.26, 0, -0.1));
      a.yaw = Math.PI / 2;
      a.sit = 1;
      a.seatH = 0.47;
      // (she leans in to the recorder while she loads it, and again to the voice)
      a.lean = 0.08 + 0.32 * ramp(u, 47.5, 49.3) + 0.14 * window4(u, 41.0, 41.4, 43.9, 44.4);
      a.breathRate = 0.28;
      a.fear = 0.15 + 0.4 * ramp(u, 47.7, 50.7);
      // her hands stay in her lap, under the desk's edge: what they do is seen in the recorder, never them
      a.handL = onLap(a, 1);
      a.handR = onLap(a, -1);
      a.gripL = a.gripR = { grip: 'relax' };
      // the flap springs open at the eject key; it is pushed shut on the cassette
      s.deckDoor = ramp(u, 41.32, 41.46, easeOut) * (1 + 0.06 * Math.sin(Math.max(0, u - 41.46) * 30) * Math.exp(-Math.max(0, u - 41.46) * 9)) * (1 - ramp(u, 42.62, 42.88));
      const playing = u >= PLAY && u < STOP;
      // (her phone, face up and dark by the recorder: she'll call from it)
      s.phone = 1;
      s.playKey = playing ? 1 : ramp(u, 43.82, PLAY);
      s.deckLit = playing ? 1 : 0.35;
      TAPE.reel = playing ? (u - PLAY) * 4.5 : 0;
      // the cassette: seated in the open flap (it went in off the frame, on her face), shut in with it
      const tp = inDoor(s.deckDoor, 0);
      TAPE.show = u >= SHUT;
      TAPE.pos.copy(tp.pos);
      TAPE.quat.copy(tp.quat);
      const deckFace = V(APT.deck.x - 0.05, APT.deck.y + 0.11, APT.deck.z);
      a.look = deckFace;
      if (u < EYES) {
        // over her right shoulder: she looks at the recorder
        const head = w.aditiEyes.head.clone();
        const k = ramp(u, DESK, EYES);
        shot(w, a.pos.clone().add(V(-0.62 + 0.08 * k, 1.36, 0.5 - 0.05 * k)), deckFace.clone().lerp(head, 0.3), 30, deckFace, 0.35);
        s.amb = 0.8;
      } else if (u < REC) {
        // her eyes, from the side, close: on it
        s.aditiLid = -0.15;
        const eye = eyeOr(w, a.pos.clone().add(V(0.1, 1.15, 0)));
        const k = ramp(u, EYES, REC);
        shot(w, eye.clone().add(V(0.25 - 0.03 * k, 0.015, 0.2 - 0.02 * k)), eye.clone().add(V(0.01, -0.012, -0.012)), 16, eye, 0.9);
        s.amb = 0.4;
        // (the light off the window behind the recorder: half her face)
        s.key = 1.4;
        s.keyX = eye.x + 0.45;
        s.keyY = eye.y + 0.15;
        s.keyZ = eye.z + 0.45;
      } else if (u < INS || (u >= SHUT && u < KEY)) {
        // the recorder, close, its keys below the frame: the flap springs open on the empty well; then the
        // cassette in it, and the flap pushed to
        const well = DECK_PIVOT.clone().add(V(0, 0.05, 0.005));
        const k = u < INS ? ramp(u, REC, INS) : ramp(u, SHUT, KEY);
        shot(w, well.clone().add(V(-0.17 + 0.015 * k, 0.07 - 0.005 * k, 0.22 - 0.02 * k)), well.clone().add(V(-0.01, 0.015, 0)), 28, well, 0.6);
        s.amb = 0.7;
      } else if (u < SHUT) {
        // her face over it, from the recorder's side, low: the cassette going in is a sound
        s.aditiLid = -0.25;
        const eye = eyeOr(w, a.pos.clone().add(V(0.1, 1.15, 0)));
        const k = ramp(u, INS, SHUT);
        shot(w, eye.clone().add(V(0.36 - 0.03 * k, -0.11, -0.16)), eye.clone().add(V(0.02, -0.03, 0)), 22, eye, 0.8);
        s.amb = 0.45;
        s.key = 1.2;
        s.keyX = eye.x + 0.4;
        s.keyY = eye.y + 0.1;
        s.keyZ = eye.z - 0.35;
      } else if (u < REELS) {
        // PLAY: the key goes down (pressed from above the frame)
        const key = PLAY_KEY.clone();
        shot(w, key.clone().add(V(-0.17, 0.08, 0.1 - 0.015 * ramp(u, KEY, REELS))), key.clone().add(V(0, 0, 0.02)), 30, key, 1.0);
        s.amb = 0.7;
      } else if (u < OTS || (u >= HUBS && u < PROFILE)) {
        // the hubs turning behind the flap's window, slowly closer (and again, closer still, at "Platform Zero")
        const on = TAPE.pos.clone();
        const k = u < OTS ? ramp(u, REELS, OTS) : 0.6 + 0.4 * ramp(u, HUBS, PROFILE);
        shot(w, on.clone().add(V(-0.3 + 0.1 * k, 0.05 - 0.02 * k, -0.06 + 0.03 * k)), on, 28 - 4 * (u >= HUBS ? 1 : 0), on, 0.9);
        s.amb = 0.7;
      } else if (u < HUBS) {
        // behind her, slowly in, as she leans to the voice
        const head = w.aditiEyes.head.clone();
        const k = ramp(u, OTS, HUBS);
        shot(w, a.pos.clone().add(V(-0.55 + 0.17 * k, 1.38, 0.45 - 0.13 * k)), deckFace.clone().lerp(head, 0.3), 34 - 6 * k, deckFace, 0.4);
        s.amb = 0.75;
      } else if (u < GRILLE) {
        // her face in the deck's light, from the side
        const head = w.aditiEyes.head.clone();
        const k = ramp(u, PROFILE, GRILLE);
        shot(w, head.clone().add(V(0.14 - 0.02 * k, -0.05, 0.56 - 0.06 * k)), head.clone().add(V(0.05, -0.04, 0)), 28, head, 0.6);
        s.amb = 0.45;
      } else if (u < PUSH) {
        // the deck, low, at the speaker: the voice is in there
        const k = ramp(u, GRILLE, PUSH);
        shot(w, deckFace.clone().add(V(-0.36 + 0.08 * k, -0.04, 0.17 - 0.04 * k)), deckFace.clone().add(V(0, -0.005, 0)), 30, deckFace, 0.5);
        s.amb = 0.6;
      } else {
        // her face, slowly in to her eyes: the last of it, the stop, "Maa?"
        a.look = deckFace.clone().add(V(0, 0.05, 0));
        s.aditiLid = -0.3 * ramp(u, 63.5, 65.5) - 0.3 * ramp(u, 68.6, 68.9);
        const eye = eyeOr(w, a.pos.clone().add(V(0.1, 1.15, 0)));
        const k = ramp(u, PUSH, END);
        shot(w, eye.clone().add(V(0.16 - 0.08 * k, -0.04 + 0.03 * k, 0.6 - 0.32 * k)), eye.clone().add(V(0.03 - 0.01 * k, -0.03 + 0.025 * k, 0)), 28 - 6 * k, eye, 0.5);
        s.amb = 0.4;
        s.key = 0.9 * ramp(u, PUSH, PUSH + 1.5);
        s.keyX = eye.x + 0.5;
        s.keyY = eye.y - 0.12;
        s.keyZ = eye.z + 0.05;
      }
      w.lens.shake = 0.001;
      sound.bed('hiss', playing ? 0.32 + 0.1 * ramp(u, 60, 66) : 0);
      sfx.bed('morning', 0.22);
      sound.bed('fan', 0.1);
    } else if (u < CALL) {
      /* ── black: "I need to call Kabir." ── */
      w.black = 1;
      a.visible = false;
      card(w, u, END + 0.7, CALL - 0.3, 'I need to call Kabir.', undefined, 'chapter');
      sound.bed('hiss', 0);
      sfx.bed('morning', 0.12);
      sound.bed('fan', 0.05);
    } else if (u < HANG + 1.2) {
      /* ── the call: her phone on the desk on speaker, the recorder by it, the cassette still in it ── */
      a.pos.copy(APT.chair).add(V(0.26, 0, -0.1));
      a.yaw = Math.PI / 2;
      a.sit = 1;
      a.seatH = 0.47;
      a.lean = 0.12 + 0.06 * window4(u, HER, HER + 0.5, HIS - 0.5, HIS);
      a.breathRate = 0.3;
      a.fear = 0.35 - 0.2 * ramp(u, LAST, HANG);
      // (her hands in her lap, under the desk's edge, as at the recorder)
      a.handL = onLap(a, 1);
      a.handR = onLap(a, -1);
      a.gripL = a.gripR = { grip: 'relax' };
      const tp = inDoor(0, 0);
      TAPE.show = true;
      TAPE.pos.copy(tp.pos);
      TAPE.quat.copy(tp.quat);
      s.deckLit = 0.35;
      s.phone = 1;
      s.phoneLit = 1 - ramp(u, HANG - 0.3, HANG + 0.4);
      s.callSecs = u < PICK ? -1 : u - PICK + 0.4;
      const deckFace = V(APT.deck.x - 0.05, APT.deck.y + 0.11, APT.deck.z);
      const ph = V(APT.deck.x - 0.2, APT.deskTop + 0.01, APT.deck.z + 0.36);
      a.look = u < LAST ? ph.clone().lerp(deckFace, u >= HER && u < HIS ? 0.5 : 0) : deckFace;
      w.black = Math.max(1 - ramp(u, CALL, CALL + 1.4), ramp(u, HANG, HANG + 1.2));
      if (u < HER) {
        // the phone face up on the desk, calling; the recorder behind it
        const k = ramp(u, CALL, HER);
        shot(w, ph.clone().add(V(-0.17 + 0.04 * k, 0.15 - 0.03 * k, 0.15 - 0.03 * k)), ph.clone().lerp(deckFace, 0.1), 34, ph, 0.6);
        s.amb = 0.6;
      } else if (u < HIS || u >= LAST) {
        // her face, low across the desk, the recorder soft by the frame's edge (closer at the end)
        const eye = eyeOr(w, a.pos.clone().add(V(0.1, 1.15, 0)));
        const close = u >= LAST;
        const k = close ? ramp(u, LAST, HANG) : ramp(u, HER, HIS);
        const from = close ? V(0.2 - 0.03 * k, -0.05, 0.3 - 0.05 * k) : V(0.48 - 0.06 * k, -0.13, 0.3 - 0.04 * k);
        shot(w, eye.clone().add(from), eye.clone().add(V(0.02, -0.04, 0)), close ? 24 : 30, eye, 0.6);
        s.amb = 0.5;
        s.key = 0.6;
        s.keyX = eye.x + 0.5;
        s.keyY = eye.y - 0.1;
        s.keyZ = eye.z + 0.1;
      } else {
        // the phone again, lower and closer, the call's clock running, the recorder dark behind it: his voice in the room
        const k = ramp(u, HIS, LAST);
        shot(w, ph.clone().add(V(-0.13 + 0.02 * k, 0.09 - 0.01 * k, 0.1 - 0.015 * k)), ph.clone().lerp(deckFace, 0.18), 32, ph, 0.6);
        s.amb = 0.6;
      }
      w.lens.shake = 0.0008;
      sound.bed('hiss', 0);
      sfx.bed('morning', 0.2);
      sound.bed('fan', 0.1);
    } else {
      /* ── black; the title ── */
      w.black = 1;
      a.visible = false;
      TAPE.show = false;
      card(w, u, HANG + 1.8, D - O - 0.3, 'NISHI: THE THIRD CALL', 'CHAPTER 1 — ESCAPE FROM THE STATION', 'title');
      sound.bed('hiss', 0);
      sfx.bed('morning', 0);
      sound.bed('fan', 0);
    }
    sfx.bed('void', 0);
    sound.bed('drone', 0);
  },
};
