"""
Cuts the Wan clips (out/*.mp4) into the two prologue cutscenes, with the in-engine voices:
letterboxed 2.39:1 in a 1280x720 frame, 24 fps, one cool grade with grain and a vignette, a fade in and out.
A shot that hasn't been generated yet is left out (its sounds go with it).

  python -I -X utf8 assemble.py          -> out/cutscene1_dream.mp4, out/cutscene2_wake.mp4
"""
import subprocess
import sys
from pathlib import Path

import imageio_ffmpeg
import numpy as np
import soundfile as sf

HERE = Path(__file__).resolve().parent
OUT = HERE / "out"
VOICE = HERE.parents[2] / "apps/client/src/cine/story/voice"
FF = imageio_ffmpeg.get_ffmpeg_exe()
SR = 48000

# shot -> sounds at seconds into that shot: (file or 'gasp', gain)
CUTS = {
    "cutscene1_dream": [
        ("1A", [(0.3, "d_c_darao", 1.0), (2.9, "d_c_maamaa", 1.0)]),
        ("1B", [(0.4, "d_c_chhere", 0.9), (2.9, "d_g_burst", 1.0), (3.05, "d_c_scream", 0.9)]),
    ],
    "cutscene2_wake": [
        ("2A", [(0.25, "gasp", 0.8)]),
        ("2B", [(1.6, "d_aditi_abar", 1.0)]),
    ],
}
GRADE = ("scale=1280:-2:flags=lanczos,crop=1280:536,fps=24,"
         "eq=saturation=0.78:contrast=1.06:brightness=-0.02,colorbalance=rs=-0.03:gs=0.0:bs=0.04,"
         "vignette=PI/5,noise=alls=5:allf=t+u,pad=1280:720:0:92:black,setsar=1")


def dur(p):
    r = subprocess.run([FF, "-hide_banner", "-i", str(p)], capture_output=True, text=True)
    h, m, s = r.stderr.split("Duration: ")[1].split(",")[0].split(":")
    return int(h) * 3600 + int(m) * 60 + float(s)


def load(name):
    if name == "gasp":
        # a sharp intake of breath: breathy noise, rising, quick
        n = int(SR * 0.55)
        t = np.arange(n) / SR
        x = np.random.default_rng(3).standard_normal(n).astype(np.float32)
        x = np.convolve(x, np.ones(6) / 6, "same")
        env = np.minimum(1, t / 0.06) * np.exp(-np.maximum(0, t - 0.18) * 7)
        return (x * env * 0.35).astype(np.float32)
    x, sr = sf.read(VOICE / f"{name}.mp3", dtype="float32", always_2d=True)
    x = x.mean(1)
    return np.interp(np.arange(int(len(x) * SR / sr)) * sr / SR, np.arange(len(x)), x).astype(np.float32)


def build(name, shots):
    shots = [(s, cues) for s, cues in shots if (OUT / f"{s}.mp4").exists()]
    if not shots:
        return print(f"{name}: no shots yet")
    lens = [dur(OUT / f"{s}.mp4") for s, _ in shots]
    total = sum(lens)
    mix = np.zeros(int(SR * (total + 2)), np.float32)
    at = 0.0
    for (s, cues), ln in zip(shots, lens):
        for t, f, g in cues:
            if t < ln:
                x = load(f) * g
                i = int(SR * (at + t))
                mix[i: i + len(x)] += x[: len(mix) - i]
        at += ln
    mix = mix[: int(SR * total)]
    mix /= max(1.0, float(np.abs(mix).max()) / 0.9)
    wav = OUT / f"{name}.wav"
    sf.write(wav, mix, SR)
    ins = sum([["-i", str(OUT / f"{s}.mp4")] for s, _ in shots], [])
    chain = "".join(f"[{i}:v]{GRADE}[v{i}];" for i in range(len(shots)))
    chain += "".join(f"[v{i}]" for i in range(len(shots))) + f"concat=n={len(shots)}:v=1:a=0,"
    chain += f"fade=t=in:st=0:d=0.6,fade=t=out:st={total - 0.7:.2f}:d=0.7[v]"
    subprocess.run([FF, "-v", "error", "-y", *ins, "-i", str(wav), "-filter_complex", chain, "-map", "[v]", "-map", f"{len(shots)}:a",
                    "-c:v", "libx264", "-crf", "18", "-preset", "slow", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "160k",
                    "-shortest", str(OUT / f"{name}.mp4")], check=True)
    wav.unlink()
    print(f"{name}.mp4: {' + '.join(s for s, _ in shots)} ({total:.1f} s)")


if __name__ == "__main__":
    for n, s in CUTS.items():
        if len(sys.argv) < 2 or n in sys.argv[1:]:
            build(n, s)
