"""
Voice takes for the opening cinematic "The Recurring Dream" (preview/opening-dream).

The story preview's engine and cloned voices (story_voices.py): the child, Aditi (whispering) and her
mother speak from their own reference takes; the tape under the mother's voice is the station's
announcer. Bengali takes are judged on being speech in the character's register (no Bengali
transcriber), the English one by Whisper; the scream and the ghost's burst by pitch and roughness.
Never judged by listening.

  python scripts/voices/dream_voices.py            # every take not yet made
  python scripts/voices/dream_voices.py d_c_darao  # redo some (scream / burst by those names too)
"""
import os
import sys
from pathlib import Path

import numpy as np
import soundfile as sf
import torch

sys.path.insert(0, str(Path(__file__).resolve().parent))
import story_voices as S  # noqa: E402
from cine_notalone import shocked  # noqa: E402
from cine_scream import horrify, roughness  # noqa: E402
from cine_ending import scream_score  # noqa: E402
from generate import CAST, REFS, SR_OUT, band, echo, finish, lower, room  # noqa: E402

OUT = S.OUT

S.LINES = [
    # the dream: a small voice in a huge dark place
    ("d_c_darao", "child", "bn", "মা... দাঁড়াও!", 0.85, "void"),
    ("d_c_maamaa", "child", "bn", "মা! মা!", 1.0, "void"),
    ("d_c_chhere", "child", "bn", "মা... আমাকে ছেড়ে যেও না!", 0.8, "void_cry"),
    # the second time she reaches her: only smoke. The third: thrown back down the dark
    ("d_c_kothay", "child", "bn", "মা? কোথায় গেলে?", 0.85, "void"),
    ("d_m_kachhe", "mother", "bn", "আমার কাছে আসিস না, অদিতি।", 0.88, "void_low"),
    ("d_c_dure", "child", "bn", "মা... আমাকে দূরে সরিয়ে দিও না!", 0.85, "void_cry"),
    # the morning
    ("d_aditi_abar", "aditi_whisper", "bn", "আবার সেই স্বপ্ন...", 0.8, "room"),
    # her voice over the morning (a narrator, close and dry): who she is, in English
    ("d_aditi_intro", "aditi", "en", "I'm Aditi. Twenty-seven years ago, my mother disappeared. And every night, she comes back.", 0.88, "vo"),
    # the cassette: her mother, then the same voice slowed and breaking up, the station under it
    ("d_m_aditi", "mother", "bn", "অদিতি...", 0.8, "cassette"),
    ("d_m_shunte", "mother", "bn", "আমার কথা শুনতে পাচ্ছিস?", 0.85, "cassette"),
    ("d_m_platform", "mother", "bn", "প্ল্যাটফর্ম জিরো...", 0.75, "cassette_bad"),
    ("d_m_314", "mother", "bn", "রাত তিনটে চোদ্দো...", 0.75, "cassette_bad"),
    ("d_pa", "announcer", "en", "Attention please. The last train will arrive on platform zero.", 0.9, "pa_tape"),
    ("d_aditi_maa", "aditi_whisper", "bn", "মা?", 0.8, "room"),
    # the rest of the tape (the game's prologue tape, in her own language)
    ("d_m_station", "mother", "bn", "যদি তুই এটা শুনিস... আমি এখনও স্টেশনে আছি।", 0.82, "cassette"),
    ("d_m_map", "mother", "bn", "ওটা কোনো ম্যাপে নেই। ওরা ওটা রেকর্ডিংয়ের জন্য বানিয়েছিল।", 0.85, "cassette"),
    ("d_m_copies", "mother", "bn", "ও গলা নকল করে। আমারটাও করেছে।", 0.8, "cassette"),
    ("d_m_third", "mother", "bn", "তিনবারের বার ডাকলে... সাড়া দিস না।", 0.75, "cassette_bad"),
    # black: her voice over; then the call, the phone on the desk on speaker
    ("d_aditi_callk", "aditi", "en", "I need to call Kabir.", 0.86, "vo"),
    ("d_k_what", "kabir", "en", "Aditi? What happened? Are you okay?", 0.92, "phone"),
    ("d_aditi_her", "aditi", "en", "It's her, Kabir. Ma's voice, on a tape. She says she's at Nishipur Junction. I'm going tonight.", 0.88, "room"),
    ("d_k_drive", "kabir", "en", "Then I'm driving you. I'll wait in the car outside with the radio on. No arguments.", 0.92, "phone"),
    ("d_aditi_thanks", "aditi", "en", "Okay. Thank you, Kabir.", 0.86, "room"),
    # the night flat (preview/night-flat): the bell, the empty landing, the tape
    ("d_n_ke", "aditi_whisper", "bn", "কে... কে ওখানে?", 0.8, "room"),
    ("d_n_keunei", "aditi_whisper", "bn", "কেউ নেই...", 0.8, "room"),
    ("d_n_haater", "aditi_whisper", "bn", "এটা... মায়ের হাতের লেখা।", 0.78, "room"),
]
S.REPORT = Path(__file__).resolve().parent / "dream_report.json"
_heard = S.heard


def wow(y, sr, depth, rate=0.6):
    t = np.arange(len(y)) / sr
    w = 1 + depth * np.sin(2 * np.pi * rate * t) + depth * 0.5 * np.sin(2 * np.pi * 6.3 * t)
    idx = np.clip(np.cumsum(w) - 1, 0, len(y) - 1)
    return np.interp(idx, np.arange(len(y)), y).astype(np.float32)


