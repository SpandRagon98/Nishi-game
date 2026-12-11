"""
Prologue video shots on Hugging Face ZeroGPU Spaces, with the user's own login (see SHOTS.md).

  python -I -X utf8 gen.py fix 2A "remove ..."  # a Kontext touch-up of a keyframe, in place
  python -I -X utf8 gen.py vid 1A          # the clip (Wan 2.2 14B I2V Lightning) from out/1A.png
The keyframes out/<shot>.png are frames of the game's own cutscene (copied from game/). The first, photoreal pass
(FLUX Krea keyframes) is kept in out/real/; the user asked for the game look instead.
Outputs land in out/ (keyframes .png, clips .mp4). Seeds are fixed so a shot can be redone exactly.
"""
import shutil
import sys
from pathlib import Path

from gradio_client import Client, handle_file

OUT = Path(__file__).resolve().parent / "out"
KONTEXT = "mcp-tools/FLUX.1-Kontext-Dev"
WAN = "zerogpu-aoti/wan2-2-fp8da-aoti-faster"

# the Space's own negative prompt (oversaturated, static, blurry, subtitles, bad hands, deformed...) plus ours
NEG = ("色调艳丽, 过曝, 静态, 细节模糊不清, 字幕, 风格, 作品, 画作, 画面, 静止, 整体发灰, 最差质量, 低质量, JPEG压缩残留, 丑陋的, 残缺的, "
       "多余的手指, 画得不好的手部, 画得不好的脸部, 畸形的, 毁容的, 形态畸形的肢体, 手指融合, 静止不动的画面, 杂乱的背景, 三条腿, 背景人很多, 倒着走, "
       "text, watermark, cartoon, bright saturated colors")
NEG_HANDS = NEG + ", hands, fingers, visible hands"

# the game look: the keyframes are frames of the in-engine cutscene (game/, captured from /preview/opening-dream/ with
# ?mute), and every prompt asks Wan to keep them a real-time 3D game render, not live action
GAME = "Video game cutscene, real-time 3D render, stylized 3D game characters, keep the exact look of the input image"
NEG_GAME = ", photorealistic, live action, real person, real footage, photograph"

SHOTS = {
    # first person, the child: her small hands reaching for the glow her mother walks into
    "1A": dict(
        seed=3141, dur=3.5,
        motion=f"{GAME}. First-person view of a small child running down a dark misty tunnel, her small hands reaching forward "
               "toward the glowing figure of her mother far ahead, who drifts away and never gets closer. The view bobs with her "
               "running steps, mist rushing past. Dreamlike, tense.",
        neg=NEG + NEG_GAME),
    # her mother, stopped in the pool of light: her head turns, too far
    "1B": dict(
        seed=2718, dur=3.5,
        motion=f"{GAME}. The woman in the sari stands still in the pool of cold light with her back to us, then very slowly turns "
               "her head over her shoulder toward the camera, turning too far, unnatural. The camera creeps closer, mist drifts. "
               "Eerie, silent horror.",
        neg=NEG + NEG_GAME),
    # awake: on her pillow, the gasp
    "2A": dict(
        seed=1618, dur=3.0,
        motion=f"{GAME}. Close-up of the woman lying on her pillow, just woken from a nightmare: a sharp gasp, eyes wide, breathing "
               "fast, her eyes darting around the room. Static camera. Her hands stay out of frame.",
        neg=NEG_HANDS + NEG_GAME),
    # on the bed's edge, close from the side
    "2B": dict(
        seed=1414, dur=3.0,
        motion=f"{GAME}. Close side view of the woman sitting on the edge of her bed with her head bowed, breathing heavily after "
               "the nightmare; she slowly lifts her head and stares ahead, afraid. Slow push in. Her hands stay out of frame.",
        neg=NEG_HANDS + NEG_GAME),
}


def fix(name, prompt, seed=7):
    """a Kontext edit of a keyframe in place (the original kept as <name>_raw.png)"""
    src = OUT / f"{name}.png"
    raw = OUT / f"{name}_raw.png"
    if not raw.exists():
        shutil.copy(src, raw)
    res, _ = Client(KONTEXT, verbose=False).predict(handle_file(str(src)), prompt, int(seed), False, 2.5, 24, api_name="/infer")
    shutil.copy(res["path"] if isinstance(res, dict) else res, src)
    print(f"{name}.png fixed")


def vid(name):
    s = SHOTS[name]
    path, seed = Client(WAN, verbose=False).predict(
        handle_file(str(OUT / f"{name}.png")), s["motion"], 6, s["neg"], s["dur"], 1, 1, s["seed"], False, api_name="/generate_video")
    path = path["video"] if isinstance(path, dict) else path
    shutil.copy(path, OUT / f"{name}.mp4")
    print(f"{name}.mp4 (seed {seed})")


if __name__ == "__main__":
    OUT.mkdir(exist_ok=True)
    {"vid": vid, "fix": fix}[sys.argv[1]](*sys.argv[2:])
