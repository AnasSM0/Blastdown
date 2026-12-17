import { PIECE_COLOR_IDS } from "../../src/config/balance";
import { generateHand } from "../../src/domain/handGeneration";
import { createInitialRngState } from "../../src/domain/seededRandom";

/** Eight hands in a row for one seed: shapes in order, "*" marks a fuse. */
function deal(seed: string): string {
  let state = createInitialRngState(seed);
  const hands: string[] = [];
  for (let refillIndex = 0; refillIndex < 8; refillIndex++) {
    const { hand, nextRngState } = generateHand(state, { refillIndex, turn: 1 + refillIndex * 15 });
    hands.push(hand.map((piece) => `${piece.shapeId}${piece.live ? "*" : ""}`).join(" "));
    state = nextRngState;
  }
  return hands.join(" | ");
}

/** Recorded with three colours, before green and pink were added. */
const DEALS: Record<string, string> = {
  alpha:
    "line3h square2x2* single | line3v line3h* lSmallMirrored | line3h* square2x2* line4h | line3h single square2x2* | single line4h* line4v* | single square2x2 line3v* | lSmall* line3h* lSmallMirrored | line4h tShape* lLarge*",
  bravo:
    "square2x2 line3v lSmall* | square2x2 single line3h* | line4h* line2h lSmallMirrored* | single line2h line3h* | line3h* line2v line2h | line2v line2h line4v* | line3h* lSmallMirrored lSmall* | square2x2 lSmallMirrored* lLarge*",
  "run-2026":
    "square2x2* line2h line2v | lSmallMirrored* line3h line3v | line4h line3v* line3h* | square2x2* line2h single | square2x2* line2v line3v* | square2x2* lSmall line2v | square2x2 line4v* tShape* | square2x2* lSmall* line3v",
  "7": "square2x2* single line2h | line2v line3v* lSmall | line2v square2x2* single | line2h line3h* single | line4v* lLarge single | square2x2* line2v single | line4h* square2x2* line2v | tShape* lSmallMirrored* single",
};

describe("block colours never change the deal", () => {
  it.each(Object.entries(DEALS))("deals the same shapes and fuses for seed %s", (seed, deals) => {
    expect(deal(seed)).toBe(deals);
  });

  it("uses all five colours", () => {
    let state = createInitialRngState("colours");
    const seen = new Set<string>();
    for (let refillIndex = 0; refillIndex < 40; refillIndex++) {
      const { hand, nextRngState } = generateHand(state, { refillIndex });
      hand.forEach((piece) => seen.add(piece.colorId));
      state = nextRngState;
    }
    expect([...seen].sort()).toEqual(["amber", "cyan", "green", "pink", "purple"]);
    expect(seen.size).toBe(PIECE_COLOR_IDS.length);
  });
});
