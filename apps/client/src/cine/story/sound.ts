import { audio } from '../../audio/engine';

/**
 * The story preview's sound: the voices (story/voice/*.mp3, fetched as soon as this loads), the
 * scenes' beds (a car's engine and tyres, a flat's room tone and fan, tape hiss, dusk in the
 * country), and the one-shots the scripts cue (locks, knocks, a child's running feet, bells, the
 * gate). Everything is made from the game's audio engine; nothing here plays music.
 *
 * Beds are set every frame from the scene (`bed(name, level)`); one-shots fire from cues. Pausing
 * suspends the clock; `hush()` stops whatever is sounding (a seek, a restart, leaving the scene).
 */
const VOICE = import.meta.glob('./voice/*.mp3', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const voiceUrl = (id: string) => VOICE[`./voice/${id}.mp3`];
// a voice written while the page is open (the generator runs for hours) must not reload the page
// mid-scene: this module takes the update itself; the new line is heard from the next reload
if (import.meta.hot) import.meta.hot.accept(() => {});

const load = (url: string) =>
  fetch(url)
    .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`HTTP ${r.status}`))))
    .catch((e) => (console.warn('[nishi] a story sound did not load', url, e), null));
const EARLY = new Map(Object.values(VOICE).map((url) => [url, load(url)]));

/**
 * An iPhone treats sound made in code as ringer sound: its silent switch mutes it (video sound plays on).
 * A media element playing in a tap moves the page to media playback, where the switch does not apply: a
 * silent clip, looped, from the first tap (as unmute-ios-audio does, for older iPhones without
 * navigator.audioSession).
 */
const IOS = /iP(hone|od|ad)/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
let keepAlive: HTMLAudioElement | null = null;
function unmuteIOS() {
  if (!IOS || keepAlive) return;
  const n = 4410;
  const v = new DataView(new ArrayBuffer(44 + n * 2));
  const w = (o: number, t: string) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 44100, true);
  v.setUint32(28, 88200, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
  keepAlive = new Audio(URL.createObjectURL(new Blob([v], { type: 'audio/wav' })));
  keepAlive.loop = true;
  keepAlive.setAttribute('playsinline', '');
  void keepAlive.play().catch(() => (keepAlive = null)); // (refused: the next tap tries again)
}

type BedName = 'engine' | 'road' | 'room' | 'fan' | 'hiss' | 'dusk' | 'wind' | 'drone' | 'fridge';
interface Bed {
  gain: GainNode;
  stop: () => void;
  /** optional per-frame modulation (engine revs) */
  mod?: (v: number) => void;
}

class StorySound {
  private buffers = new Map<string, Promise<AudioBuffer | null>>();
  private decoded = new Map<string, AudioBuffer>();
  private out: GainNode | null = null;
  private talk: GainNode | null = null;
  private beds: Partial<Record<BedName, Bed>> = {};
  private live = new Set<AudioScheduledSourceNode>();
  private duckUntil = 0;
  private noise: AudioBuffer | null = null;

  get ctx() {
    return audio.ctx;
  }

  /** inside a tap (browsers start sound only from a gesture) */
  start() {
    // iPhone: game sound, not ringer sound, so the silent switch does not mute it (Safari 16.4+). Set
    // before the sound starts: a session already running keeps its old kind
    const session = (navigator as { audioSession?: { type: string } }).audioSession;
    if (session) session.type = 'playback';
    unmuteIOS(); // (inside a tap it plays; outside, it is refused and the next tap tries again)
    audio.unlock();
    const ctx = this.ctx;
    if (!ctx || this.out) return;
    this.out = ctx.createGain();
    this.out.connect(audio.buses.ambience);
    this.talk = ctx.createGain();
    this.talk.connect(audio.buses.dialogue);
    // the next tap or key starts the sound; on an iPhone, again after it is "interrupted" (a call, another
    // app's sound), which only a tap may undo. (A page's own suspend, the flat under its tape, is left alone.)
    const go = () => {
      unmuteIOS();
      if (ctx.state !== 'running') void ctx.resume().catch(() => {});
      audio.unlock();
      if (ctx.state === 'running') for (const e of ['pointerdown', 'keydown', 'touchend']) removeEventListener(e, go, true);
    };
    const arm = () => {
      if (ctx.state !== 'running') for (const e of ['pointerdown', 'keydown', 'touchend']) addEventListener(e, go, true);
    };
    arm();
    ctx.addEventListener('statechange', () => (ctx.state as string) === 'interrupted' && arm());
    for (const url of Object.values(VOICE)) void this.buffer(url);
  }

