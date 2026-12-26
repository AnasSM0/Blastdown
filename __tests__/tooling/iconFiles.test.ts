/* eslint-disable @typescript-eslint/no-require-imports */
const { existsSync, readFileSync } = require("node:fs") as {
  existsSync: (path: string) => boolean;
  readFileSync: {
    (path: string): Uint8Array;
    (path: string, encoding: "utf8"): string;
  };
};
const { join } = require("node:path") as { join: (...parts: string[]) => string };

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

describe("the icon settings", () => {
  const config = readFileSync(join(ROOT, "app.config.ts"), "utf8");

  it("no longer carries the sample adaptive background colour", () => {
    expect(config).not.toContain("#E6F4FE");
  });

  it("names the reminder icon", () => {
    expect(config).toContain("./assets/notification-icon.png");
  });
});
