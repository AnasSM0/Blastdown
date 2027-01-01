import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BackHandler, StyleSheet, Text, View, type LayoutChangeEvent } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";

import { BoardGlow } from "../src/components/BoardGlow";
import { BoardImpulseFrame } from "../src/components/BoardImpulseFrame";
import { ComboHeat } from "../src/components/ComboHeat";
import { CandyStage, HAS_CANDY_STAGE } from "../src/components/effects/CandyStage";
import { EffectStack } from "../src/components/effects/EffectStack";
import { PraiseOverlay } from "../src/components/PraiseOverlay";
import { PieceTray } from "../src/components/PieceTray";
import { ReactorBackground } from "../src/components/ReactorBackground";
import { ScoreHeader } from "../src/components/ScoreHeader";
import { GameOverOverlay } from "../src/components/modals/GameOverOverlay";
import { RunEndPanel } from "../src/components/modals/RunEndPanel";
import { DefuseConfirmCard } from "../src/components/modals/DefuseConfirmCard";
import { PauseOverlay } from "../src/components/modals/PauseOverlay";
import { RunConfirmationCard } from "../src/components/modals/RunConfirmationCard";
import { RewardedActionBar } from "../src/components/RewardedActionButton";
import { DragGhost } from "../src/components/DragGhost";
import { dailyVersionById } from "../src/config/daily";
import { BOARD_SIZE } from "../src/domain/board";
import { dailyStars } from "../src/domain/daily/dailyPuzzle";
import type { GameEvent } from "../src/domain/events";
import { applyRevive, undoLastMove } from "../src/domain/game";
import type { GameState } from "../src/domain/gameTypes";
import type { CellPosition } from "../src/domain/placement";
import {
  canActivateFreeze,
  canApplyRewardedDefuse,
  canRevive,
  canUndo,
  dailyPiecesLeft,
  dailyStarTargets,
  getComboMovesLeft,
  getDefusesLeft,
  getFreezesLeft,
  getNextFuseCountdown,
  getRewardedDefuseTarget,
  getTimerBadgePlacements,
  nextDefuseIsFree,
  nextFreezeIsFree,
  nextUndoIsFree,
  powerUpBlockReason,
  powerUpsAreFree,
  presentationTurn,
  undoBlockReason,
  undosLeft,
} from "../src/domain/selectors";
// Resolved behind the build-time flag, so a build with the cinematic renderer
// off never evaluates Skia at all. See the module's own comment.
import { BoardRenderer, CINEMATIC_RENDERER } from "../src/rendering/boardRenderer";
import { cueDelayMs } from "../src/ui/effects/candy";
import { cellsOfPiece } from "../src/ui/effects/eventEffects";
import {
  useGameController,
  type GameController,
  type GameControllerOptions,
} from "../src/hooks/useGameController";
import { useEffectiveReducedMotion } from "../src/hooks/useEffectiveReducedMotion";
import { useCandyScene } from "../src/hooks/useCandyScene";
import { useCandyStageReady } from "../src/hooks/useCandyStageReady";
import { useEventAnimator } from "../src/hooks/useEventAnimator";
import { useRunGoal } from "../src/hooks/useRunGoal";
import { useSettingToggle } from "../src/hooks/useSettingToggle";
import { usePraiseCelebration } from "../src/hooks/usePraiseCelebration";
import { useGameAnalytics } from "../src/hooks/useGameAnalytics";
import { useGameFeedback } from "../src/hooks/useGameFeedback";
import { useGiveUpRun } from "../src/hooks/useGiveUpRun";
import { useLeaveFinishedRun } from "../src/hooks/useLeaveFinishedRun";
import { usePowerUpHint } from "../src/hooks/usePowerUpHint";
import { useRewardedAction } from "../src/hooks/useRewardedAction";
import { useHoverTick } from "../src/hooks/useHaptics";
import { usePieceDrag } from "../src/hooks/usePieceDrag";
import { useRewardOutcome } from "../src/hooks/useRewardOutcome";
import { AudioServiceProvider } from "../src/services/audio";
import type { AudioService } from "../src/services/audio";
import { BETWEEN_RUNS_AD_RETRY_AFTER_PLAY_MS } from "../src/config/ads";
import { bestBeforeRun, bestScoreFor, runId } from "../src/services/profile/settlement";
import { StorageServiceProvider, createMemoryStorageService } from "../src/services/storage";
import { SettingsProvider, useSettings } from "../src/state/SettingsProvider";
import { AdServiceProvider, REWARD_PLACEMENTS, useAdService } from "../src/services/ads";
import type { AdService } from "../src/services/ads";
import { AnalyticsServiceProvider, rewardOutcome, useAnalytics } from "../src/services/analytics";
import type { AnalyticsService } from "../src/services/analytics";
import type { SemanticFeedbackCue } from "../src/services/feedback";
import { useOptionalDaily } from "../src/state/DailyProvider";
import { useGameSession } from "../src/state/GameSessionProvider";
import { useProfile } from "../src/state/ProfileProvider";
import { spacing, typography } from "../src/ui/theme";
import { useTheme } from "../src/ui/ThemeProvider";
import { cellSizeForBoard, fitBoardSide } from "../src/ui/boardGeometry";
import { resolveDangerState } from "../src/ui/dangerState";
import { dayMonth, longDate } from "../src/ui/dailyCopy";
import type { GoalMoment } from "../src/ui/runGoal";
import { resolveScoreImpactForTurn } from "../src/ui/scoreImpact";
import { INVALID_PREVIEW_MS, dragBoardPreview, trayMetrics } from "../src/ui/pieceInteraction";
import { hintText, markHintSeen, type PowerUpHintId, type SeenHints } from "../src/ui/powerUpHints";

type GameViewProps = {
  controller: GameController;
  /** Persisted best score for the HUD. Threaded in from the single profile read
   *  path (the real route reads `useProfile`); defaults to 0 for the pre-load /
   *  default-profile state and for isolated renders. */
  best?: number;
  /** The best this run is measured against at its end, kept aside before the
   *  run's own score was saved. Defaults to `best`. */
  previousBest?: number;
  /** Test seam: fixed board size, since onLayout doesn't fire in tests. */
  boardSize?: number;
  /** Invoked when the player leaves gameplay back to Home. */
  onExit?: () => void;
  /** Invoked to open the end-of-run results screen. */
  onResults?: () => void;
  /** Replaces the active session with a fresh generation. The real route uses
   * GameSession; isolated tests fall back to the controller restart seam.
   * Returns `true` when the new run waits for whatever is owed for giving the
   * run up (owner decision of 2027-01-01); the screen stays still until the
   * new run arrives. */
  onRestart?: () => boolean | void;
  /** PLAY AGAIN on the run-end panel: leaves the finished run for a new one,
   *  with whatever is owed on the way (stage 4a). Defaults to `onRestart`. */
  onPlayAgain?: () => void;
  /** Persistence boundary supplied by the real session. Isolated component
   * tests default to an already-resolved no-op. */
  flushActiveRun?: () => Promise<void>;
  /** Save a later version of the run now, before it is shown (a reward earned
   *  under its advertisement). */
  saveRunCopy?: (state: GameState) => Promise<void>;
  /** First-use hints: which have been seen (from the profile) and where to
   *  record a new one. Left out, no hint shows. */
  hints?: PowerUpHints;
};

type PowerUpHints = {
  seen: SeenHints;
  onSeen: (hint: PowerUpHintId) => void;
};

/** Upper bound on the board's edge so it never balloons on tablets/wide screens
 *  (mirrors GameBoard's own maxWidth). */
const MAX_BOARD_SIZE = 420;
/** Fixed height of the one-line first-use hint above the power-ups. While any
 *  hint is unseen it is kept whether or not one shows, so nothing below the
 *  board moves; once all are seen the board gets it back. */
const HINT_ROW_HEIGHT = 24;
/** How long the lost board shows on its own before the ending panel rises. */
const RUN_END_BEAT_MS = 700;
/** Height the power-up dock (≈ 70), the gaps around the piece shelf (12 + 8)
 *  and a little breathing room for large text need beneath the board. */
