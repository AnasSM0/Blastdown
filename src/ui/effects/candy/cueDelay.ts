import type { SemanticFeedbackCue } from "../../../services/feedback";
import { DEFUSE_AT_MS } from "./tiers";
import type { CandyScene } from "./types";

/** How long a turn's sound waits, so it is heard with the picture it belongs to. */
export function cueDelayMs(scene: CandyScene | null, cue: SemanticFeedbackCue): number {
  if (!scene) {
    return 0;
  }
  switch (cue) {
    case "clearSingle":
    case "clearDouble":
    case "clearTriple":
    case "clearOverload":
    case "rubbleCleared":
    case "clutchDefuse":
      return scene.clearAt;
    case "naturalDefuse":
      return DEFUSE_AT_MS;
    case "explosion":
      return scene.blastAt;
    case "timerWarning1":
    case "timerWarning2":
      return scene.warnAt;
    case "starReached":
    case "bestPassed":
      return scene.goalAt;
    default:
      return 0;
  }
}
