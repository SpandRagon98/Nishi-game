import { useEffect, useMemo, useRef, useState } from 'react';
import { audio } from '../../audio/engine';
import type { Director } from './engine';
import { sound } from './sound';

/**
 * The studio workstation (scene 5): the reel's transfer, buried under rumble, mains hum and tape
 * hiss. Everything here is real audio: the transfer is built from the researcher's two takes laid
 * into synthetic tape noise, it plays through real Web Audio filters (a high-pass, a low-pass, hum
 * notches and a hiss shelf), the waveform is the filtered signal rendered offline, and the readouts
 * come from the filters' own frequency responses. Steps: filter, noise, find the section, listen.
 */

const SR = 22050;
const LEN = 34;
/** the researcher's two phrases sit here on the tape (s) */
const A0 = 13.4;
const GAP = 1.1;
/** the mains buzz: 50 Hz and its harmonics, up into the voice (only notches take those out) */
const HUM = [50, 100, 150, 250, 350, 450, 550, 650];
const LINES = ['Rai Bari… Kalsora… Site Two.', 'All further investigations have been suspended.'];

interface Params {
  hp: number;
  lp: number;
  nr: number;
}
interface Tape {
  raw: AudioBuffer;
  a1: number;
  b0: number;
  b1: number;
  voiced: boolean;
}

/** a stand-in voice when a take has not been generated: syllables of band-limited tone */
function standIn(secs: number) {
  const n = Math.floor(secs * SR);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const syl = Math.max(0, Math.sin(t * Math.PI * 4.2)) ** 2 * (t % 1.6 < 1.3 ? 1 : 0);
    const f0 = 120 + 15 * Math.sin(t * 3);
    let v = 0;
    for (const [h, a] of [[1, 0.5], [4, 0.35], [9, 0.25], [17, 0.12]]) v += a * Math.sin(2 * Math.PI * f0 * h * t);
    out[i] = v * syl * 0.5;
  }
  return out;
}

/** a take resampled to the tape's rate */
function resample(b: AudioBuffer) {
  const src = b.getChannelData(0);
  const k = b.sampleRate / SR;
  const out = new Float32Array(Math.floor(b.length / k));
  for (let i = 0; i < out.length; i++) {
    const x = i * k;
    const j = Math.floor(x);
    out[i] = src[j] + (src[Math.min(j + 1, src.length - 1)] - src[j]) * (x - j);
  }
  return out;
}

/** the transfer: rumble, mains hum and its harmonics, hiss, dropouts; the two phrases under them */
async function buildTape(): Promise<Tape> {
  const [ta, tb] = await Promise.all([sound.take('s5_r_site'), sound.take('s5_r_suspended')]);
  const va = ta ? resample(ta) : standIn(2.6);
  const vb = tb ? resample(tb) : standIn(3.2);
  const raw = new AudioBuffer({ length: LEN * SR, sampleRate: SR, numberOfChannels: 1 });
  const d = raw.getChannelData(0);
  let brown = 0;
  let prev = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / SR;
    const white = Math.random() * 2 - 1;
    brown = brown * 0.995 + white * 0.06;
    const hiss = white - prev * 0.92;
    prev = white;
    let hum = 0;
    HUM.forEach((f, j) => (hum += Math.sin(2 * Math.PI * f * t + j) * (0.13 - j * 0.014)));
    const drop = 1 - 0.7 * Math.max(0, Math.sin(t * 0.9) - 0.93) * 14;
    d[i] = (brown * 0.55 + hum + hiss * 0.16) * Math.max(0.2, drop);
  }
  // each phrase at a speaking level of its own (~0.1 RMS): loud enough to stand out once cleaned, buried before
  const lay = (v: Float32Array, at: number) => {
    const g = 0.1 / Math.max(1e-4, Math.sqrt(v.reduce((a, x) => a + x * x, 0) / v.length));
    const o = Math.floor(at * SR);
    for (let i = 0; i < v.length && o + i < d.length; i++) d[o + i] += v[i] * g;
  };
  const a1 = A0 + va.length / SR;
  const b0 = a1 + GAP;
  lay(va, A0);
  lay(vb, b0);
  return { raw, a1, b0, b1: b0 + vb.length / SR, voiced: !!(ta && tb) };
}

