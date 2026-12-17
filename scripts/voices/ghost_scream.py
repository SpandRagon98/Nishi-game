"""
Ma's ghost scream in the dream (d_g_burst): two real recorded screams, CC0 from OpenGameArt, made heavier.

  female_scream_1.ogg  "Female Scream 1" by AuraVoice              https://opengameart.org/node/147410  CC0
  screams.ogg          "Female high-pitched scream SFX" by WuxiaScrub  https://opengameart.org/node/131040  CC0

  python -I scripts/voices/ghost_scream.py <female_scream_1.ogg> <screams.ogg>

The first scream hits; two held takes from the second file carry it on, one over the other, so it holds
until the cut to her waking (2.75 s after the cue). Under them the same screams a fourth and an octave lower, so it is a
grown woman and something under her; driven, then a hall for the tail. Judged by numbers, never by listening.
"""
import sys
from pathlib import Path

import librosa
import numpy as np
import soundfile as sf
from scipy.signal import butter, fftconvolve, sosfilt

SR = 48000
LEN = 2.75
OUT = Path(__file__).resolve().parents[2] / "apps/client/src/cine/story/voice/d_g_burst.mp3"


def load(p, a=0.0, b=None):
    y, _ = librosa.load(p, sr=SR, mono=True)
    y = y[int(a * SR): int(b * SR) if b else None]
    on = np.where(np.abs(y) > 0.04 * np.abs(y).max())[0]
    y = y[on[0]: on[-1]]
    return y / np.abs(y).max()


def hall(x, seconds, wet, seed=5):
    rng = np.random.default_rng(seed)
    n = int(SR * seconds)
    ir = rng.standard_normal(n) * np.exp(-np.linspace(0, 6, n))
    ir = sosfilt(butter(2, [150, 5500], "bandpass", fs=SR, output="sos"), ir)
    ir /= np.abs(ir).sum() ** 0.5 * 4
    y = fftconvolve(x, ir)
    y[: len(x)] = x * (1 - wet) + y[: len(x)] * wet
    y[len(x):] *= wet
    return y


def main(first, held):
    a = load(first)
    b = load(held, 1.75, 2.9)
    body = np.zeros(int(SR * LEN))
    body[: len(a)] += a
    k = int(SR * 0.42)  # the held take swells in under the first one's peak
    m = min(len(b), len(body) - k)
    body[k: k + m] += b[:m] * 0.8 * np.minimum(1, np.arange(m) / (SR * 0.12))
    c = load(held, 3.35, 4.6)
    k = int(SR * 1.2)  # and before it dies, a second shriek over it, on to the cut
    m = min(len(c), len(body) - k)
    body[k: k + m] += c[:m] * 0.9 * np.minimum(1, np.arange(m) / (SR * 0.08))
    y = body + 0.6 * librosa.effects.pitch_shift(body, sr=SR, n_steps=-5) \
        + 0.35 * librosa.effects.pitch_shift(body, sr=SR, n_steps=-12)
    y = np.tanh(y * 2.4) / np.tanh(2.4)
    y = hall(y, 2.2, 0.32)[: int(SR * LEN)]
    f = int(SR * 0.25)
    y[-f:] *= np.linspace(1, 0, f) ** 2
    y[:96] *= np.linspace(0, 1, 96)
    y = librosa.resample(y, orig_sr=SR, target_sr=24000)
    y = (y / np.abs(y).max() * 0.89).astype(np.float32)
    sf.write(OUT, y, 24000, format="MP3")
    print("wrote", OUT, f"{len(y) / 24000:.2f}s")


if __name__ == "__main__":
    main(*sys.argv[1:3])
