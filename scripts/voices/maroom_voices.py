"""
Voice takes for "Ma's Room" (preview/ma-room): Aditi's spoken lines while she searches her mother's room
for the map. Same engine, cloned voice and room treatment as dream_voices.py. Resumable; pass ids to redo.

  python scripts/voices/maroom_voices.py
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import dream_voices  # noqa: E402,F401  (installs the room treatment)
import story_voices as S  # noqa: E402

S.LINES = [
    ("mr_a_chabi", "aditi_whisper", "bn", "চাবি... মা এখানে লুকিয়ে রেখেছিল।", 0.8, "room"),
    ("mr_a_jol", "aditi_whisper", "bn", "জ্বল... প্লিজ, জ্বল।", 0.8, "room"),
    ("mr_a_aat", "aditi_whisper", "bn", "আটটা সংখ্যা... কারো জন্মদিন? আমার? নাকি অন্য কারো?", 0.8, "room"),
    ("mr_a_choddo", "aditi_whisper", "bn", "চোদ্দ, তিন... তিনটে চোদ্দ। ওটা কখনো সময় ছিল না।", 0.78, "room"),
    ("mr_a_hogg", "aditi_whisper", "bn", "নিশিপুর জংশন... হগ মার্কেটের ঠিক পাশে।", 0.8, "room"),
]
S.REPORT = Path(__file__).resolve().parent / "maroom_report.json"

if __name__ == "__main__":
    S.main()
