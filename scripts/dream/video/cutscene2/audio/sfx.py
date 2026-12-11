"""
The cutscene's effects, synthesized (numpy only), written to ../public/:
  play.wav    the deck's PLAY key going down, the pinch roller, the motor finding speed
  hiss.wav    the tape running: hiss with wow, crackle and a few dropouts (52 s, placed at the press)
  drone.wav   a low, slowly souring drone under the tape (52 s)
  buzz.wav    the phone vibrating on the wooden desk, four rings (4 s)
  pickup.wav  the call taken: a click, the line opening

  python audio/sfx.py
"""
from pathlib import Path

import numpy as np
import soundfile as sf

SR = 48000
OUT = Path(__file__).resolve().parents[1] / "public"
rng = np.random.default_rng(314)


def t(secs):
    return np.arange(int(secs * SR)) / SR


def lp(x, f):
    """one-pole low-pass"""
    a = np.exp(-2 * np.pi * f / SR)
    y = np.empty_like(x)
    acc = 0.0
    for i, v in enumerate(x):
        acc = (1 - a) * v + a * acc
        y[i] = acc
    return y


def band(x, lo, hi):
    X = np.fft.rfft(x)
    f = np.fft.rfftfreq(len(x), 1 / SR)
    X[(f < lo) | (f > hi)] = 0
    return np.fft.irfft(X, len(x))


def env(n, a, r):
    e = np.ones(n)
    na, nr = int(a * SR), int(r * SR)
    e[:na] = np.linspace(0, 1, na)
    e[-nr:] *= np.exp(-np.linspace(0, 6, nr))
    return e


def save(name, x, peak):
    x = x / (np.abs(x).max() + 1e-9) * peak
    sf.write(OUT / name, np.stack([x, x], 1).astype(np.float32), SR)


def play():
    x = np.zeros(int(1.2 * SR))
    k = band(rng.standard_normal(int(0.06 * SR)), 900, 2200) * np.exp(-np.linspace(0, 9, int(0.06 * SR)))
    x[: len(k)] += k
    th = t(0.15)
    x[: len(th)] += 0.5 * np.sin(2 * np.pi * 150 * th) * np.exp(-th * 30)
    # the motor: a hum sliding up to speed
    m = t(1.1)
    f = 60 + 58 * np.clip(m / 0.35, 0, 1)
    hum = np.sin(2 * np.pi * np.cumsum(f) / SR) * 0.08 * env(len(m), 0.05, 0.6)
    x[int(0.05 * SR): int(0.05 * SR) + len(m)] += hum
    save("play.wav", x, 0.8)


def hiss():
    n = int(52 * SR)
    h = band(rng.standard_normal(n), 1500, 12000) * 0.5 + band(rng.standard_normal(n), 200, 1500) * 0.15
    tt = np.arange(n) / SR
    h *= 1 + 0.12 * np.sin(2 * np.pi * 0.7 * tt) + 0.05 * np.sin(2 * np.pi * 6.1 * tt)
    # crackle
    for i in rng.integers(0, n - 400, 260):
        h[i: i + 200] += rng.standard_normal(200) * np.exp(-np.linspace(0, 8, 200)) * rng.uniform(0.5, 2.5)
    # a few dropouts, the oxide worn
    for c in (9.3, 13.8, 19.6, 22.9):
        a = int((c - 2.55) * SR)
        w = int(0.18 * SR)
        h[a: a + w] *= 0.25 + 0.75 * (1 - np.hanning(w))
    save("hiss.wav", h, 0.5)


def drone():
    tt = t(52)
    x = np.zeros_like(tt)
    for f, a in ((41.2, 1.0), (61.7, 0.5), (82.4, 0.35)):
        x += a * np.sin(2 * np.pi * f * tt + 0.3 * np.sin(2 * np.pi * 0.05 * tt))
    # a second voice creeping a semitone sour as the tape goes on
    sour = 41.2 * 2 ** (np.clip((tt - 8) / 18, 0, 1) / 12)
    x += 0.45 * np.sin(2 * np.pi * np.cumsum(sour) / SR)
    x += 0.2 * band(rng.standard_normal(len(tt)), 60, 400)
    x *= 0.7 + 0.3 * np.sin(2 * np.pi * 0.11 * tt) ** 2
    save("drone.wav", x, 0.6)


