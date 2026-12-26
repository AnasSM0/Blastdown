import { STAR_SCORES } from "../config/balance";

/** Where a finished run stands, so it ends on a reason to replay: a new best
 *  only when the best it started against is beaten, otherwise the nearest
 *  thing to beat next time, or nothing at all. */
export function runStanding(score: number, previousBest: number, classic: boolean): string {
  if (score > 0 && score > previousBest) {
    return "NEW BEST!";
  }
  const toBest = previousBest > score ? previousBest - score : Infinity;
  const star = classic ? undefined : STAR_SCORES.find((target) => score < target);
  const toStar = star === undefined ? Infinity : star - score;
  if (toBest === Infinity && toStar === Infinity) {
    return "";
  }
  const gap = Math.min(toBest, toStar).toLocaleString("en-US");
  if (toBest <= toStar) {
    return `${gap} to your best`;
  }
  return star === STAR_SCORES[0] ? `${gap} to your first star` : `${gap} to the next star`;
}
