"""
Temporary voice takes for the post-Chapter 1 story preview (apps/client/src/cine/story).

Same engine and cloned voices as the game (generate.py): Aditi, Kabir and Ma speak from their own
reference takes. The researcher, Meera and the child get reference takes of their own (English,
Whisper-checked). Bengali takes can't be transcribed here, so they're judged on being speech in the
character's register (voiced frames, pitch, syllable-rate loudness), never by listening.

Resumable: a line whose mp3 exists is skipped (pass ids to redo them). Progress in story.log.

  python scripts/voices/story_voices.py [line ids...]
"""
import json
import os
import sys
import time
from pathlib import Path

import numpy as np
import soundfile as sf
import torch

sys.path.insert(0, str(Path(__file__).resolve().parent))
import generate as G  # noqa: E402
from generate import CAST, REFS, SR_OUT, band, finish, room, treat  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "apps/client/src/cine/story/voice"
REPORT = Path(__file__).resolve().parent / "story_report.json"

NEW_CAST = {
    "researcher": ("male, middle-aged, low pitch, indian accent",
                   "This is the field recording for site number two. The time is now eleven at night. We are beginning."),
    "meera": ("female, young adult, high pitch, indian accent",
              "Okay, listen. I went through the archive twice, and I think I finally found something you need to see."),
    "child": ("female, child, high pitch",
              "Mummy, where are you? I can't find you. Please come and find me, I'm hiding here."),
}
G.PITCH.update({"researcher": (75, 170), "meera": (170, 330), "child": (240, 520)})
PITCH = dict(G.PITCH)

