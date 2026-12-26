import {
  FIRST_RUN_FUSE_FREE_HANDS,
  FUSE_MIN_CELLS,
  FUSE_RAMP,
  GENTLE_HAND_CATEGORIES,
  GENTLE_OPENING_HANDS,
  HAND_FIT_REDRAWS,
} from "../../src/config/balance";
import {
  FAIR_PLAY_DAILY,
  FAIR_PLAY_INTRO,
  FAIR_PLAY_RULES_HEADING,
  fairPlayNumbers,
  fairPlayRules,
} from "../../src/ui/fairPlayCopy";

// The approved text (spec A5), letter for letter.
const SPEC_INTRO =
  "Every piece is drawn by chance. The draw never looks at your score, how well you have played, the advertisements you have or have not watched, or anything you have bought.";
const SPEC_HEADING = "In a normal run, these fixed rules apply to every player:";
const SPEC_RULES = [
  "The first two hands are small and medium pieces.",
  "A hand carries at most one fuse piece at first. From move 31 a second one can appear by chance, and from move 81 a hand carries up to two. Only pieces of three or more cells carry a fuse.",
  "If none of the pieces in a new hand can fit the board, the game draws that hand again, up to 20 times, to give you a move.",
  "In your very first run only, the first two hands carry no fuse. That is the one thing the draw knows about you.",
];
const SPEC_DAILY =
  "The Daily Puzzle is set by its date alone. Every player gets the same board and the same pieces in the same order, however they play.";

describe("fair-play copy", () => {
  it("is the approved text, letter for letter, with today's rules", () => {
    expect(FAIR_PLAY_INTRO).toBe(SPEC_INTRO);
    expect(FAIR_PLAY_RULES_HEADING).toBe(SPEC_HEADING);
    expect(fairPlayRules()).toEqual(SPEC_RULES);
    expect(FAIR_PLAY_DAILY).toBe(SPEC_DAILY);
  });

  it("reads every number from the dealing rules", () => {
    const numbers = fairPlayNumbers();
    expect(numbers.gentleHands).toBe(GENTLE_OPENING_HANDS);
    expect(numbers.fuseFreeHands).toBe(FIRST_RUN_FUSE_FREE_HANDS);
    expect(numbers.redraws).toBe(HAND_FIT_REDRAWS);
    expect(numbers.fuseMinCells).toBe(FUSE_MIN_CELLS);
    const rampTurns = FUSE_RAMP.map((tier) => tier.minTurn);
    expect(rampTurns).toContain(numbers.secondByChanceFrom);
    expect(rampTurns).toContain(numbers.upToTwoFrom);
    expect([numbers.secondByChanceFrom, numbers.upToTwoFrom]).toEqual([31, 81]);
    expect(numbers.fusesAtFirst).toBe(FUSE_RAMP[FUSE_RAMP.length - 1].fuses);
    expect(numbers.mostFuses).toBe(2);
    // The opening hands are told as "small and medium" pieces.
    expect([...GENTLE_HAND_CATEGORIES]).toEqual(["small", "medium"]);
  });

  it("changes with the rules it is built from", () => {
    const rules = fairPlayRules({
      ...fairPlayNumbers(),
      gentleHands: 3,
      fuseFreeHands: 1,
      redraws: 12,
      fuseMinCells: 4,
      secondByChanceFrom: 41,
      upToTwoFrom: 101,
    });
    expect(rules[0]).toBe("The first three hands are small and medium pieces.");
    expect(rules[1]).toBe(
      "A hand carries at most one fuse piece at first. From move 41 a second one can appear by chance, and from move 101 a hand carries up to two. Only pieces of four or more cells carry a fuse.",
    );
    expect(rules[2]).toContain("up to 12 times");
    expect(rules[3]).toBe(
      "In your very first run only, the first hand carries no fuse. That is the one thing the draw knows about you.",
    );
  });
});
