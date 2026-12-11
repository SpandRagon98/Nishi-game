# Handoff: NISHI: The Third Call (for Codex)

You are taking over from Claude Code. This file holds what is not obvious from the code. Read it first.

## Project
- Root: `C:\Users\SPANDAN\Game` is an npm workspaces monorepo (`apps/client` = `@nishi/client`, and `@nishi/server`).
- Client: Vite + three.js 0.187 + React/R3F. It is a Bengali horror game (Aditi, her mother "Ma", the child Aditi at 7, Kabir).
- Dev server: `npm run dev -w @nishi/client` (port 5173). Game server: `npm run dev -w @nishi/server` (port 2567).
- `.claude/launch.json` holds both. `vite build` builds `index.html` only, so the preview pages below never ship.
- Windows. Python with numpy/PIL/scipy is `C:\Users\SPANDAN\voicegen\.venv\Scripts\python.exe`.
- ffmpeg is `C:\Users\SPANDAN\voicegen\.venv\Lib\site-packages\imageio_ffmpeg\binaries\ffmpeg-win-x86_64-v9.0.2.exe`.

## Hard rules from the user (always follow)
- Never commit, push, deploy (no Vercel, Netlify or GitHub Pages) or upload unless the user asks. Nothing ships to prod until they say so.
- Do not modify:
  - Chapter 1 gameplay, or its start or completion logic;
  - the main menu;
  - save files;
  - the finished Kabir car cinematic.
- Do not auto-unlock chapters. Do not start Chapter 2.
- Do not connect the preview cinematics to the game opening.
- Prefer new, isolated files and modules. Make no destructive edits to existing files.
- Testing must be silent: always open pages with `?mute` (the user uses other apps with sound).
- Never claim a localhost server runs unless you started and verified it.
- Ask before spending credits on any paid API. If a model needs payment, login or manual download, tell the user; do not bypass it.
- Never show adult Aditi's hands in a cinematic shot. Use tight inserts and sound instead. The child's hands are fine.
- The user likes minimal, simple solutions.