# id, who, language, text, speed, how it is heard
LINES = [
    # 1 — the road (inside the car: close, dry)
    ("s1_kabir_what", "kabir", "bn", "অদিতি... কী হয়েছিল ওখানে?", 0.9, "car"),
    ("s1_aditi_dunno", "aditi", "bn", "আমি জানি না, কবীর।", 0.85, "car"),
    ("s1_kabir_phone", "kabir", "bn", "তুই ফোনে বলছিলি কেউ তোর পেছনে আছে।", 0.92, "car"),
    ("s1_aditi_someone", "aditi", "bn", "কেউ ছিল।", 0.8, "car"),
    ("s1_kabir_see", "kabir", "bn", "কিছু দেখতে পেয়েছিলি?", 0.9, "car"),
    ("s1_aditi_ma", "aditi", "bn", "আমি মা-কে দেখেছি।", 0.8, "car"),
    ("s1_kabir_aditi", "kabir", "bn", "অদিতি...", 0.8, "car"),
    ("s1_aditi_believe", "aditi", "bn", "আমি জানি তুই বিশ্বাস করবি না। কিন্তু আমি ওকে দেখেছি।", 0.88, "car"),
    ("s1_kabir_tell", "kabir", "bn", "অদিতি, একটা কথা বলব?", 0.88, "car"),
    ("s1_aditi_bol", "aditi", "bn", "বল।", 0.85, "car"),
    ("s1_kabir_knock", "kabir", "bn", "তোকে গাড়িতে তোলার আগে... কেউ আমার জানলায় তিনবার টোকা মেরেছিল।", 0.86, "car"),
    ("s1_aditi_who", "aditi", "bn", "কে?", 0.85, "car"),
    ("s1_kabir_noone", "kabir", "bn", "কাউকে দেখিনি।", 0.85, "car"),
    ("s1_kabir_looking", "kabir", "bn", "কী দেখছিস?", 0.9, "car"),
    ("s1_aditi_nothing", "aditi", "bn", "কিছু না। চল, বাড়ি যাই।", 0.85, "car"),
    # 2 — the apartment
    ("s2_kabir_sit", "kabir", "bn", "তুই বোস। আমি জল নিয়ে আসছি।", 0.92, "room"),
    ("s2_aditi_photo", "aditi", "bn", "আমাদের শেষ ছবি...", 0.8, "room"),
    ("s2_aditi_call", "aditi", "bn", "কলটা কোথায় গেল?", 0.9, "room"),
    ("s2_kabir_what", "kabir", "bn", "এটা কী?", 0.9, "room"),
    ("s2_aditi_station", "aditi", "bn", "স্টেশন থেকে পেয়েছি।", 0.88, "room"),
    ("s2_kabir_brought", "kabir", "bn", "এটা নিয়ে এসেছিস?", 0.88, "room"),
    ("s2_kabir_name", "kabir", "bn", "তোর নাম এখানে কেন?", 0.86, "room"),
    ("s2_aditi_find", "aditi", "bn", "সেটাই জানতে চাই।", 0.86, "room"),
    # 3 — the recording (the tape's voices are heard through the recorder)
    ("s3_r_project", "researcher", "en", "Project Shunya. Field transfer recording. Site number two.", 0.9, "tape"),
    ("s3_r_location", "researcher", "en", "Location... Rai Bari. West Bengal.", 0.88, "tape"),
    ("s3_r_date", "researcher", "en", "Date... fourteenth July, nineteen ninety-nine.", 0.88, "tape"),
    ("s3_r_sealed", "researcher", "en", "Seven rooms have been sealed.", 0.86, "tape"),
    ("s3_r_unaccounted", "researcher", "en", "All seven residents remain unaccounted for.", 0.88, "tape"),
    ("s3_r_inside", "researcher", "en", "The doors were locked from inside.", 0.86, "tape"),
    ("s3_r_problem", "researcher", "en", "The problem is...", 0.82, "tape"),
    ("s3_r_walking", "researcher", "en", "We can still hear them walking.", 0.8, "tape"),
    ("s3_m_stop", "mother", "bn", "রেকর্ডিংটা বন্ধ করুন।", 0.88, "tape"),
    ("s3_aditi_kabir", "aditi", "bn", "কবীর...", 0.8, "room"),
    ("s3_kabir_ki", "kabir", "bn", "কী?", 0.9, "room"),
    ("s3_aditi_voice", "aditi", "bn", "এটা মায়ের গলা।", 0.82, "room"),
    ("s3_m_please", "mother", "bn", "প্লিজ। এখানে আর রেকর্ডিং করবেন না।", 0.86, "tape"),
    ("s3_r_doctor", "researcher", "en", "Doctor Sen, we need to know what happened inside the seventh room.", 0.92, "tape"),
    ("s3_m_understand", "mother", "bn", "আপনারা বুঝতে পারছেন না।", 0.86, "tape"),
    ("s3_r_who", "researcher", "en", "Who opened that door?!", 1.05, "tape_shout"),
    ("s3_c_maa", "child", "bn", "মা...?", 0.8, "tape"),
    ("s3_c_door", "child", "bn", "মা... দরজা খোল।", 0.82, "tape"),
    ("s3_aditi_thisvoice", "aditi", "bn", "এই গলাটা...", 0.8, "room"),
    ("s3_kabir_wrong", "kabir", "bn", "কী হয়েছে?", 0.9, "room"),
    ("s3_aditi_mine", "aditi_whisper", "bn", "এটা আমার গলা।", 0.8, "room"),
    ("s3_c_here", "child", "bn", "মা... আমি এখানে আছি।", 0.82, "tape"),
    ("s3_m_notaditi", "mother", "bn", "না! ওটা অদিতি নয়!", 1.0, "tape_shock"),
    ("s3_kabir_old", "kabir", "bn", "অদিতি... তুই তখন কত বছরের ছিলি?", 0.86, "room"),
    ("s3_aditi_seven", "aditi", "bn", "সাত।", 0.82, "room"),
    ("s3_kabir_remember", "kabir", "bn", "তোর কিছু মনে আছে?", 0.86, "room"),
    ("s3_aditi_no", "aditi", "bn", "না।", 0.82, "room"),
    ("s3_aditi_why", "aditi", "bn", "কিন্তু মা ওখানে কেন ছিল?", 0.84, "room"),
    # 4 — something came home
    ("s4_kabir_whos", "kabir", "bn", "কে ওখানে?", 0.86, "hall"),
    ("s4_kabir_aditi", "kabir", "bn", "অদিতি!", 1.0, "hall"),
    ("s4_c_still", "child", "bn", "আমি এখনও এখানে আছি।", 0.78, "whisper_near"),
    ("s4_kabir_tape", "kabir", "bn", "অদিতি... ওই স্টেশন থেকে তুই শুধু টেপটা নিয়ে আসিসনি।", 0.84, "hall"),
    # 5 — the investigation (the cleaned-up tape, then Meera on the phone)
    ("s5_r_site", "researcher", "en", "Rai Bari... Kalsora... Site Two.", 0.84, "tape"),
    ("s5_r_suspended", "researcher", "en", "All further investigations have been suspended.", 0.88, "tape"),
    ("s5_meera_found", "meera", "en", "Aditi, I found the house.", 0.95, "phone"),
    ("s5_aditi_where", "aditi", "en", "Where?", 0.9, "room"),
    ("s5_meera_estate", "meera", "en", "An old zamindar estate, in a village called Kalsora. The property was abandoned in nineteen ninety-nine.", 0.95, "phone"),
    ("s5_aditi_what", "aditi", "en", "What happened there?", 0.9, "room"),
    ("s5_meera_seven", "meera", "en", "Seven people disappeared in one night.", 0.9, "phone"),
    ("s5_meera_police", "meera", "en", "The police report says they found all seven doors locked from the inside. Nobody could explain how the family disappeared.", 0.95, "phone"),
    ("s5_aditi_shunya", "aditi", "en", "And Project Shunya?", 0.9, "room"),
    ("s5_meera_records", "meera", "en", "Their records mention the estate. There's something else.", 0.92, "phone"),
    ("s5_meera_mother", "meera", "en", "Your mother's name appears in the investigation files.", 0.88, "phone"),
    ("s5_meera_alone", "meera", "en", "Aditi, I don't think you should go there alone.", 0.9, "phone"),
    ("s5_aditi_wont", "aditi", "en", "I won't.", 0.88, "room"),
    ("s5_aditi_kabir", "aditi", "en", "Kabir's coming with me.", 0.9, "room"),
    # 6 — Rai Bari
    ("s6_kabir_this", "kabir", "bn", "এটাই?", 0.85, "car"),
    ("s6_aditi_haan", "aditi", "bn", "হ্যাঁ।", 0.82, "car"),
    ("s6_kabir_inside", "kabir", "bn", "ভেতরে কেউ আছে?", 0.86, "open"),
    ("s6_c_door", "child", "bn", "মা... দরজা খোল।", 0.78, "far"),
    ("s6_kabir_what", "kabir", "bn", "কী হল?", 0.9, "open"),
    ("s6_aditi_again", "aditi", "bn", "ওই গলাটা আবার শুনলাম।", 0.84, "open"),
]
TRIES = 3


