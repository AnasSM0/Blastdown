"""Bakes the block pictures for one look.

    python art/blocks/bake_blocks.py --look gloss --out assets/blocks

Offline art tool, not part of the app build. Same input, same output. The owner's
mockups use these files, so what they approve is what ships.
Needs Pillow and NumPy.
"""

import argparse
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

SIZE = 168
SCALE = 4
MAX_BYTES = 40_000
COLORS = ("cyan", "purple", "amber", "green", "pink")


def rgb(hex_color):
    return np.array([int(hex_color[i : i + 2], 16) for i in (1, 3, 5)]) / 255.0


def smooth(edge0, edge1, x):
    t = np.clip((x - edge0) / (edge1 - edge0), 0, 1)
    return t * t * (3 - 2 * t)


def grid():
    n = SIZE * SCALE
    axis = (np.arange(n) + 0.5) / n
    return np.meshgrid(axis, axis)


def rounded_box(x, y, x0, y0, x1, y1, radius):
    """Signed distance to a rounded box; negative inside."""
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    qx = np.abs(x - cx) - (x1 - x0) / 2 + radius
    qy = np.abs(y - cy) - (y1 - y0) / 2 + radius
    outside = np.hypot(np.maximum(qx, 0), np.maximum(qy, 0))
    return outside + np.minimum(np.maximum(qx, qy), 0) - radius


def mix(image, color, amount):
    return image + (np.asarray(color) - image) * amount[..., None]


def deepen(base, amount):
    """Darker but richer: amber goes orange instead of brown."""
    return base ** (1 + amount) * (1 - 0.12 * amount)


def flat(x, y, base, distance):
    image = np.ones(x.shape + (3,)) * base
    image = mix(image, np.ones(3), 0.07 * smooth(0.62, 0.30, y))
    edge = smooth(-0.048, -0.038, distance)
    return mix(image, base * 0.50 + 0.50, edge * 0.75)


def gloss(x, y, base, distance, radius):
    light, dark = base * 0.82 + 0.18, deepen(base, 0.45)
    image = light + (base - light) * smooth(0.0, 0.50, y)[..., None]
    image = image + (dark - image) * smooth(0.45, 1.0, y)[..., None]
    lower = smooth(-0.075, -0.015, distance) * smooth(0.50, 0.95, y)
    image = mix(image, deepen(base, 1.5), lower * 0.80)
    upper = smooth(-0.050, -0.012, distance) * smooth(0.40, 0.05, y)
    image = mix(image, np.ones(3), upper * 0.50)
    shine = rounded_box(x, y, 0.10, 0.08, 0.90, 0.46, radius * 0.75)
    amount = smooth(0.0, -0.035, shine) * (0.36 - 0.86 * (y - 0.08))
    return mix(image, np.ones(3), np.clip(amount, 0, 1))


def jelly(x, y, base, distance, radius):
    deep = deepen(base, 0.9)
    image = base + (deep - base) * smooth(0.10, 0.62, y)[..., None]
    glow = np.exp(-(((x - 0.5) / 0.40) ** 2 + ((y - 0.86) / 0.30) ** 2))
    image = mix(image, base * 0.62 + 0.38, glow * 0.85)
    image = mix(image, deepen(base, 2.0), smooth(-0.060, -0.008, distance) * 0.65)
    shine = rounded_box(x, y, 0.13, 0.08, 0.87, 0.40, 0.155)
    amount = smooth(0.0, -0.025, shine) * (0.70 - 1.75 * (y - 0.08))
    image = mix(image, np.ones(3), np.clip(amount, 0, 1))
    spark = np.hypot((x - 0.26) / 1.3, y - 0.20)
    return mix(image, np.ones(3), smooth(0.060, 0.030, spark) * 0.90)


def segment(x, y, a, b):
    ax, ay = a
    dx, dy = b[0] - ax, b[1] - ay
    t = np.clip(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy), 0, 1)
    return np.hypot(x - ax - t * dx, y - ay - t * dy)