  private buffer(url: string) {
    let p = this.buffers.get(url);
    if (!p) {
      p = (EARLY.get(url) ?? load(url))
        .then((b) => b ?? load(url))
        .then((b) => b && this.ctx!.decodeAudioData(b.slice(0)))
        .then((b) => (b && this.decoded.set(url, b), b))
        .catch((e) => (console.warn('[nishi] a story sound could not be decoded', url, e), null));
      this.buffers.set(url, p);
    }
    return p;
  }

  /** a decoded take (the analysis puzzle runs it through real filters), or null when it is not there */
  take(id: string): Promise<AudioBuffer | null> {
    const url = voiceUrl(id);
    return url && this.ctx ? this.buffer(url) : Promise.resolve(null);
  }

  /** a take's length in seconds, once decoded */
  dur(id: string) {
    const url = voiceUrl(id);
    return url ? (this.decoded.get(url)?.duration ?? null) : null;
  }

  private track<T extends AudioScheduledSourceNode>(n: T) {
    this.live.add(n);
    n.addEventListener('ended', () => this.live.delete(n));
    return n;
  }

  /** a spoken line; the beds duck under it */
  voice(id: string, o: { pan?: number; gain?: number } = {}) {
    const url = voiceUrl(id);
    const ctx = this.ctx;
    if (!url || !ctx || !this.talk) return;
    void this.buffer(url).then((b) => {
      if (!b || !this.talk) return;
      const src = this.track(ctx.createBufferSource());
      src.buffer = b;
      const g = ctx.createGain();
      g.gain.value = o.gain ?? 1.4;
      let node: AudioNode = src.connect(g);
      if (o.pan) {
        const p = ctx.createStereoPanner();
        p.pan.value = o.pan;
        node = node.connect(p);
      }
      node.connect(this.talk);
      src.start();
      this.duckUntil = Math.max(this.duckUntil, ctx.currentTime + b.duration + 0.25);
    });
  }

  // ───────────────────────────── beds ─────────────────────────────

