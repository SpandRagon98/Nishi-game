"""
Her mother calling "Aditi..." three times in the chase: very low, whispered, wrong.

The word is the mother's own whisper (scripts/voices/refs/mother_whisper.wav opens with "Aditi,"; Whisper
hears "Aditi." in the cut), slowed and lowered, in the dream's dark space: a long tail, the reverb
swelling in before the word (reversed), and on the last call an octave-down shadow under it.

  python -I audio/whispers.py      -> public/whisper1.wav .. whisper3.wav (48 kHz stereo)
"""
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy.signal import butter, fftconvolve, sosfilt

HERE = Path(__file__).resolve().parent
SRC = HERE.parents[3] / "voices/refs/mother_whisper.wav"
OUT = HERE.parent / "public"
SR = 48000


def resample(x, rate):
    """play at `rate` (0.8 = slower and lower)"""
    n = int(len(x) / rate)
    return np.interp(np.arange(n) * rate, np.arange(len(x)), x).astype(np.float32)


def space(seconds, seed):
    """the dream's space: no walls, a long dark tail (the game's sfx.ts recipe)"""
    rng = np.random.default_rng(seed)
    n = int(SR * seconds)
    ir = np.zeros((n, 2), np.float32)
    for c in range(2):
        w = rng.standard_normal(n).astype(np.float32)
        lp = np.zeros(n, np.float32)
        acc = 0.0
        for i in range(n):  # one-pole lowpass, dark
            acc += (w[i] - acc) * 0.18
            lp[i] = acc
        t = np.arange(n) / n
        ir[:, c] = lp * np.exp(-4.2 * t) * np.minimum(1, np.arange(n) / (SR * 0.03))
    return ir / np.abs(ir).sum(0).max() * 6


def band(x, lo, hi):
    return sosfilt(butter(4, [lo, hi], "bandpass", fs=SR, output="sos"), x).astype(np.float32)


def call(word, rate, wet, pre, pan, shadow, seed):
    dry = band(resample(word, rate), 180, 7000)
    ir = space(3.4, seed)
    # the swell: the word's reverb, reversed, rising into it
    rev = np.stack([fftconvolve(dry[::-1], ir[:, c])[::-1] for c in range(2)], 1)[-int(SR * pre) - len(dry):-len(dry)]
    tail = np.stack([fftconvolve(dry, ir[:, c]) for c in range(2)], 1)
    n = len(rev) + len(tail)
    y = np.zeros((n, 2), np.float32)
    y[: len(rev)] += rev * 0.5 * wet
    o = len(rev)
    l, r = np.sqrt(0.5 - pan / 2), np.sqrt(0.5 + pan / 2)
    y[o: o + len(dry), 0] += dry * l * (1 - wet * 0.5)
    y[o: o + len(dry), 1] += dry * r * (1 - wet * 0.5)
    y[o: o + len(tail)] += tail * wet
    if shadow:
        s = band(resample(word, rate * 0.5), 90, 1800)
        st = np.stack([fftconvolve(s, ir[:, c]) for c in range(2)], 1)
        y[o: o + len(st)] += st[: n - o] * 0.35
    return (y / np.abs(y).max() * 0.9).astype(np.float32), len(rev) / SR


if __name__ == "__main__":
    x, sr = sf.read(SRC, always_2d=True)
    x = x.mean(1)
    word = x[int(0.09 * sr): int(0.78 * sr)].astype(np.float32)
    word = resample(word, sr / SR)  # to 48 kHz
    word[-int(0.03 * SR):] *= np.linspace(1, 0, int(0.03 * SR))
    OUT.mkdir(exist_ok=True)
    # far off and drifting; nearer; right at her ear, with something under it
    for i, (rate, wet, pre, pan, shadow) in enumerate([(0.86, 0.85, 0.9, -0.5, False), (0.82, 0.7, 0.7, 0.45, False), (0.78, 0.55, 0.5, -0.2, True)], 1):
        y, lead = call(word, rate, wet, pre, pan, shadow, 7 + i)
        sf.write(OUT / f"whisper{i}.wav", y, SR)
        print(f"whisper{i}.wav {len(y) / SR:.2f} s, the word starts {lead:.2f} s in")
