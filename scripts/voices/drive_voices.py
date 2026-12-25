"""
Voice takes for "The Drive to Hogg Market" (preview/kolkata-drive): Kabir and Aditi in the car at three in the
morning. Kabir keeps seeing a woman in the mist; Aditi never does. Same engine and cloned voices as
story_voices.py, car treatment. Resumable; pass ids to redo. (The dr_* takes were the truck version: unused.)

  python scripts/voices/drive_voices.py
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import story_voices as S  # noqa: E402

S.LINES = [
    ("dv_a_sudder", "aditi", "bn", "সদর স্ট্রিট ধরে সোজা চল, তারপর চৌরঙ্গী।", 0.9, "car"),
    ("dv_k_day", "kabir", "bn", "দিনের বেলা এই রাস্তায় পা ফেলার জায়গা থাকে না।", 0.9, "car"),
    ("dv_a_city", "aditi", "bn", "মা বলত, রাত তিনটের পর শহরটা আর আমাদের থাকে না।", 0.84, "car"),
    ("dv_k_alone", "kabir", "bn", "এত রাতে... ও একা দাঁড়িয়ে কী করছে?", 0.84, "car"),
    ("dv_a_who", "aditi", "bn", "কে? কোথায়?", 0.92, "car"),
    ("dv_k_noone", "kabir", "bn", "না... কেউ না। ভুল দেখলাম।", 0.82, "car"),
    ("dv_a_right", "aditi", "bn", "এখান থেকে ডানদিকে।", 0.9, "car"),
    ("dv_k_look", "kabir", "bn", "সামনে!", 1.0, "car"),
    ("dv_a_what", "aditi", "bn", "কী হলো?", 0.95, "car"),
    ("dv_k_crossing", "kabir", "bn", "একজন মহিলা... রাস্তা পার হচ্ছিল।", 0.86, "car"),
    ("dv_a_empty", "aditi", "bn", "কবীর... রাস্তায় কেউ নেই।", 0.82, "car"),
    ("dv_k_tree", "kabir", "bn", "যাহ্... গাছ পড়ে রাস্তা বন্ধ।", 0.9, "car"),
    ("dv_a_round", "aditi", "bn", "সোজা চল। হুমায়ুন প্লেস দিয়ে ঘুরে যাব।", 0.9, "car"),
    ("dv_a_bertram", "aditi", "bn", "ডানদিকে... তারপর বার্ট্রাম স্ট্রিট দিয়ে নিচে।", 0.9, "car"),
    ("dv_a_quiet", "aditi", "bn", "তুই হঠাৎ চুপ করে গেলি কেন?", 0.88, "car"),
    ("dv_k_sleep", "kabir", "bn", "ঘুম হয়নি, তাই।", 0.85, "car"),
    ("dv_a_seeing", "aditi", "bn", "তুই কিছু দেখছিস, তাই না?", 0.84, "car"),
    ("dv_k_road", "kabir", "bn", "রাস্তা দেখছি, অদিতি।", 0.85, "car"),
    ("dv_a_left", "aditi", "bn", "বাঁদিকে। ওটাই হগ মার্কেট।", 0.9, "car"),
    ("dv_a_tower", "aditi", "bn", "ওই যে... ঘড়িটা।", 0.84, "car"),
    ("dv_k_time", "kabir", "bn", "তিনটে চোদ্দ।", 0.8, "car"),
    ("dv_k_hair", "kabir", "bn", "অদিতি... তোর মায়ের চুল কি খুব লম্বা ছিল?", 0.8, "car"),
    ("dv_a_how", "aditi", "bn", "তুই কী করে জানলি?", 0.8, "car"),
    ("dv_a_easy", "aditi", "bn", "আস্তে, কবীর!", 1.0, "car"),
    ("dv_k_roads", "kabir", "bn", "এই রাস্তা কোনোদিন সারাবে না।", 0.9, "car"),
    ("dv_a_wrong", "aditi", "bn", "ভুল রাস্তা, কবীর। ঘুরিয়ে নে।", 0.92, "car"),
    # the long way round (the Maidan, Esplanade), and more of her
    ("dv_a_maidan", "aditi", "bn", "সোজা চল। তারপর বাঁদিকে, ময়দানের ভেতর দিয়ে ঘুরে যাব।", 0.9, "car"),
    ("dv_k_dark", "kabir", "bn", "ময়দানে আজ একটাও আলো নেই কেন?", 0.86, "car"),
    ("dv_a_cold", "aditi", "bn", "গাড়ির ভেতরটা হঠাৎ এত ঠান্ডা হয়ে গেল কেন?", 0.84, "car"),
    ("dv_k_again", "kabir", "bn", "আবার ও... সেই একই মহিলা।", 0.82, "car"),
    ("dv_k_stare", "kabir", "bn", "ও সোজা আমার দিকে তাকিয়ে ছিল।", 0.8, "car"),
    ("dv_a_bend", "aditi", "bn", "আস্তে... সামনে বাঁক আছে।", 0.88, "car"),
    ("dv_a_espl", "aditi", "bn", "এসপ্ল্যানেড। এবার ডানদিকে।", 0.9, "car"),
]
S.REPORT = Path(__file__).resolve().parent / "drive_report.json"

if __name__ == "__main__":
    S.main()
