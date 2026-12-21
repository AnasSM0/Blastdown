"""Builds every picture the candy effects use, from our own block pictures.

    python art/effects/build_effects.py

Reads `assets/blocks/` and writes to the candy stage's assets. No outside art.
The six piece places it prints belong in `src/ui/effects/candy/sprites.ts`.
"""

import json
import math
import shutil
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[2]
BLOCKS = ROOT / "assets/blocks"
OUT = ROOT / "modules/candy-stage/android/src/main/assets/candy"
OUT.mkdir(parents=True, exist_ok=True)
SIZE, UP = 168, 3
PAD = 10                                                        # room around the block for the broken side
BIG, EDGE = SIZE * UP, PAD * UP
FULL = BIG + 2 * EDGE
COLORS = ["cyan", "purple", "amber", "green", "pink", "rubble"]
# Six uneven pieces. Biggest first, so a busy moment can use only the first four.
SEEDS = np.array([(0.27, 0.24), (0.74, 0.70), (0.72, 0.22), (0.24, 0.76), (0.50, 0.50), (0.52, 0.95)])
yy, xx = (np.mgrid[0:FULL, 0:FULL] - EDGE) / BIG
weights = np.array([0, 0, 0.004, 0.004, 0.035, 0.01])
distance = np.stack([(xx - x) ** 2 + (yy - y) ** 2 + w for (x, y), w in zip(SEEDS, weights)])
label = distance.argmin(0)
ranked = np.sort(distance, 0)
edge = np.clip(1 - (ranked[1] - ranked[0]) / 0.012, 0, 1)


def big(path):
    """A block picture, enlarged, with empty room around it."""
    picture = Image.new("RGBA", (FULL, FULL))
    picture.paste(Image.open(path).convert("RGBA").resize((BIG, BIG), Image.LANCZOS), (EDGE, EDGE))
    return np.asarray(picture, float)


def blur(mask, radius):
    return np.asarray(Image.fromarray((np.clip(mask, 0, 1) * 255).astype("uint8")).filter(ImageFilter.GaussianBlur(radius)), float) / 255


def save(rgb, alpha, name, size):
    data = np.dstack([np.clip(rgb, 0, 255), np.clip(alpha, 0, 1) * 255]).astype("uint8")
    Image.fromarray(data, "RGBA").resize(size, Image.LANCZOS).save(OUT / f"{name}.png", optimize=True)


