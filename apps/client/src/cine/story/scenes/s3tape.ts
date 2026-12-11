import { ramp, window4, wobble } from '../../timeline';
import type { SceneDef } from '../engine';
import { FLAT, deckAt } from '../sets/flat';
import { sound } from '../sound';
import { L, V, eyes, rest, seat, shot, stand, yawTo } from './common';
import { nightBeds } from './flat';

/**
 * 3 · SUBJECT 047. The tape plays: a researcher's field recording from Rai Bari, 14 July 1999. Seven
 * locks thrown one after another; footsteps crossing the stereo field; then her mother's voice on the
 * tape, a bang, a shout, static, and a small child calling for its mother: Aditi's own voice at seven.
 * Her mother: “No! That's not Aditi!”
 */
const D = 108;
const LOCKS = [20.5, 21.6, 22.6, 23.7, 24.6, 25.8, 26.9];

export const S3: SceneDef = {
  n: 3,
  title: 'Subject 047',
  where: '4:52 AM · The studio',
  set: 'flat',
  duration: D,
  lines: [
    L(3, 's3_r_project', 'RESEARCHER', undefined, 'Project Shunya. Field transfer recording. Site number two.', 'tape'),
    L(8, 's3_r_location', 'RESEARCHER', undefined, 'Location… Rai Bari. West Bengal.', 'tape'),
    L(12, 's3_r_date', 'RESEARCHER', undefined, 'Date… fourteenth July, nineteen ninety-nine.', 'tape'),
    L(17, 's3_r_sealed', 'RESEARCHER', undefined, 'Seven rooms have been sealed.', 'tape'),
    L(28.6, 's3_r_unaccounted', 'RESEARCHER', undefined, 'All seven residents remain unaccounted for.', 'tape'),
    L(32.6, 's3_r_inside', 'RESEARCHER', undefined, 'The doors were locked from inside.', 'tape'),
    L(36, 's3_r_problem', 'RESEARCHER', undefined, 'The problem is…', 'tape'),
    L(38.6, 's3_r_walking', 'RESEARCHER', undefined, 'We can still hear them walking.', 'tape'),
    L(47.6, 's3_m_stop', 'MA', 'Recording-ta bondho korun.', 'Stop the recording.', 'tape'),
    L(50.2, 's3_aditi_kabir', 'ADITI', 'Kabir…', 'Kabir…'),
    L(51.6, 's3_kabir_ki', 'KABIR', 'Ki?', 'What?'),
    L(52.7, 's3_aditi_voice', 'ADITI', 'Eta Mayer gola.', "That's Ma's voice."),
    L(55.2, 's3_m_please', 'MA', 'Please. Ekhane ar recording korben na.', "Please. Don't record here any more.", 'tape'),
    L(59.2, 's3_r_doctor', 'RESEARCHER', undefined, 'Doctor Sen, we need to know what happened inside the seventh room.', 'tape'),
    L(63.6, 's3_m_understand', 'MA', 'Apnara bujhte parchhen na.', "You don't understand.", 'tape'),
    L(66.5, 's3_r_who', 'RESEARCHER', undefined, 'WHO OPENED THAT DOOR?', 'tape'),
    L(71.2, 's3_c_maa', 'CHILD', 'Maa…?', 'Ma…?', 'tape'),
    L(74.2, 's3_c_door', 'CHILD', 'Maa… dorja khol.', 'Ma… open the door.', 'tape'),
    L(77.6, 's3_aditi_thisvoice', 'ADITI', 'Ei golata…', 'This voice…'),
    L(79.6, 's3_kabir_wrong', 'KABIR', 'Ki hoyechhe?', "What's wrong?"),
    L(81.2, 's3_aditi_mine', 'ADITI', 'Eta amar gola.', "It's my voice.", 'whisper'),
    L(83.8, 's3_c_here', 'CHILD', 'Maa… ami ekhane achhi.', "Ma… I'm here.", 'tape'),
    L(87.2, 's3_m_notaditi', 'MA', 'Na! Ota Aditi noy!', "No! That's not Aditi!", 'tape'),
    L(91.6, 's3_kabir_old', 'KABIR', 'Aditi… tui tokhon koto bochhorer chhili?', 'Aditi… how old were you then?'),
    L(95.4, 's3_aditi_seven', 'ADITI', 'Saat.', 'Seven.'),
    L(97.4, 's3_kabir_remember', 'KABIR', 'Tor kichhu mone achhe?', 'Do you remember any of it?'),
    L(100, 's3_aditi_no', 'ADITI', 'Na.', 'No.'),
    L(101.8, 's3_aditi_why', 'ADITI', 'Kintu Ma okhane keno chhilo?', 'But why was Ma there?'),
  ],
  cues: [
    { at: 0.6, run: () => sound.clunk() },
    ...LOCKS.map((at, i) => ({ at, run: () => sound.tapeLock(-0.75 + (i / 6) * 1.5) })),
    { at: 41, run: () => sound.tapeSteps(-0.9, 0.9, 8, 0.72) },
    { at: 66.1, run: () => sound.tapeBang() },
    { at: 68.3, run: () => sound.static(1.1, 0.5) },
    { at: 88.7, run: () => sound.static(0.8, 0.55) },
    { at: 89.4, run: () => sound.clunk() },
  ],
  gates: [],
  start: (w) => {
    Object.assign(w.set, { lights: 1, hall: 1, reelOn: 1, threaded: 1, takeup: 1, power: 1, playing: 1, studioDoor: 0, bolt: 1, bedDoor: 0.5 });
  },
  direct: (t, w) => {
    const a = w.aditi;
    const k = w.kabir;
    const s = w.set;
    rest(a);
    rest(k);
    // the tape runs until her mother's scream, then she stops it
    s.playing = t < 89.4 ? 1 : 0;
    s.vu = window4(t, 66, 66.3, 67.5, 69) + window4(t, 87.2, 87.4, 88.5, 89.2);
    s.studioDoor = 0;
    s.lights = 1;
    s.fan = 1;
    nightBeds(w, 0.8);
    sound.bed('hiss', s.playing * (0.45 + 0.25 * window4(t, 67.5, 68.3, 69.3, 70.5)));
    const fear = 0.3 + 0.4 * ramp(t, 47, 53) + 0.3 * ramp(t, 77, 82);
    seat(a, FLAT.chair, Math.PI / 2, 0.5);
    a.fp = true;
    a.fear = fear;
    a.breathRate = 0.25 + fear * 0.2;
    a.lean = 0.1 + 0.12 * ramp(t, 40, 46) - 0.15 * window4(t, 66, 66.3, 68, 70);
    // her hands: in her lap; at the end she reaches out and stops the deck
    if (t > 88.6 && t < 90.2) {
      a.handR = { at: deckAt(0.105, 0.05, 0.14), pole: V(-0.3, -1, -0.4).normalize(), fingers: V(1, -0.2, 0).normalize(), palm: V(1, 0, 0) };
      a.gripR = { grip: 'point' };
    }
    stand(k, V(2.45, 0, -1.75), 0);
    k.yaw = yawTo(k.pos, FLAT.deck);
    k.fear = 0.2 + 0.4 * ramp(t, 66, 70);
    k.lean = 0.05;
    const deck = FLAT.deck.clone().setY(1.02);
    const kHead = V(k.pos.x, 1.62, k.pos.z);
    const aHead = V(a.pos.x, 1.25, a.pos.z);
    k.look = window4(t, 50, 50.6, 54.6, 55.2) + window4(t, 79, 79.4, 104, 105) > 0.5 ? aHead : deck;
    // where she looks: the reels, Kabir when she speaks to him, down at her hands at the end
    const toK = window4(t, 49.8, 50.3, 54.4, 55) + window4(t, 79.4, 79.9, 80.9, 81.4) + window4(t, 91.4, 92, 101.6, 102.2);
    a.look = toK > 0.5 ? kHead : t > 102 ? V(3.4, 0.4, -2.5) : deck;

    w.black = 1 - ramp(t, 0.4, 3) + ramp(t, 104.5, 107);
    // shots: the reels close as it starts; her eyes; the meters when the shout comes
    if (t < 6.5) {
      const r = deckAt(0, 0.28, 0.1);
      shot(w, deckAt(-0.05, 0.36 - t * 0.008, 0.62 - t * 0.04), r, 34, r, 1.1);
    } else if (t >= 20.3 && t < 27.6) {
      // the seven locks: close on the turning take-up reel
      const r = deckAt(0.11, 0.31, 0.12);
      shot(w, deckAt(0.02, 0.36, 0.42), r, 30, r, 1.2);
    } else if (t >= 66 && t < 69.5) {
      const r = deckAt(-0.12, 0.05, 0.11);
      shot(w, deckAt(-0.08, 0.09, 0.3), r, 30, r, 1.4);
      w.lens.shake = 0.004 * window4(t, 66, 66.2, 67, 69);
    } else {
      eyes(w, 0, 0, 52 - 8 * ramp(t, 70, 84));
      w.lens.shake = 0.0015 + fear * 0.002 + 0.002 * Math.abs(wobble(t * 0.5, 9));
    }
  },
};