CRACKS = (
    ((0.18, 0.02), (0.36, 0.34)),
    ((0.36, 0.34), (0.30, 0.62)),
    ((0.36, 0.34), (0.66, 0.46)),
    ((0.66, 0.46), (0.98, 0.36)),
    ((0.66, 0.46), (0.74, 0.98)),
    ((0.30, 0.62), (0.04, 0.74)),
)


def rubble(x, y, base, distance, material):
    """The same block with its light gone: dull stone and dark cracks."""
    image = np.ones(x.shape + (3,)) * base
    depth = {"flat": 0.10, "gloss": 0.22, "jelly": 0.30}[material]
    image = image * (1 + depth * 0.5 - depth * 1.3 * y)[..., None]
    for (cx, cy), tone in (((0.14, 0.30), 0.10), ((0.82, 0.16), -0.10), ((0.52, 0.78), -0.07)):
        patch = smooth(0.27, 0.24, np.abs(x - cx) + np.abs(y - cy) * 1.2)
        image = image * (1 + tone * patch)[..., None]
    crack = np.min([segment(x, y, a, b) for a, b in CRACKS], axis=0)
    lit = np.min([segment(x, y - 0.018, a, b) for a, b in CRACKS], axis=0)
    image = mix(image, base * 1.45, smooth(0.020, 0.010, lit) * 0.40)
    image = mix(image, base * 0.28, smooth(0.020, 0.011, crack))
    return mix(image, base * 0.48, smooth(-0.045, -0.010, distance) * 0.75)


def render(look, name):
    x, y = grid()
    radius = look["cornerRatio"]
    distance = rounded_box(x, y, 0, 0, 1, 1, radius)
    material = look["material"]
    if name == "rubble":
        image = rubble(x, y, rgb(look["rubble"]), distance, material)
    else:
        base = rgb(look["blocks"][name])
        if material == "flat":
            image = flat(x, y, base, distance)
        elif material == "gloss":
            image = gloss(x, y, base, distance, radius)
        else:
            image = jelly(x, y, base, distance, radius)
    alpha = (distance <= 0).astype(float)
    n = SIZE
    image = np.clip(image, 0, 1) * alpha[..., None]
    image = image.reshape(n, SCALE, n, SCALE, 3).mean(axis=(1, 3))
    alpha = alpha.reshape(n, SCALE, n, SCALE).mean(axis=(1, 3))
    image = image / np.maximum(alpha, 1e-6)[..., None]
    pixels = np.dstack([image, alpha])
    return Image.fromarray((np.clip(pixels, 0, 1) * 255 + 0.5).astype(np.uint8), "RGBA")


def check(path):
    picture = Image.open(path)
    if picture.size != (SIZE, SIZE) or picture.mode != "RGBA":
        return f"{path.name}: expected {SIZE}x{SIZE} RGBA, got {picture.size} {picture.mode}"
    if path.stat().st_size >= MAX_BYTES:
        return f"{path.name}: {path.stat().st_size} bytes is over {MAX_BYTES}"
    middle = np.asarray(picture)[SIZE // 4 : -SIZE // 4, SIZE // 4 : -SIZE // 4, 3]
    if middle.min() != 255:
        return f"{path.name}: the middle is see-through"
    return None


def main():
    looks = json.loads((Path(__file__).parent / "looks.json").read_text(encoding="utf-8"))
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--look", required=True, choices=sorted(looks))
    parser.add_argument("--out", required=True, type=Path)
    options = parser.parse_args()
    options.out.mkdir(parents=True, exist_ok=True)
    problems = []
    for name in (*COLORS, "rubble"):
        path = options.out / f"{name}.png"
        render(looks[options.look], name).save(path, optimize=True)
        problems.append(check(path))
    problems = [problem for problem in problems if problem]
    for problem in problems:
        print(problem, file=sys.stderr)
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