pieces = []
for color in COLORS:
    block = big(BLOCKS / f"{color}.png")
    for index in range(len(SEEDS)):
        mask = (label == index) * (block[..., 3] / 255)
        soft = blur(mask, 5)
        mask = np.clip((soft - 0.55) * 8, 0, 1)                # rounded corners, like broken sugar
        wide = blur(mask, 11)
        gy, gx = np.gradient(wide)
        light = np.clip(-(gx * -0.6 + gy * -0.8) * 38, -1, 1)  # + faces up and left
        rgb = block[..., :3] * 1.04
        rgb = rgb + np.clip(light, 0, 1)[..., None] * 150
        rgb = rgb * (1 - 0.5 * np.clip(-light, 0, 1)[..., None])
        depth = 7 * UP
        under = np.roll(mask, depth // 2, 0)                    # the broken side of the piece
        alpha = np.maximum(mask, under)
        side = block[block[..., 3] > 250][:, :3].mean(0) * 0.5
        rgb = rgb * mask[..., None] + side * (1 - mask[..., None])
        ys, xs = np.where(alpha > 0.02)
        top, bottom, left, right = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
        w, h = (right - left) // UP, (bottom - top) // UP
        save(rgb[top:bottom, left:right], alpha[top:bottom, left:right], f"{color}-{index}", (w, h))
        if color == "cyan":
            middle = (left + right) / 2, (top + bottom) / 2
            place = [round((at - FULL / 2) / BIG, 3) for at in middle]
            pieces.append({"x": place[0], "y": place[1], "w": round(w / SIZE, 3), "h": round(h / SIZE, 3)})

shape = big(BLOCKS / "cyan.png")[..., 3] / 255
white = np.full((FULL, FULL, 3), 255.0)
INNER = slice(EDGE, EDGE + BIG)
save(white[INNER, INNER], shape[INNER, INNER], "flash", (SIZE, SIZE))
crack = np.clip(edge * 1.5, 0, 1) * np.clip((blur(shape, 8) - 0.6) * 4, 0, 1)
save(white[INNER, INNER], crack[INNER, INNER] * 0.95, "crack", (SIZE, SIZE))


def field(n):
    y, x = np.mgrid[0:n, 0:n]
    x, y = (x + 0.5) / n * 2 - 1, (y + 0.5) / n * 2 - 1
    return x, y, np.hypot(x, y), np.arctan2(y, x)


def flat(alpha, name, size):
    save(np.full(alpha.shape + (3,), 255.0), alpha, name, size)


x, y, r, a = field(512)
flat(np.clip(1 - r, 0, 1) ** 1.9, "glow", (192, 192))
flat(np.exp(-(((r - 0.82) / 0.045) ** 2)) + 0.45 * np.clip((r - 0.35) / 0.47, 0, 1) ** 2 * (r < 0.82), "ring", (256, 256))
star = np.clip(1 - (np.abs(x) ** 0.5 + np.abs(y) ** 0.5), 0, 1) * 3 + 0.55 * np.clip(1 - r * 2.2, 0, 1) ** 2
flat(np.clip(star, 0, 1), "spark", (112, 112))
puff = np.zeros_like(r)
BALLS = [(0, 0.05, 0.6), (-0.36, 0.08, 0.42), (0.36, 0.1, 0.4), (-0.15, -0.3, 0.44), (0.24, -0.26, 0.4), (0.02, 0.36, 0.42)]
for cx, cy, size in BALLS:
    puff = np.maximum(puff, np.clip((size - np.hypot(x - cx, y - cy)) / 0.22, 0, 1))
shade = 175 + 80 * np.clip(0.5 - y * 0.6 - x * 0.25, 0, 1)
save(np.dstack([shade] * 3), blur(puff, 6) * 0.95, "puff", (128, 128))
n, m = np.mgrid[0:48, 0:384]
sx, sy = m / 383 * 2 - 1, n / 47 * 2 - 1
beam = np.exp(-((sy / (0.16 + 0.3 * (1 - sx ** 2))) ** 2))
flat(np.clip(1 - np.abs(sx) ** 2.2, 0, 1) * beam, "streak", (256, 32))

# The candy star that flies to the score.
N = 480


def star_mask(outer, inner):
    image = Image.new("L", (N, N))
    points = []
    for i in range(10):
        angle = (i / 5 - 0.5) * math.pi
        far = (outer if i % 2 == 0 else inner) * N / 2
        points.append((N / 2 + math.cos(angle) * far, N * 0.52 + math.sin(angle) * far))
    ImageDraw.Draw(image).polygon(points, fill=255)
    return np.clip((blur(np.asarray(image, float) / 255, 13) - 0.42) * 7, 0, 1)


outer, body = star_mask(0.94, 0.52), star_mask(0.8, 0.43)
_, v, _, _ = field(N)
u = field(N)[0]
gy, gx = np.gradient(blur(body, 14))
light = np.clip((gx * 0.6 + gy * 0.8) * 45, -1, 1)
t = np.clip((v + 1) / 2, 0, 1)[..., None]
rgb = np.array([255, 226, 110]) * (1 - t) + np.array([255, 158, 20]) * t
rgb = rgb + np.clip(light, 0, 1)[..., None] * 120
rgb = rgb * (1 - 0.35 * np.clip(-light, 0, 1)[..., None])
gloss = np.clip(1 - np.hypot((u + 0.1) / 0.34, (v + 0.3) / 0.2), 0, 1)[..., None]
rgb = rgb + gloss * 130
rgb = rgb * body[..., None] + np.array([122, 52, 10]) * (1 - body[..., None])
save(rgb, outer, "star", (120, 120))

# A plain square for the dim over the board, and the empty cell shown while
# rubble is still in the air. The cell's colours are those of Gloss in looks.json.
Image.new("RGBA", (4, 4), "white").save(OUT / "dot.png")
look = json.loads((ROOT / "art/blocks/looks.json").read_text(encoding="utf-8"))["gloss"]
well = Image.new("RGBA", (SIZE * 2, SIZE * 2))
ImageDraw.Draw(well).rounded_rectangle(
    (0, 0, SIZE * 2 - 1, SIZE * 2 - 1),
    radius=SIZE * 2 * look["cornerRatio"],
    fill=look["emptyCell"],
    outline=look["emptyCellEdge"],
    width=9,
)
well.resize((SIZE, SIZE), Image.LANCZOS).save(OUT / "well.png", optimize=True)
for color in COLORS:
    shutil.copyfile(BLOCKS / f"{color}.png", OUT / f"{color}.png")

print(json.dumps(pieces, indent=2))
print(len(list(OUT.glob("*.png"))), "pictures,", sum(f.stat().st_size for f in OUT.glob("*.png")) // 1024, "KB")
