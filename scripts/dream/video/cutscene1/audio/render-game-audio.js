// The game's own sound for cutscene 1, re-cued to the Gemini video's timing and rendered offline.
//
// Paste into the console of http://localhost:5173/preview/opening-dream/?mute (fresh load, don't press Play),
// with STEM set to 'sfx' (beds and one-shots) or 'voices' (the recorded lines, through the game's dialogue
// bus and hall). The engine is handed an OfflineAudioContext, so nothing reaches the speakers; the result is
// POSTed to the local receiver (port 8766), which writes public/<STEM>.wav. Reload the page between stems.
//
// Video timing (seconds): chase 0-9, her mother 9-10.1, the turn 10.1-12, the face 12.95, smash 14.47,
// eyes 14.47-16.3, sitting up 16.3-21.6, hands 21.6-23.8, close-up 23.8-34.27.
(async (STEM) => {
  const FPS = 100, DUR = 34.3, SR = 48000;
  const SMASH = 14.467, TURN0 = 10.1, TURN1 = 12.0, FACE = 12.95, OUT0 = 33.3, OUT1 = 34.2;
  const ramp = (t, a, b) => Math.min(1, Math.max(0, (t - a) / (b - a)));
  const win = (t, a, b, c, d) => ramp(t, a, b) * (1 - ramp(t, c, d));

  const { audio } = await import('/src/audio/engine.ts');
  const { sound } = await import('/src/cine/story/sound.ts');
  const { sfx } = await import('/src/cine/story/dream/sfx.ts');
  if (audio.ctx) throw new Error('the page already made its audio context: reload, and do not press Play');
  let off;
  window.AudioContext = function () { off = new OfflineAudioContext(2, Math.ceil(SR * DUR), SR); return off; };
  sound.start();
  // ?mute holds the master at 0; offline nothing reaches a speaker, so open it to the game's level
  audio.master.gain.cancelScheduledValues(0);
  audio.master.gain.value = 0.8;

  const cues = [];
  const at = (t, run) => cues.push([t, run]);
  if (STEM === 'sfx') {
    // her bare feet: running, then slowing as the corridor stretches
    let i = 0;
    for (let t = 0.2; t < 9.6; t += 0.29 + 0.25 * ramp(t, 8.0, 9.6), i++) {
      const loud = i < 2 ? 0.5 : 1 - 0.4 * ramp(t, 8.0, 9.6), side = i % 2 ? 0.25 : -0.25;
      at(t, () => sfx.foot(loud, side));
    }
    for (const t of [0.5, 1.2, 1.9, 2.6, 3.3, 4.0, 4.7, 5.4, 6.1, 6.8, 7.5, 8.2, 9.2, 10.1]) at(t, () => sfx.pant(t > 8.5 ? 0.7 : 1));
    at(11.3, () => sound.low(2.5, 0.5)); // her mother is looking at her
    at(FACE, () => sfx.sting());
    at(SMASH, () => (sound.hush(), sfx.hush()));
    at(SMASH + 0.02, () => sfx.gasp());
    [[16.4, 1.1], [17.6, 1.0], [19.1, 1.1], [21.9, 0.9], [23.3, 0.8]].forEach(([t, g]) => at(t, () => sound.breath(g)));
    at(31.1, () => sfx.bell());
    at(32.2, () => sfx.bell());
  } else {
    at(0.5, () => sound.voice('d_c_darao'));
    at(4.4, () => sound.voice('d_c_maamaa'));
    at(8.3, () => sound.voice('d_c_chhere'));
    at(FACE + 0.16, () => sound.voice('d_g_burst', { gain: 1.1 }));
    at(FACE + 0.33, () => sound.voice('d_c_scream', { gain: 0.95 }));
    at(SMASH, () => sound.hush());
    at(20.2, () => sound.voice('d_aditi_abar'));
    at(24.4, () => sound.voice('d_aditi_intro'));
  }
  cues.sort((a, b) => a[0] - b[0]);

  const beds = (t) => {
    if (STEM !== 'sfx') return;
    const out = 1 - ramp(t, OUT0, OUT1);
    if (t < SMASH) {
      sfx.bed('void', out * 0.85 * ramp(t, 0, 0.6) * (1 - 0.8 * win(t, 10.2, 10.5, 11.4, 12.6)));
      sfx.bed('ghost', 0.9 * ramp(t, TURN0 - 0.3, TURN1) + 0.3 * ramp(t, FACE, FACE + 0.3));
      sound.bed('drone', 0.25 + 0.35 * ramp(t, 11.3, 13.0));
    } else {
      sfx.bed('void', 0);
      sfx.bed('ghost', 0);
      sound.bed('drone', 0);
      sound.bed('fan', out * 0.22);
      sfx.bed('morning', out * 0.35);
    }
    sfx.bed('score', t < 0.5 ? 0 : out * 0.05 * (1 - win(t, FACE, FACE + 0.1, SMASH + 1.5, SMASH + 5)));
  };

  for (const id of ['d_c_darao', 'd_c_maamaa', 'd_c_chhere', 'd_g_burst', 'd_c_scream', 'd_aditi_abar', 'd_aditi_intro']) await sound.take(id);
  let k = 0;
  for (let f = 1; f < DUR * FPS; f++) {
    const t = f / FPS;
    off.suspend(t).then(async () => {
      while (k < cues.length && cues[k][0] <= t + 1e-6) cues[k++][1]();
      beds(t);
      await new Promise((r) => setTimeout(r, 0)); // let a voice's decoded buffer start before the clock moves
      off.resume();
    });
  }
  const buf = await off.startRendering();

  const n = buf.length, b = new DataView(new ArrayBuffer(44 + n * 4));
  const w = (o, s) => [...s].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); b.setUint32(4, 36 + n * 4, true); w(8, 'WAVE'); w(12, 'fmt ');
  b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 2, true); b.setUint32(24, SR, true);
  b.setUint32(28, SR * 4, true); b.setUint16(32, 4, true); b.setUint16(34, 16, true); w(36, 'data'); b.setUint32(40, n * 4, true);
  const L = buf.getChannelData(0), R = buf.getChannelData(1);
  let peak = 0;
  for (let i = 0, o = 44; i < n; i++) for (const ch of [L, R]) { const v = Math.max(-1, Math.min(1, ch[i])); peak = Math.max(peak, Math.abs(v)); b.setInt16(o, v * 32767, true); o += 2; }
  const r = await fetch(`http://127.0.0.1:8766/${STEM}.wav`, { method: 'POST', body: b.buffer });
  window.__rec = { stem: STEM, status: r.status, peak, seconds: n / SR, cues: cues.length };
})(window.__STEM).catch((e) => (window.__rec = { error: String(e) }));
