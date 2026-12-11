# Cutscene 2: the tape, Kabir's call (Remotion)

Plays after the night flat's gameplay, when Aditi presses PLAY on her deck (not wired in yet). Built from
the user's video `Downloads/Nishi 2.mp4` (49.83 s, 1920×1080, 30 fps).

1. **The picture** (`public/styled.mp4`): the Gemini sparkle removed, the last frame held 3 s for her last
   thought. The grade and grain are cutscene 1's film pass (`src/film.ts`, a copy).

   ```
   ffmpeg -i "Nishi 2.mp4" -an -vf "delogo=x=1698:y=858:w=84:h=84,tpad=stop_mode=clone:stop_duration=3" -c:v libx264 -crf 14 -preset slow -pix_fmt yuv420p -movflags +faststart public/styled.mp4
   ```

2. **The sound** (none of the video's own):
   - `audio/sfx.py` synthesizes the deck's PLAY, the tape hiss, the drone, the eerie bed under everything,
     the noises behind her mother on the tape, the phone buzzing and the pickup.
   - Voices: her mother's tape lines are the opening dream's takes (`d_m_*.mp3`), made frightened and
     far by `audio/ma.py` (→ `ma_*.wav`); the new lines come from
     `scripts/voices/night2_voices.py` (OmniVoice, cloned cast voices), copied here from
     `apps/client/src/cine/story/voice/`.
3. **The cut** (`src/cues.ts` holds every time and subtitle; `src/Composition.tsx` the letterbox,
   subtitles, fades and mix).

`node_modules` is a junction to cutscene 1's.

```
npx remotion studio                                         # preview
npx remotion render Cutscene2 out/nishi_cutscene2_final.mp4  # the final file
```

The rendered file is copied to `apps/client/preview/the-tape/media/` for http://localhost:5173/preview/the-tape/.
