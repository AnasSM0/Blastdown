import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { PIECE_COLOR_IDS } from "../../src/config/balance";
import { CANDY_PIECES, CANDY_SPRITES, spriteIndex } from "../../src/ui/effects/candy/sprites";

const ROOT = join(__dirname, "../..");
const ASSETS = join(ROOT, "modules/candy-stage/android/src/main/assets/candy");

describe("candy stage pictures", () => {
  it("has exactly the pictures the app names", () => {
    const files = readdirSync(ASSETS)
      .filter((name) => name.endsWith(".png"))
      .map((name) => name.replace(".png", ""));
    expect([...CANDY_SPRITES].sort()).toEqual(files.sort());
  });

  it("has a block and every broken piece of it for each colour and rubble", () => {
    for (const color of [...PIECE_COLOR_IDS, "rubble"]) {
      expect(CANDY_SPRITES).toContain(color);
      CANDY_PIECES.forEach((_, index) => expect(CANDY_SPRITES).toContain(`${color}-${index}`));
    }
  });

  it("numbers a picture by its place in the list and refuses an unknown name", () => {
    expect(spriteIndex(CANDY_SPRITES[7])).toBe(7);
    expect(() => spriteIndex("nothing")).toThrow("nothing");
  });

  it("records the font and the pictures before use", () => {
    expect(existsSync(join(ASSETS, "LilitaOne-Regular.ttf"))).toBe(true);
    expect(readFileSync(join(ASSETS, "LilitaOne-OFL.txt"), "utf8")).toContain(
      "SIL OPEN FONT LICENSE",
    );
    const page = readFileSync(join(ROOT, "assets/licenses/ART_LICENSES.md"), "utf8");
    expect(page).toMatch(/LilitaOne-Regular\.ttf.*Juan Montoreano.*SIL Open Font License 1\.1/);
    expect(page).toMatch(/candy\/\*\.png.*project-owned/);
  });
});
