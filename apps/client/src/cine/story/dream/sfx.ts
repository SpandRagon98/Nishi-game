import { audio } from '../../../audio/engine';

/**
 * The opening dream's own sounds, made from the game's audio engine like the story's (sound.ts, whose
 * beds and one-shots the scene also uses): the dream's dark space and its echo, a child's bare feet
 * on stone, the face's sting, a gasp; the morning's crows and traffic; the doorbell, the door's
 * handle, a cassette in the hand, in the deck, the deck's keys and motor; a ghost's breath; and a quiet
 * score under the film (a cold pad and a few far notes, made here: no recording).
 */
type Bed = { gain: GainNode; stop: () => void; tick?: (level: number) => void };
type BedName = 'void' | 'morning' | 'score' | 'ghost';

class DreamSfx {
  private beds: Partial<Record<BedName, Bed>> = {};
  private live = new Set<AudioScheduledSourceNode>();
  private verb: ConvolverNode | null = null;

  private get ctx() {
    return audio.ctx;
  }
  private at(delay = 0) {
    return (this.ctx?.currentTime ?? 0) + delay;
  }

  /** the dream's space: no walls, a long dark tail */
  private space() {
    const ctx = this.ctx!;
    if (!this.verb) {
      const n = Math.floor(ctx.sampleRate * 3.4);
      const ir = ctx.createBuffer(2, n, ctx.sampleRate);
      for (let c = 0; c < 2; c++) {
        const d = ir.getChannelData(c);
        let lp = 0;
        for (let i = 0; i < n; i++) {
          lp += (Math.random() * 2 - 1 - lp) * 0.18; // dark
          d[i] = lp * Math.exp((-4.2 * i) / n) * (i < ctx.sampleRate * 0.03 ? i / (ctx.sampleRate * 0.03) : 1);
        }
      }
      this.verb = ctx.createConvolver();
      this.verb.buffer = ir;
      const g = ctx.createGain();
      g.gain.value = 0.9;
      this.verb.connect(g).connect(audio.buses.effects);
    }
    return this.verb;
  }