def check(x, sr, text, who, lang):
    """Bengali (no transcriber): is this speech in the character's register at all?"""
    import librosa

    role = who.split("_")[0]
    whisper = "whisper" in who
    y = librosa.resample(np.asarray(x, np.float32), orig_sr=sr, target_sr=16000)
    secs = len(y) / 16000
    env = librosa.feature.rms(y=y, frame_length=400, hop_length=160)[0]
    spec = np.abs(np.fft.rfft(env - env.mean()))
    freqs = np.fft.rfftfreq(len(env), 0.01)
    syl = float(spec[(freqs > 2.5) & (freqs < 8)].sum() / (spec[freqs > 0.5].sum() + 1e-9))
    score, f0, vr = syl, 0.0, 0.0
    if not whisper:
        p, v, _ = librosa.pyin(y, fmin=60, fmax=700, sr=16000, frame_length=1024)
        voiced = p[v & np.isfinite(p)]
        vr = len(voiced) / max(1, len(p))
        f0 = float(np.median(voiced)) if len(voiced) > 8 else 0.0
        lo, hi = PITCH[role]
        score += min(vr, 0.5) + (0.3 if lo <= f0 <= hi else -0.5)
    chars = len("".join(c for c in text if c.isalnum()))
    rate = chars / max(secs, 0.1)
    score -= 0 if 2 <= rate <= 26 else 0.5
    # the bar a Bengali take must clear to stop early (Whisper-checked English uses 0.78)
    return score, {"secs": round(secs, 2), "syl": round(syl, 2), "voiced": round(vr, 2), "f0": round(f0), "rate": round(rate, 1)}


