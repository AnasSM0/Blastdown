import { readFileSync } from "node:fs";
import { join } from "node:path";

import { CandyStageNative } from "../../modules/candy-stage";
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

  // The two sides agree by order, not by name, so a change to one alone would
  // draw the wrong pictures without any error.
  it("reads as many numbers per picture as the app writes", () => {
    expect(source("Scene")).toContain(`const val STRIDE = ${ACTOR_STRIDE}`);
  });

  it("takes every value the app hands it", () => {
    for (const prop of ["session", "scene", "ready"]) {
      expect(source("CandyStageModule")).toContain(`Prop("${prop}")`);
    }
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