  private makeBed(name: BedName): Bed | null {
    const ctx = this.ctx;
    if (!ctx) return null;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.connect(name === 'score' ? audio.buses.music : audio.buses.ambience);
    const stops: (() => void)[] = [];
    const noise = (brown: boolean, type: BiquadFilterType, f: number, q: number, level: number) => {
      const s = audio.noiseSrc(true, brown);
      const fl = ctx.createBiquadFilter();
      fl.type = type;
      fl.frequency.value = f;
      fl.Q.value = q;
      const g = ctx.createGain();
      g.gain.value = level;
      s.connect(fl).connect(g).connect(gain);
      s.start();
      stops.push(() => s.stop());
      return { fl, g };
    };
    const lfo = (target: AudioParam, rate: number, depth: number) => {
      const o = ctx.createOscillator();
      o.frequency.value = rate;
      const g = ctx.createGain();
      g.gain.value = depth;
      o.connect(g).connect(target);
      o.start();
      stops.push(() => o.stop());
    };
    if (name === 'void') {
      // a deep hum that never settles, and a far wind moving through a space with no walls
      for (const [f, a] of [[36, 0.07], [36.6, 0.06], [54.2, 0.02], [72.9, 0.008]] as const) {
        const o = ctx.createOscillator();
        o.frequency.value = f;
        const g = ctx.createGain();
        g.gain.value = a;
        o.connect(g).connect(gain);
        o.start();
        stops.push(() => o.stop());
      }
      const a = noise(false, 'bandpass', 380, 1.4, 0.22);
      lfo(a.fl.frequency, 0.07, 170);
      lfo(a.g.gain, 0.13, 0.1);
      const b = noise(true, 'lowpass', 160, 0.6, 0.35);
      lfo(b.g.gain, 0.05, 0.15);
      // a high air, like breath held in a huge room
      const c = noise(false, 'bandpass', 2400, 3, 0.03);
      lfo(c.fl.frequency, 0.04, 600);
      return { gain, stop: () => stops.forEach((s) => s()) };
    }
    const osc = (type: OscillatorType, f: number, level: number, out: AudioNode = gain) => {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = f;
      const g = ctx.createGain();
      g.gain.value = level;
      o.connect(g).connect(out);
      o.start();
      stops.push(() => o.stop());
      return o;
    };
    if (name === 'score') {
      // a cold minor pad, very low in the mix: four voices, each two detuned triangles through a dark
      // filter, moving to the next chord every eight seconds; now and then a high note far off in the
      // dream's space, like a music box in another room
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 820;
      lp.Q.value = 0.4;
      lp.connect(gain);
      lfo(lp.frequency, 0.05, 220);
      const CHORDS = [
        [146.83, 174.61, 220.0, 329.63], // Dm(add9)
        [116.54, 174.61, 233.08, 329.63], // B♭(♯11)
        [130.81, 196.0, 233.08, 311.13], // Cm-ish, a semitone wrong
        [110.0, 164.81, 207.65, 277.18], // A, the leading tone
      ];
      const voices = CHORDS[0].map((f, i) => [osc('triangle', f * 0.997, 0.11 - i * 0.015, lp), osc('triangle', f * 1.004, 0.11 - i * 0.015, lp)]);
      const box = [587.33, 698.46, 880.0, 1046.5, 659.25, 1174.66];
      let chord = 0;
      let nextChord = ctx.currentTime + 8;
      let nextNote = ctx.currentTime + 3;
      const tick = (level: number) => {
        const t = ctx.currentTime;
        if (t >= nextChord) {
          chord = (chord + 1) % CHORDS.length;
          nextChord = t + 8;
          voices.forEach(([a, b], i) => {
            a.frequency.setTargetAtTime(CHORDS[chord][i] * 0.997, t, 0.9);
            b.frequency.setTargetAtTime(CHORDS[chord][i] * 1.004, t, 0.9);
          });
        }
        if (level > 0.01 && t >= nextNote) {
          nextNote = t + 2.6 + Math.random() * 4;
          const f = box[Math.floor(Math.random() * box.length)];
          audio.tone(f, 'sine', t, 0.004, 0.022 * level / 0.05, 2.4, this.space());
          audio.tone(f * 2.01, 'sine', t, 0.004, 0.006 * level / 0.05, 0.9, this.space());
        }
      };
      return { gain, stop: () => stops.forEach((s) => s()), tick };
    }
    if (name === 'ghost') {
      // the thing that is her: a growl under hearing, slowly bending; a breath that isn't a person's,
      // in and out at the wrong rate; and high above, two tones beating against each other
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 260;
      lp.connect(gain);
      const growl = osc('sawtooth', 55, 0.16, lp);
      lfo(growl.frequency, 0.31, 4);
      osc('sawtooth', 82.6, 0.05, lp);
      for (const [f, q] of [[720, 5], [1180, 6], [2500, 4]] as const) {
        const b = noise(false, 'bandpass', f, q, 0.0);
        lfo(b.g.gain, 0.37 + f / 9000, 0.09);
        lfo(b.g.gain, 2.9 + f / 3000, 0.04);
        lfo(b.fl.frequency, 0.23, f * 0.12);
      }
      for (const f of [1760, 1811, 1864]) osc('sine', f, 0.006);
      return { gain, stop: () => stops.forEach((s) => s()) };
    }
    // the morning: the city a few streets off, and crows on the cornice
    noise(true, 'lowpass', 240, 0.5, 0.28);
    noise(false, 'bandpass', 1100, 0.4, 0.015);
    let next = 0;
    const tick = (level: number) => {
      const t = ctx.currentTime;
      if (level < 0.05 || t < next) return;
      next = t + 1.4 + Math.random() * 3.2;
      const r = Math.random();
      if (r < 0.55) this.crow(Math.random() * 1.6 - 0.8, (0.5 + Math.random() * 0.5) * level);
      else if (r < 0.85) this.chirp(Math.random() * 1.4 - 0.7, level);
      else this.horn(level);
    };
    return { gain, stop: () => stops.forEach((s) => s()), tick };
  }

  /** a bed's level this frame */
  bed(name: BedName, level: number) {
    const ctx = this.ctx;
    if (!ctx) return;
    let b = this.beds[name];
    if (!b && level <= 0) return;
    if (!b) {
      b = this.makeBed(name) ?? undefined;
      if (!b) return;
      this.beds[name] = b;
    }
    b.gain.gain.setTargetAtTime(level, ctx.currentTime, 0.12);
    b.tick?.(level);
  }

