import {
  COMBO_WINDOW,
  LONGEST_SAVED_FREEZE_PLACEMENTS,
  HAND_SIZE,
  PIECE_COLOR_IDS,
  REVIVE_TIMER_CAP,
} from "../../config/balance";
import { DAILY_RESULT_KEEP_DAYS, dailyVersionById } from "../../config/daily";
import { INITIAL_AD_PACE, type AdPace } from "../../domain/adPace";
import { BOARD_SIZE } from "../../domain/board";
import {
  daysBetween,
  isDailyDate,
  isDailyTime,
  type DailyDate,
} from "../../domain/daily/dailyDate";
import { EMPTY_GUARD, type GuardAnchor, type GuardState } from "../../domain/daily/dateGuard";
import { EMPTY_STREAK, type StreakState } from "../../domain/daily/streak";
import { GAME_STATE_VERSION } from "../../domain/game";
import type { DailyRun, GameState } from "../../domain/gameTypes";
import type { CellPosition } from "../../domain/placement";
import { defuseLimit, freezeLimit, undoLimit } from "../../domain/powerUpLimits";
import { SHAPE_CATALOG } from "../../domain/shapes";
import { DEFAULT_UNLOCKED_THEME_IDS, sanitizeUnlocked } from "../../economy/themeCatalog";
import { NO_HINTS_SEEN, type SeenHints } from "../../ui/powerUpHints";

/** Envelope schema versions, bumped independently of `GAME_STATE_VERSION`.
 *  The envelope version guards the persisted *shape*; the inner
 *  `state.version` guards the domain GameState shape. */
export const ACTIVE_RUN_SCHEMA_VERSION = 4;
/** v2 added legacy theme ownership; fields remain parseable but dormant in V1.
 *  v3 split the best score when the V2 rules arrived: the old best moved to
 *  `classicBestScore` and `bestScore` started again at zero. */
export const PROFILE_SCHEMA_VERSION = 3;
export const SETTINGS_SCHEMA_VERSION = 1;

/** A saved, resumable run. `seq` is a monotonic per-session counter used to
 *  drop stale async writes; `savedAt` is wall-clock for diagnostics only —
 *  move-based timers do not advance while closed, so no elapsed-time math. */
export type PersistedActiveRun = {
  schemaVersion: number;
  seq: number;
  savedAt: number;
  state: GameState;
};

/** Player profile — persisted entirely separately from GameState (no profile
 *  or Bolts field ever lives on GameState). */
export type PersistedProfile = {
  schemaVersion: number;
  /** Best score under the current rules. */
  bestScore: number;
  /** Best score from the rules before V2, kept for display only. */
  classicBestScore: number;
  /** Run already counted in this profile, so it can never be counted twice. */
  lastSettledRunId: string | null;
  /** @deprecated Backward-compatible parse-only economy field. */
  bolts: number;
  totalRuns: number;
  piecesPlaced: number;
  linesCleared: number;
  piecesDefused: number;
  explosions: number;
  rubbleCleared: number;
  bestCombo: number;
  /** @deprecated Backward-compatible parse-only legacy statistic. */
  revivesUsed: number;
  tutorialCompleted: boolean;
  /** Power-up hints already shown, so each is shown once. Missing in profiles
   *  saved before 2026-12-20, which read as none seen. */
  seenHints: SeenHints;
  /** @deprecated Backward-compatible parse-only theme ownership. */
  unlockedThemeIds: string[];
  createdAt: number;
  updatedAt: number;
} & AdPace;

export type PersistedSettings = {
  schemaVersion: number;
  soundEnabled: boolean;
  musicEnabled: boolean;
  hapticsEnabled: boolean;
  /** true = the player asked for less motion. false and null both mean full
   *  motion: null is what a player who never touched the switch has, and it used
   *  to mean "follow the phone", which the game no longer does. */
  reducedMotionOverride: boolean | null;
  /** @deprecated Backward-compatible parse-only theme selection. */
  themeId: string;
};

export const DEFAULT_THEME_ID = "neon-reactor";