  private makeBed(name: BedName): Bed | null {
    const ctx = this.ctx;
    if (!ctx || !this.out) return null;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.connect(this.out);
    const stops: (() => void)[] = [];
    const noise = (brown: boolean, type: BiquadFilterType, f: number, q = 0.7, level = 1) => {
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
    const osc = (f: number, type: OscillatorType, level: number) => {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = f;
      const g = ctx.createGain();
      g.gain.value = level;
      o.connect(g).connect(gain);
      o.start();
      stops.push(() => o.stop());
      return o;
    };
    let mod: Bed['mod'];
    if (name === 'engine') {
      // a small petrol engine at a steady crawl: the firing note, its harmonics, the cabin's boom
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 260;
      lp.connect(gain);
      const fire = [osc(38, 'sawtooth', 0), osc(76, 'triangle', 0), osc(114, 'sine', 0)];
      fire.forEach((o, i) => {
        o.disconnect();
        const g = ctx.createGain();
        g.gain.value = [0.18, 0.12, 0.05][i];
        o.connect(g).connect(lp);
      });
      noise(true, 'lowpass', 120, 0.7, 0.5);
      mod = (rev) => fire.forEach((o, i) => o.frequency.setTargetAtTime((36 + rev * 10) * (i + 1), ctx.currentTime, 0.3));
    } else if (name === 'road') {
      // tyres on old tarmac, through the floor
      noise(true, 'bandpass', 180, 0.6, 0.9);
      noise(false, 'bandpass', 900, 0.5, 0.05);
    } else if (name === 'room') {
      // a closed room at night: mains hum and the city very far off
      osc(50, 'sine', 0.012);
      osc(100, 'sine', 0.006);
      noise(true, 'lowpass', 220, 0.5, 0.25);
    } else if (name === 'fan') {
      // the ceiling fan's slow whoosh and the regulator's tick
      const { g } = noise(false, 'bandpass', 520, 0.6, 0.12);
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 3.1;
      const lg = ctx.createGain();
      lg.gain.value = 0.05;
      lfo.connect(lg).connect(g.gain);
      lfo.start();
      stops.push(() => lfo.stop());
    } else if (name === 'fridge') {
      osc(60, 'sawtooth', 0.004);
      noise(true, 'lowpass', 160, 0.6, 0.08);
    } else if (name === 'hiss') {
      // the reel's hiss and the transport's motor
      noise(false, 'highpass', 3200, 0.5, 0.22);
      noise(false, 'bandpass', 7000, 0.8, 0.08);
      osc(118, 'sine', 0.006);
    } else if (name === 'dusk') {
      // crickets in the long grass: bursts of a high chirp
      for (const [f, rate] of [[4300, 13], [3900, 11], [4700, 15]] as const) {
        const o = osc(f, 'sine', 0);
        o.disconnect();
        const am = ctx.createGain();
        am.gain.value = 0;
        const lfo = ctx.createOscillator();
        lfo.type = 'square';
        lfo.frequency.value = rate;
        const lg = ctx.createGain();
        lg.gain.value = 0.006;
        lfo.connect(lg).connect(am.gain);
        lfo.start();
        o.connect(am).connect(gain);
        stops.push(() => lfo.stop());
      }
      noise(true, 'lowpass', 300, 0.5, 0.18);
    } else if (name === 'wind') {
      const { fl } = noise(false, 'bandpass', 420, 0.5, 0.25);
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 0.09;
      const lg = ctx.createGain();
      lg.gain.value = 160;
      lfo.connect(lg).connect(fl.frequency);
      lfo.start();
      stops.push(() => lfo.stop());
    } else if (name === 'drone') {
      // felt more than heard: two low tones beating against each other
      osc(43, 'sine', 0.06);
      osc(43.7, 'sine', 0.05);
      osc(64.5, 'triangle', 0.012);
    }
    return { gain, stop: () => stops.forEach((s) => s()), mod };
  }

  /** set a bed's level this frame (0 stops listening to it; it is made on first use) */
  bed(name: BedName, level: number, mod?: number) {
    const ctx = this.ctx;
    if (!ctx || !this.out) return;
    let b = this.beds[name];
    if (!b && level <= 0) return;
    if (!b) {
      b = this.makeBed(name) ?? undefined;
      if (!b) return;
      this.beds[name] = b;
    }
    const duck = ctx.currentTime < this.duckUntil && name !== 'hiss' ? 0.55 : 1;
    b.gain.gain.setTargetAtTime(level * duck, ctx.currentTime, 0.15);
    if (mod !== undefined) b.mod?.(mod);
  }

  // ───────────────────────────── one-shots ─────────────────────────────

  private at(delay = 0) {
    return (this.ctx?.currentTime ?? 0) + delay;
  }
  private dest(pan = 0, bus: 'effects' | 'ambience' = 'effects') {
    const ctx = this.ctx!;
    if (!pan) return audio.buses[bus];
    const p = ctx.createStereoPanner();
    p.pan.value = pan;
    p.connect(audio.buses[bus]);
    return p;
  }

  /** the flat's door lock: a heavy bolt thrown home */
  lock(pan = 0, gain = 1) {
    if (!this.ctx) return;
    const t = this.at();
    const d = this.dest(pan);
    audio.burst(t, 0.05, 0.35 * gain, { type: 'bandpass', f: 2600, q: 3 }, d);
    audio.burst(t + 0.07, 0.09, 0.5 * gain, { type: 'bandpass', f: 1300, q: 2 }, d);
    audio.tone(410, 'triangle', t + 0.07, 0.002, 0.08 * gain, 0.25, d);
    audio.tone(1210, 'sine', t + 0.07, 0.002, 0.03 * gain, 0.35, d);
  }

  /** a knuckle on a wooden door */
  knock(pan = 0, gain = 1, far = false) {
    if (!this.ctx) return;
    const t = this.at();
    const d = this.dest(pan);
    audio.burst(t, 0.12, 0.6 * gain, { type: 'lowpass', f: far ? 380 : 650 }, d, true);
    audio.tone(far ? 110 : 140, 'sine', t, 0.002, 0.35 * gain, 0.16, d);
  }

  /** a door: the latch, the hinge's creak, the swing */
  door(open: boolean, pan = 0, gain = 1) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = this.at();
    const d = this.dest(pan);
    audio.burst(t, 0.04, 0.25 * gain, { type: 'bandpass', f: 2200, q: 2 }, d);
    const f = audio.burst(t + 0.05, 0.7, 0.12 * gain, { type: 'bandpass', f: 900, q: 9 }, d);
    f.frequency.setValueAtTime(open ? 700 : 1100, t + 0.05);
    f.frequency.linearRampToValueAtTime(open ? 1150 : 650, t + 0.7);
    if (!open) {
      audio.burst(t + 0.72, 0.18, 0.55 * gain, { type: 'lowpass', f: 300 }, d, true);
      audio.tone(78, 'sine', t + 0.72, 0.002, 0.3 * gain, 0.25, d);
    }
  }