def heard(x, sr, where):
    if where == "car":
        return room(x, sr, 0.22, 0.05)[: len(x) + sr // 5]
    if where == "room":
        return room(x, sr, 0.45, 0.08)[: len(x) + sr // 3]
    if where == "hall":
        return room(x, sr, 0.8, 0.16)[: len(x) + sr // 2]
    if where == "open":
        return room(x, sr, 1.2, 0.1, bright=5000)[: len(x) + sr // 2]
    if where == "phone":
        return treat(x, sr, "phone")
    if where in ("tape", "tape_shout", "tape_shock"):
        # a 1999 field recorder: narrow, a little saturated, wow and flutter; the hiss is the player's
        y = band(x, sr, 180, 5200)
        t = np.arange(len(y)) / sr
        wow = (1 + 0.004 * np.sin(2 * np.pi * 0.7 * t) + 0.002 * np.sin(2 * np.pi * 7.1 * t))
        idx = np.clip(np.cumsum(wow) - 1, 0, len(y) - 1)
        y = np.interp(idx, np.arange(len(y)), y).astype(np.float32)
        drive = 3.2 if where == "tape_shout" else 1.6
        return room(np.tanh(y * drive) * 0.7, sr, 0.9, 0.18, bright=4500)[: len(y) + sr // 3]
    if where == "whisper_near":
        return band(x, sr, 250, 9000)
    if where == "far":
        # deep inside the house: thin, then the hall's long tail
        return room(band(x, sr, 400, 3600) * 0.7, sr, 2.4, 0.55, bright=2800)
    return x


def main():
    from omnivoice import OmniVoice

    t0 = time.time()
    model = OmniVoice.from_pretrained(os.environ.get("OMNIVOICE_MODEL", "k2-fsa/OmniVoice"), device_map="cpu", dtype=getattr(torch, os.environ.get("VOICE_DTYPE", "float32")))  # VOICE_DTYPE=bfloat16 when memory is short
    sr = model.sampling_rate
    judge = G.Judge()
    OUT.mkdir(parents=True, exist_ok=True)
    report = json.loads(REPORT.read_text(encoding="utf-8")) if REPORT.exists() else {}
    cast = {**CAST, **NEW_CAST}

    for name, (instruct, text) in NEW_CAST.items():
        wav = REFS / f"{name}.wav"
        if wav.exists():
            continue
        score, x, info = G.best_take(lambda t: model.generate(text=t, language="English", instruct=instruct, num_step=32)[0], judge, text, name, False, 7, f"ref {name}")
        if score < 0.5:
            sys.exit(f"reference take for {name} never said its line (best: {info}); change its text")
        sf.write(wav, x, sr)
        report[f"ref:{name}"] = {"score": round(score, 2), **info}
        print(f"ref {name}: {score:.2f} ({time.time() - t0:.0f}s)", flush=True)

    prompts = {}
    only = set(sys.argv[1:])
    todo = [l for l in LINES if l[0] in only] if only else [l for l in LINES if not (OUT / f"{l[0]}.mp3").exists()]
    from cine_notalone import shocked  # noqa: E402

    for i, (key, who, lang, text, speed, where) in enumerate(todo):
        if who not in prompts:
            prompts[who] = model.create_voice_clone_prompt(ref_audio=str(REFS / f"{who}.wav"), ref_text=cast[who][1])
        language = "Bengali" if lang == "bn" else "English"
        make = lambda t, w=who, sp=speed, lg=language: model.generate(text=t, language=lg, voice_clone_prompt=prompts[w], speed=sp, num_step=32)[0]
        role = who.split("_")[0]
        if lang == "en":
            score, x, info = G.best_take(make, judge, text, role, "whisper" in who, 31 + i, key)
        else:
            score, x, info = -9, None, None
            for k in range(TRIES):
                torch.manual_seed(31 + i + 1000 * k)
                y = np.asarray(make(text if k % 2 == 0 else text.replace("...", ",")), np.float32).reshape(-1)
                s, inf = check(y, sr, text, who, lang)
                print(f"   {key} try {k + 1}: score {s:.2f} {inf}", flush=True)
                if s > score:
                    score, x, info = s, y, inf
                if s >= 1.1:
                    break
        if where == "tape_shock":
            x = shocked(x, sr, 2.0)
        sf.write(OUT / f"{key}.mp3", finish(heard(x, sr, where), sr), SR_OUT, format="MP3")
        report[key] = {"who": who, "text": text, "score": round(score, 2), **info}
        REPORT.write_text(json.dumps(report, indent=1, ensure_ascii=False), encoding="utf-8")
        print(f"[{i + 1}/{len(todo)}] {key} {score:.2f} ({time.time() - t0:.0f}s)", flush=True)
    print("done", flush=True)


if __name__ == "__main__":
    main()
