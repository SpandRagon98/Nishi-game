# Cutscene 3: he's here (Remotion)

Plays after Ma's Room, when Aditi puts her mother's map away. Then the drive to Hogg Market.
Built from the user's video `Downloads/Create_horror_video_game_cutscene_5f153a78.mp4` (12.03 s, 1280×720,
24 fps): Kabir's car out of the mist, stopping under her flat.

1. **The picture** (`public/styled.mp4`): the Gemini sparkle removed, upscaled to 1080p, the last frame
   held 3 s. The grade and grain are the game's film pass (`src/film.ts`, a copy of cutscene 2's).

   ```
   ffmpeg -i <video> -an -vf "delogo=x=1128:y=568:w=64:h=64,scale=1920:1080:flags=lanczos,tpad=stop_mode=clone:stop_duration=3" -c:v libx264 -crf 16 -preset slow -pix_fmt yuv420p -movflags +faststart public/styled.mp4
   ffmpeg -i <video> -vn -ac 2 -ar 48000 public/street.wav
   ```

2. **The sound:** the video's own (`street.wav`), kept, eased under the voices; cutscene 2's eerie bed,
   drone, buzz and pickup. Voices from `scripts/voices/arrive_voices.py` (copied here from
   `apps/client/src/cine/story/voice/`).
3. **The cut:** `src/cues.ts` (times, subtitles), `src/Composition.tsx`.

`node_modules` is a junction to cutscene 1's.

```
npx remotion render Cutscene3 out/nishi_cutscene3.mp4 --crf 20
```

The render is copied to `apps/client/preview/ma-room/media/` (git-ignored), where Ma's Room plays it.
