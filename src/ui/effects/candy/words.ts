import type { CellPosition } from "../../../domain/placement";
import type { StoppedFuse } from "./fuses";
import { cellY, type SceneKit } from "./kit";
import { CANDY_TIERS, STREAK_WORDS } from "./tiers";
import type { Paint, Words } from "./types";

type Earned = {
  lineCount: number;
  fuses: readonly StoppedFuse[];
  save: StoppedFuse | undefined;
  combo: number;
  /** When the first block breaks. */
  first: number;
  pivot: readonly CellPosition[];
};

type Style = { paint?: Paint; second?: number } & Partial<Omit<Words, "lines">>;

/** The middle of the board, for words on two lines. */
const MIDDLE = 160;

/** Which word a clear earns. The rarest one wins. */
export function sayClear(kit: SceneKit, earned: Earned) {
  const { lineCount, fuses, save, combo, first, pivot } = earned;
  const tier = CANDY_TIERS[Math.min(lineCount, 4) - 1];
  // The word stands clear of the line that earned it, so both can be seen.
  const line = cellY(pivot[Math.floor(pivot.length / 2)].row);
  const grown = Math.min(84, tier.word + Math.min(combo - 1, 5) * 6);
  const heat: Paint = combo > 4 ? "purple" : combo > 3 ? "pink" : "gold";

  const say = (
    texts: readonly string[],
    size: number,
    { paint = "gold", second = 1, ...place }: Style = {},
  ) => {
    const lines: Words["lines"] = texts.map((text, index) => ({
      text,
      size: Math.round(size * (index === 0 ? 1 : second)),
      paint,
    }));
    if (combo > 1) {
      lines.push({
        text: `COMBO x${combo}`,
        size: Math.round(size * 0.62),
        paint: heat === "gold" ? "blue" : heat,
      });
    }
    kit.words.push({
      lines,
      y: line > 150 ? line - 112 : line + 108,
      start: first + tier.wordWait,
      hold: tier.wordHold + (combo > 2 ? 160 : 0),
      ...place,
    });
  };

  if (save) {
    const below = cellY(save.badge.row) < line;
    return say(["CLUTCH!"], 88, {
      y: below ? Math.min(268, line + 92) : Math.max(56, line - 92),
      start: 330,
      hold: 1100,
    });
  }
  if (fuses.length > 1) {
    return say(["DOUBLE", "DEFUSE"], 70, { second: 0.9, hold: 950 });
  }
  if (fuses.length === 1) {
    return say([fuses[0].left === 2 ? "CLOSE ONE" : "DEFUSED"], Math.max(54, grown), {
      paint: "green",
      hold: Math.max(760, tier.wordHold),
    });
  }
  if (lineCount === 1) {
    return say([STREAK_WORDS[Math.min(combo, 5)]], grown, { paint: heat });
  }
  if (lineCount === 2) {
    return say(["DOUBLE!"], grown + 6);
  }
  if (lineCount === 3) {
    return say(["TRIPLE", "BLAST!"], 80, { second: 1.12, y: MIDDLE });
  }
  return say(["OVER", "LOAD!"], 84, { paint: "pink", second: 1.12, y: MIDDLE });
}
