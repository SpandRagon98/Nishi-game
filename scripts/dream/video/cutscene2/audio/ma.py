"""
Her mother on the tape, trapped and frightened: each take (the d_m_* / n2_m_* mp3s in ../public/) raised a
semitone and shaking (a tremor in loudness and pitch), a second, lower shadow of her voice a breath behind
it, and the dark tail of a big empty place. Written as ../public/ma_<take>.wav; the timing of the words is
unchanged (the tail only adds to the end).

  python audio/ma.py
"""
import sys
from pathlib import Path

import librosa
import numpy as np
import soundfile as sf

sys.path.insert(0, str(Path(__file__).resolve().parents[4] / "voices"))
from generate import band, room  # noqa: E402

PUB = Path(__file__).resolve().parents[1] / "public"
TAKES = ["d_m_aditi", "d_m_shunte", "d_m_station", "n2_m_nishipur", "d_m_map", "d_m_copies", "d_m_third"]


def scared(x, sr):
    y = librosa.effects.pitch_shift(x, sr=sr, n_steps=1.0)
    t = np.arange(len(y)) / sr
    # the voice shaking: 6-7 Hz in loudness, a wavering in pitch
    y = y * (1 + 0.16 * np.sin(2 * np.pi * 6.6 * t) + 0.06 * np.sin(2 * np.pi * 11.3 * t))
    w = 1 + 0.006 * np.sin(2 * np.pi * 5.1 * t)
    y = np.interp(np.clip(np.cumsum(w) - 1, 0, len(y) - 1), np.arange(len(y)), y)
    # her shadow: the same words, low and thin, a breath late
    sh = band(librosa.effects.pitch_shift(x, sr=sr, n_steps=-6.0).astype(np.float32), sr, 200, 1800)
    d = int(0.07 * sr)
    y = np.concatenate([y, np.zeros(d)])
    y[d:] += 0.22 * sh * np.abs(y).max() / (np.abs(sh).max() + 1e-9)
    # and the place she is in: long, dark
    tail = room(np.concatenate([y, np.zeros(int(1.6 * sr))]).astype(np.float32), sr, 2.2, 0.32, seed=5, bright=3200)
    return tail / (np.abs(tail).max() + 1e-9) * 0.9


if __name__ == "__main__":
    for k in TAKES:
        x, sr = librosa.load(PUB / f"{k}.mp3", sr=None, mono=True)
        sf.write(PUB / f"ma_{k}.wav", scared(x, sr).astype(np.float32), sr)
        print(k, "ok", flush=True)