/** the restoration chain, in any context: high-pass → low-pass → hum notches → hiss shelf */
function chain(ctx: BaseAudioContext, p: Params) {
  const hp = new BiquadFilterNode(ctx, { type: 'highpass', frequency: p.hp, Q: -3.01 });
  const lp = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: p.lp, Q: -3.01 });
  const notches = HUM.map((f) => new BiquadFilterNode(ctx, { type: 'peaking', frequency: f, Q: 30, gain: -40 * p.nr }));
  const shelf = new BiquadFilterNode(ctx, { type: 'highshelf', frequency: 6500, gain: -16 * p.nr });
  const nodes = [hp, lp, ...notches, shelf];
  for (let i = 1; i < nodes.length; i++) nodes[i - 1].connect(nodes[i]);
  const set = (q: Params) => {
    const t = ctx.currentTime;
    hp.frequency.setTargetAtTime(q.hp, t, 0.03);
    lp.frequency.setTargetAtTime(q.lp, t, 0.03);
    notches.forEach((n) => n.gain.setTargetAtTime(-40 * q.nr, t, 0.03));
    shelf.gain.setTargetAtTime(-16 * q.nr, t, 0.03);
  };
  return { input: hp, output: shelf, nodes, band: [hp, lp], set };
}

/** how much of each part of the signal the chain lets through (from the filters' real responses) */
const FREQ = new Float32Array(160).map((_, i) => 30 * Math.pow(10000 / 30, i / 159));
const probe = new OfflineAudioContext(1, 128, SR);
export function measure(p: Params) {
  const { nodes, band: bp } = chain(probe, p);
  const pass = (f: Float32Array<ArrayBuffer>, only: BiquadFilterNode[] = nodes) => {
    const out = new Float32Array(f.length).fill(1);
    const mag = new Float32Array(f.length);
    const ph = new Float32Array(f.length);
    for (const n of only) {
      n.getFrequencyResponse(f, mag, ph);
      for (let i = 0; i < f.length; i++) out[i] *= mag[i] * mag[i];
    }
    return out;
  };
  const h = pass(FREQ);
  const hb = pass(FREQ, bp);
  const band = (w: (f: number) => number, r = h) => {
    let s = 0;
    let n = 0;
    FREQ.forEach((f, i) => ((s += w(f) * r[i]), (n += w(f))));
    return s / n;
  };
  // speech, weighted the way intelligibility is: most of it between ~700 Hz and ~4 kHz
  const voice = band((f) => Math.exp(-(((Math.log10(f) - Math.log10(1600)) / 0.45) ** 4)));
  const low = (f: number) => (f < 140 ? 1 : 0);
  const high = (f: number) => (f > 4500 ? 1 : 0);
  // the band filters must take the rumble and most hiss; noise reduction takes the hum and the rest
  const rumble = band(low, hb);
  const hissBand = band(high, hb);
  const hiss = band(high);
  const hum = pass(new Float32Array(HUM)).reduce((a, b) => a + b, 0) / HUM.length;
  // what's left of the voice against what's left of the noise; losing the voice costs clarity too
  const clarity = (voice / (voice + 1.5 * band(low) + 3 * hum + 1.5 * hiss)) * Math.min(1, voice / 0.7);
  return { voice, rumble, hum, hiss, hissBand, clarity, curve: h };
}
const filterOk = (m: ReturnType<typeof measure>) => m.voice > 0.55 && m.rumble < 0.12 && m.hissBand < 0.35;
const noiseOk = (m: ReturnType<typeof measure>) => m.voice > 0.55 && m.hum < 0.05 && m.hiss < 0.15;