  private pan(p: number, bus: GainNode = audio.buses.effects) {
    const s = this.ctx!.createStereoPanner();
    s.pan.value = p;
    s.connect(bus);
    return s;
  }

  // ── the dream ──

  /** one small bare foot on stone, with the space's echo */
  foot(loud = 1, side = 0) {
    if (!this.ctx) return;
    const t = this.at();
    const d = this.pan(side * 0.25);
    const v = this.space();
    for (const out of [d, v]) {
      audio.burst(t, 0.05, 0.3 * loud, { type: 'lowpass', f: 700 }, out, true);
      audio.burst(t + 0.008, 0.03, 0.06 * loud, { type: 'bandpass', f: 2600, q: 1.5 }, out);
    }
  }

  /** her breath running: short, high, frightened (with the echo) */
  pant(gain = 1) {
    if (!this.ctx) return;
    const t = this.at();
    const f = audio.burst(t, 0.22, 0.05 * gain, { type: 'bandpass', f: 1800, q: 1.2 }, this.space());
    f.frequency.setValueAtTime(1500, t);
    f.frequency.linearRampToValueAtTime(2300, t + 0.2);
    audio.burst(t, 0.2, 0.06 * gain, { type: 'bandpass', f: 1900, q: 1.1 }, audio.buses.effects);
  }

  /** the face: everything at once, a hit under the cry */
  sting() {
    if (!this.ctx) return;
    const t = this.at();
    const d = audio.buses.effects;
    audio.burst(t, 0.9, 0.9, { type: 'lowpass', f: 180 }, d, true);
    audio.tone(41, 'sine', t, 0.002, 0.7, 1.3, d);
    for (const f of [1210, 1290, 1677, 2203]) audio.tone(f, 'sawtooth', t, 0.004, 0.018, 0.7, this.space());
    audio.burst(t, 0.6, 0.35, { type: 'highpass', f: 3000 }, d);
  }

  /** noise swept from f0 to f1 over `dur`, in the dream's space as well as close */
  private sweep(t: number, dur: number, gain: number, f0: number, f1: number, q: number, far = 0.6) {
    for (const [out, k] of [[audio.buses.effects, 1], [this.space(), far]] as const) {
      const f = audio.burst(t, dur, gain * k, { type: 'bandpass', f: f0, q }, out);
      f.frequency.setValueAtTime(f0, t);
      f.frequency.exponentialRampToValueAtTime(f1, t + dur * 0.9);
    }
  }

