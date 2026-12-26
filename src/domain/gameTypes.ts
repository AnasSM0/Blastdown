import type { DailyDate } from "./daily/dailyDate";
import type { CellPosition } from "./placement";

export type CellKind = "empty" | "timed" | "normal" | "rubble";

export type GridCell =
  | {
      kind: "empty";
    }
  | {
      kind: "timed";
      pieceInstanceId: string;
      colorId: string;
    }
  | {
      kind: "normal";
      colorId: string;
    }
  | {
      kind: "rubble";
      explosionId: string;
    };

export type ActiveTimedPiece = {
  id: string;
  shapeId: string;
  remainingTurns: number;
  placedOnTurn: number;
  colorId: string;
  /** Board position of the numbered cell. Clearing it defuses the piece. */
  core: CellPosition;
};

export type HandPiece = {
  handId: string;
  shapeId: string;
  colorId: string;
  /** True when the piece carries a fuse and will be placed as a timed piece. */
  live: boolean;
};

export type GameStatus =
  | "ready"
  | "playing"
  | "paused"
  | "resolving"
  | "gameOver"
  /** @deprecated Parse-only legacy status; no V1 route enters it. */
  | "awaitingRevive"
  | "finished";

/** Marks a run as a Daily try: the date it belongs to and what made its puzzle. */
export type DailyRun = {
  date: DailyDate;
  versionId: number;
  candidate: number;
  /** A replay after the scored try. It changes no record. */
  practice: boolean;
};

export type GameState = {
  version: number;
  seed: string;
  rngState: number;
  turn: number;
  grid: GridCell[][];
  hand: HandPiece[];
  activeTimers: Record<string, ActiveTimedPiece>;
  score: number;
  combo: number;
  bestCombo: number;
  /** Placements in a row without a clear; the combo ends at COMBO_WINDOW. */
  placementsSinceClear: number;
  linesCleared: number;
  piecesPlaced: number;
  piecesDefused: number;
  explosions: number;
  rubbleCleared: number;
  freezeTurnsRemaining: number;
  rewardedFreezeUses: number;
  rewardedDefuseUses: number;
  /** The run as it stood before the last placement, for Undo. Null when there
   *  is nothing to undo. The copy never holds a copy of its own. Using Freeze,
   *  Defuse or a revive clears it, so none of them can be refunded. */
  undo: GameState | null;
  /** Undos used in this run, free and rewarded. Never goes back. */
  undoUses: number;
  /** @deprecated Retained so older active-run payloads remain valid. */
  reviveUsed: boolean;
  /** Count of hands generated so far; also the next refill's unique-id prefix. */
  handRefills: number;
  lastExplosionId?: string;
  /** Set only on a run migrated from the rules before V2, so its score settles
   *  into the classic best instead of the current one. */
  startedOnClassicRules?: true;
  /** Present only on the player's very first run, fixed when it starts. Its
   *  first hands carry no fuse (FIRST_RUN_FUSE_FREE_HANDS). */
  firstRun?: true;
  /** Present only on a Daily try. Its hands come from the date's fixed deal
   *  and `rngState` is used only for explosion rubble. */
  daily?: DailyRun;
  status: GameStatus;
  startedAt: number;
  lastUpdatedAt: number;
};
