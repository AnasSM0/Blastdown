"""Make the store pictures: the feature banner and the captioned screenshots.

The banner is the approved icon picture, scaled and padded only, with the
word BlastDown beside it. Each screenshot is a real capture from the game,
cropped (status and navigation bars away), scaled and captioned only: nothing
in a capture is drawn, edited or faked.

    python scripts/make-store-pictures.py

Raw captures are kept in qa-evidence/V2-BEFORE-TESTING/store/raw/. The
owner's phone captures (home.png, progress.png) are copied there first from
.local/tmp/store-raw/ when they are there. A missing capture is reported and
its screenshot is not made.
"""

import shutil
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
STORE = ROOT / "assets" / "store"
MASTER = STORE / "source" / "icon-approved.png"
RAW = ROOT / "qa-evidence" / "V2-BEFORE-TESTING" / "store" / "raw"
OWNER_RAW = ROOT / ".local" / "tmp" / "store-raw"
FONT = ROOT / "node_modules/@expo-google-fonts/lilita-one/400Regular/LilitaOne_400Regular.ttf"

# The game's own colours (src/ui/theme.ts): night blue and its text shadow.
NIGHT_BLUE = (0x2B, 0x3B, 0xB5)
DARK_BLUE_EDGE = (0x1A, 0x22, 0x70)
WHITE = (255, 255, 255)

BANNER = (1024, 500)
SHOT = (1080, 1920)
BAND = 300
SEAM_PX = 60
BLUR_RADIUS = 30

# name, caption (exact, from the plan), raw capture.
SCREENSHOTS = [
    ("screenshot-1-fuse.png", "Clear the fuse before it blows", "fuse.png"),
    ("screenshot-2-clear.png", "Big clears, big points", "clear.png"),
    ("screenshot-3-daily.png", "A new puzzle every day", "home.png"),
    ("screenshot-4-progress.png", "Watch your streak grow", "progress.png"),
]
# For each raw capture: its size, and the rows at its top and bottom that are
# the phone's own status bar and navigation bar. Measured on the 1080 x 2400
# emulator captures: the status icons end at row 48 and the game starts at
# row 103; the navigation handle is rows 2364-2373. Phones differ (a taller
# status bar, a three-button navigation bar), so each capture is measured on
# its own: a capture with no entry here, or of another size, stops the script.
EMULATOR_BARS = ((1080, 2400), (75, 63))
BARS = {"fuse.png": EMULATOR_BARS, "clear.png": EMULATOR_BARS}


def font(size: int) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(str(FONT), size)


def banner() -> Image.Image:
    master = Image.open(MASTER).convert("RGB")
    width, height = BANNER
    icon = np.asarray(master.resize((height, height), Image.Resampling.LANCZOS))
    left = width - height
    carried = np.pad(icon, ((0, 0), (left, 0), (0, 0)), mode="edge")
    blurred = np.asarray(
        Image.fromarray(carried).filter(ImageFilter.GaussianBlur(BLUR_RADIUS)), dtype=np.float64
    )
    distance = np.clip(left - np.arange(width), 0, None).astype(np.float64)
    weight = np.clip(distance / SEAM_PX, 0, 1)[None, :, None]
    mixed = carried * (1 - weight) + blurred * weight
    image = np.clip(np.round(mixed), 0, 255).astype(np.uint8)
    image[:, left:] = icon
    picture = Image.fromarray(image, "RGB")

    draw = ImageDraw.Draw(picture)
    size = 130
    while draw.textlength("BlastDown", font=font(size)) > left - 70:
        size -= 2
    draw.text(
        (left / 2 + 10, height / 2),
        "BlastDown",
        font=font(size),
        fill=WHITE,
        anchor="mm",
        stroke_width=max(4, size // 14),
        stroke_fill=DARK_BLUE_EDGE,
    )
    return picture


def screenshot(caption: str, raw: Image.Image, raw_name: str) -> Image.Image:
    raw = raw.convert("RGB")
    if raw_name not in BARS:
        raise SystemExit(f"{raw_name}: measure its status and navigation bar rows and add them to BARS")
    size, (top, bottom) = BARS[raw_name]
    if raw.size != size:
        raise SystemExit(f"{raw_name} is {raw.size}, but its rows in BARS were measured on {size}")
    capture = raw.crop((0, top, raw.width, raw.height - bottom))

    picture = Image.new("RGB", SHOT, NIGHT_BLUE)
    room = (SHOT[0], SHOT[1] - BAND)
    scale = min(room[0] / capture.width, room[1] / capture.height)
    fitted = capture.resize(
        (round(capture.width * scale), round(capture.height * scale)), Image.Resampling.LANCZOS
    )
    picture.paste(fitted, ((SHOT[0] - fitted.width) // 2, BAND + (room[1] - fitted.height) // 2))

    draw = ImageDraw.Draw(picture)
    size = 92
    while draw.textlength(caption, font=font(size)) > SHOT[0] - 100:
        size -= 2
    draw.text(
        (SHOT[0] / 2, BAND / 2),
        caption,
        font=font(size),
        fill=WHITE,
        anchor="mm",
        stroke_width=max(3, size // 16),
        stroke_fill=DARK_BLUE_EDGE,
    )
    return picture


def main() -> int:
    STORE.mkdir(parents=True, exist_ok=True)
    banner().save(STORE / "feature-graphic.png", optimize=True)
    print("made feature-graphic.png")
    for name, caption, raw_name in SCREENSHOTS:
        raw_path = RAW / raw_name
        owner_path = OWNER_RAW / raw_name
        if not raw_path.exists() and owner_path.exists():
            RAW.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(owner_path, raw_path)
        if not raw_path.exists():
            print(f"waiting for the capture {raw_path.relative_to(ROOT)}: {name} not made")
            continue
        screenshot(caption, Image.open(raw_path), raw_name).save(STORE / name, optimize=True)
        print(f"made {name}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