/** the filtered transfer, rendered offline: its peak envelope (what the waveform shows) */
async function envelope(raw: AudioBuffer, p: Params, cols: number) {
  const ctx = new OfflineAudioContext(1, raw.length, SR);
  const src = new AudioBufferSourceNode(ctx, { buffer: raw });
  const c = chain(ctx, p);
  src.connect(c.input);
  c.output.connect(ctx.destination);
  src.start();
  const out = (await ctx.startRendering()).getChannelData(0);
  const per = Math.floor(out.length / cols);
  const env = new Float32Array(cols);
  for (let i = 0; i < cols; i++) {
    let m = 0;
    for (let j = i * per; j < (i + 1) * per; j++) m += out[j] * out[j];
    env[i] = Math.sqrt(m / per);
  }
  return env;
}

const fmt = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;

export function Daw({ d }: { d: Director }) {
  const w = d.world;
  const [tape, setTape] = useState<Tape | null>(null);
  const [p, setP] = useState<Params>({ hp: 20, lp: 11000, nr: 0 });
  const [env, setEnv] = useState<Float32Array | null>(null);
  const [, tick] = useState(0);
  const pos = useRef({ at: 0, from: 0, since: 0, playing: false, heard: 0, heardFrom: -1 });
  const live = useRef<{ src: AudioBufferSourceNode; set: (q: Params) => void; an: AnalyserNode; out: GainNode } | null>(null);
  const wave = useRef<HTMLCanvasElement>(null);
  const spec = useRef<HTMLCanvasElement>(null);
  const m = useMemo(() => measure(p), [p]);
  const clear = filterOk(m) && noiseOk(m);

  useEffect(() => {
    let on = true;
    void buildTape().then((t) => on && setTape(t));
    return () => void (on = false);
  }, []);
  useEffect(() => {
    if (!tape) return;
    let on = true;
    const id = setTimeout(() => void envelope(tape.raw, p, 640).then((e) => on && setEnv(e)), 120);
    return () => ((on = false), clearTimeout(id));
  }, [tape, p]);
  useEffect(() => live.current?.set(p), [p]);

  const now = () => {
    const q = pos.current;
    return q.playing ? Math.min(LEN, q.from + (performance.now() - q.since) / 1000) : q.at;
  };
  const stop = () => {
    const q = pos.current;
    q.at = now();
    q.playing = false;
    const l = live.current;
    if (l) {
      try {
        l.src.stop();
      } catch {
        /* already stopped */
      }
      l.out.disconnect();
      live.current = null;
    }
  };
  const play = () => {
    if (!tape) return;
    stop();
    const q = pos.current;
    if (q.at >= LEN - 0.05) q.at = 0;
    q.from = q.at;
    q.since = performance.now();
    q.playing = true;
    q.heardFrom = q.at;
    const ctx = sound.ctx;
    if (ctx) {
      void ctx.resume().catch(() => {});
      const src = new AudioBufferSourceNode(ctx, { buffer: tape.raw });
      const c = chain(ctx, p);
      const an = new AnalyserNode(ctx, { fftSize: 1024, smoothingTimeConstant: 0.7 });
      const out = new GainNode(ctx, { gain: 1.4 });
      src.connect(c.input);
      c.output.connect(an).connect(out).connect(audio.buses.dialogue);
      src.start(0, q.at);
      live.current = { src, set: c.set, an, out };
    }
  };
  const seek = (t: number) => {
    const was = pos.current.playing;
    stop();
    pos.current.at = Math.max(0, Math.min(LEN, t));
    if (was) play();
    tick((n) => n + 1);
  };
  useEffect(() => () => stop(), []); // eslint-disable-line react-hooks/exhaustive-deps

  // the objective: every frame, from what she has actually done to the sound
  useEffect(() => {
    let raf = 0;
    let shown = '';
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const q = pos.current;
      const t = now();
      if (q.playing && t >= LEN) stop();
      if (tape) {
        if (filterOk(m)) d.complete('filter');
        if (noiseOk(m)) d.complete('noise');
        const inSec = t > A0 - 0.8 && t < tape.b1 + 0.5;
        if (q.playing && inSec) d.complete('find');
        // heard through: played clean from before the first phrase to past the second
        if (!q.playing || !clear) q.heardFrom = -1;
        else if (q.heardFrom < 0) q.heardFrom = t;
        if (q.playing && clear && q.heardFrom >= 0 && q.heardFrom <= A0 + 0.1 && t >= tape.b1) {
          q.heard = 2;
          d.complete('listen');
        } else if (q.playing && clear && q.heardFrom >= 0 && q.heardFrom <= A0 + 0.1 && t >= tape.a1) q.heard = Math.max(q.heard, 1);
      }
      draw(t);
      const key = `${t.toFixed(1)}|${q.playing}|${q.heard}`;
      if (key !== shown) ((shown = key), tick((n) => n + 1));
    };
    const draw = (t: number) => {
      const cw = wave.current;
      if (cw && tape) {
        const c = cw.getContext('2d')!;
        const W = (cw.width = cw.clientWidth * devicePixelRatio);
        const H = (cw.height = cw.clientHeight * devicePixelRatio);
        c.fillStyle = '#06080a';
        c.fillRect(0, 0, W, H);
        if (env) {
          const peak = Math.max(...env) || 1;
          c.fillStyle = clear ? '#c9b37e' : '#6f7e8a';
          for (let i = 0; i < env.length; i++) {
            const h = (env[i] / peak) * H * 0.46;
            c.fillRect((i / env.length) * W, H / 2 - h, Math.max(1, W / env.length - 0.5), h * 2);
          }
        }
        c.fillStyle = '#ffffff22';
        for (let s = 0; s <= LEN; s += 2) c.fillRect((s / LEN) * W, H - 8 * devicePixelRatio, 1, 8 * devicePixelRatio);
        c.fillStyle = '#e8e3d6';
        c.fillRect((t / LEN) * W - 1, 0, 2 * devicePixelRatio, H);
      }
      const cs = spec.current;
      if (cs) {
        const c = cs.getContext('2d')!;
        const W = (cs.width = cs.clientWidth * devicePixelRatio);
        const H = (cs.height = cs.clientHeight * devicePixelRatio);
        c.fillStyle = '#06080a';
        c.fillRect(0, 0, W, H);
        const x = (f: number) => (Math.log10(f / 30) / Math.log10(10000 / 30)) * W;
        // where the speech is, and where the noise lives
        c.fillStyle = '#7fbf7f18';
        c.fillRect(x(300), 0, x(3400) - x(300), H);
        c.fillStyle = '#b5543c22';
        c.fillRect(0, 0, x(140), H);
        c.fillRect(x(4500), 0, W - x(4500), H);
        const l = live.current;
        if (l && pos.current.playing) {
          const bins = new Uint8Array(l.an.frequencyBinCount);
          l.an.getByteFrequencyData(bins);
          const ny = l.an.context.sampleRate / 2;
          c.fillStyle = '#9fb0bd66';
          for (let i = 1; i < bins.length; i++) {
            const f = (i / bins.length) * ny;
            if (f < 30 || f > 10000) continue;
            const h = (bins[i] / 255) * H;
            c.fillRect(x(f), H - h, 2, h);
          }
        }
        // the chain's response, in dB (0 at the top third)
        c.strokeStyle = '#c9b37e';
        c.lineWidth = 2 * devicePixelRatio;
        c.beginPath();
        FREQ.forEach((f, i) => {
          const db = 10 * Math.log10(Math.max(1e-6, m.curve[i]));
          const y = H * 0.3 - (db / 60) * H * 0.7;
          if (i) c.lineTo(x(f), y);
          else c.moveTo(x(f), y);
        });
        c.stroke();
        c.fillStyle = '#8fa0ad';
        c.font = `${10 * devicePixelRatio}px "IBM Plex Mono"`;
        for (const f of [50, 100, 250, 500, 1000, 2500, 5000, 10000]) c.fillText(f >= 1000 ? `${f / 1000}k` : `${f}`, x(f) + 2, H - 4);
      }
    };
    loop();
    return () => cancelAnimationFrame(raf);
  }, [tape, env, m, clear, d]); // eslint-disable-line react-hooks/exhaustive-deps

  const t = now();
  const q = pos.current;
  const close = () => {
    stop();
    w.daw = false;
    d.emit();
  };
  const bar = (v: number, good: boolean) => (
    <div className="daw-meter">
      <div style={{ width: `${Math.round(Math.min(1, v) * 100)}%`, background: good ? '#7fbf7f' : '#b5543c' }} />
    </div>
  );
  const said = tape && q.heard > 0 ? LINES.slice(0, q.heard) : [];
  return (
    <div className="daw" onPointerDown={(e) => e.stopPropagation()}>
      <div className="daw-head">
        <span>SONORA TRANSFER · REEL 1 · SUBJECT 047</span>
        <span>
          {fmt(t)} / {fmt(LEN)} · CLARITY {Math.round(m.clarity * 100)}%
        </span>
      </div>
      <div style={{ display: 'grid', gridTemplateRows: '1fr 1fr', gap: 8, minHeight: 0 }}>
        <canvas
          ref={wave}
          title="Click to move the playhead"
          onPointerDown={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            seek(((e.clientX - r.left) / r.width) * LEN);
          }}
        />
        <canvas ref={spec} />
      </div>
      <div className="daw-controls">
        <label>
          HIGH-PASS · {Math.round(p.hp)} Hz
          <input type="range" min={20} max={900} step={5} value={p.hp} onChange={(e) => setP({ ...p, hp: +e.target.value })} />
          {bar(1 - m.rumble, m.rumble < 0.12)}
        </label>
        <label>
          LOW-PASS · {(p.lp / 1000).toFixed(1)} kHz
          <input type="range" min={1500} max={11000} step={100} value={p.lp} onChange={(e) => setP({ ...p, lp: +e.target.value })} />
          {bar(1 - m.hissBand, m.hissBand < 0.35)}
        </label>
        <label>
          NOISE REDUCTION · HUM + HISS · {Math.round(p.nr * 100)}%
          <input type="range" min={0} max={1} step={0.01} value={p.nr} onChange={(e) => setP({ ...p, nr: +e.target.value })} />
          {bar(1 - m.hum, m.hum < 0.05)}
        </label>
        <label>
          VOICE KEPT · {Math.round(m.voice * 100)}%
          {bar(m.voice, m.voice > 0.55)}
          PLAYBACK POSITION
          <input type="range" min={0} max={LEN} step={0.1} value={t} onChange={(e) => seek(+e.target.value)} />
        </label>
      </div>
      <div className="daw-row">
        <button onClick={() => (q.playing ? stop() : play(), tick((n) => n + 1))}>{q.playing ? '■ STOP' : '▶ PLAY'}</button>
        <button onClick={() => seek(t - 2)}>« 2s</button>
        <button onClick={() => seek(t + 2)}>2s »</button>
        <button onClick={close}>CLOSE</button>
        <span className="daw-text">
          {!tape
            ? 'Loading the transfer…'
            : said.length
              ? said.map((s, i) => <span key={i}>{(i ? ' ' : '') + '“' + s + '”'}</span>)
              : q.playing && t > A0 - 0.3 && t < (tape.b1 ?? 0) + 0.3
                ? clear
                  ? '…'
                  : '[a voice, under the noise: unintelligible]'
                : ''}
          {tape && !tape.voiced ? '  (voice take not generated yet: stand-in tone)' : ''}
        </span>
      </div>
    </div>
  );
}
