# Prologue video shots (Wan 2.2 14B image-to-video), game look

The user wants these to read as a game cutscene, not live action. So each shot starts from a frame of the game's own in-engine cutscene:
- the frames were captured from `/preview/opening-dream/?mute` into `game/`;
- each is copied to `out/<shot>.png`;
- Wan 2.2 I2V Lightning (`zerogpu-aoti/wan2-2-fp8da-aoti-faster`) animates it, prompted to keep the real-time 3D render look, with "photorealistic, live action" in the negative prompt.

The first, photoreal pass (FLUX Krea keyframes) is kept in `out/real/`.

| Shot | Frame | Length | What happens |
|---|---|---|---|
| 1A | `game/c11.png` (t 11 s) | 3.5 s | First person, the child running: her small hands reach for the glow her mother walks into. |
| 1B | `game/c169.png` (t 16.9 s) | 3.5 s | Her mother from behind in the pool of light. Her head turns over her shoulder, too far. |
| 2A | `game/c234.png` (t 23.4 s) | 3.0 s | Aditi on her pillow: she wakes with a gasp, her eyes darting. |
| 2B | `game/c29.png` (t 29 s) | 3.0 s | Close side view on the bed's edge: head bowed, breathing, she lifts her head. |

Rules:
- No adult Aditi hands. 2A and 2B are framed so they are out of shot, and "hands" is in the negative prompt. Check every frame afterwards. The child's hands in 1A are allowed.

Cost: Wan asks for about 24 s of ZeroGPU time per second of clip. These four (13 s) need about 250 s, which is roughly one free day's quota. Generate in priority order: 1B, 2A, 1A, 2B.

```
python -I -X utf8 gen.py vid 1B     # each shot
python -I -X utf8 assemble.py       # both cutscenes: out/cutscene1_dream.mp4, out/cutscene2_wake.mp4
```