const DOCK_AND_GAPS = 120;

/** Height the piece shelf and the power-ups need beneath a board of this size.
 *  The board's height budget is the content height MINUS this, so they always
 *  fit and never clip below the safe area, even on very short screens or at
 *  large text. The shelf grows with the board's cells, so a small board asks
 *  for less. */
export function roomBelowBoard(boardSide: number, contentWidth: number, hintRow = true): number {
  return (
    trayMetrics(cellSizeForBoard(boardSide), contentWidth).shelfHeight +
    DOCK_AND_GAPS +
    (hintRow ? HINT_ROW_HEIGHT : 0)
  );
}

function anyHintUnseen(seen: SeenHints): boolean {
  return !seen.freeze || !seen.defuse || !seen.undo;
}

/** Board edge length from the measured INNER content box (the content view's own
 *  padding already removed by the caller): the largest square that fits the
 *  available width and the height left after the shelf and the power-ups, capped.
 *  Returns 0 until measured (nothing renders that frame). Pure — no fixed device
 *  coordinates, just measured geometry. */
export function computeBoardSide(
  content: { width: number; height: number },
  hintRow = true,
): number {
  return fitBoardSide(
    content,
    (side) => roomBelowBoard(side, content.width, hintRow),
    MAX_BOARD_SIZE,
  );
}

const NO_EVENTS: readonly GameEvent[] = [];
const NO_CELLS: readonly number[] = [];

/** Cells with a block on them in these lines, counted row by row. */
function blocksInLines(
  grid: GameController["state"]["grid"],
  { rows, columns }: { rows: readonly number[]; columns: readonly number[] },
): readonly number[] {
  if (rows.length + columns.length === 0) {
    return NO_CELLS;
  }
  return grid.flatMap((line, row) =>
    line.flatMap((cell, column) =>
      cell.kind !== "empty" && (rows.includes(row) || columns.includes(column))
        ? [row * line.length + column]
        : [],
    ),
  );
}
const resolvedFlush = (): Promise<void> => Promise.resolve();

/** Presentational gameplay screen over a supplied controller. Holds no
 *  gameplay rules — every decision is delegated to the domain controller. */
