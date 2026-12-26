import {
  FIRST_RUN_FUSE_FREE_HANDS,
  FUSE_MIN_CELLS,
  FUSE_RAMP,
  GENTLE_OPENING_HANDS,
  HAND_FIT_REDRAWS,
} from "../config/balance";

/** The fair-play page (spec A5). Every number in the rules is read from the
 *  dealing rules themselves, so the page cannot drift from the game. */

export const FAIR_PLAY_INTRO =
  "Every piece is drawn by chance. The draw never looks at your score, how well you have played, the advertisements you have or have not watched, or anything you have bought.";

export const FAIR_PLAY_RULES_HEADING = "In a normal run, these fixed rules apply to every player:";

export const FAIR_PLAY_DAILY =
  "The Daily Puzzle is set by its date alone. Every player gets the same board and the same pieces in the same order, however they play.";

export type FairPlayNumbers = {
  gentleHands: number;
  fusesAtFirst: number;
  /** The first move on which a hand may carry one more fuse by chance. */
  secondByChanceFrom: number;
  /** The first move from which a hand carries the most fuses there are. */
  upToTwoFrom: number;
  mostFuses: number;
  fuseMinCells: number;
  redraws: number;
  fuseFreeHands: number;
};

/** The numbers the rules state, read from the dealing constants. */
export function fairPlayNumbers(): FairPlayNumbers {
  const ascending = [...FUSE_RAMP].sort((a, b) => a.minTurn - b.minTurn);
  const first = ascending[0];
  const mostFuses = Math.max(
    ...ascending.map((tier) => tier.fuses + (tier.extraChance > 0 ? 1 : 0)),
  );
  const byChance = ascending.find((tier) => tier.fuses === first.fuses && tier.extraChance > 0);
  const atMost = ascending.find((tier) => tier.fuses === mostFuses);
  return {
    gentleHands: GENTLE_OPENING_HANDS,
    fusesAtFirst: first.fuses,
    secondByChanceFrom: byChance?.minTurn ?? Number.NaN,
    upToTwoFrom: atMost?.minTurn ?? Number.NaN,
    mostFuses,
    fuseMinCells: FUSE_MIN_CELLS,
    redraws: HAND_FIT_REDRAWS,
    fuseFreeHands: FIRST_RUN_FUSE_FREE_HANDS,
  };
}

const WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
const ORDINALS = ["", "first", "second", "third", "fourth", "fifth"];

/** Small counts as words, as the approved text writes them. */
function word(count: number): string {
  return WORDS[count] ?? String(count);
}

function ordinal(count: number): string {
  return ORDINALS[count] ?? `${count}th`;
}

/** "the first two hands carry", or "the first hand carries" for one. */
function firstHands(count: number, verb: { one: string; many: string }): string {
  return count === 1 ? `the first hand ${verb.one}` : `the first ${word(count)} hands ${verb.many}`;
}

function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** The four normal-run rules, in order. */
export function fairPlayRules(numbers: FairPlayNumbers = fairPlayNumbers()): string[] {
  return [
    `${capitalise(firstHands(numbers.gentleHands, { one: "is", many: "are" }))} small and medium pieces.`,
    `A hand carries at most ${word(numbers.fusesAtFirst)} fuse piece at first. From move ${numbers.secondByChanceFrom} a ${ordinal(numbers.fusesAtFirst + 1)} one can appear by chance, and from move ${numbers.upToTwoFrom} a hand carries up to ${word(numbers.mostFuses)}. Only pieces of ${word(numbers.fuseMinCells)} or more cells carry a fuse.`,
    `If none of the pieces in a new hand can fit the board, the game draws that hand again, up to ${numbers.redraws} times, to give you a move.`,
    `In your very first run only, ${firstHands(numbers.fuseFreeHands, { one: "carries", many: "carry" })} no fuse. That is the one thing the draw knows about you.`,
  ];
}