export function defaultProfile(now: number): PersistedProfile {
  return {
    schemaVersion: PROFILE_SCHEMA_VERSION,
    bestScore: 0,
    classicBestScore: 0,
    lastSettledRunId: null,
    bolts: 0,
    totalRuns: 0,
    piecesPlaced: 0,
    linesCleared: 0,
    piecesDefused: 0,
    explosions: 0,
    rubbleCleared: 0,
    bestCombo: 0,
    revivesUsed: 0,
    tutorialCompleted: false,
    seenHints: { ...NO_HINTS_SEEN },
    unlockedThemeIds: [...DEFAULT_UNLOCKED_THEME_IDS],
    createdAt: now,
    updatedAt: now,
    ...INITIAL_AD_PACE,
  };
}

export function defaultSettings(): PersistedSettings {
  return {
    schemaVersion: SETTINGS_SCHEMA_VERSION,
    soundEnabled: true,
    musicEnabled: true,
    hapticsEnabled: true,
    reducedMotionOverride: null,
    themeId: DEFAULT_THEME_ID,
  };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return isObject(value) && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function isIntegerInRange(value: unknown, minimum: number, maximum: number): value is number {
  return (
    typeof value === "number" && Number.isSafeInteger(value) && value >= minimum && value <= maximum
  );
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

function parseJson(raw: string | null): unknown {
  if (raw === null) {
    return undefined;
  }
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

const GAME_STATUSES = new Set<GameState["status"]>([
  "ready",
  "playing",
  "paused",
  "resolving",
  "gameOver",
  "awaitingRevive",
  "finished",
]);
const SHAPE_IDS = new Set(SHAPE_CATALOG.map((shape) => shape.id));
const COLOR_IDS = new Set<string>(PIECE_COLOR_IDS);

type TimedCellReference = {
  count: number;
  colorId: string;
};

/** Deep structural and relational guard for every persisted field consumed by
 * the reducer/selectors. It rejects partial or invented gameplay state instead
 * of normalizing it. No migration is performed here. */
export function isValidGameState(value: unknown): value is GameState {
  if (!isValidRun(value)) {
    return false;
  }
  if (!isIntegerInRange(value.undoUses, 0, undoLimit(value))) {
    return false;
  }
  if (value.undo === null) {
    return true;
  }
  // The copy for Undo: the same run one placement earlier, holding no copy of
  // its own and the same undo count (a placement never changes it).
  const copy = value.undo;
  return (
    isRecord(copy) &&
    copy.undo === null &&
    copy.undoUses === value.undoUses &&
    copy.seed === value.seed &&
    sameDailyRun(copy.daily, value.daily) &&
    copy.status === "playing" &&
    isValidRun(copy) &&
    copy.turn + 1 === value.turn
  );
}

function isValidDailyRun(value: unknown): value is DailyRun {
  return (
    isRecord(value) &&
    isDailyDate(value.date) &&
    isNonNegativeInteger(value.versionId) &&
    dailyVersionById(value.versionId) !== undefined &&
    isNonNegativeInteger(value.candidate) &&
    typeof value.practice === "boolean"
  );
}

function sameDailyRun(a: unknown, b: unknown): boolean {
  if (a === undefined || b === undefined) {
    return a === b;
  }
  return (
    isRecord(a) &&
    isRecord(b) &&
    a.date === b.date &&
    a.versionId === b.versionId &&
    a.candidate === b.candidate &&
    a.practice === b.practice
  );
}

/** A Daily that has dealt and placed every hand: the only run whose hand may be empty. */
function isDailyWithEveryPiecePlaced(value: Record<string, unknown>): boolean {
  const version = isValidDailyRun(value.daily)
    ? dailyVersionById(value.daily.versionId)
    : undefined;
  return (
    version !== undefined && value.status === "gameOver" && value.handRefills === version.handCount
  );
}

/** Every field of a saved run except the Undo copy and count. */
function isValidRun(
  value: unknown,
): value is Omit<GameState, "undo" | "undoUses"> & Record<"undo" | "undoUses", unknown> {
  if (!isRecord(value)) {
    return false;
  }
  if (value.daily !== undefined && !isValidDailyRun(value.daily)) {
    return false;
  }
  if (value.version !== GAME_STATE_VERSION) {
    return false;
  }
  const nonNegativeIntegerFields = [
    "turn",
    "score",
    "combo",
    "bestCombo",
    "linesCleared",
    "piecesPlaced",
    "piecesDefused",
    "explosions",
    "rubbleCleared",
    "handRefills",
    "startedAt",
    "lastUpdatedAt",
  ] as const;
  if (!nonNegativeIntegerFields.every((field) => isNonNegativeInteger(value[field]))) {
    return false;
  }
  if (
    !isIntegerInRange(value.rngState, -2_147_483_648, 2_147_483_647) ||
    !isIntegerInRange(value.freezeTurnsRemaining, 0, LONGEST_SAVED_FREEZE_PLACEMENTS) ||
    !isIntegerInRange(
      value.rewardedFreezeUses,
      0,
      freezeLimit(value as Pick<GameState, "daily">),
    ) ||
    !isIntegerInRange(value.rewardedDefuseUses, 0, defuseLimit(value as Pick<GameState, "daily">))
  ) {
    return false;
  }
  if (
    !isNonEmptyString(value.seed) ||
    typeof value.status !== "string" ||
    !GAME_STATUSES.has(value.status as GameState["status"]) ||
    typeof value.reviveUsed !== "boolean"
  ) {
    return false;
  }
  if (
    value.piecesPlaced !== value.turn ||
    (value.bestCombo as number) < (value.combo as number) ||
    (value.lastUpdatedAt as number) < (value.startedAt as number)
  ) {
    return false;
  }
  if (value.lastExplosionId !== undefined && !isNonEmptyString(value.lastExplosionId)) {
    return false;
  }
  if (
    !isIntegerInRange(value.placementsSinceClear, 0, COMBO_WINDOW - 1) ||
    (value.startedOnClassicRules !== undefined && value.startedOnClassicRules !== true) ||
    (value.firstRun !== undefined && value.firstRun !== true)
  ) {
    return false;
  }

  if (
    !Array.isArray(value.grid) ||
    value.grid.length !== BOARD_SIZE ||
    !value.grid.every((row) => Array.isArray(row) && row.length === BOARD_SIZE)
  ) {
    return false;
  }

  const timedCells = new Map<string, TimedCellReference>();
  for (const row of value.grid) {
    for (const cell of row) {
      if (!isRecord(cell) || typeof cell.kind !== "string") {
        return false;
      }
      switch (cell.kind) {
        case "empty":
          break;
        case "normal":
          if (typeof cell.colorId !== "string" || !COLOR_IDS.has(cell.colorId)) {
            return false;
          }
          break;
        case "timed": {
          if (
            !isNonEmptyString(cell.pieceInstanceId) ||
            typeof cell.colorId !== "string" ||
            !COLOR_IDS.has(cell.colorId)
          ) {
            return false;
          }
          const current = timedCells.get(cell.pieceInstanceId);
          if (current && current.colorId !== cell.colorId) {
            return false;
          }
          timedCells.set(cell.pieceInstanceId, {
            count: (current?.count ?? 0) + 1,
            colorId: cell.colorId,
          });
          break;
        }
        case "rubble":
          if (!isNonEmptyString(cell.explosionId)) {
            return false;
          }
          break;
        default:
          return false;
      }
    }
  }

  const fewestInHand = isDailyWithEveryPiecePlaced(value) ? 0 : 1;
  if (
    !Array.isArray(value.hand) ||
    value.hand.length < fewestInHand ||
    value.hand.length > HAND_SIZE
  ) {
    return false;
  }
  const handIds = new Set<string>();
  for (const piece of value.hand) {
    if (
      !isRecord(piece) ||
      !isNonEmptyString(piece.handId) ||
      typeof piece.shapeId !== "string" ||
      !SHAPE_IDS.has(piece.shapeId) ||
      typeof piece.colorId !== "string" ||
      !COLOR_IDS.has(piece.colorId) ||
      typeof piece.live !== "boolean" ||
      handIds.has(piece.handId)
    ) {
      return false;
    }
    handIds.add(piece.handId);
  }

  if (!isRecord(value.activeTimers)) {
    return false;
  }
  const timerIds = new Set<string>();
  for (const [key, timer] of Object.entries(value.activeTimers)) {
    if (
      !isRecord(timer) ||
      !isNonEmptyString(timer.id) ||
      timer.id !== key ||
      typeof timer.shapeId !== "string" ||
      !SHAPE_IDS.has(timer.shapeId) ||
      !isIntegerInRange(timer.remainingTurns, 1, REVIVE_TIMER_CAP) ||
      !isIntegerInRange(timer.placedOnTurn, 1, value.turn as number) ||
      typeof timer.colorId !== "string" ||
      !COLOR_IDS.has(timer.colorId) ||
      !isRecord(timer.core) ||
      !isIntegerInRange(timer.core.row, 0, BOARD_SIZE - 1) ||
      !isIntegerInRange(timer.core.column, 0, BOARD_SIZE - 1) ||
      value.grid[timer.core.row][timer.core.column].pieceInstanceId !== timer.id
    ) {
      return false;
    }
    const cells = timedCells.get(timer.id);
    const shape = SHAPE_CATALOG.find((candidate) => candidate.id === timer.shapeId);
    if (!cells || cells.colorId !== timer.colorId || !shape || cells.count > shape.cells.length) {
      return false;
    }
    timerIds.add(timer.id);
  }
  if ([...timedCells.keys()].some((pieceId) => !timerIds.has(pieceId))) {
    return false;
  }

  return true;
}

export type ActiveRunInvalidReason =
  "invalid_json" | "invalid_envelope" | "unsupported_schema" | "invalid_game_state";

export type ActiveRunParseResult =
  | { kind: "missing" }
  | { kind: "invalid"; reason: ActiveRunInvalidReason }
  | { kind: "valid"; value: PersistedActiveRun; migratedFrom?: number };

function firstCellOfPiece(grid: unknown, pieceId: string): CellPosition | undefined {
  if (!Array.isArray(grid)) {
    return undefined;
  }
  for (let row = 0; row < grid.length; row++) {
    const cells: unknown = grid[row];
    const column = Array.isArray(cells)
      ? cells.findIndex((cell) => isRecord(cell) && cell.pieceInstanceId === pieceId)
      : -1;
    if (column >= 0) {
      return { row, column };
    }
  }
  return undefined;
}

/** Carry a run saved under the rules before V2 into the current state shape.
 * Every piece had a fuse then, so every hand piece keeps one, and the numbered
 * cell is the one that already showed the countdown. Damaged input stays
 * damaged, so `isValidGameState` still rejects it. */
function migrateClassicState(state: unknown): unknown {
  if (!isRecord(state) || state.version !== 1) {
    return state;
  }
  return {
    ...state,
    version: GAME_STATE_VERSION,
    placementsSinceClear: 0,
    startedOnClassicRules: true,
    hand: Array.isArray(state.hand)
      ? state.hand.map((piece: unknown) => (isRecord(piece) ? { ...piece, live: true } : piece))
      : state.hand,
    activeTimers: isRecord(state.activeTimers)
      ? Object.fromEntries(
          Object.entries(state.activeTimers).map(([id, timer]) => [
            id,
            isRecord(timer) ? { ...timer, core: firstCellOfPiece(state.grid, id) } : timer,
          ]),
        )
      : state.activeTimers,
  };
}

/** A run stamped while the phone clock was set back to before its start, by a
 *  version from before that was prevented: its last update is moved up to its
 *  start, in the run and in its copy for Undo. Only that one fault is mended;
 *  anything else stays for the full check to reject (playtest finding F1). */
function repairClockSetBack(state: unknown): unknown {
  const mend = (run: unknown): unknown =>
    isRecord(run) &&
    isNonNegativeInteger(run.startedAt) &&
    isNonNegativeInteger(run.lastUpdatedAt) &&
    run.lastUpdatedAt < run.startedAt
      ? { ...run, lastUpdatedAt: run.startedAt }
      : run;
  const run = mend(state);
  return isRecord(run) && isRecord(run.undo) ? { ...run, undo: mend(run.undo) } : run;
}

/** A sound run whose copy for Undo fails the check keeps going without it: the
 *  player loses one undo, not the run. The undo count is kept, and a damaged
 *  run or count is left for the full check to reject. */
function dropDamagedUndoCopy(state: unknown): unknown {
  if (!isRecord(state) || state.undo === null || isValidGameState(state)) {
    return state;
  }
  const withoutCopy = { ...state, undo: null };
  return isValidGameState(withoutCopy) ? withoutCopy : state;
}

/** A run saved before Undo opens with nothing to undo and no undo used. */
function addUndoFields(state: unknown): unknown {
  return isRecord(state) ? { ...state, undo: null, undoUses: 0 } : state;
}

/** Pure schema migration. V1 and V2 envelopes carry the same gameplay fields;
 * V3 added fuse pieces, the numbered cell, and the combo window; V4 added the
 * copy for Undo and the undo count. */
export function migrateActiveRunEnvelope(
  value: Record<string, unknown>,
): Record<string, unknown> | null {
  if (value.schemaVersion === ACTIVE_RUN_SCHEMA_VERSION) {
    return { ...value };
  }
  if (value.schemaVersion === 3) {
    return {
      ...value,
      schemaVersion: ACTIVE_RUN_SCHEMA_VERSION,
      state: addUndoFields(value.state),
    };
  }
  if (value.schemaVersion === 1 || value.schemaVersion === 2) {
    return {
      ...value,
      schemaVersion: ACTIVE_RUN_SCHEMA_VERSION,
      state: addUndoFields(migrateClassicState(value.state)),
    };
  }
  return null;
}

/** Parse, migrate, and deeply validate an active-run envelope while retaining
 * a safe failure reason for diagnostics. This function is pure. */
export function inspectActiveRun(raw: string | null): ActiveRunParseResult {
  if (raw === null) {
    return { kind: "missing" };
  }
  let decoded: unknown;
  try {
    decoded = JSON.parse(raw);
  } catch {
    return { kind: "invalid", reason: "invalid_json" };
  }
  if (!isRecord(decoded) || !isNonNegativeInteger(decoded.schemaVersion)) {
    return { kind: "invalid", reason: "invalid_envelope" };
  }
  const originalVersion = decoded.schemaVersion;
  const migrated = migrateActiveRunEnvelope(decoded);
  if (!migrated) {
    return { kind: "invalid", reason: "unsupported_schema" };
  }
  if (!isNonNegativeInteger(migrated.seq) || !isNonNegativeInteger(migrated.savedAt)) {
    return { kind: "invalid", reason: "invalid_envelope" };
  }
  const state = dropDamagedUndoCopy(repairClockSetBack(migrated.state));
  if (!isValidGameState(state)) {
    return { kind: "invalid", reason: "invalid_game_state" };
  }
  const value: PersistedActiveRun = {
    schemaVersion: ACTIVE_RUN_SCHEMA_VERSION,
    seq: migrated.seq,
    savedAt: migrated.savedAt,
    state,
  };
  return originalVersion === ACTIVE_RUN_SCHEMA_VERSION
    ? { kind: "valid", value }
    : { kind: "valid", value, migratedFrom: originalVersion };
}

/** Parse a saved active run. Returns null on missing, corrupt, wrong-shape, or
 *  incompatible-version data — the caller then starts fresh (safe fallback). */
export function parseActiveRun(raw: string | null): PersistedActiveRun | null {
  const result = inspectActiveRun(raw);
  return result.kind === "valid" ? result.value : null;
}

/** Parse the profile, falling back to a fresh default on any problem so the
 *  player is never blocked by corrupt progress. `now` seeds a fresh default. */
export function parseProfile(raw: string | null, now: number): PersistedProfile {
  const value = parseJson(raw);
  const base = defaultProfile(now);
  if (!isObject(value)) {
    return base;
  }
  // Accept the current version and migrate both prior versions forward,
  // preserving Bolts and all stats. Any other/unknown version is discarded.
  const isClassic = value.schemaVersion === 1 || value.schemaVersion === 2;
  if (value.schemaVersion !== PROFILE_SCHEMA_VERSION && !isClassic) {
    return base;
  }
  const numericKeys: (keyof PersistedProfile)[] = [
    "bestScore",
    "classicBestScore",
    "bolts",
    "totalRuns",
    "piecesPlaced",
    "linesCleared",
    "piecesDefused",
    "explosions",
    "rubbleCleared",
    "bestCombo",
    "revivesUsed",
    "createdAt",
    "updatedAt",
  ];
  const merged: PersistedProfile = { ...base, schemaVersion: PROFILE_SCHEMA_VERSION };
  for (const key of numericKeys) {
    const candidate = value[key];
    if (isFiniteNumber(candidate)) {
      (merged[key] as number) = candidate;
    }
  }
  if (isClassic) {
    merged.classicBestScore = merged.bestScore;
    merged.bestScore = 0;
  }
  if (isNonEmptyString(value.lastSettledRunId)) {
    merged.lastSettledRunId = value.lastSettledRunId;
  }
  if (typeof value.tutorialCompleted === "boolean") {
    merged.tutorialCompleted = value.tutorialCompleted;
  }
  if (isRecord(value.seenHints)) {
    const stored = value.seenHints;
    for (const key of ["freeze", "defuse", "undo"] as const) {
      merged.seenHints[key] = stored[key] === true;
    }
  }
  // The pace of advertisements between runs arrived in stage 4a. Each field
  // falls back to its own default, so a damaged one costs nothing else.
  for (const key of ["finishedRuns", "nextAdAtRun", "lastFullScreenAdAt"] as const) {
    const candidate = value[key];
    if (Number.isSafeInteger(candidate) && (candidate as number) >= 0) {
      merged[key] = candidate as number;
    }
  }
  // v1 has no unlockedThemeIds — sanitize(undefined) yields the defaults.
  // v2 (or corrupt) ownership is normalized to a safe list.
  merged.unlockedThemeIds = sanitizeUnlocked(value.unlockedThemeIds);
  return merged;
}

/** Parse settings, falling back to defaults per-field on any problem. */
export function parseSettings(raw: string | null): PersistedSettings {
  const value = parseJson(raw);
  const base = defaultSettings();
  if (!isObject(value) || value.schemaVersion !== SETTINGS_SCHEMA_VERSION) {
    return base;
  }
  const merged: PersistedSettings = { ...base };
  for (const key of ["soundEnabled", "musicEnabled", "hapticsEnabled"] as const) {
    if (typeof value[key] === "boolean") {
      merged[key] = value[key] as boolean;
    }
  }
  if (value.reducedMotionOverride === null || typeof value.reducedMotionOverride === "boolean") {
    merged.reducedMotionOverride = value.reducedMotionOverride;
  }
  if (typeof value.themeId === "string" && value.themeId.length > 0) {
    merged.themeId = value.themeId;
  }
  return merged;
}

/** The record of one date's scored Daily try. */
export type DailyResult = {
  score: number;
  stars: 0 | 1 | 2 | 3;
  /** False when the try was closed unfinished after its date passed. */
  finished: boolean;
  /** True when every piece of the deal was placed. */
  allPlaced: boolean;
};

export type ReminderChoice = "unasked" | "on" | "off";

/** The Daily's own record, kept apart from the profile: a Daily never touches
 *  the normal game's best score or totals. */
export type PersistedDaily = {
  schemaVersion: 1;
  results: Record<DailyDate, DailyResult>;
  streak: StreakState;
  /** What the date guard needs. */
  guard: GuardState;
  reminder: ReminderChoice;
};

export const DAILY_SCHEMA_VERSION = 1;

export function defaultDaily(): PersistedDaily {
  return {
    schemaVersion: DAILY_SCHEMA_VERSION,
    results: {},
    streak: EMPTY_STREAK,
    guard: EMPTY_GUARD,
    reminder: "unasked",
  };
}

function parseDailyResult(value: unknown): DailyResult | null {
  if (
    !isRecord(value) ||
    !isNonNegativeInteger(value.score) ||
    !isIntegerInRange(value.stars, 0, 3) ||
    typeof value.finished !== "boolean" ||
    typeof value.allPlaced !== "boolean"
  ) {
    return null;
  }
  return {
    score: value.score,
    stars: value.stars as DailyResult["stars"],
    finished: value.finished,
    allPlaced: value.allPlaced,
  };
}

function isDateOrNull(value: unknown): value is DailyDate | null {
  return value === null || isDailyDate(value);
}

function parseStreak(value: unknown): StreakState {
  if (
    !isRecord(value) ||
    !isNonNegativeInteger(value.count) ||
    !isNonNegativeInteger(value.longest) ||
    value.longest < value.count ||
    !isDateOrNull(value.lastFinishedDate) ||
    !isDateOrNull(value.bridgedThrough) ||
    (value.count > 0 && value.lastFinishedDate === null)
  ) {
    return EMPTY_STREAK;
  }
  const held = value.held;
  const validHeld =
    held === null ||
    (isRecord(held) && isNonNegativeInteger(held.count) && isDailyDate(held.lastFinishedDate));
  if (!validHeld) {
    return EMPTY_STREAK;
  }
  return {
    count: value.count,
    lastFinishedDate: value.lastFinishedDate,
    longest: value.longest,
    bridgedThrough: value.bridgedThrough,
    held:
      held === null
        ? null
        : { count: held.count as number, lastFinishedDate: held.lastFinishedDate as DailyDate },
  };
}

/** A time since switched on, or a boot count: null, or a non-negative number
 *  no larger than a saved time may be (playtest finding F12). */
function isCountOrNull(value: unknown): value is number | null {
  return value === null || (isFiniteNumber(value) && value >= 0 && isDailyTime(value));
}

function parseAnchor(value: unknown): GuardAnchor | null {
  // Times outside the dates a Daily may hold are damage: a time of 1e300
  // left the Daily on "loading" (playtest finding F12).
  if (
    !isRecord(value) ||
    !isDailyTime(value.timeMs) ||
    !isCountOrNull(value.uptimeMs) ||
    !isCountOrNull(value.bootCount) ||
    !isDailyTime(value.wallMs) ||
    typeof value.fromInternet !== "boolean"
  ) {
    return null;
  }
  return {
    timeMs: value.timeMs,
    uptimeMs: value.uptimeMs,
    bootCount: value.bootCount,
    wallMs: value.wallMs,
    fromInternet: value.fromInternet,
  };
}

/** A guard saved by the first version (no anchor) keeps its latest date and
 *  starts without an anchor; a damaged anchor is dropped the same way. */
function parseGuard(value: unknown): GuardState {
  if (!isRecord(value) || !isDateOrNull(value.latestDate)) {
    return EMPTY_GUARD;
  }
  return { latestDate: value.latestDate, anchor: parseAnchor(value.anchor) };
}

/** Parse the Daily record. Anything missing or damaged falls back field by
 *  field: a damaged result is dropped alone, a damaged streak starts again,
 *  and an unreadable record is a fresh one. */
export function parseDaily(raw: string | null): PersistedDaily {
  const value = parseJson(raw);
  const base = defaultDaily();
  if (!isRecord(value) || value.schemaVersion !== DAILY_SCHEMA_VERSION) {
    return base;
  }
  const results: Record<DailyDate, DailyResult> = {};
  if (isRecord(value.results)) {
    for (const [date, entry] of Object.entries(value.results)) {
      const result = parseDailyResult(entry);
      if (isDailyDate(date) && result) {
        results[date] = result;
      }
    }
  }
  return {
    schemaVersion: DAILY_SCHEMA_VERSION,
    results,
    streak: parseStreak(value.streak),
    guard: parseGuard(value.guard),
    reminder:
      value.reminder === "on" || value.reminder === "off" || value.reminder === "unasked"
        ? value.reminder
        : base.reminder,
  };
}

/** Drop results more than `DAILY_RESULT_KEEP_DAYS` before the newest one. */
export function pruneDailyResults(
  results: Readonly<Record<DailyDate, DailyResult>>,
): Record<DailyDate, DailyResult> {
  const dates = Object.keys(results).sort();
  const newest = dates[dates.length - 1];
  if (!newest) {
    return {};
  }
  return Object.fromEntries(
    dates
      .filter((date) => daysBetween(date, newest) <= DAILY_RESULT_KEEP_DAYS)
      .map((date) => [date, results[date]]),
  );
}