## Pages (dev only)
| URL | What | Code |
|---|---|---|
| `/` | the game | `apps/client/src/game`, `src/App.tsx` |
| `/cine.html` | Cutscene "You're Not Alone" (Aditi's ending, ~2:23) | `src/cine/notalone/*` |
| `/preview/the-road/` | Kabir car cutscene "The Road" (36 s), DONE, do not touch | `preview/the-road`, `scripts/road` |
| `/preview/opening-dream` | opening dream / prologue (gates, tape, call to Kabir), preview only | `preview/opening-dream`, `src/cine/story/*`, `story.html` |
| `/preview/dream-chase/` | **current work**: the playable dream chase | `src/cine/chase/main.ts`, `preview/dream-chase/index.html` |

## Shared pieces
- **Cast:** `src/cine/notalone/cast/{aditi,child,ma}.glb` (CC0 MakeHuman, bones renamed to Mixamo names).
  - Load with `loadPerson(kind)` in `notalone/cast.ts`; `prepare()` and `surface.ts` set up the materials.
  - Pose with `Rig` from `notalone/avatar.ts`: `reset`, `turn(bone, AXIS, angle)`, `shift`, `limb(upper, lower, end, targetW, poleW, restBend)` for two-bone IK, `aim`, `setWorldQ`, `restWorldQ`.
  - `Hands` (finger grips from `hand.tsx`), `followLegs(rig, 'Saree'|'Kurti', l, r)`, `hang()`.
  - Body space: the model faces +z, her left is +x. Never use anisotropy on these models.
  - Kabir: `src/cine/story/cast/kabir.glb`.
- **Audio:** `src/audio/engine.ts` (`audio`, `FORCE_MUTE` from `?mute`); `src/cine/story/sound.ts` (`sound.start/voice/bed/low/hush`); `src/cine/story/dream/sfx.ts` (`foot`, `pant`, `sting`, `bed('void'|'ghost'|'score')`).
  - Voice ids: `d_c_darao`, `d_c_maamaa`, `d_c_chhere`, `d_c_scream`, `d_g_burst`.
  - The voices were made with OmniVoice and Whisper checks: `scripts/voices/*.py`.
- **Subtitle style:** speaker in mono #9fb0b5, the Bengali line in italics, then the English. Fonts: Cormorant Garamond, IBM Plex Mono, IBM Plex Sans.

## Current task: the dream chase (`/preview/dream-chase/`)
The user wanted the Gemini video `C:\Users\SPANDAN\Downloads\gemini_generated_video_c021ec63.mp4` made playable. In it, the child runs after her mother down a misty tunnel toward a light.

They rejected the first version, which was just the video, and asked for real gameplay. It is now a real-time three.js first-person level, all in `main.ts`:
- **Tunnel:** a smoke-vortex shader on a cylinder that recentres on the player (world-space shading). The path bends by `cx(z)`, which is shared by JS and GLSL.
- **Air and mist:** the `air()` GLSL function does fog with in-scatter toward the light, plus analytic height mist. It is injected into standard materials through `misty()`; there is no scene fog.
- **Floor:** wet rock shader with Voronoi slabs and cracks, pools, a reflection streak, sparkles, and an analytic long shadow of the mother.
- **Rocks:** instanced, recycled down the tunnel; the big ones collide.
- **Light and effects:** glow sprites, bloom, and a film pass (wisps/tendrils, shafts, teal grade, grain, vignette, white surge).
- **Mother:** `ma.glb` walks with planted-foot leg IK (`poseMother`, STRIDE 1.2).
- **Child:** `child.glb` is the first-person body. Her head is scaled away and her hair hidden; her arms reach by IK. Her skin is a copy patched by `handSkin()`.
- **Controls:** W/↑ run, S back, A/D strafe, mouse (pointer lock) or ←/→ look. W alone auto-steers toward her. E or click reaches.
- **Rules:**
  - Your legs get heavier the closer you get.
  - At 1.9 m, or on E within 3.3 m, she "slips": a white flash, she glides about 15 m ahead, and you hear a whisper and a child's line.
  - After 3 slips and 50 s, the next approach triggers `surge()`. That cuts to the video `media/plate.mp4` from 9.45 s (letterboxed: she stops, her head turns, the ghost), with sound cues timed to the video. Then black, then `media/wake.mp4`, then the end screen.
- **Objective panel:** top left (`objective()` in `main.ts`).
- **Media:** `preview/dream-chase/media/` is git-ignored. It holds `plate.mp4`, `wake.mp4`, `whisper1-3.wav`. Rebuild steps are in `scripts/dream/video/chase/README.md`.
- **QA hook:** `window.__chase`:
  - `st`, `pl`, `mo`, `dist()`, `slip()`, `surge()`;
  - `hold(code, on)` to fake keys, `reach()`;
  - `people()`, `probeWalk()` (checks foot sliding);
  - look objects (`bloom`, `film`, `glowBig`, ...).

### Last state
The user's last 5 requests are done and tested muted:
1. more realistic hands;
2. the objective panel;
3. a varied wet floor with rocks and boulders;
4. more mist, less glare;
5. a better walk.

Possible next steps:
- The user may want further tuning; ask them.
- Ideas: more visible mist wisps; the mother's head turn done in-engine instead of the video.

## Other work in this folder (uncommitted, see `git status`)
- `scripts/dream/`: opening-dream builds and video pipeline.
  - `scripts/dream/video/gemini/storyboard_tape_call.html` and the PDF are the storyboard for Cutscene 2 (tape and Kabir's call).
  - `scripts/dream/video/cutscene1/` is Cutscene 1.
  - Hugging Face Wan 2.2 image-to-video from in-engine frames is pending: 4 clips. The user wants the game look, not photoreal.
- `scripts/cast/`: Blender conversion of the cast. `scripts/road/`: the car cutscene.
- Modified tracked files: `.gitignore`, `notalone/cast.ts`, `vite.config.ts` (it routes `/preview/*` pages).

## More detail, if needed
- Claude's notes on earlier work (voices, the opening dream rounds, the cast conversion, the video pipeline):
  `C:\Users\SPANDAN\.claude\projects\C--Users-SPANDAN-Game\memory\*.md`
- The full earlier chat (a large JSONL file; search it rather than reading it all):
  `C:\Users\SPANDAN\.claude\projects\C--Users-SPANDAN-Game\6e9c22ef-9b1e-4948-91fe-350bf1a317a1.jsonl`
- Each cutscene's own folder under `scripts/` has a README or build script with its details.

## Testing tips
- Use `?mute`. A hidden or out-of-focus browser throttles requestAnimationFrame and timers to about 2 fps. Step logic by hand through the QA hook rather than timing it.
- HMR reloads the page on every save, so re-run tests after edits.
