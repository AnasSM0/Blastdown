import { readFileSync } from "fs";
import { join } from "path";

import { getBadgeVisual } from "../../src/components/TimerBadge/timerBadgeStyle";
import { resolveTheme } from "../../src/ui/themes";

const theme = resolveTheme(undefined);
const stage = readFileSync(
  join(
    __dirname,
    "../../modules/candy-stage/android/src/main/java/com/blastdown/candystage/CandyStageView.kt",
  ),
  "utf8",
);

function stageColor(name: string): string {
  const match = new RegExp(`val ${name} = Color\\.parseColor\\("(#[0-9a-fA-F]{6})"\\)`).exec(stage);
  if (!match) {
    throw new Error(`no ${name} colour in the stage`);
  }
  return match[1].toUpperCase();
}

describe("candy stage colours", () => {
  it("draws fuse badges in the same colours as the board, so none changes when the stage takes over", () => {
    const badge = getBadgeVisual("normal", false, theme);
    expect(stageColor("DARK")).toBe(badge.fill.toUpperCase());
    expect(stageColor("CREAM")).toBe(badge.ringColor.toUpperCase());
  });
});