export function GameView({
  controller,
  best = 0,
  previousBest,
  boardSize,
  onExit,
  onResults,
  onRestart,
  onPlayAgain,
  flushActiveRun = resolvedFlush,
  saveRunCopy,
  hints,
}: GameViewProps) {
  const { state } = controller;
  // Every hook below that tells turns apart counts with this, not `state.turn`:
  // an undo takes `turn` back by one, and the move that follows would then
  // reuse the undone move's ids and lose its effect, sound and score count.
  const turn = presentationTurn(state);
  const dailyRun = state.daily;
  // A Daily's power-ups come free: no advertisement is offered or shown.
  const free = powerUpsAreFree(state);
  // Only a practice Daily may start over; a scored try counts once.
  const restartable = !dailyRun || dailyRun.practice;
  const [paused, setPaused] = useState(false);
  const hint = usePowerUpHint({
    state,
    events: controller.lastEvents,
    turn,
    seen: hints?.seen,
    onSeen: hints?.onSeen,
    paused,
  });
  // The hint row keeps its room only while some hint is still unseen. Decided
  // once, when the flags are first known on this screen, so nothing moves in
  // the middle of a run. Until then the room is kept.
  const [rowDecision, setRowDecision] = useState<boolean | null>(() =>
    hints ? anyHintUnseen(hints.seen) : null,
  );
  if (rowDecision === null && hints) {
    setRowDecision(anyHintUnseen(hints.seen));
  }
  const hintRow = rowDecision ?? true;
  const reducedMotion = useEffectiveReducedMotion();
  // With the stage, it alone shows a turn: the older layers, the words and the
  // cell settle below stay off. They remain for builds without it, for reduced
  // motion, and for as long as the stage cannot draw.
  const stageReady = useCandyStageReady();
  const onStage = HAS_CANDY_STAGE && stageReady && !CINEMATIC_RENDERER && !reducedMotion;
  const animator = useEventAnimator({
    turn,
    events: controller.lastEvents,
    // The grid is needed to locate a defused piece's cells: `pieceDefused`
    // carries its identity/timer outcome but not its footprint, and by the time
    // it is handled the piece is gone from the current board.
    grid: state.grid,
    hand: state.hand,
    reducedMotion,
    turnEffects: !onStage,
  });
  const { goal: scoreGoal, moment: goalMoment } = useRunGoal({
    score: state.score,
    // A Daily is not measured against the normal best score, only its stars.
    best: dailyRun ? 0 : best,
    classic: state.startedOnClassicRules === true,
    sessionGeneration: controller.sessionGeneration,
    turn,
    undone: controller.lastEvents.some((event) => event.type === "moveUndone"),
    targets: dailyStarTargets(state),
  });
  // A Daily that has ended shows the stars its record gives, from the moment
  // the last piece is placed: in a version where placing every piece earns the
  // first star, that star shows here too.
  const goal = useMemo(() => {
    const version =
      dailyRun && state.status === "gameOver" ? dailyVersionById(dailyRun.versionId) : undefined;
    if (!version) {
      return scoreGoal;
    }
    const pieceCount = version.handCount * version.handSize;
    const stars = dailyStars(state.score, state.piecesPlaced >= pieceCount, version);
    return stars > scoreGoal.stars ? { ...scoreGoal, stars } : scoreGoal;
  }, [dailyRun, scoreGoal, state.piecesPlaced, state.score, state.status]);
  // A Daily with every piece placed ends on the biggest moment a turn has: the
  // star sound and the full celebration. It outranks a star passed that turn.
  const finishMoment = useMemo<GoalMoment | null>(
    () =>
      controller.lastEvents.some((event) => event.type === "dailyFinished" && event.allPlaced)
        ? { kind: "allPlaced" }
        : null,
    [controller.lastEvents],
  );
  const moment = finishMoment ?? goalMoment;
  const scene = useCandyScene({
    enabled: onStage,
    sessionGeneration: controller.sessionGeneration,
    turn,
    grid: state.grid,
    hand: state.hand,
    timers: state.activeTimers,
    events: controller.lastEvents,
    combo: state.combo,
    goal: moment,
  });
  const scoreTiming = useMemo(
    () =>
      scene
        ? {
            delayMs: scene.countFrom,
            durationMs: scene.countFor || undefined,
            goalHoldMs: scene.starVeil?.until ?? 0,
          }
        : undefined,
    [scene],
  );
  const cueDelay = useCallback((cue: SemanticFeedbackCue) => cueDelayMs(scene, cue), [scene]);
  const {
    current: activePraise,
    complete: completePraise,
    reset: resetPraise,
  } = usePraiseCelebration({
    turn,
    events: onStage ? NO_EVENTS : controller.lastEvents,
    goal: onStage ? null : moment,
  });
  // Turn-scoped gameplay analytics (placed/line/defused/explosion/rubble),
  // logged once per turn from the domain event stream. It keeps the rules'
  // own turn: an undo takes it back, and the move made again is logged again.
  useGameAnalytics({ turn: state.turn, events: controller.lastEvents });
  const { track } = useAnalytics();
  const { settings } = useSettings();
  const handleSettingToggle = useSettingToggle();
  const theme = useTheme();
  const danger = useMemo(
    () => resolveDangerState({ activeTimers: state.activeTimers }),
    [state.activeTimers],
  );
  const scoreImpact = useMemo(
    () => resolveScoreImpactForTurn(controller.lastEvents, turn),
    [controller.lastEvents, turn],
  );

  const feedback = useGameFeedback({
    sessionGeneration: controller.sessionGeneration,
    turn,
    events: controller.lastEvents,
    status: state.status,
    paused,
    combo: state.combo,
    score: state.score,
    previousBest: best,
    goal: moment,
    cueDelay,
  });
  const beforeReward = useCallback(async () => {
    await flushActiveRun();
    feedback.interrupt();
  }, [feedback, flushActiveRun]);
  const reward = useRewardedAction({ beforeShow: beforeReward, afterShow: feedback.restore });
  const adService = useAdService();
  const [restartConfirmation, setRestartConfirmation] = useState<"closed" | "open">("closed");
  const restartTransitionRef = useRef(false);
  const homeTransitionRef = useRef(false);
  const resultsTransitionRef = useRef(false);
  // Set by Defuse's confirm until the dialog is opened again.
  const defuseConfirmedRef = useRef(false);
  // Whether this view is still on screen, for a reward that comes back late.
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);
  // Set by PLAY AGAIN until the ended run is left (its end key changes).
  const leavingRef = useRef(false);
  // Set by a confirmed Restart that waits to leave the given-up run (an
  // advertisement between runs may be owed): holds the run it was given for,
  // so the new run arriving ends it by itself. Nothing reaches the old run
  // meanwhile (owner decision of 2027-01-01, "Count restarted runs").
  const runKey = `${controller.sessionGeneration}:${state.seed}:${state.startedAt}`;
  const [startingOverFrom, setStartingOverFrom] = useState<string | null>(null);
  const startingOver = startingOverFrom === runKey;
  // Measured gameplay content box; drives a responsive square board that fits
  // both the available width and a height budget. A caller-supplied `boardSize`
  // (test seam) overrides measurement, since onLayout doesn't fire under jest.
  // The measured box is the INNER content area (the board's actual room), so the
  // content view's own padding is subtracted here — otherwise the board would be
  // sized to the full padded width and overrun both gutters.
  const [contentBox, setContentBox] = useState({ width: 0, height: 0 });
  const boardSide = boardSize ?? computeBoardSide(contentBox, hintRow);
  const handleContentLayout = useCallback((event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    const innerWidth = Math.max(0, width - 2 * spacing.screenPadding);
    const innerHeight = Math.max(0, height - 2 * spacing.sm);
    setContentBox((current) =>
      current.width === innerWidth && current.height === innerHeight
        ? current
        : { width: innerWidth, height: innerHeight },
    );
  }, []);

  const [defuseConfirmOpen, setDefuseConfirmOpen] = useState(false);
  // Transient per-action reward feedback (pending while the ad is in flight,
  // then a brief success/failure/cancelled outcome). One shared hook per action
  // so Freeze and Defuse present, sound, and time out identically.
  const freezeOutcome = useRewardOutcome(reducedMotion);
  const defuseOutcome = useRewardOutcome(reducedMotion);
  const undoOutcome = useRewardOutcome(reducedMotion);
  const [previewOrigin, setPreviewOrigin] = useState<CellPosition | null>(null);
  const [cellSize, setCellSize] = useState(boardSize ? cellSizeForBoard(boardSize) : 0);

  // Only authoritative interaction states block a new action. Presentation
  // effects intentionally do not participate: their queue can remain active
  // across later turns. A live drag blocks every new action except its own
  // move/finalize callbacks.
  const otherwiseLocked =
    reward.pending ||
    startingOver ||
    paused ||
    defuseConfirmOpen ||
    restartConfirmation === "open" ||
    state.status !== "playing";
  // The board's press handler and the drag both read the controller through a
  // ref, so their identity stays stable while they still see current values.
  const controllerRef = useRef(controller);
  const hoverTick = useHoverTick();
  const pieceDrag = usePieceDrag({
    controllerRef,
    locked: otherwiseLocked,
    cellSize,
    boardSize,
    onStart: () => setPreviewOrigin(null),
    onLock: hoverTick,
    onRejected: (onBoard) => {
      feedback.emit("invalidPlacement");
      // A drop onto the board that the rules refused counts as a rejected
      // placement attempt; a drop outside it does not.
      if (onBoard) {
        track({ name: "piece_rejected" });
      }
    },
  });
  const { boardRef, ghostRef, drag, dragOrigin, returning, clearDrag, noteCellSize } = pieceDrag;
  const inputLocked = otherwiseLocked || pieceDrag.active;

  const invalidPreviewTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // The board's press handler must keep a stable identity: `controller` is a
  // fresh object every render and `inputLocked` flips on pause, modal, drag,
  // and reward transitions — depending on either would change the prop on each
  // of those and re-render all 64 cells for unrelated screen state.
  // Both are read through refs written in an effect, so the handler stays
  // referentially stable while still seeing current values when it runs.
  const inputLockedRef = useRef(inputLocked);
  useEffect(() => {
    controllerRef.current = controller;
    inputLockedRef.current = inputLocked;
  });

  const badges = useMemo(() => getTimerBadgePlacements(state), [state]);

  // Cells of the piece placed on the current turn drive the placement "snap".
  const placement = useMemo(() => {
    const event = controller.lastEvents.find((candidate) => candidate.type === "piecePlaced");
    return event && event.type === "piecePlaced"
      ? { cells: event.cells, nonce: `${controller.sessionGeneration}:${turn}` }
      : { cells: [] as CellPosition[], nonce: undefined };
  }, [controller.lastEvents, controller.sessionGeneration, turn]);
  // Keyed by the presentation turn: an undone refill would bring back the
  // same refill count, and the refill made again must still animate.
  const refillNonce = controller.lastEvents.some((event) => event.type === "handRefilled")
    ? turn
    : undefined;
  const { clearSelection, previewAt, previewFor, selectedHandId } = controller;

  const dragPreview = useMemo(
    () => (drag && dragOrigin ? previewFor(drag.intent, dragOrigin) : null),
    [drag, dragOrigin, previewFor],
  );
  const tapPreview = useMemo(
    () => (previewOrigin ? previewAt(previewOrigin) : null),
    [previewAt, previewOrigin],
  );
  // During a drag the board shows the landing under the held block, in its
  // colour, with the lanes that would clear; nothing where it does not fit.
  const preview = useMemo(
    () => (dragPreview ? dragBoardPreview(dragPreview) : tapPreview),
    [dragPreview, tapPreview],
  );

  const previewColorId = dragPreview
    ? drag?.colorId
    : state.hand.find((piece) => piece.handId === selectedHandId)?.colorId;
  // The blocks that would clear if the piece were let go here. The stage makes
  // them tremble.
  const ready = useMemo(
    () => (onStage && preview?.valid ? blocksInLines(state.grid, preview.clear) : NO_CELLS),
    [onStage, preview, state.grid],
  );

  // Per-empty-cell anchor validity for the selected piece, for the board's
  // accessibility placement hints. Reuses the domain's own read-only preview
  // (no gameplay mutation, no duplicated rules) and is null while nothing is
  // selected, so empty cells stay silent until a piece is held. Recomputes when
  // the selection or the board changes, so the hints never go stale.
  const placementHints = useMemo(() => {
    if (selectedHandId === null) {
      return null;
    }
    const hints = new Map<string, "valid" | "invalid">();
    for (let row = 0; row < BOARD_SIZE; row++) {
      for (let column = 0; column < BOARD_SIZE; column++) {
        if (state.grid[row][column].kind !== "empty") {
          continue;
        }
        const cellPreview = previewAt({ row, column });
        hints.set(`${row},${column}`, cellPreview?.valid ? "valid" : "invalid");
      }
    }
    return hints;
  }, [previewAt, selectedHandId, state.grid]);

  const handleCellSizeChange = useCallback(
    (size: number) => {
      noteCellSize(size);
      setCellSize(size);
    },
    [noteCellSize],
  );

  const handleSelect = useCallback(
    (handId: string) => {
      if (inputLocked) {
        return;
      }
      if (invalidPreviewTimerRef.current) {
        clearTimeout(invalidPreviewTimerRef.current);
        invalidPreviewTimerRef.current = null;
      }
      setPreviewOrigin(null);
      const wasSelected = controller.selectedHandId === handId;
      controller.selectPiece(handId);
      if (!wasSelected) {
        track({ name: "piece_selected" });
      }
    },
    [controller, inputLocked, track],
  );

  const handlePickup = useCallback(
    (_handId: string) => {
      if (!inputLocked) feedback.emit("piecePickup");
    },
    [feedback, inputLocked],
  );

  const handleCellPress = useCallback(
    (position: CellPosition) => {
      const controller = controllerRef.current;
      if (inputLockedRef.current || controller.selectedHandId === null) {
        return;
      }
      if (controller.placeAt(position)) {
        // Placement feedback comes from the committed piecePlaced event.
        setPreviewOrigin(null);
      } else {
        // Rejected by the domain: show exactly where the attempt conflicts.
        setPreviewOrigin(position);
        if (invalidPreviewTimerRef.current) {
          clearTimeout(invalidPreviewTimerRef.current);
        }
        invalidPreviewTimerRef.current = setTimeout(() => {
          invalidPreviewTimerRef.current = null;
          setPreviewOrigin(null);
        }, INVALID_PREVIEW_MS);
        feedback.emit("invalidPlacement");
        track({ name: "piece_rejected" });
      }
    },
    [feedback, track],
  );

  const handleCellPreviewChange = useCallback((position: CellPosition | null) => {
    const activeController = controllerRef.current;
    if (position === null || inputLockedRef.current || activeController.selectedHandId === null) {
      setPreviewOrigin(null);
      return;
    }
    if (invalidPreviewTimerRef.current) {
      clearTimeout(invalidPreviewTimerRef.current);
      invalidPreviewTimerRef.current = null;
    }
    setPreviewOrigin(position);
  }, []);

  useEffect(
    () => () => {
      if (invalidPreviewTimerRef.current) {
        clearTimeout(invalidPreviewTimerRef.current);
      }
    },
    [],
  );

  // A controller state replacement (hydrate/restart/external session swap)
  // invalidates every captured intent. Clear the matching presentation too, so
  // an old ghost can never survive into the new authoritative snapshot.
  useEffect(() => {
    if (pieceDrag.hasVisibleDrag()) {
      clearDrag();
    }
    // `state` identity changes only at an authoritative controller commit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  const handleFreeze = useCallback(() => {
    // Guard against re-activation while active/exhausted or mid-reward — the
    // domain would reject anyway, but this avoids a needless ad request.
    // Read from the run as it is now, not as last drawn: a second press before
    // the redraw sees the first (playtest finding F13).
    const current = controller.readState();
    if (inputLocked || !canActivateFreeze(current)) {
      return;
    }
    // A Daily's freeze, and the first of a normal run, are free: no ad.
    if (free || nextFreezeIsFree(current)) {
      if (controller.activateFreeze()) {
        feedback.emit("freezeApplied");
      }
      return;
    }
    feedback.emit("uiTap");
    // Offer logged when the ad is actually requested; result logged from the
    // resolution (never inside onEarned, so a reward can't double-log).
    track({ name: "freeze_offer" });
    freezeOutcome.begin();
    // Whether the reward actually landed. An earned ad is not the same thing as
    // a granted reward — the domain can still reject the action — and a
    // rejected one must never be reported as a success.
    let applied = false;
    const asked = runId(current);
    void reward
      .run(REWARD_PLACEMENTS.freeze, {
        // Applied and saved at the earned event, on this run only (device
        // playtest items D2 and D3); its cue comes after the advertisement.
        apply: () => {
          if (runId(controller.readState()) !== asked || !controller.activateFreeze()) {
            return false;
          }
          applied = true;
          void flushActiveRun();
          return true;
        },
        present: () => feedback.emit("freezeApplied"),
        stillWanted: () => runId(controller.readState()) === asked,
      })
      .then((result) => {
        track({ name: "freeze_result", result: rewardOutcome(result) });
        freezeOutcome.settle(result, applied);
      });
  }, [controller, feedback, flushActiveRun, free, freezeOutcome, inputLocked, reward, track]);

  const handleUndo = useCallback(() => {
    // Read from the run as it is now, not as last drawn (playtest finding F13).
    const current = controller.readState();
    if (inputLocked || !canUndo(current)) {
      return;
    }
    clearSelection();
    setPreviewOrigin(null);
    // The first undo of a run is free: no ad, straight back.
    if (nextUndoIsFree(current)) {
      if (controller.undo()) {
        feedback.emit("undoApplied");
      }
      return;
    }
    feedback.emit("uiTap");
    // The free undo above is not logged: only the one that asks for an ad.
    track({ name: "undo_offer" });
    undoOutcome.begin();
    // As with Freeze: an earned ad is not a granted undo until the domain
    // accepts it, and a rejected one is never reported as a success.
    let applied = false;
    const asked = runId(current);
    let earnedCopy: GameState | null = null;
    void reward
      .run(REWARD_PLACEMENTS.undo, {
        // Applied and saved at the earned event, on this run only (device
        // playtest items D2 and D3): the use is spent exactly once.
        // The undone run is saved at the event; the board goes back after the
        // advertisement, where the player sees it (second review, I1).
        apply: () => {
          const live = controller.readState();
          if (runId(live) !== asked) return false;
          const undone = undoLastMove(live, Date.now());
          if (!undone.ok) return false;
          earnedCopy = undone.state;
          void saveRunCopy?.(undone.state);
          return true;
        },
        stillWanted: () => runId(controller.readState()) === asked,
      })
      .then((result) => {
        // Taken back on screen now, whether or not this screen is still up;
        // the save above already holds it. Spent once: a second undo of the
        // same run is refused by the domain's count.
        // Any earned reward, even one whose show then ended in error (third
        // review).
        if (earnedCopy && runId(controller.readState()) === asked && controller.undo()) {
          applied = true;
          if (mountedRef.current) feedback.emit("undoApplied");
        }
        track({ name: "undo_result", result: rewardOutcome(result) });
        undoOutcome.settle(result, applied);
      });
  }, [clearSelection, controller, feedback, inputLocked, reward, saveRunCopy, track, undoOutcome]);

  const handleDefuseOpen = useCallback(() => {
    if (inputLocked || !canApplyRewardedDefuse(state)) {
      return;
    }
    clearSelection();
    setPreviewOrigin(null);
    defuseConfirmedRef.current = false;
    setDefuseConfirmOpen(true);
    feedback.emit("uiTap");
  }, [clearSelection, feedback, inputLocked, state]);

  const handleDefuseCancel = useCallback(() => {
    feedback.emit("uiTap");
    setDefuseConfirmOpen(false);
  }, [feedback]);

  const handleDefuseConfirm = useCallback(() => {
    // One confirm per opening of the dialog: a second press before the
    // screen redraws does nothing (playtest finding F13).
    if (reward.pending || defuseConfirmedRef.current) {
      return;
    }
    defuseConfirmedRef.current = true;
    // A Daily's defuse, and the first of a normal run, are free: no ad. Read
    // from the run as it is now, not as last drawn.
    if (free || nextDefuseIsFree(controller.readState())) {
      const target = getRewardedDefuseTarget(state);
      const targetCells = target ? cellsOfPiece(state.grid, target.id) : [];
      if (controller.defuse()) {
        feedback.emit("defusePowerUpApplied");
        animator.playCue("rewardedDefuse", targetCells);
      }
      setDefuseConfirmOpen(false);
      return;
    }
    feedback.emit("uiTap");
    track({ name: "defuse_offer" });
    defuseOutcome.begin();
    // The piece the domain will target, read BEFORE the action is applied: once
    // defused its cells are plain blocks, so this is the only point at which the
    // effect's target can be identified. Read-only — the domain still picks the
    // target itself inside `controller.defuse()`.
    const target = getRewardedDefuseTarget(state);
    const targetCells = target ? cellsOfPiece(state.grid, target.id) : [];
    let applied = false;
    const asked = runId(controller.readState());
    void reward
      .run(REWARD_PLACEMENTS.defuse, {
        // Applied and saved at the earned event, on this run only (device
        // playtest items D2 and D3); its cue comes after the advertisement.
        apply: () => {
          if (runId(controller.readState()) !== asked || !controller.defuse()) return false;
          applied = true;
          void flushActiveRun();
          return true;
        },
        present: () => {
          feedback.emit("defusePowerUpApplied");
          // A rewarded defuse advances no turn, so the turn-keyed animator never
          // sees it — play it explicitly. The board is already updated and stays
          // usable while this presentation runs.
          animator.playCue("rewardedDefuse", targetCells);
        },
        stillWanted: () => runId(controller.readState()) === asked,
      })
      .then((result) => {
        track({ name: "defuse_result", result: rewardOutcome(result) });
        defuseOutcome.settle(result, applied);
      })
      .finally(() => {
        setDefuseConfirmOpen(false);
      });
  }, [animator, controller, defuseOutcome, feedback, flushActiveRun, free, reward, state, track]);

  // Set while CONTINUE's request is out. While it only waits for its
  // advertisement, the run-end panel's exits give it up and leave at once
  // (retest leftover R2); once the advertisement is being shown they wait.
  const continueInFlightRef = useRef(false);
  const exitFreed = useCallback(
    () => !reward.pending || (continueInFlightRef.current && reward.giveUp()),
    [reward],
  );

  const handleEndRun = useCallback((): boolean => {
    if (resultsTransitionRef.current) return false;
    resultsTransitionRef.current = true;
    if (!exitFreed()) {
      resultsTransitionRef.current = false;
      return false;
    }
    feedback.emit("uiTap");
    onResults?.();
    return true;
  }, [exitFreed, feedback, onResults]);

  const handlePause = useCallback(() => {
    // Pausing mid-reward is disallowed so the confirm/overlay stack stays sane.
    // So is pausing while PLAY AGAIN waits to leave the ended run: Restart
    // from there could start a second run (stage 4a-1 deferred minor).
    // Nor while a confirmed Restart waits to leave the given-up run.
    if (reward.pending || leavingRef.current || startingOver) {
      return;
    }
    feedback.emit("uiTap");
    clearSelection();
    setPreviewOrigin(null);
    clearDrag();
    setPaused(true);
    void flushActiveRun();
  }, [clearDrag, clearSelection, feedback, flushActiveRun, reward.pending, startingOver]);

  const handleResume = useCallback(() => {
    feedback.emit("uiTap");
    setRestartConfirmation("closed");
    setPaused(false);
  }, [feedback]);

  // Drop every transient overlay/selection so a fresh run starts clean. Shared
  // by Restart (pause menu) and leaving to Home.
  const clearPendingUi = useCallback(() => {
    setPaused(false);
    setRestartConfirmation("closed");
    setDefuseConfirmOpen(false);
    if (invalidPreviewTimerRef.current) {
      clearTimeout(invalidPreviewTimerRef.current);
      invalidPreviewTimerRef.current = null;
    }
    setPreviewOrigin(null);
    clearDrag();
    freezeOutcome.reset();
    defuseOutcome.reset();
    undoOutcome.reset();
    animator.reset();
    resetPraise();
  }, [animator, clearDrag, defuseOutcome, freezeOutcome, resetPraise, undoOutcome]);

  const handleRestart = useCallback(() => {
    feedback.emit("uiTap");
    // A previous confirmed restart deliberately leaves its latch closed to
    // reject stale duplicate events. Reaching this button again proves the new
    // run is active and the player has opened a new confirmation cycle.
    restartTransitionRef.current = false;
    setRestartConfirmation("open");
  }, [feedback]);

  const handleRestartCancel = useCallback(() => {
    feedback.emit("uiTap");
    setRestartConfirmation("closed");
  }, [feedback]);

  const handleRestartConfirm = useCallback(() => {
    if (restartTransitionRef.current) {
      return;
    }
    restartTransitionRef.current = true;
    feedback.emit("uiTap");
    clearPendingUi();
    let waits = false;
    if (onRestart) waits = onRestart() === true;
    else controller.restart();
    if (waits) setStartingOverFrom(runKey);
  }, [clearPendingUi, controller, feedback, onRestart, runKey]);

  // The end of a normal run. A Daily keeps its own ending. For a short beat the
  // lost board stays in full view with NO SPACE LEFT over the dimmed shelf;
  // then the panel rises. Reduced motion skips the beat.
  // A continued run that ends again is a new ending, so its beat plays again.
  const endKey =
    state.status === "gameOver" && !dailyRun
      ? `${controller.sessionGeneration}:${state.seed}:${state.startedAt}:${state.reviveUsed ? 2 : 1}`
      : null;
  const [panelFor, setPanelFor] = useState<string | null>(null);
  useEffect(() => {
    if (endKey === null || reducedMotion) {
      return;
    }
    const timer = setTimeout(() => setPanelFor(endKey), RUN_END_BEAT_MS);
    return () => clearTimeout(timer);
  }, [endKey, reducedMotion]);
  const runEndPanelShown = endKey !== null && (reducedMotion || panelFor === endKey);
  // The run's one continue (stage 4a): CONTINUE on the panel of a normal run
  // that has not used it. An earned advertisement blasts the fullest rows and
  // columns and play resumes; its effect and sound come from the blast's own
  // event. One closed early leaves the same panel; one that cannot be shown
  // turns the button into the no-ad line for this panel.
  const [noAdFor, setNoAdFor] = useState<string | null>(null);
  const continueAvailable = endKey !== null && canRevive(state);
  const handleContinue = useCallback(() => {
    if (reward.pending || continueInFlightRef.current || endKey === null || !canRevive(state)) {
      return;
    }
    continueInFlightRef.current = true;
    setNoAdFor(null);
    feedback.emit("uiTap");
    const asked = runId(controller.readState());
    const sameEndedRun = () => {
      const live = controller.readState();
      return runId(live) === asked && live.status === "gameOver";
    };
    let earnedCopy: GameState | null = null;
    void reward
      .run(REWARD_PLACEMENTS.continue, {
        // The blasted run is saved at the earned event, on this run only, so a
        // game that dies before the advertisement closes keeps it (device
        // playtest item D3); the blast itself, its sound and its effect happen
        // after the close, where the player sees them (second review, I1). One
        // continue per run stays the domain's rule.
        apply: () => {
          if (!sameEndedRun()) return false;
          const blasted = applyRevive(controller.readState(), Date.now());
          if (!blasted.ok) return false;
          earnedCopy = blasted.state;
          void saveRunCopy?.(blasted.state);
          return true;
        },
        // Not shown once the player has left this ended run (device playtest
        // item D1).
        stillWanted: () => mountedRef.current && !leavingRef.current && sameEndedRun(),
      })
      .then((result) => {
        // Shown now, whether or not this screen is still up; the save above
        // already holds it.
        // Any earned reward, even one whose show then ended in error (third
        // review).
        if (earnedCopy && sameEndedRun()) controller.revive();
        track({ name: "continue_result", result: rewardOutcome(result) });
        // Not once the player has left this panel: given up, it answers
        // `unavailable`, and the panel must not flash the no-ad line while
        // PLAY AGAIN finishes leaving.
        const left = leavingRef.current || resultsTransitionRef.current;
        if ((result === "unavailable" || result === "error") && !left) {
          setNoAdFor(endKey);
        }
      })
      .finally(() => {
        continueInFlightRef.current = false;
      });
  }, [controller, endKey, feedback, reward, saveRunCopy, state, track]);
  // One continue_offer each time a panel appears with CONTINUE on it; a panel
  // left open after a closed advertisement is the same offer.
  const offeredForRef = useRef<string | null>(null);
  useEffect(() => {
    if (!runEndPanelShown || !continueAvailable || endKey === null) return;
    if (offeredForRef.current === endKey) return;
    offeredForRef.current = endKey;
    track({ name: "continue_offer" });
  }, [continueAvailable, endKey, runEndPanelShown, track]);
  // The continue advertisement is loaded as soon as the run ends, during the
  // ending beat before the panel offers it, so a tap usually shows it at once
  // (retest leftover R1). This never asks the consent form.
  const preloadedForRef = useRef<string | null>(null);
  useEffect(() => {
    if (!continueAvailable || endKey === null) return;
    if (preloadedForRef.current === endKey) return;
    preloadedForRef.current = endKey;
    void adService.preloadRewarded(REWARD_PLACEMENTS.continue).catch(() => {});
  }, [adService, continueAvailable, endKey]);
  // Freeze, Defuse and Undo load their advertisement as soon as the next use
  // costs one and the run has uses left, so the tap usually finds it ready
  // (retest leftover R1). Keyed on the uses spent: the next paid use loads
  // again. Never in a Daily, whose power-ups are free. Never the consent form.
  const paidPowerUps = !free && state.status === "playing";
  const thisRun = runId(state);
  const freezePreload =
    paidPowerUps && !nextFreezeIsFree(state) && getFreezesLeft(state) > 0
      ? `${thisRun}:${state.rewardedFreezeUses}`
      : null;
  const defusePreload =
    paidPowerUps && !nextDefuseIsFree(state) && getDefusesLeft(state) > 0
      ? `${thisRun}:${state.rewardedDefuseUses}`
      : null;
  const undoPreload =
    paidPowerUps && !nextUndoIsFree(state) && undosLeft(state) > 0
      ? `${thisRun}:${state.undoUses}`
      : null;
  useEffect(() => {
    if (freezePreload === null) return;
    void adService.preloadRewarded(REWARD_PLACEMENTS.freeze).catch(() => {});
  }, [adService, freezePreload]);
  useEffect(() => {
    if (defusePreload === null) return;
    void adService.preloadRewarded(REWARD_PLACEMENTS.defuse).catch(() => {});
  }, [adService, defusePreload]);
  useEffect(() => {
    if (undoPreload === null) return;
    void adService.preloadRewarded(REWARD_PLACEMENTS.undo).catch(() => {});
  }, [adService, undoPreload]);
  const continueOffer = useMemo(
    () =>
      continueAvailable
        ? { noAd: noAdFor === endKey, pending: reward.pending, onContinue: handleContinue }
        : undefined,
    [continueAvailable, endKey, handleContinue, noAdFor, reward.pending],
  );
  // PLAY AGAIN starts the next run in place. On the real route it counts the
  // ended run, shows the advertisement between runs if one is due, then starts
  // the new run (`onPlayAgain`); elsewhere it falls back to Restart's path.
  const playAgainForRef = useRef<string | null>(null);
  useEffect(() => {
    leavingRef.current = false;
  }, [endKey]);
  const handlePlayAgain = useCallback((): boolean => {
    if (endKey === null || playAgainForRef.current === endKey) {
      return false;
    }
    // Set first, so a CONTINUE request given up below is no longer wanted.
    leavingRef.current = true;
    if (!exitFreed()) {
      leavingRef.current = false;
      return false;
    }
    playAgainForRef.current = endKey;
    feedback.emit("uiTap");
    clearPendingUi();
    (onPlayAgain ?? onRestart ?? controller.restart)();
    return true;
  }, [clearPendingUi, controller.restart, endKey, exitFreed, feedback, onPlayAgain, onRestart]);

  const handleHome = useCallback(() => {
    if (homeTransitionRef.current) {
      return;
    }
    homeTransitionRef.current = true;
    feedback.emit("uiTap");
    // Stay paused/input-locked until the durability boundary completes so no
    // move can land after the snapshot we intend Home to resume.
    void flushActiveRun().then(() => {
      clearPendingUi();
      onExit?.();
    });
  }, [clearPendingUi, feedback, flushActiveRun, onExit]);

  // Android Back is a screen-state action, never a route-pop action. Gameplay
  // opens Pause; Pause closes back to the exact run. A nested restart confirm
  // first cancels back to Pause, matching the explicit Cancel action.
  useEffect(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      // A confirmed Restart waiting to leave the given-up run: Back neither
      // pauses nor leaves until the new run arrives.
      if (startingOver) return true;
      if (restartConfirmation === "open") {
        setRestartConfirmation("closed");
        return true;
      }
      // Back cancels the Defuse card, as its CANCEL does (device playtest
      // finding 8).
      if (defuseConfirmOpen) {
        // Not while its advertisement is out: CANCEL is off then too.
        if (!reward.pending) handleDefuseCancel();
        return true;
      }
      if (paused) {
        handleResume();
        return true;
      }
      if (state.status === "playing") {
        handlePause();
      }
      return true;
    });
    return () => subscription.remove();
  }, [
    defuseConfirmOpen,
    handleDefuseCancel,
    reward.pending,
    handlePause,
    handleResume,
    paused,
    restartConfirmation,
    startingOver,
    state.status,
  ]);

  const freezeActive = state.freezeTurnsRemaining > 0;
  const hasFuse = Object.keys(state.activeTimers).length > 0;
  const freezesLeft = getFreezesLeft(state);
  const defusesLeft = getDefusesLeft(state);
  const defuseTarget = defuseConfirmOpen ? getRewardedDefuseTarget(state) : null;

  // Which board draws is decided at module scope (see `BoardRenderer` above),
  // because deciding it here would mean importing both renderers and so
  // initialising Skia even when the flag is off. Both accept the same props, so
  // the screen hands over one set of values and never learns which it got — the
  // flag switches a component, not a data path.
  const cinematic = CINEMATIC_RENDERER;
  const boardImpulse = cinematic ? null : animator.boardImpulse;

  return (
    <View style={[styles.screen, { backgroundColor: theme.appBackground }]} testID="game-screen">
      <ReactorBackground />
      <SafeAreaView style={styles.safe} edges={["top", "bottom", "left", "right"]}>
        {/* Zone 1 — compact HUD, showing the persisted best score (P1-2). */}
        <ScoreHeader
          score={state.score}
          best={best}
          combo={state.combo}
          comboMovesLeft={getComboMovesLeft(state)}
          impact={scoreImpact}
          goal={goal}
          classic={state.startedOnClassicRules === true}
          timing={scoreTiming}
          daily={
            dailyRun
              ? {
                  label: dailyRun.practice ? "PRACTICE" : "DAILY",
                  date: dayMonth(dailyRun.date),
                  spokenDate: longDate(dailyRun.date),
                  piecesLeft: dailyPiecesLeft(state),
                }
              : undefined
          }
          onPause={handlePause}
          reducedMotion={reducedMotion}
        />
        {/* Zones 2–4 — board / tray / action dock, kept close together so the
            board stays large and finger travel stays predictable. */}
        <View style={styles.content} onLayout={handleContentLayout} testID="gameplay-content">
          <View style={styles.boardZone} testID="gameplay-board-zone">
            {boardSide > 0 ? (
              <View
                ref={boardRef}
                collapsable={false}
                style={[styles.boardWrapper, { width: boardSide, height: boardSide }]}
              >
                <BoardGlow />
                <BoardImpulseFrame impulse={boardImpulse} reducedMotion={reducedMotion}>
                  <BoardRenderer
                    grid={state.grid}
                    badges={badges}
                    danger={danger}
                    boardSize={boardSide}
                    preview={preview}
                    previewColorId={previewColorId}
                    onCellPress={handleCellPress}
                    onCellPreviewChange={handleCellPreviewChange}
                    onCellSizeChange={handleCellSizeChange}
                    placedCells={onStage ? undefined : placement.cells}
                    placementNonce={placement.nonce}
                    highlightPieceId={defuseTarget?.id ?? null}
                    reducedMotion={reducedMotion}
                    frozen={freezeActive}
                    placementHints={placementHints}
                    // Only the cinematic renderer reads this: it draws effects
                    // inside its own canvas, so the sibling overlay below is
                    // suppressed for it. Handing the sequences to both renderers
                    // would play every beat twice.
                    effectSequences={cinematic ? animator.sequences : undefined}
                    onEffectStarted={animator.startedDrawing}
                  />
                  {/* The fallback overlay shares the board impulse wrapper so
                      cells and their feedback always move as one object. */}
                  {!cinematic ? (
                    <EffectStack
                      sequences={animator.sequences}
                      cellSize={cellSize}
                      reducedMotion={reducedMotion}
                      onStarted={animator.startedDrawing}
                    />
                  ) : null}
                  <ComboHeat combo={state.combo} reducedMotion={reducedMotion} />
                </BoardImpulseFrame>
                {activePraise ? (
                  <PraiseOverlay
                    key={activePraise.id}
                    praise={activePraise}
                    reducedMotion={reducedMotion}
                    onComplete={completePraise}
                  />
                ) : null}
              </View>
            ) : null}
          </View>
          <View style={styles.trayZone} testID="gameplay-tray-zone">
            <View style={endKey !== null ? styles.shelfEnded : undefined}>
              <PieceTray
                hand={state.hand}
                selectedHandId={controller.selectedHandId}
                onSelect={handleSelect}
                onPickup={handlePickup}
                onDragStart={pieceDrag.onDragStart}
                onDragMove={pieceDrag.onDragMove}
                onDragEnd={pieceDrag.onDragEnd}
                onDragCancel={pieceDrag.onDragCancel}
                draggingHandId={drag?.handId ?? null}
                reducedMotion={reducedMotion}
                boardCellSize={cellSize}
                availableWidth={contentBox.width || boardSide || 320}
                refillNonce={refillNonce}
                fuseCountdown={getNextFuseCountdown(state)}
              />
            </View>
            {endKey !== null ? (
              <View pointerEvents="none" style={styles.runEndLabelLayer}>
                <Text
                  style={[styles.runEndLabel, { color: theme.onSurface }]}
                  accessibilityRole="header"
                  testID="run-end-label"
                >
                  NO SPACE LEFT
                </Text>
              </View>
            ) : null}
          </View>
          <View style={styles.actionZone} testID="gameplay-action-zone">
            {hintRow ? (
              <View pointerEvents="none" style={styles.hintRow} testID="power-up-hint">
                {hint ? (
                  <Text
                    testID="power-up-hint-text"
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.75}
                    maxFontSizeMultiplier={1.3}
                    style={[styles.hintText, { color: theme.onSurface }]}
                  >
                    {hintText(hint.hint, hint.seen)}
                  </Text>
                ) : null}
              </View>
            ) : null}
            <RewardedActionBar
              reducedMotion={reducedMotion}
              freeze={{
                label: "FREEZE",
                glyph: "❄",
                testID: "freeze-button",
                onPress: handleFreeze,
                disabled: inputLocked || !canActivateFreeze(state),
                // Rule-unavailable (no timers to freeze / uses spent) when idle,
                // distinct from a temporary input lock.
                unavailable: !freezeActive && !canActivateFreeze(state),
                reason:
                  free && freezesLeft <= 0 ? "USED" : powerUpBlockReason(freezesLeft, hasFuse),
                usesLeft: freezesLeft,
                rewarded: !free && !nextFreezeIsFree(state),
                free: free || nextFreezeIsFree(state),
                phase: freezeOutcome.phase,
                active: freezeActive,
                placementsRemaining: state.freezeTurnsRemaining,
              }}
              defuse={{
                label: "DEFUSE",
                glyph: "⚡",
                testID: "defuse-button",
                onPress: handleDefuseOpen,
                disabled: inputLocked || (!defuseConfirmOpen && !canApplyRewardedDefuse(state)),
                unavailable: !defuseConfirmOpen && !canApplyRewardedDefuse(state),
                reason:
                  free && defusesLeft <= 0 ? "USED" : powerUpBlockReason(defusesLeft, hasFuse),
                usesLeft: defusesLeft,
                rewarded: !free && !nextDefuseIsFree(state),
                free: free || nextDefuseIsFree(state),
                phase: defuseOutcome.phase,
                selected: defuseConfirmOpen,
              }}
              undo={{
                label: "UNDO",
                glyph: "↶",
                testID: "undo-button",
                onPress: handleUndo,
                disabled: inputLocked || !canUndo(state),
                unavailable: !canUndo(state),
                reason: free && undosLeft(state) <= 0 ? "USED" : undoBlockReason(state),
                usesLeft: undosLeft(state),
                rewarded: !free && !nextUndoIsFree(state),
                free: nextUndoIsFree(state),
                phase: undoOutcome.phase,
              }}
            />
          </View>
        </View>
        {onStage ? (
          <CandyStage
            scene={scene}
            session={controller.sessionGeneration}
            cut={state.undoUses}
            ready={ready}
          />
        ) : null}
        {defuseConfirmOpen ? (
          <DefuseConfirmCard
            onConfirm={handleDefuseConfirm}
            onCancel={handleDefuseCancel}
            busy={reward.pending}
            free={free || nextDefuseIsFree(state)}
            reducedMotion={reducedMotion}
          />
        ) : null}
        {paused ? (
          <PauseOverlay
            onResume={handleResume}
            onRestart={restartable ? handleRestart : undefined}
            onHome={handleHome}
            settings={settings}
            onToggle={handleSettingToggle}
            reducedMotion={reducedMotion}
          />
        ) : null}
        {restartConfirmation === "open" ? (
          <RunConfirmationCard
            kind="restart"
            title="RESTART THIS RUN?"
            message="Your current run will be replaced."
            confirmLabel="RESTART"
            onConfirm={handleRestartConfirm}
            onCancel={handleRestartCancel}
            reducedMotion={reducedMotion}
          />
        ) : null}
        {runEndPanelShown ? (
          <RunEndPanel
            score={state.score}
            previousBest={previousBest ?? best}
            onPlayAgain={handlePlayAgain}
            onResults={handleEndRun}
            disabled={reward.pending}
            exitsDisabled={reward.pending && reward.waitingFor !== REWARD_PLACEMENTS.continue}
            reducedMotion={reducedMotion}
            continueOffer={continueOffer}
          />
        ) : null}
        {state.status === "gameOver" && dailyRun ? (
          <GameOverOverlay
            score={state.score}
            onEndRun={handleEndRun}
            daily={
              dailyRun
                ? {
                    title: state.hand.length === 0 ? "ALL PLACED!" : "NO MOVES LEFT",
                    resultsOnly: !dailyRun.practice,
                  }
                : undefined
            }
            reducedMotion={reducedMotion}
          />
        ) : null}
      </SafeAreaView>
      {drag && cellSize > 0 ? (
        <DragGhost
          key={drag.id}
          ref={ghostRef}
          shapeId={drag.shapeId}
          colorId={drag.colorId}
          fuseCountdown={drag.live ? getNextFuseCountdown(state) : undefined}
          cellSize={cellSize}
          initialX={drag.startX}
          initialY={drag.startY}
          // Between the tray and the board there is nothing to be wrong about.
          valid={dragPreview?.valid ?? true}
          overBoard={dragPreview !== null}
          visualLift={drag.visualLift}
          returning={returning}
          home={drag.home}
          reducedMotion={reducedMotion}
          onReturnComplete={() => clearDrag(drag.id)}
        />
      ) : null}
    </View>
  );
}

