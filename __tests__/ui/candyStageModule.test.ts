import { readFileSync } from "node:fs";
import { join } from "node:path";

import { CandyStageNative, candyStageState } from "../../modules/candy-stage";
import { ACTOR_STRIDE, CANDY_SPRITES } from "../../src/ui/effects/candy";

const KOTLIN = join(
  __dirname,
  "../../modules/candy-stage/android/src/main/java/com/blastdown/candystage",
);
const source = (name: string) => readFileSync(join(KOTLIN, `${name}.kt`), "utf8");

describe("candy stage module", () => {
  it("is null where the build does not have the view", () => {
    expect(CandyStageNative).toBeNull();
  });

  it("reports that there is no stage where the build does not have it", () => {
    expect(candyStageState()).toBe("failed");
  });

  it("can be asked whether its pictures are loaded", () => {
    expect(source("CandyStageModule")).toContain('Function("state")');
  });

  // The loader runs on its own thread. An error there would otherwise end the
  // whole app, on the weak phones most likely to run out of memory.
  it("survives a picture that cannot be loaded", () => {
    const loader = source("Pictures");
    expect(loader).toContain("runCatching");
    expect(loader).toMatch(/getOrDefault\(FAILED\)/);
  });

  // The two sides agree by order, not by name, so a change to one alone would
  // draw the wrong pictures without any error.
  it("reads as many numbers per picture as the app writes", () => {
    expect(source("Scene")).toContain(`const val STRIDE = ${ACTOR_STRIDE}`);
  });

  it("takes every value the app hands it", () => {
    for (const prop of ["session", "scene", "ready", "cut"]) {
      expect(source("CandyStageModule")).toContain(`Prop("${prop}")`);
    }
  });

  // The app's own fuse badges draw their number in Lilita One; the stage's
  // copy of a badge must match it.
  it("draws fuse numbers in the same face as the app's badges", () => {
    expect(source("Pictures")).toMatch(/numberFont = wordFont/);
  });

  it("lists its pictures in the order the app numbers them", () => {
    const listed = [...source("Pictures").matchAll(/listOf\(([^)]*)\)/g)].map((match) =>
      [...match[1].matchAll(/"([^"]+)"/g)].map((name) => name[1]),
    );
    const [blocks, others] = listed;
    const pieces = blocks.flatMap((block) =>
      [0, 1, 2, 3, 4, 5].map((index) => `${block}-${index}`),
    );
    expect([...blocks, ...pieces, ...others]).toEqual([...CANDY_SPRITES]);
  });
});
