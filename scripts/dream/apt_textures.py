"""Painted textures for the opening dream's flat (apt_build.py): the building across the lane seen
through the windows, the wall calendar, her mother's photograph (from a render of the mother model).
  python scripts/dream/apt_textures.py <out dir> <mother face render.png>"""
import random, sys
from PIL import Image, ImageDraw, ImageFilter, ImageOps
out, face = sys.argv[1], sys.argv[2]
R = random.Random(7)

# the house across the lane: old yellow plaster, green louvred shutters, a balcony, wires, a sky strip
W, H = 1024, 1024
im = Image.new('RGB', (W, H), (232, 205, 140))
d = ImageDraw.Draw(im)
for _ in range(900):  # weathering
    x, y = R.randrange(W), R.randrange(H)
    r = R.randrange(4, 40)
    c = R.choice([(205, 175, 115), (190, 165, 120), (240, 215, 155), (170, 150, 120)])
    d.ellipse([x - r, y - r * 2, x + r, y + r * 2], fill=c)
im = im.filter(ImageFilter.GaussianBlur(9))
d = ImageDraw.Draw(im)
for i in range(60):  # rain streaks under the cornices
    x = R.randrange(W); d.line([x, 0, x + R.randrange(-6, 6), R.randrange(80, 420)], fill=(150, 135, 110), width=R.randrange(2, 7))
im = im.filter(ImageFilter.GaussianBlur(2))
d = ImageDraw.Draw(im)
d.rectangle([0, 0, W, 90], fill=(206, 226, 238))  # sky above the parapet
d.rectangle([0, 90, W, 120], fill=(200, 172, 112))  # parapet
for row, y0 in enumerate((200, 610)):
    d.rectangle([0, y0 - 40, W, y0 - 22], fill=(214, 186, 128))  # cornice band
    for cx in (170, 512, 854):
        x0, x1, y1 = cx - 95, cx + 95, y0 + 290
        d.rectangle([x0 - 14, y0 - 14, x1 + 14, y1 + 10], fill=(225, 214, 190))
        for k in range(2):  # two shutter leaves, louvred
            sx0 = x0 + k * 95
            d.rectangle([sx0, y0, sx0 + 93, y1], fill=(46, 98, 74))
            for ly in range(y0 + 8, y1 - 6, 11):
                d.line([sx0 + 6, ly, sx0 + 87, ly], fill=(30, 70, 52), width=3)
        if (row, cx) in ((1, 512), (0, 854)):  # one open: a dark room behind
            d.rectangle([x0 + 95, y0, x1, y1], fill=(40, 34, 30))
    # a balcony with an iron railing
    d.rectangle([60, y0 + 300, W - 60, y0 + 318], fill=(150, 130, 100))
    for x in range(70, W - 60, 22):
        d.line([x, y0 + 300, x, y0 + 380], fill=(40, 40, 38), width=4)
    d.line([60, y0 + 380, W - 60, y0 + 380], fill=(40, 40, 38), width=6)
for k in range(5):  # cables sagging across the lane
    y = 140 + k * 26; d.line([0, y, W / 2, y + 40 + k * 5, W, y + 8], fill=(30, 30, 30), width=3, joint='curve')
im.save(f'{out}/facade.png')

# the wall calendar: a picture of marigolds over the month's grid
W, H = 512, 768
im = Image.new('RGB', (W, H), (246, 242, 232))
d = ImageDraw.Draw(im)
d.rectangle([24, 24, W - 24, 360], fill=(170, 40, 40))
for _ in range(140):
    x, y, r = R.randrange(40, W - 40), R.randrange(40, 345), R.randrange(10, 26)
    d.ellipse([x - r, y - r, x + r, y + r], fill=R.choice([(245, 150, 20), (250, 190, 30), (235, 110, 20)]))
d.ellipse([W / 2 - 70, 120, W / 2 + 70, 260], fill=(250, 220, 120))
d.rectangle([24, 372, W - 24, 412], fill=(30, 30, 30))
for i in range(35):
    c, r = i % 7, i // 7
    x0, y0 = 40 + c * 63, 430 + r * 64
    d.rectangle([x0, y0, x0 + 56, y0 + 56], outline=(180, 170, 160), width=2)
    n = i - 1
    if 0 <= n < 31:
        col = (190, 30, 30) if c == 0 else (40, 40, 40)
        s = str(n + 1)
        for dx in range(3):  # bold numerals from the default font
            d.text((x0 + 10 + dx, y0 + 10), s, fill=col)
im = im.resize((256, 384))
im.save(f'{out}/calendar.png')

# her mother, years ago: the render of the mother model, in a studio print's sepia, a little faded
f = Image.open(face).convert('L')
w, h = f.size
f = f.crop((int(w * 0.08), int(h * 0.02), int(w * 0.92), int(h * 0.98))).resize((360, 420))
f = ImageOps.autocontrast(f, cutoff=2)
sep = ImageOps.colorize(f, (40, 26, 16), (236, 214, 178))
frame = Image.new('RGB', (400, 460), (238, 230, 214))
frame.paste(sep, (20, 20))
frame = frame.filter(ImageFilter.GaussianBlur(0.6))
frame.save(f'{out}/photo.png')
print('ok')
