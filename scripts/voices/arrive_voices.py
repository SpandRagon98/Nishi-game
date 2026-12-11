"""
Voice takes for cutscene 3 "He's Here" (scripts/dream/video/cutscene3): Kabir's car pulls up under her
flat; he calls, she answers. Same engine, cloned voices and treatments as night2_voices.py. Resumable;
pass ids to redo some.

  python scripts/voices/arrive_voices.py
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import dream_voices  # noqa: E402,F401  (installs the cassette / pa_tape treatments)
import story_voices as S  # noqa: E402

S.LINES = [
    ("c3_k_here", "kabir", "bn", "অদিতি, আমি এসে গেছি। নিচে আয়।", 0.9, "phone"),
    ("c3_a_hogg", "aditi", "bn", "কবীর, আমাদের হগ মার্কেটে যেতে হবে।", 0.86, "room"),
    ("c3_k_ok", "kabir", "bn", "ঠিক আছে। চল।", 0.88, "phone"),
]
S.REPORT = Path(__file__).resolve().parent / "arrive_report.json"

if __name__ == "__main__":
    S.main()
