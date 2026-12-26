"""Make every icon file from the one approved icon picture.

The approved picture (assets/store/source/icon-approved.png) is only ever
scaled, padded and cropped here: it is never redrawn or retouched. The
one-colour sign (themed launcher icon and reminder icon) is drawn by this
script, because a cut-out of the cluster would read as a blob.

    python scripts/make-icons.py            # writes the files under assets/
    python scripts/make-icons.py --android  # also the hand-kept android/ res

The --android part writes what an Expo prebuild would write for these
settings (see @expo/prebuild-config withAndroidIcons and expo-notifications
withNotificationsAndroid): per density, ic_launcher and ic_launcher_round at
48 dp, the three adaptive layers at 108 dp, and notification_icon at 24 dp.
"""

import shutil
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "assets"
MASTER = ASSETS / "store" / "source" / "icon-approved.png"
FONT = ROOT / "node_modules/@expo-google-fonts/lilita-one/400Regular/LilitaOne_400Regular.ttf"
RES = ROOT / "android/app/src/main/res"

SIZE = 1024
# Android shows the middle 72 of the adaptive layer's 108 units.
FOREGROUND_SHARE = 2 / 3
# How far outward the carried edge goes from sharp to fully blurred.
SEAM_PX = 48
BLUR_RADIUS = 28
# The sign sits wholly inside the adaptive icon's safe circle (66 of 108
# units); at half the width the block's far corner reaches about 301 of the
# circle's 313 pixels.
SIGN_SHARE = 0.50
NOTIFICATION_SIZE = 96
NOTIFICATION_MARGIN = 6

DENSITIES = {"mdpi": 1, "hdpi": 1.5, "xhdpi": 2, "xxhdpi": 3, "xxxhdpi": 4}


def load_master() -> Image.Image:
    master = Image.open(MASTER)
    if master.size != (SIZE, SIZE) or master.mode != "RGB":
        raise SystemExit(f"{MASTER} must be {SIZE}x{SIZE} RGB, is {master.size} {master.mode}")
    return master


def corner_colour(master: Image.Image) -> tuple[int, int, int]:
    """The average colour of the picture's four corners (16 x 16 each)."""
    pixels = np.asarray(master, dtype=np.float64)
    n = 16
    corners = [pixels[:n, :n], pixels[:n, -n:], pixels[-n:, :n], pixels[-n:, -n:]]
    mean = np.mean([corner.reshape(-1, 3).mean(axis=0) for corner in corners], axis=0)
    return tuple(int(round(value)) for value in mean)


def hex_colour(rgb: tuple[int, int, int]) -> str:
    return "#{:02X}{:02X}{:02X}".format(*rgb)


def foreground_layer(master: Image.Image) -> Image.Image:
    """The approved picture at two thirds of the width, centred, unchanged; the
    ring around it is its own edge carried outward, sharp at the picture and
    blurred further out, so the seam is soft and the picture is untouched."""
    inner = round(SIZE * FOREGROUND_SHARE)
    offset = (SIZE - inner) // 2
    scaled = np.asarray(master.resize((inner, inner), Image.Resampling.LANCZOS))
    after = SIZE - inner - offset
    carried = np.pad(scaled, ((offset, after), (offset, after), (0, 0)), mode="edge")
    sharp = Image.fromarray(carried)
    blurred = np.asarray(sharp.filter(ImageFilter.GaussianBlur(BLUR_RADIUS)), dtype=np.float64)

    # Distance of each pixel outside the picture from the picture's edge.
    index = np.arange(SIZE)
    outside = np.maximum(np.maximum(offset - index, index - (offset + inner - 1)), 0)
    distance = np.maximum(outside[:, None], outside[None, :]).astype(np.float64)
    weight = np.clip(distance / SEAM_PX, 0, 1)[..., None]
    mixed = carried * (1 - weight) + blurred * weight
    layer = np.clip(np.round(mixed), 0, 255).astype(np.uint8)
    layer[offset : offset + inner, offset : offset + inner] = scaled
    return Image.fromarray(layer, "RGB")