type GameScreenContentProps = {
  controllerOptions?: GameControllerOptions;
  /** Test seam: HUD best score (defaults to 0, mirroring a fresh profile). */
  best?: number;
  boardSize?: number;
  /** Test seam: inject a scripted ad service to exercise reward branches. */
  adService?: AdService;
  /** Test seam: inject a recording audio service to assert sound triggers. */
  audioService?: AudioService;
  /** Test seam: inject a recording analytics service to assert events. */
  analytics?: AnalyticsService;
  onExit?: () => void;
  onResults?: () => void;
  onRestart?: () => void;
  /** Test seam: first-use hint flags and the recorder. */
  hints?: PowerUpHints;
};

/** Test entry point: builds a controller from injected options so a crafted
 *  run can be exercised without the session provider. Wraps the storage,
 *  settings, audio, and ad providers GameView depends on, all injectable. */
export function GameScreenContent({
  controllerOptions,
  best,
  boardSize,
  adService,
  audioService,
  analytics,
  onExit,
  onResults,
  onRestart,
  hints,
}: GameScreenContentProps) {
  const controller = useGameController(controllerOptions);
  const storage = useMemo(() => createMemoryStorageService(), []);
  return (
    <StorageServiceProvider service={storage}>
      <AnalyticsServiceProvider service={analytics}>
        <SettingsProvider>
          <AudioServiceProvider service={audioService}>
            <AdServiceProvider service={adService}>
              <GameView
                controller={controller}
                best={best}
                boardSize={boardSize}
                onExit={onExit}
                onResults={onResults}
                onRestart={onRestart}
                hints={hints}
              />
            </AdServiceProvider>
          </AudioServiceProvider>
        </SettingsProvider>
      </AnalyticsServiceProvider>
    </StorageServiceProvider>
  );
}

