"""Her track in the Gemini chase video: centre x, top of head, height (uv, y down) per frame, 0-9.4 s.

Needs frames320.rgb next to it:
  ffmpeg -i gemini_generated_video_c021ec63.mp4 -vf scale=320:180 -pix_fmt rgb24 -f rawvideo frames320.rgb
Writes track.json (copy it to apps/client/preview/dream-chase/media/).
"""
import json

import numpy as np
from scipy.ndimage import gaussian_filter1d, median_filter

W, H = 320, 180
L = np.fromfile("frames320.rgb", np.uint8).reshape(-1, H, W, 3).astype(np.float32).mean(3) / 255
n = int(9.4 * 24)
cx, top = 159.0, 77.0  # where she stands in the first frame
res = []
for i in range(n):
    l = L[i]
    bg = np.percentile(l[int(top - 10):int(top + 30), int(cx - 25):int(cx + 25)], 92)  # the glow round her
    x0, y0 = int(cx - 8), int(top - 6)
    dark = l[y0:int(top + 25), x0:int(cx + 9)] < bg * 0.5
    col = np.convolve(dark.sum(0).astype(float), np.ones(5) / 5, "same")
    if col.max() >= 6 and abs(x0 + np.argmax(col) - cx) <= 3:
        cx = x0 + float(np.argmax(col))
    c = int(round(cx))
    rows = (l[int(top - 10):int(top + 11), c - 1:c + 2] < bg * 0.55).mean(1)
    t = next((y for y in range(len(rows)) if rows[y] >= 0.66), None)
    if t is not None:
        top = top - 10 + t
    res.append((cx, top))
r = np.array(res, float)
r = np.stack([gaussian_filter1d(median_filter(r[:, 0], 7), 2), gaussian_filter1d(median_filter(r[:, 1], 7), 2)], 1)
ht = lambda t: 43 - 0.7 * t  # her height in pixels: she draws away a little over the clip (measured)
json.dump(
    {
        "fps": 24,
        "x": [round(v / W, 4) for v in r[:, 0]],
        "top": [round(v / H, 4) for v in r[:, 1]],
        "h": [round(ht(i / 24) / H, 4) for i in range(n)],
    },
    open("track.json", "w"),
)