def sign_alpha(box: int) -> Image.Image:
    """The one-colour sign as an alpha mask `box` pixels square: a rounded block
    with the 3 cut out of it, and a short curved fuse ending in a spark."""
    scale = 8
    canvas = box * scale
    unit = canvas / 100
    mask = Image.new("L", (canvas, canvas), 0)
    draw = ImageDraw.Draw(mask)

    def u(value: float) -> int:
        return round(value * unit)

    block = (u(4), u(28), u(72), u(96))
    draw.rounded_rectangle(block, radius=u(15), fill=255)
    # The cap where the fuse leaves the block.
    draw.rounded_rectangle((u(47), u(21), u(61), u(30)), radius=u(2), fill=255)

    # The fuse: a quadratic curve from the cap up and to the right.
    start, control, end = (54, 22), (56, 8), (79, 13)
    points = []
    for step in range(41):
        t = step / 40
        x = (1 - t) ** 2 * start[0] + 2 * (1 - t) * t * control[0] + t**2 * end[0]
        y = (1 - t) ** 2 * start[1] + 2 * (1 - t) * t * control[1] + t**2 * end[1]
        points.append((u(x), u(y)))
    draw.line(points, fill=255, width=u(6.5), joint="curve")

    # The spark: a four-point star at the end of the fuse.
    cx, cy, outer, waist = 83, 13, 9, 2.8
    star = []
    for k in range(8):
        radius = outer if k % 2 == 0 else waist
        angle = np.pi / 4 * k - np.pi / 2
        star.append((u(cx + radius * np.cos(angle)), u(cy + radius * np.sin(angle))))
    draw.polygon(star, fill=255)

    # The 3, cut out of the block.
    font = ImageFont.truetype(str(FONT), u(58))
    centre = ((block[0] + block[2]) / 2, (block[1] + block[3]) / 2 + u(1))
    draw.text(centre, "3", font=font, fill=0, anchor="mm")

    return mask.resize((box, box), Image.Resampling.LANCZOS)


def white_sign(size: int, box: int) -> Image.Image:
    alpha = sign_alpha(box)
    image = Image.new("RGBA", (size, size), (255, 255, 255, 0))
    layer = Image.new("RGBA", (box, box), (255, 255, 255, 255))
    layer.putalpha(alpha)
    corner = (size - box) // 2
    image.alpha_composite(layer, (corner, corner))
    return image


def write_assets(master: Image.Image) -> dict[str, Image.Image]:
    shutil.copyfile(MASTER, ASSETS / "icon.png")
    background = Image.new("RGB", (SIZE, SIZE), corner_colour(master))
    foreground = foreground_layer(master)
    monochrome = white_sign(SIZE, round(SIZE * SIGN_SHARE))
    notification = white_sign(NOTIFICATION_SIZE, NOTIFICATION_SIZE - 2 * NOTIFICATION_MARGIN)
    store = master.resize((512, 512), Image.Resampling.LANCZOS)

    outputs = {
        "android-icon-background.png": background,
        "android-icon-foreground.png": foreground,
        "android-icon-monochrome.png": monochrome,
        "notification-icon.png": notification,
        "store/icon-512.png": store,
    }
    for name, image in outputs.items():
        image.save(ASSETS / name, optimize=True)
    return outputs


def write_android(master: Image.Image, layers: dict[str, Image.Image]) -> None:
    for density, scale in DENSITIES.items():
        mipmap = RES / f"mipmap-{density}"
        drawable = RES / f"drawable-{density}"
        mipmap.mkdir(parents=True, exist_ok=True)
        drawable.mkdir(parents=True, exist_ok=True)

        legacy = round(48 * scale)
        square = master.resize((legacy, legacy), Image.Resampling.LANCZOS)
        square.save(mipmap / "ic_launcher.webp", lossless=True)
        round_mask = Image.new("L", (legacy * 4, legacy * 4), 0)
        ImageDraw.Draw(round_mask).ellipse((0, 0, legacy * 4 - 1, legacy * 4 - 1), fill=255)
        rounded = square.convert("RGBA")
        rounded.putalpha(round_mask.resize((legacy, legacy), Image.Resampling.LANCZOS))
        rounded.save(mipmap / "ic_launcher_round.webp", lossless=True)

        adaptive = round(108 * scale)
        for name, key in (
            ("ic_launcher_foreground.webp", "android-icon-foreground.png"),
            ("ic_launcher_background.webp", "android-icon-background.png"),
            ("ic_launcher_monochrome.webp", "android-icon-monochrome.png"),
        ):
            layers[key].resize((adaptive, adaptive), Image.Resampling.LANCZOS).save(
                mipmap / name, lossless=True
            )

        notification = round(24 * scale)
        layers["notification-icon.png"].resize(
            (notification, notification), Image.Resampling.LANCZOS
        ).save(drawable / "notification_icon.png", optimize=True)


def main(argv: list[str]) -> int:
    master = load_master()
    layers = write_assets(master)
    print("adaptive background colour:", hex_colour(corner_colour(master)))
    if "--android" in argv:
        write_android(master, layers)
        print("wrote android/ launcher and notification pictures")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
