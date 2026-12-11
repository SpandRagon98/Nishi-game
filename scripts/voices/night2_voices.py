"""
Voice takes for cutscene 2 "The Tape" (scripts/dream/video/cutscene2): the new lines only. The tape
reuses her mother's takes from the opening dream (d_m_*.mp3); this adds the tape's Nishipur line, the
station announcement on it, her thoughts and Kabir's call. Same engine, cloned voices and treatments as
dream_voices.py (cassette, pa_tape, phone, room). Resumable; pass ids to redo some.

  python scripts/voices/night2_voices.py
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import dream_voices  # noqa: E402,F401  (installs the cassette / pa_tape treatments)
import story_voices as S  # noqa: E402

S.LINES = [
    # the tape
    ("n2_m_nishipur", "mother", "bn", "নিশিপুর জংশন... ওরা আমাকে এখানে আটকে রেখেছে।", 0.8, "cassette"),
    ("n2_pa", "announcer", "en", "Nishipur Junction. The three fourteen is now arriving on platform zero.", 0.88, "pa_tape"),
    # the phone ringing: her thought
    ("n2_a_ebar", "aditi_whisper", "bn", "কবীর? এত রাতে?", 0.8, "vo"),
    # the call
    ("n2_k_heard", "kabir", "bn", "অদিতি, তুই ঠিক আছিস? এইমাত্র কেউ আমার নাম ধরে ডাকল।", 0.92, "phone"),
    ("n2_k_voice", "kabir", "bn", "তোর গলায়, অদিতি। তিনবার।", 0.82, "phone"),
    ("n2_a_tape", "aditi", "bn", "মা একটা টেপ রেখে গেছে, কবীর। সাতাশ বছর পর।", 0.86, "room"),
    ("n2_a_go", "aditi", "bn", "আমি নিশিপুর জংশনে যাব।", 0.86, "room"),
    ("n2_k_coming", "kabir", "bn", "একা যাবি না। আমি আসছি তোকে নিতে।", 0.92, "phone"),
    # after the call: her thought
    ("n2_a_nomap", "aditi_whisper", "bn", "নিশিপুর জংশন... কোনো ম্যাপে নেই।", 0.8, "vo"),
    ("n2_a_mamap", "aditi_whisper", "bn", "মায়ের কাছে নিশ্চয়ই একটা ম্যাপ ছিল।", 0.82, "vo"),
]
S.REPORT = Path(__file__).resolve().parent / "night2_report.json"

if __name__ == "__main__":
    S.main()