  /** a heavy wooden door slammed somewhere deep in a big house */
  slam(gain = 1) {
    if (!this.ctx) return;
    const t = this.at();
    const d = audio.buses.effects;
    audio.burst(t, 0.6, 0.7 * gain, { type: 'lowpass', f: 240 }, d, true);
    audio.tone(52, 'sine', t, 0.003, 0.6 * gain, 1.4, d);
    audio.burst(t + 0.02, 1.6, 0.08 * gain, { type: 'bandpass', f: 600, q: 0.6 }, d);
  }

  /** a car door: the handle, the swing, the thunk */
  carDoor(close: boolean, pan = 0) {
    if (!this.ctx) return;
    const t = this.at();
    const d = this.dest(pan);
    audio.burst(t, 0.05, 0.2, { type: 'bandpass', f: 1800, q: 2 }, d);
    if (close) {
      audio.burst(t + 0.25, 0.2, 0.6, { type: 'lowpass', f: 320 }, d, true);
      audio.tone(70, 'sine', t + 0.25, 0.002, 0.35, 0.2, d);
    }
  }

  /** the ignition off: the engine dies, the cabin ticks */
  engineOff() {
    if (!this.ctx) return;
    const t = this.at();
    const d = audio.buses.effects;
    audio.burst(t, 0.04, 0.2, { type: 'bandpass', f: 2400, q: 3 }, d);
    for (let i = 0; i < 4; i++) audio.burst(t + 1.8 + i * 1.3 + Math.random() * 0.4, 0.02, 0.05, { type: 'bandpass', f: 3800, q: 4 }, d);
  }

