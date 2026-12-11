# The dream chase, playable (preview/dream-chase)

A real-time first-person level built to look like the Gemini video
`Downloads/gemini_generated_video_c021ec63.mp4`: the tunnel of turning smoke, the light at its end, the wet
path with sparkles, her mother (`notalone/cast/ma.glb`) walking away with her long shadow, the child's
arms (`notalone/cast/child.glb`) reaching. W / ↑ runs, the mouse or ← → looks, A D step aside, E or a click
reaches. The video plays only as the ending cutscene, from its own white surge at 9.45 s (she stops, her
head turns, the face), then `wake.mp4`.

The page is `apps/client/preview/dream-chase/index.html`, the code `apps/client/src/cine/chase/main.ts`.

The media in `apps/client/preview/dream-chase/media/` is git-ignored (large). To rebuild it there:

```
ffmpeg -i gemini_generated_video_c021ec63.mp4 -an -vf "delogo=x=1130:y=570:w=60:h=60" -c:v libx264 -crf 18 -preset slow -g 6 -keyint_min 6 -pix_fmt yuv420p -movflags +faststart plate.mp4
ffmpeg -ss 14.467 -i scripts/dream/video/cutscene1/out/nishi_cutscene1_final.mp4 -vf scale=1280:720 -c:v libx264 -crf 22 -preset slow -pix_fmt yuv420p -c:a aac -b:a 160k -movflags +faststart wake.mp4
cp scripts/dream/video/cutscene1/public/whisper{1,2,3}.wav .
```

(`track.py` and `track.json` belonged to the earlier video-only version and are no longer used.)
