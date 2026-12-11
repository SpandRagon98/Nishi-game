# Cutscene 1: the dream, waking, the doorbell (Remotion)

Built from the Gemini (Veo) video `Downloads/nishi cutscene 1.mp4` (34.27 s, 1920×1080, 30 fps). It ends on
the doorbell, where the gameplay to the front door and the cassette begins.

1. **The picture** (`public/styled.mp4`, ffmpeg): the Gemini sparkle removed (`delogo`, a box per shot:
   it moves between clips), then a less photoreal, more game-render look: two bilateral passes smooth the
   skin to CG, contrast-adaptive sharpening keeps the edges crisp, a little less saturation.

   ```
   ffmpeg -i "nishi cutscene 1.mp4" -an -vf "delogo=x=1698:y=858:w=84:h=84:enable='lt(t,14.47)',delogo=x=1776:y=893:w=104:h=96:enable='between(t,14.47,21.62)',delogo=x=1774:y=891:w=90:h=90:enable='gte(t,21.62)',bilateral=sigmaS=10:sigmaR=0.08,bilateral=sigmaS=6:sigmaR=0.05,cas=0.8,eq=saturation=0.82:contrast=1.04" -c:v libx264 -crf 14 -preset slow -pix_fmt yuv420p public/styled.mp4
   ```

2. **The sound**: the game's own, re-cued to this video.
   - `audio/render-game-audio.js` runs the game's sound engine (`apps/client`, dev server, `?mute`) on an
     OfflineAudioContext, so nothing plays aloud: `public/sfx.wav` (the dream's drone, wind and score, her
     feet and breath, the sting, the gasp, the flat's fan and crows, her breaths, the doorbell twice) and
     `public/voices.wav` (the child's lines, the scream, Aditi's whisper and voice-over, through the game's
     dialogue bus and hall). It POSTs each stem to a localhost receiver on port 8766.
   - `audio/whispers.py`: her mother calling "Aditi..." three times, from the mother's whisper reference
     take, slowed, lowered, in the dream's dark space: `public/whisper1-3.wav`.
3. **The cut** (`src/`): `cues.ts` holds every time (subtitles, whispers); `film.ts` is the game's film
   shader (grain, faded blacks, cold grade, flicker, dust, scratches) as a Remotion WebGL effect;
   `Composition.tsx` lays the 2.39:1 letterbox, the subtitles in the game's style, the fades and the audio.

```
npm i
npx remotion studio                                         # preview
npx remotion render Cutscene1 out/nishi_cutscene1_final.mp4  # the final file
```