  /** small bare feet running on a wooden floor, from `from` to `to` (stereo) */
  childRun(from: number, to: number, steps = 9, gap = 0.16, gain = 1) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = this.at();
    for (let i = 0; i < steps; i++) {
      const k = i / Math.max(1, steps - 1);
      const p = ctx.createStereoPanner();
      p.pan.value = from + (to - from) * k;
      p.connect(audio.buses.effects);
      const tt = t + i * gap + (i % 2) * 0.015;
      audio.burst(tt, 0.06, 0.22 * gain * (0.85 + (i % 2) * 0.2), { type: 'lowpass', f: 520 }, p, true);
      audio.tone(160 + (i % 3) * 12, 'sine', tt, 0.002, 0.08 * gain, 0.07, p);
    }
  }

  /** footsteps inside the recording: slow, heavy, crossing the stereo field */
  tapeSteps(from = -0.9, to = 0.9, steps = 8, gap = 0.72) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = this.at();
    for (let i = 0; i < steps; i++) {
      const p = ctx.createStereoPanner();
      p.pan.value = from + ((to - from) * i) / (steps - 1);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 1800;
      lp.connect(p).connect(audio.buses.dialogue);
      audio.burst(t + i * gap, 0.12, 0.3, { type: 'lowpass', f: 420 }, lp, true);
      audio.burst(t + i * gap + 0.06, 0.08, 0.08, { type: 'bandpass', f: 1600, q: 1.2 }, lp);
    }
  }

  /** a lock turning inside the recording (tape-coloured: narrow, a little distant) */
  tapeLock(pan = 0) {
    if (!this.ctx) return;
    const t = this.at();
    const p = this.ctx.createStereoPanner();
    p.pan.value = pan;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1500;
    bp.Q.value = 0.5;
    bp.connect(p).connect(audio.buses.dialogue);
    audio.burst(t, 0.06, 0.4, { type: 'bandpass', f: 2200, q: 3 }, bp);
    audio.burst(t + 0.08, 0.12, 0.55, { type: 'bandpass', f: 900, q: 2 }, bp);
    audio.tone(330, 'triangle', t + 0.08, 0.002, 0.1, 0.3, bp);
  }

  /** a violent metal bang on the tape */
  tapeBang() {
    if (!this.ctx) return;
    const t = this.at();
    const d = audio.buses.dialogue;
    audio.burst(t, 0.4, 0.9, { type: 'lowpass', f: 1800 }, d);
    audio.tone(95, 'square', t, 0.002, 0.25, 0.5, d);
    for (const [f, a] of [[420, 0.1], [690, 0.06], [1130, 0.04]]) audio.tone(f, 'sine', t, 0.002, a, 1.1, d);
  }

  /** a burst of tape static */
  static(dur = 0.6, gain = 0.5) {
    if (!this.ctx) return;
    const t = this.at();
    audio.burst(t, dur, gain, { type: 'highpass', f: 1200 }, audio.buses.dialogue);
    audio.burst(t, dur * 0.8, gain * 0.5, { type: 'bandpass', f: 400, q: 0.5 }, audio.buses.dialogue);
  }

  /** a transport key on the recorder */
  clunk() {
    if (!this.ctx) return;
    const t = this.at();
    audio.burst(t, 0.05, 0.3, { type: 'bandpass', f: 1600, q: 2 }, audio.buses.effects);
    audio.tone(180, 'triangle', t, 0.002, 0.12, 0.08, audio.buses.effects);
  }

  /** the light switch, and every bulb in the flat dying at once */
  lightsOut() {
    if (!this.ctx) return;
    const t = this.at();
    audio.burst(t, 0.03, 0.3, { type: 'bandpass', f: 3000, q: 3 }, audio.buses.effects);
    audio.tone(100, 'sawtooth', t, 0.002, 0.03, 0.15, audio.buses.effects);
  }

  /** a small electrical buzz (a bulb flickering) */
  buzz(gain = 0.5) {
    if (!this.ctx) return;
    const t = this.at();
    audio.tone(100, 'sawtooth', t, 0.005, 0.025 * gain, 0.25, audio.buses.effects);
    audio.burst(t, 0.2, 0.05 * gain, { type: 'bandpass', f: 4000, q: 2 }, audio.buses.effects);
  }

  /** a floorboard settling somewhere in the flat */
  creak(pan = 0) {
    if (!this.ctx) return;
    const t = this.at();
    const f = audio.burst(t, 0.5, 0.08, { type: 'bandpass', f: 500, q: 12 }, this.dest(pan));
    f.frequency.setValueAtTime(420, t);
    f.frequency.linearRampToValueAtTime(610, t + 0.5);
  }

  /** a bell somewhere inside the house: struck once, ringing long in the empty rooms */
  bell(pan = 0, pitch = 1, gain = 1) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = this.at();
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2600;
    const p = ctx.createStereoPanner();
    p.pan.value = pan;
    lp.connect(p).connect(audio.buses.effects);
    // a small temple-style bell: inharmonic partials, the hum note lasting longest
    for (const [r, a, d] of [[0.5, 0.05, 5], [1, 0.09, 3.6], [1.19, 0.05, 2.6], [1.5, 0.035, 2], [2, 0.03, 1.6], [2.74, 0.02, 1.1]]) {
      audio.tone(612 * pitch * r, 'sine', t, 0.002, a * gain, d, lp);
    }
    audio.burst(t, 0.03, 0.12 * gain, { type: 'bandpass', f: 3000 * pitch, q: 2 }, lp);
  }

  /** the iron gate swinging open on rusted hinges */
  gate() {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = this.at();
    const d = audio.buses.effects;
    for (const [t0, f0, f1, dur] of [[0, 380, 520, 1.6], [1.4, 520, 300, 2.2], [3.4, 300, 460, 1.4]] as const) {
      const f = audio.burst(t + t0, dur, 0.14, { type: 'bandpass', f: f0, q: 16 }, d);
      f.frequency.setValueAtTime(f0, t + t0);
      f.frequency.linearRampToValueAtTime(f1, t + t0 + dur);
      audio.burst(t + t0, dur, 0.05, { type: 'bandpass', f: f0 * 2.7, q: 10 }, d);
    }
    audio.burst(t + 4.6, 0.4, 0.4, { type: 'lowpass', f: 280 }, d, true);
    audio.tone(64, 'sine', t + 4.6, 0.003, 0.3, 0.9, d);
  }

  /** the phone: a message sent, a call connecting */
  whoosh() {
    if (!this.ctx) return;
    const t = this.at();
    const f = audio.burst(t, 0.3, 0.08, { type: 'bandpass', f: 1200, q: 1.5 }, audio.buses.effects);
    f.frequency.setValueAtTime(800, t);
    f.frequency.exponentialRampToValueAtTime(3200, t + 0.3);
  }
  ring() {
    if (!this.ctx) return;
    const t = this.at();
    for (const s of [0, 0.25]) for (const f of [1318, 1568]) audio.tone(f, 'sine', t + s, 0.01, 0.05, 0.2, audio.buses.effects);
  }
  ui() {
    if (!this.ctx) return;
    audio.tone(1900, 'sine', this.at(), 0.002, 0.03, 0.05, audio.buses.effects);
  }

  /** a pen on paper */
  scribble() {
    if (!this.ctx) return;
    const t = this.at();
    for (let i = 0; i < 9; i++) audio.burst(t + i * 0.13 + Math.random() * 0.05, 0.08, 0.04, { type: 'bandpass', f: 3500 + Math.random() * 1500, q: 3 }, audio.buses.effects);
  }

  /** her own footstep (play mode) */
  step(surface: 'wood' | 'tile' | 'gravel' | 'concrete', loud = 0.6) {
    audio.footstep(surface, { x: 0, y: 0, z: 0 }, loud);
  }

  /** a deep, very quiet sound under everything (the handprint): felt, not a jump */
  /** one breath, close: in through the mouth, then out (hers) */
  breath(gain = 1) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = this.at();
    if (!this.noise) {
      this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    for (const [at, dur, f, peak] of [[0, 0.8, 1500, 0.05], [0.95, 1.15, 850, 0.04]]) {
      const n = ctx.createBufferSource();
      n.buffer = this.noise;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = f;
      bp.Q.value = 0.7;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t + at);
      g.gain.linearRampToValueAtTime(peak * gain, t + at + dur * 0.45);
      g.gain.linearRampToValueAtTime(0, t + at + dur);
      n.connect(bp).connect(g).connect(audio.buses.effects);
      n.start(t + at, Math.random());
      n.stop(t + at + dur + 0.05);
      this.live.add(n);
      n.onended = () => this.live.delete(n);
    }
  }

  low(secs = 4, gain = 0.5) {
    if (!this.ctx) return;
    const t = this.at();
    audio.tone(38, 'sine', t, 1.2, 0.12 * gain, secs, audio.buses.effects);
    audio.tone(57, 'sine', t + 0.4, 1.4, 0.05 * gain, secs, audio.buses.effects);
  }

  // ───────────────────────────── transport ─────────────────────────────

  pause() {
    void this.ctx?.suspend();
  }
  resume() {
    void this.ctx?.resume();
  }
  /** stop everything sounding (seek, restart, leaving the scene); beds fade to nothing */
  hush() {
    for (const n of this.live) {
      try {
        n.stop();
      } catch {
        /* already stopped */
      }
    }
    this.live.clear();
    this.duckUntil = 0;
    const ctx = this.ctx;
    for (const b of Object.values(this.beds)) b?.gain.gain.setTargetAtTime(0, ctx?.currentTime ?? 0, 0.05);
  }
  /** leaving a scene: the beds are thrown away (a new scene makes its own) */
  clear() {
    this.hush();
    for (const b of Object.values(this.beds)) {
      b?.stop();
      b?.gain.disconnect();
    }
    this.beds = {};
  }
}

export const sound = new StorySound();
