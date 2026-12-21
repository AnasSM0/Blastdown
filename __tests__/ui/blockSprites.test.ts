import { readFileSync } from "node:fs";
import path from "node:path";

import { PIECE_COLOR_IDS } from "../../src/config/balance";
import { blockSprite, RUBBLE_SPRITE } from "../../src/ui/blockSprites";

const ASSETS = path.resolve(__dirname, "../../assets");
const NAMES = [...PIECE_COLOR_IDS, "rubble"];

describe("block pictures", () => {
  it("has a different picture for every colour and for rubble", () => {
    const pictures = [...PIECE_COLOR_IDS.map(blockSprite), RUBBLE_SPRITE];
    expect(pictures).not.toContain(null);
    expect(new Set(pictures.map((picture) => JSON.stringify(picture))).size).toBe(6);
  });

  it("has no picture for an unknown colour, so the plain block is drawn", () => {
    expect(blockSprite("gold")).toBeNull();
    expect(blockSprite("toString")).toBeNull();
  });

  it.each(NAMES)("ships %s as a small square PNG with a licence record", (name) => {
    const file = readFileSync(path.join(ASSETS, "blocks", `${name}.png`));
    expect(file.subarray(1, 4).toString()).toBe("PNG");
    expect([file.readUInt32BE(16), file.readUInt32BE(20)]).toEqual([168, 168]);
    expect(file.length).toBeLessThan(40_000);
    const licences = readFileSync(path.join(ASSETS, "licenses/ART_LICENSES.md"), "utf8");
    expect(licences).toContain(`\`blocks/${name}.png\``);
  });
});