export default function GameScreen() {
  const router = useRouter();
  const {
    controller,
    loaded: loadedRun,
    startNewRun,
    flushActiveRun,
    saveRunCopy,
    openPractice,
    bestAtSettlement,
    settleCurrentRun,
    settleAndClearRun,
    hydrated,
    hasActiveRun,
    isRunCounted,
  } = useGameSession();
  // Decided once, when the saved run is known: the game opens only on a run
  // the session holds for it (a started normal run not yet counted, or a Daily
  // try). Opened any other way (a `blastdown://game` link at a fresh launch, or
  // over an ended run already counted at Home) it goes Home, so no run is
  // played unsaved or continued uncounted (playtest finding F11).
  const runMatches =
    loadedRun !== "normal" ||
    (hasActiveRun && !(controller.state.status === "gameOver" && isRunCounted(controller.state)));
  const [opened, setOpened] = useState<boolean | null>(() => (hydrated ? runMatches : null));
  // Known only once the saved run is read: decided then, during that render.
  if (opened === null && hydrated) setOpened(runMatches);
  useEffect(() => {
    if (opened === false) router.replace("/");
  }, [opened, router]);
  const daily = useOptionalDaily();
  // Single profile read path for the HUD best score; before load this is the
  // default profile (bestScore 0), which is a safe value to display.
  const { profile, loaded, updateProfile } = useProfile();
  const held = controller.state.daily;
  const recordHint = useCallback(
    (hint: PowerUpHintId) => {
      void updateProfile((current) => ({
        ...current,
        seenHints: markHintSeen(current.seenHints, hint),
      }));
    },
    [updateProfile],
  );
  // No hint until the saved flags are in, so one already seen never flashes up.
  // A Daily shows none: recording one would write the profile, which a Daily
  // never does.
  const hints = useMemo(
    () => (loaded && !held ? { seen: profile.seenHints, onSeen: recordHint } : undefined),
    [held, loaded, profile.seenHints, recordHint],
  );
  const handleExit = useCallback(() => {
    // An ended run left for Home (from the pause menu, during its ending beat)
    // is counted now, even if it could still have continued.
    if (controller.state.status === "gameOver") {
      settleCurrentRun();
    }
    router.replace("/");
  }, [controller, router, settleCurrentRun]);
  const handleResults = useCallback(() => {
    if (held) {
      router.replace("/daily-results");
      return;
    }
    // A run that could still have continued is counted now, and its save is
    // cleared only once its best score is written.
    settleAndClearRun();
    router.replace("/results");
  }, [held, router, settleAndClearRun]);
  // PLAY AGAIN on the panel of a finished normal run (stage 4a): the run is
  // counted first, so the pace of advertisements between runs includes it;
  // then any advertisement due is shown over the ended board, and only then
  // does the new run start. Home from the pause menu shows none; Restart
  // gives the run up (`handleRestart`).
  const leaveFinishedRun = useLeaveFinishedRun();
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);
  // The run held now, readable after an await (playtest finding F10).
  const heldRunRef = useRef(controller.state);
  useEffect(() => {
    heldRunRef.current = controller.state;
  });
  const giveUpRun = useGiveUpRun();
  // A practice try starts over as a fresh practice try, never a normal run.
  // A normal run is given up: after a minute's play it counts for the pace,
  // and any advertisement between runs that is due shows before the new run
  // (owner decision of 2027-01-01). Returns whether the new run waits for it.
  const handleRestart = useCallback((): boolean => {
    if (held?.practice) {
      void openPractice();
      return false;
    }
    return giveUpRun(
      () => {
        // Closed while it waited: no new run starts behind the player's back;
        // the given-up run's save is already gone.
        if (mountedRef.current) startNewRun();
      },
      () => mountedRef.current,
    );
  }, [giveUpRun, held, openPractice, startNewRun]);
  const handlePlayAgain = useCallback(() => {
    void settleCurrentRun();
    const ended = runId(controller.state);
    leaveFinishedRun(
      () => {
        // Left for Home while the advertisement or the consent form was up:
        // no new run starts behind the player's back.
        if (mountedRef.current) startNewRun();
      },
      // No advertisement once this screen is gone or another run is held.
      () =>
        mountedRef.current &&
        heldRunRef.current.status === "gameOver" &&
        runId(heldRunRef.current) === ended,
    );
  }, [controller, leaveFinishedRun, settleCurrentRun, startNewRun]);

  // Once a run has finished, a normal run loads the advertisement between runs
  // at its start and again a minute into play (retest leftover R3): an earlier
  // attempt that loaded nothing is tried again well before the run is left,
  // since leaving never waits for a load. It never asks the consent form and
  // loads only once the consent answer allows it.
  const adService = useAdService();
  const liveRun = controller.state;
  const warmBetweenRunsAd =
    loaded &&
    loadedRun === "normal" &&
    !held &&
    liveRun.status === "playing" &&
    profile.finishedRuns >= 1
      ? `${runId(liveRun)}:${
          liveRun.lastUpdatedAt - liveRun.startedAt >= BETWEEN_RUNS_AD_RETRY_AFTER_PLAY_MS
        }`
      : null;
  useEffect(() => {
    if (warmBetweenRunsAd === null) return;
    void adService.preloadInterstitial().catch(() => {});
  }, [adService, warmBetweenRunsAd]);

  // A scored try closed by the Daily (its day ended while it sat here) no
  // longer counts, so the screen gives way to Home. A try that ends by being
  // played also clears its date; that one stays for its results.
  const scoredDate = held && !held.practice ? held.date : null;
  const tryDate = daily?.tryDate ?? null;
  const playing = controller.state.status === "playing";
  const seenOpenRef = useRef<string | null>(null);
  useEffect(() => {
    if (scoredDate === null || !playing) {
      return;
    }
    if (tryDate === scoredDate) {
      seenOpenRef.current = scoredDate;
      return;
    }
    if (seenOpenRef.current === scoredDate) {
      seenOpenRef.current = null;
      router.replace("/");
    }
  }, [playing, router, scoredDate, tryDate]);

  // A Daily try gets its own screen state: nothing transient from another run
  // or an earlier try carries over. A normal run keeps one key, as before.
  const viewKey = held ? `${loadedRun}:${held.date}:${controller.state.startedAt}` : "normal";

  if (opened !== true) {
    return null;
  }

  return (
    <GameView
      key={viewKey}
      controller={controller}
      best={bestScoreFor(profile, controller.state)}
      previousBest={bestBeforeRun(bestAtSettlement, profile, controller.state)}
      flushActiveRun={flushActiveRun}
      saveRunCopy={saveRunCopy}
      onRestart={handleRestart}
      onPlayAgain={handlePlayAgain}
      onExit={handleExit}
      onResults={handleResults}
      hints={hints}
    />
  );
}