def heard(x, sr, where):
    if where in ("void", "void_low", "void_cry"):
        if where == "void_low":  # her takes come out above her range: down into it, and not quite alive
            x = lower(np.asarray(x, np.float32), sr, 0.86)
        if where == "void_cry":
            x = shocked(x, sr, 1.0)
        # no walls anywhere: a long, dark tail and a far slap back
        y = room(x, sr, 3.2, 0.42, seed=7, bright=3800)
        return echo(y, sr, [(0.38, 0.22), (0.81, 0.1)])
    if where == "cassette":
        # a compact cassette on a home deck: narrow, a little saturated, a slow wow
        y = wow(band(x, sr, 230, 4600), sr, 0.003)
        return room(np.tanh(y * 1.5) * 0.75, sr, 0.25, 0.08, bright=4200)
    if where == "cassette_bad":
        # the tape stretching: slower, lower, the wow deep, the signal crushed and dropping out
        y = lower(np.asarray(x, np.float32), sr, 0.88)
        y = wow(band(y, sr, 380, 3000), sr, 0.012, 0.9)
        t = np.arange(len(y)) / sr
        drop = 1 - 0.75 * (np.sin(2 * np.pi * 1.7 * t + 1) > 0.93)
        return room(np.tanh(y * 3.0) * 0.6 * drop.astype(np.float32), sr, 0.5, 0.2, bright=3000)
    if where == "pa_tape":
        # a station loudspeaker far off, as the tape heard it
        y = np.tanh(band(x, sr, 500, 2700) * 2.0)
        return room(y, sr, 2.2, 0.6, seed=4, bright=2600) * 0.5
    return _heard(x, sr, where)


S.heard = heard


def scream(model, sr):
    """the child's scream (as cine_scream.py made Aditi's): the best held take, raised and torn"""
    clone = model.create_voice_clone_prompt(ref_audio=str(REFS / "child.wav"), ref_text=S.NEW_CAST["child"][1])
    top = (-9, None, None)
    for k, text in enumerate(["AAAAAAAAAAAAAAAAAH!!!", "Aaaaaaaaaaaaaaaaaaaaaaah!!", "MAAAAAAAAAAAAAAAAAA!!!"]):
        torch.manual_seed(801 + 1000 * k)
        x = np.asarray(model.generate(text=text, language="English", voice_clone_prompt=clone, speed=0.6, num_step=32)[0], np.float32).reshape(-1)
        s, info = scream_score(x, sr)
        s += 0.8 if info["secs"] >= 1.2 else -1.0
        print(f"   scream take {k + 1}: score {s:.2f} {info}", flush=True)
        if s > top[0]:
            top = (s, x, info)
    _, x, before = top
    steps = float(np.clip(12 * np.log2(820 / max(before["f0"], 1)), 1.5, 5))
    y = horrify(x, sr, steps)
    print(f"   scream: {before} +{steps:.1f} st, rough {roughness(y, sr):.3f}", flush=True)
    sf.write(OUT / "d_c_scream.mp3", finish(room(y, sr, 2.6, 0.35, seed=7, bright=5000), sr), SR_OUT, format="MP3")


def burst(model, sr):
    """the face's cry: her mother's voice dragged down an octave under itself, torn, swelling in backwards"""
    import librosa

    clone = model.create_voice_clone_prompt(ref_audio=str(REFS / "mother.wav"), ref_text=CAST["mother"][1])
    torch.manual_seed(907)
    x = np.asarray(model.generate(text="HAAAAAAAAAH!!!", language="English", voice_clone_prompt=clone, speed=0.7, num_step=32)[0], np.float32).reshape(-1)
    a = np.abs(x)
    on = np.where(a > 0.05 * a.max())[0]
    x = x[on[0]: on[-1]] / (a.max() + 1e-6)
    x = x[: int(sr * 1.1)]
    n = len(x)
    t = np.arange(n) / sr
    low = librosa.effects.pitch_shift(x, sr=sr, n_steps=-9)
    high = librosa.effects.pitch_shift(x, sr=sr, n_steps=5)
    y = low * 1.0 + x * 0.6 + high * 0.35
    y = y * (1 + 0.6 * np.sin(2 * np.pi * 47 * t)).astype(np.float32)  # a throat that isn't human
    y = np.tanh(y * 3.5)
    y = y * np.minimum(1, t / 0.015).astype(np.float32)
    # the swell: its own echo played backwards, rising into the hit
    tail = room(y, sr, 1.6, 1.0, seed=9, bright=5000)[::-1].copy()
    tail *= np.linspace(0, 1, len(tail)).astype(np.float32) ** 2 * 0.5
    out = np.concatenate([tail[: int(sr * 0.5)], y])
    out = room(out, sr, 1.8, 0.3, seed=9, bright=6000)
    sf.write(OUT / "d_g_burst.mp3", finish(out, sr), SR_OUT, format="MP3")
    print("   burst done", flush=True)


if __name__ == "__main__":
    only = set(sys.argv[1:])
    extra = {"d_c_scream", "d_g_burst"}
    if not only or only - extra:
        sys.argv = [sys.argv[0], *(only - extra)]
        S.main()
    if not only or only & extra:
        from omnivoice import OmniVoice

        model = OmniVoice.from_pretrained(os.environ.get("OMNIVOICE_MODEL", "k2-fsa/OmniVoice"), device_map="cpu", dtype=torch.float32)
        sr = model.sampling_rate
        if ("d_c_scream" in only) or (not only and not (OUT / "d_c_scream.mp3").exists()):
            scream(model, sr)
        if ("d_g_burst" in only) or (not only and not (OUT / "d_g_burst.mp3").exists()):
            burst(model, sr)
    print("dream voices done", flush=True)
