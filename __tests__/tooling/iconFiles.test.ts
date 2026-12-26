/* eslint-disable @typescript-eslint/no-require-imports */
const { existsSync, readFileSync } = require("node:fs") as {
  existsSync: (path: string) => boolean;
  readFileSync: {
    (path: string): Uint8Array;
    (path: string, encoding: "utf8"): string;
  };
};
const { join } = require("node:path") as { join: (...parts: string[]) => string };
const { inflateSync } = require("node:zlib") as { inflateSync: (data: Uint8Array) => Uint8Array };

const ROOT = join(__dirname, "..", "..");

type PngHeader = { width: number; height: number; colourType: number };

/** Width, height and colour type from a PNG's IHDR chunk; no picture library. */
function pngHeader(path: string): PngHeader {
  const bytes = readFileSync(join(ROOT, path));
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  signature.forEach((byte, index) => {
    if (bytes[index] !== byte) throw new Error(`${path} is not a PNG`);
  });
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return { width: view.getUint32(16), height: view.getUint32(20), colourType: bytes[25] };
}

/**
 * The alpha channel of an 8-bit, non-interlaced RGBA PNG (colour type 6), row
 * by row; the PNG row filters are undone here, so no picture library is needed.
 */
function pngAlpha(path: string): { width: number; height: number; alpha: Uint8Array } {
  const bytes = readFileSync(join(ROOT, path));
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const { width, height, colourType } = pngHeader(path);
  if (colourType !== 6 || bytes[24] !== 8 || bytes[28] !== 0) {
    throw new Error(`${path} is not an 8-bit non-interlaced RGBA PNG`);
  }
  const chunks: Uint8Array[] = [];
  for (let at = 8; at < bytes.length;) {
    const length = view.getUint32(at);
    const type = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
    if (type === "IDAT") chunks.push(bytes.subarray(at + 8, at + 8 + length));
    at += 12 + length;
  }
  const packed = new Uint8Array(chunks.reduce((sum, chunk) => sum + chunk.length, 0));
  chunks.reduce((offset, chunk) => (packed.set(chunk, offset), offset + chunk.length), 0);
  const raw = inflateSync(packed);

  const stride = width * 4;
  const pixels = new Uint8Array(stride * height);
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x += 1) {
      const left = x >= 4 ? pixels[y * stride + x - 4] : 0;
      const up = y > 0 ? pixels[(y - 1) * stride + x] : 0;
      const upLeft = x >= 4 && y > 0 ? pixels[(y - 1) * stride + x - 4] : 0;
      let predictor = 0;
      if (filter === 1) predictor = left;
      else if (filter === 2) predictor = up;
      else if (filter === 3) predictor = (left + up) >> 1;
      else if (filter === 4) {
        const estimate = left + up - upLeft;
        const [a, b, c] = [left, up, upLeft].map((value) => Math.abs(estimate - value));
        predictor = a <= b && a <= c ? left : b <= c ? up : upLeft;
      }
      pixels[y * stride + x] = (line[x] + predictor) & 0xff;
    }
  }
  const alpha = new Uint8Array(width * height);
  for (let index = 0; index < alpha.length; index += 1) alpha[index] = pixels[index * 4 + 3];
  return { width, height, alpha };
}

/** PNG colour types: 2 is RGB (no transparency), 6 is RGB with alpha. */
const OPAQUE = 2;
const WITH_ALPHA = 6;

const ICON_FILES: readonly [string, number, number][] = [
  ["assets/store/source/icon-approved.png", 1024, OPAQUE],
  ["assets/icon.png", 1024, OPAQUE],
  ["assets/android-icon-background.png", 1024, OPAQUE],
  ["assets/android-icon-foreground.png", 1024, OPAQUE],
  ["assets/android-icon-monochrome.png", 1024, WITH_ALPHA],
  ["assets/notification-icon.png", 96, WITH_ALPHA],
  ["assets/store/icon-512.png", 512, OPAQUE],
];

describe("the icon files", () => {
  it.each(ICON_FILES)("%s is %i pixels square", (path, size, colourType) => {
    expect(existsSync(join(ROOT, path))).toBe(true);
    expect(pngHeader(path)).toEqual({ width: size, height: size, colourType });
  });

  it("the main icon is the approved picture unchanged", () => {
    const approved = readFileSync(join(ROOT, "assets/store/source/icon-approved.png"));
    const icon = readFileSync(join(ROOT, "assets/icon.png"));
    expect(Buffer.from(icon).equals(Buffer.from(approved))).toBe(true);
  });
});

const STORE_PICTURES: readonly [string, number, number][] = [
  ["assets/store/feature-graphic.png", 1024, 500],
  ["assets/store/screenshot-1-fuse.png", 1080, 1920],
  ["assets/store/screenshot-2-clear.png", 1080, 1920],
  ["assets/store/screenshot-3-daily.png", 1080, 1920],
  ["assets/store/screenshot-4-progress.png", 1080, 1920],
];

describe("the store pictures", () => {
  it("the feature banner and the 512 icon exist", () => {
    expect(existsSync(join(ROOT, "assets/store/feature-graphic.png"))).toBe(true);
    expect(existsSync(join(ROOT, "assets/store/icon-512.png"))).toBe(true);
  });

  it.each(STORE_PICTURES)(
    "%s, where made, is %i x %i with no transparency",
    (path, width, height) => {
      if (!existsSync(join(ROOT, path))) return;
      expect(pngHeader(path)).toEqual({ width, height, colourType: OPAQUE });
    },
  );
});

describe("the one-colour sign", () => {
  it("lies wholly inside the adaptive icon's safe circle (66 of 108 units)", () => {
    const { width, height, alpha } = pngAlpha("assets/android-icon-monochrome.png");
    const safeRadius = ((66 / 108) * width) / 2;
    let outside = 0;
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const distance = Math.hypot(x + 0.5 - width / 2, y + 0.5 - height / 2);
        if (alpha[y * width + x] > 0 && distance > safeRadius) outside += 1;
      }
    }
    expect(outside).toBe(0);
  });

  it("is not cut flat by its own box in the reminder icon", () => {
    // make-icons.py draws the sign in a box 6 px in from each side; a sign
    // that stays inside its box leaves a border of at least 7 px empty.
    const border = 7;
    const { width, height, alpha } = pngAlpha("assets/notification-icon.png");
    let inBorder = 0;
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const near = Math.min(x, y, width - 1 - x, height - 1 - y) < border;
        if (near && alpha[y * width + x] > 0) inBorder += 1;
      }
    }
    expect(inBorder).toBe(0);
  });
});

describe("the icon settings", () => {
  const config = readFileSync(join(ROOT, "app.config.ts"), "utf8");

  it("no longer carries the sample adaptive background colour", () => {
    expect(config).not.toContain("#E6F4FE");
  });

  it("names the reminder icon", () => {
    expect(config).toContain("./assets/notification-icon.png");
  });
});