def eerie():
    """under the whole cutscene: a cold wind, two glassy tones beating against each other, now and then a
    far metal groan (53 s)"""
    tt = t(53)
    n = len(tt)
    wind = band(rng.standard_normal(n), 300, 1400) * (0.5 + 0.5 * np.sin(2 * np.pi * 0.07 * tt + 1) ** 2)
    wind += band(rng.standard_normal(n), 1400, 3200) * 0.3 * np.sin(2 * np.pi * 0.045 * tt) ** 2
    glass = (np.sin(2 * np.pi * 1318 * tt) + np.sin(2 * np.pi * 1324.5 * tt) + 0.6 * np.sin(2 * np.pi * 1975 * tt)) * 0.03
    glass *= np.clip(np.sin(2 * np.pi * 0.06 * tt - 1.2), 0, 1) ** 2
    x = wind * 0.5 + glass
    for c in (6.5, 17.0, 33.5, 44.0):
        g = t(3.2)
        f = 74 - 18 * g / 3.2
        groan = sum(a * np.sin(2 * np.pi * np.cumsum(f * h) / SR) for h, a in ((1, 1), (2.7, 0.5), (4.1, 0.3), (6.3, 0.15)))
        groan *= np.sin(np.pi * g / 3.2) ** 2 * 0.35
        a = int(c * SR)
        x[a: a + len(g)] += groan
    save("eerie.wav", x, 0.6)


def tapefx():
    """behind her mother's voice, on the tape itself (placed at the PLAY press; 25 s): a train braking far
    off, iron struck somewhere, something heavy breathing in the dark, and a reversed swell into 'the third
    time'"""
    tt = t(25)
    n = len(tt)
    x = np.zeros(n)
    # the heave: low noise rising and falling like breath
    x += band(rng.standard_normal(n), 80, 400) * 0.5 * np.clip(np.sin(2 * np.pi * 0.23 * tt), 0, 1) ** 3
    # brakes, far away: a thin screech wandering in pitch
    for c, d in ((6.0, 3.2), (16.4, 4.0)):
        g = t(d)
        f = 2400 + 260 * np.sin(2 * np.pi * 0.6 * g) + 120 * rng.standard_normal(len(g)).cumsum() / len(g) ** 0.5
        s = np.sin(2 * np.pi * np.cumsum(f) / SR) * (0.6 + 0.4 * np.sin(2 * np.pi * 9 * g))
        s *= np.sin(np.pi * g / d) ** 2 * 0.22
        a = int(c * SR)
        x[a: a + len(g)] += s
    # iron, struck
    for c in (2.8, 9.9, 13.1, 19.7):
        g = t(1.8)
        k = sum(np.sin(2 * np.pi * f * g) * np.exp(-g * dk) for f, dk in ((233, 2.2), (587, 3.0), (1013, 4.5), (1871, 6)))
        a = int(c * SR)
        x[a: a + len(g)] += k * 0.18
    # the swell, backwards, into her last line (the line is at 23.9 s, 21.35 s after the press)
    g = t(2.4)
    sw = band(rng.standard_normal(len(g)), 400, 5000) * (g / 2.4) ** 3 * 0.9
    a = int(18.95 * SR)
    x[a: a + len(g)] += sw
    save("tapefx.wav", x, 0.6)


def buzz():
    x = np.zeros(int(4.0 * SR))
    for k in range(4):
        a = int(k * 1.0 * SR)
        for j in range(2):  # bzz-bzz
            s = a + int(j * 0.32 * SR)
            m = t(0.24)
            motor = np.sign(np.sin(2 * np.pi * 172 * m)) * 0.5 + np.sin(2 * np.pi * 344 * m) * 0.3
            rattle = band(rng.standard_normal(len(m)), 200, 1800) * 0.6
            x[s: s + len(m)] += (motor + rattle) * env(len(m), 0.01, 0.05)
    save("buzz.wav", lp(x, 2400), 0.7)


def pickup():
    x = np.zeros(int(0.6 * SR))
    k = band(rng.standard_normal(int(0.03 * SR)), 1500, 4500) * np.exp(-np.linspace(0, 10, int(0.03 * SR)))
    x[: len(k)] += k
    line = band(rng.standard_normal(int(0.5 * SR)), 300, 3400) * 0.06 * env(int(0.5 * SR), 0.02, 0.3)
    x[int(0.08 * SR): int(0.08 * SR) + len(line)] += line
    save("pickup.wav", x, 0.6)


if __name__ == "__main__":
    OUT.mkdir(exist_ok=True)
    import sys

    for f in (play, hiss, drone, eerie, tapefx, buzz, pickup):
        if sys.argv[1:] and f.__name__ not in sys.argv[1:]:
            continue
        f()
        print(f.__name__, "ok", flush=True)