const styles = StyleSheet.create({
  screen: {
    // Background color is applied inline from the active theme
    // (`theme.appBackground`) on the root View, so no static fallback here —
    // that fallback was a theme bypass masked by the inline override.
    flex: 1,
  },
  safe: {
    flex: 1,
  },
  content: {
    flex: 1,
    paddingHorizontal: spacing.screenPadding,
    paddingVertical: spacing.sm,
    // Keep board/tray/dock as one compact unit. On tall phones the unit is
    // centered in the safe-area remainder rather than leaving an accidental
    // black well below it; internal gaps stay fixed, so drag travel is stable.
    justifyContent: "center",
    alignItems: "stretch",
  },
  boardZone: {
    alignItems: "center",
    justifyContent: "center",
  },
  boardWrapper: {
    alignSelf: "center",
  },
  // A clear gap sets the shelf apart from the board.
  trayZone: {
    justifyContent: "center",
    marginTop: spacing.md,
  },
  shelfEnded: {
    opacity: 0.35,
  },
  runEndLabelLayer: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  runEndLabel: {
    ...typography.labelCaps,
    fontSize: 18,
    letterSpacing: 2,
  },
  actionZone: {
    justifyContent: "center",
    marginTop: spacing.sm,
  },
  hintRow: {
    height: HINT_ROW_HEIGHT,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: spacing.sm,
  },
  hintText: {
    ...typography.buttonText,
    fontSize: 13,
    lineHeight: 18,
    textAlign: "center",
  },
});