  /** she is smoke: the warmth goes out of the air, it rushes away down the dark, and settles into her again */
  vanish() {
    if (!this.ctx) return;
    const t = this.at();
    this.sweep(t, 0.9, 0.3, 2600, 420, 0.9);
    this.sweep(t + 0.5, 1.5, 0.22, 380, 1900, 1.4, 1);
    this.sweep(t + 1.7, 1.2, 0.09, 3200, 900, 2.5, 1);
    // a chord with no floor, sinking
    const ctx = this.ctx;
    for (const [f, a] of [[311, 0.022], [329.6, 0.02], [466, 0.012]] as const) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.setValueAtTime(f, t);
      o.frequency.exponentialRampToValueAtTime(f * 0.5, t + 2.6);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(a, t + 0.25);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 2.7);
      o.connect(g).connect(this.space());
      o.start(t);
      o.stop(t + 2.8);
    }
  }

  /** the air drawn in before the push */
  gather(secs: number) {
    if (!this.ctx) return;
    const t = this.at();
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.02, t);
    g.gain.exponentialRampToValueAtTime(1, t + secs);
    g.gain.setValueAtTime(0, t + secs + 0.01);
    g.connect(audio.buses.effects);
    const f = audio.burst(t, secs * 3, 0.5, { type: 'bandpass', f: 300, q: 0.8 }, g);
    f.frequency.setValueAtTime(260, t);
    f.frequency.exponentialRampToValueAtTime(2400, t + secs);
  }

  /** the push itself: under hearing, then the wind of being thrown, then ears ringing */
  blast() {
    if (!this.ctx) return;
    const t = this.at();
    const d = audio.buses.effects;
    audio.burst(t, 0.7, 1, { type: 'lowpass', f: 150 }, d, true);
    audio.burst(t, 0.16, 0.5, { type: 'lowpass', f: 1400 }, d);
    audio.tone(38, 'sine', t, 0.003, 0.8, 1.1, d);
    audio.tone(61, 'sine', t, 0.003, 0.35, 0.5, d);
    audio.burst(t, 1.2, 0.5, { type: 'lowpass', f: 320 }, this.space(), true);
    this.sweep(t + 0.05, 1.05, 0.34, 1700, 300, 0.7, 0.4);
    audio.tone(3150, 'sine', t + 1.1, 0.5, 0.01, 3.2, d);
  }

  /** her back and her elbows on the wet rock */
  land() {
    if (!this.ctx) return;
    const t = this.at();
    audio.burst(t, 0.18, 0.9, { type: 'lowpass', f: 260 }, audio.buses.effects, true);
    audio.tone(58, 'sine', t, 0.002, 0.4, 0.22, audio.buses.effects);
    for (const [k, g] of [[0.1, 0.35], [0.21, 0.22], [0.36, 0.1]] as const) audio.burst(t + k, 0.05, g, { type: 'bandpass', f: 900 + k * 2000, q: 1.2 }, this.space());
  }

  /** awake: a sharp breath in through the mouth */
  gasp() {
    if (!this.ctx) return;
    const t = this.at();
    const f = audio.burst(t, 0.45, 0.16, { type: 'bandpass', f: 1300, q: 1.1 }, audio.buses.effects);
    f.frequency.setValueAtTime(900, t);
    f.frequency.linearRampToValueAtTime(2100, t + 0.35);
    audio.tone(240, 'sawtooth', t + 0.05, 0.02, 0.006, 0.3, audio.buses.effects);
  }

  // ── the morning ──

  private crow(p: number, gain: number) {
    const ctx = this.ctx!;
    const t = this.at();
    const n = 1 + Math.floor(Math.random() * 3);
    const out = this.pan(p, audio.buses.ambience);
    for (let i = 0; i < n; i++) {
      const s = t + i * (0.34 + Math.random() * 0.1);
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(620, s);
      o.frequency.exponentialRampToValueAtTime(430, s + 0.26);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1500;
      bp.Q.value = 1.3;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, s);
      g.gain.linearRampToValueAtTime(0.03 * gain, s + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0005, s + 0.28);
      o.connect(bp).connect(g).connect(out);
      o.start(s);
      o.stop(s + 0.3);
      audio.burst(s, 0.22, 0.012 * gain, { type: 'bandpass', f: 2200, q: 2 }, out);
    }
  }

  private chirp(p: number, gain: number) {
    const ctx = this.ctx!;
    const t = this.at();
    const out = this.pan(p, audio.buses.ambience);
    for (let i = 0; i < 3 + Math.floor(Math.random() * 3); i++) {
      const s = t + i * 0.11;
      const o = ctx.createOscillator();
      o.frequency.setValueAtTime(3600 + Math.random() * 900, s);
      o.frequency.exponentialRampToValueAtTime(5200, s + 0.06);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, s);
      g.gain.linearRampToValueAtTime(0.008 * gain, s + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0002, s + 0.08);
      o.connect(g).connect(out);
      o.start(s);
      o.stop(s + 0.09);
    }
  }

  /** a taxi's horn a few streets away */
  private horn(gain: number) {
    const t = this.at();
    const out = this.pan(Math.random() - 0.5, audio.buses.ambience);
    for (const f of [415, 523]) audio.tone(f, 'square', t, 0.02, 0.004 * gain, 0.35 + Math.random() * 0.3, out);
  }

  /** the flat's doorbell: an electric ding-dong, two falling notes */
  bell() {
    if (!this.ctx) return;
    const t = this.at();
    const out = this.pan(0.35);
    for (const [s, f] of [[0, 659], [0.42, 523]] as const) {
      for (const [r, a, d] of [[1, 0.09, 1.4], [2.76, 0.02, 0.5], [5.4, 0.008, 0.25]] as const) audio.tone(f * r, 'sine', t + s, 0.003, a, d, out);
      audio.burst(t + s, 0.02, 0.05, { type: 'bandpass', f: 2800, q: 2 }, out);
    }
  }

  /** a lever handle pressed down, the latch drawn */
  handle() {
    if (!this.ctx) return;
    const t = this.at();
    audio.burst(t, 0.05, 0.25, { type: 'bandpass', f: 2400, q: 3 }, audio.buses.effects);
    audio.tone(880, 'triangle', t + 0.04, 0.002, 0.025, 0.12, audio.buses.effects);
  }

  /** a cassette picked up off the mat, turned in the fingers: its plastic and the spools inside */
  cassette() {
    if (!this.ctx) return;
    const t = this.at();
    for (let i = 0; i < 4; i++) audio.burst(t + i * 0.09 + Math.random() * 0.03, 0.025, 0.05, { type: 'bandpass', f: 3800 + Math.random() * 1200, q: 3 }, audio.buses.effects);
  }

  /** the cassette seated in the deck's door (a slide, a click), and the door shut on it */
  insert() {
    if (!this.ctx) return;
    const t = this.at();
    audio.burst(t, 0.12, 0.05, { type: 'bandpass', f: 2600, q: 1 }, audio.buses.effects);
    audio.burst(t + 0.14, 0.03, 0.3, { type: 'bandpass', f: 3200, q: 4 }, audio.buses.effects);
    audio.tone(1500, 'square', t + 0.14, 0.001, 0.02, 0.03, audio.buses.effects);
  }
  shut() {
    if (!this.ctx) return;
    const t = this.at();
    audio.burst(t, 0.04, 0.3, { type: 'bandpass', f: 1900, q: 2 }, audio.buses.effects);
    audio.tone(230, 'triangle', t, 0.002, 0.08, 0.1, audio.buses.effects);
  }

  /** PLAY: the key going down, the pinch roller, the motor finding speed */
  play() {
    if (!this.ctx) return;
    const t = this.at();
    audio.burst(t, 0.06, 0.4, { type: 'bandpass', f: 1400, q: 2 }, audio.buses.effects);
    audio.tone(150, 'triangle', t, 0.002, 0.15, 0.1, audio.buses.effects);
    const o = this.ctx.createOscillator();
    o.frequency.setValueAtTime(60, t + 0.05);
    o.frequency.linearRampToValueAtTime(118, t + 0.35);
    const g = this.ctx.createGain();
    g.gain.value = 0.008;
    o.connect(g).connect(audio.buses.effects);
    o.start(t + 0.05);
    o.stop(t + 0.6);
  }

  /** the tape running out of signal: the STOP click of the auto-stop */
  stop() {
    if (!this.ctx) return;
    const t = this.at();
    audio.burst(t, 0.04, 0.35, { type: 'bandpass', f: 1700, q: 3 }, audio.buses.effects);
    audio.tone(190, 'triangle', t, 0.002, 0.1, 0.08, audio.buses.effects);
  }

  /** a call going out on speaker: the ringback, burr-burr (it rings `n` times) */
  ringback(n = 1) {
    if (!this.ctx) return;
    const t = this.at();
    for (let i = 0; i < n; i++)
      for (const s of [0, 0.6]) for (const f of [400, 450]) audio.tone(f, 'sine', t + i * 3 + s, 0.01, 0.012, 0.4, audio.buses.effects);
  }

  /** the line opens: a click, a breath of line noise */
  pickup() {
    if (!this.ctx) return;
    const t = this.at();
    audio.burst(t, 0.03, 0.2, { type: 'bandpass', f: 2200, q: 2 }, audio.buses.effects);
    audio.burst(t + 0.03, 0.4, 0.015, { type: 'bandpass', f: 1500, q: 0.6 }, audio.buses.effects);
  }

  // ── transport ──

  hush() {
    for (const n of this.live) {
      try {
        n.stop();
      } catch {
        /* already stopped */
      }
    }
    this.live.clear();
    const ctx = this.ctx;
    for (const b of Object.values(this.beds)) b?.gain.gain.setTargetAtTime(0, ctx?.currentTime ?? 0, 0.03);
  }
  clear() {
    this.hush();
    for (const b of Object.values(this.beds)) {
      b?.stop();
      b?.gain.disconnect();
    }
    this.beds = {};
  }
}

export const sfx = new DreamSfx();
