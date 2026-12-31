import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { BoardGlow } from "../BoardGlow";
import { BoardImpulseFrame } from "../BoardImpulseFrame";
import { DragGhost } from "../DragGhost";
import { GameBoard } from "../GameBoard";
import { PieceTray } from "../PieceTray";
import { PraiseOverlay } from "../PraiseOverlay";
import { CandyStage, HAS_CANDY_STAGE } from "../effects/CandyStage";
import { EffectStack } from "../effects/EffectStack";
import type { GameEvent } from "../../domain/events";
import { createInitialGameState } from "../../domain/game";
import type { GameState, HandPiece } from "../../domain/gameTypes";
import type { CellPosition } from "../../domain/placement";
import {
  getTimerBadgePlacements,
  presentationTurn,
  type PlacementPreview,
} from "../../domain/selectors";
import { useCandyScene } from "../../hooks/useCandyScene";
import { useCandyStageReady } from "../../hooks/useCandyStageReady";
import { useEffectiveReducedMotion } from "../../hooks/useEffectiveReducedMotion";
import { useEventAnimator } from "../../hooks/useEventAnimator";
import { useGameController } from "../../hooks/useGameController";
import { useGameFeedback } from "../../hooks/useGameFeedback";
import { useHoverTick } from "../../hooks/useHaptics";
import { usePieceDrag, type PieceDragController } from "../../hooks/usePieceDrag";
import { usePraiseCelebration } from "../../hooks/usePraiseCelebration";
import { CINEMATIC_RENDERER } from "../../rendering/boardRenderer";
import type { SemanticFeedbackCue } from "../../services/feedback";
import { cellSizeForBoard, fitBoardSide } from "../../ui/boardGeometry";
import { cueDelayMs } from "../../ui/effects/candy";
import { dragBoardPreview, trayMetrics } from "../../ui/pieceInteraction";
import {
  tutorialSteps,
  TUTORIAL_STEP_COUNT,
  type TutorialStep,
} from "../../features/tutorial/tutorialContent";
import { colors, radius, spacing, typography } from "../../ui/theme";
import { ReactorBackground } from "../ReactorBackground";

type TutorialViewProps = {
  /** Called when the player reaches the end and finishes the tutorial. */
  onComplete: () => void;
  /** Called when the player skips (allowed only after the step-1 placement). */
  onSkip: () => void;
  /** Optional: notified with the step id whenever the player moves to a new
   *  step (not on first mount — the initial view is covered by tutorial_start).
   *  Used for analytics; the view works fine without it. */
  onStepChange?: (stepId: number) => void;
  /** Test seam: fixed board size, since onLayout doesn't fire in tests. */
  boardSize?: number;
  /** The last step's button. "PLAY" for a first-time player, whose first run
   *  it starts. */
  finishLabel?: string;
};

/** Same limit as the game screen, so the board does not balloon on tablets. */
const MAX_BOARD_SIZE = 420;
/** Room kept under a board of this size for the piece shelf, on every step, so
 *  the board keeps one size through the whole tutorial. The shelf is sized from
 *  the board's cells, as on the game screen. */
function trayRoom(boardSide: number, width: number): number {
  return trayMetrics(cellSizeForBoard(boardSide), width).shelfHeight + spacing.lg;
}

const NO_EVENTS: readonly GameEvent[] = [];
const NO_PIECES: readonly HandPiece[] = [];
const NO_CELLS: readonly number[] = [];
/** The tutorial never ends a run, so no turn in it is a new best. */
const NO_BEST = Number.MAX_SAFE_INTEGER;

/** A step's own board, hand and fuse timers, as a fresh run state. */
function stateFor(step: TutorialStep): GameState {
  return {
    ...createInitialGameState("tutorial", 0),
    grid: step.grid,
    hand: step.interactiveHand ?? [],
    activeTimers: step.activeTimers ?? {},
  };
}

/** Whether a piece may land with its origin here. A played step with target
 *  cells takes them only; this is the tutorial screen's rule, not the game's. */
function onTarget(step: TutorialStep, origin: CellPosition): boolean {
  return (
    step.targetCells === undefined ||
    step.targetCells.some((cell) => cell.row === origin.row && cell.column === origin.column)
  );
}

/** Highlight is drawn by reusing the board's valid-preview treatment. */
function highlightPreview(cells: readonly CellPosition[]): PlacementPreview | null {
  if (cells.length === 0) {
    return null;
  }
  return {
    valid: true,
    cells: [...cells],
    conflictCells: [],
    clear: { rows: [], columns: [], cells: [], intersections: [] },
  };
}

/** First-run onboarding over the real board and components (never screenshots).
 *  Uses its own isolated controller for the played steps, so it can never
 *  touch the persisted active run. Each step is loaded into it fresh when the
 *  step is entered, and a played step's turn plays the game's own effects,
 *  praise word and sounds. Persistence of completion is the caller's
 *  responsibility (onComplete / onSkip). */
export function TutorialView({
  onComplete,
  onSkip,
  onStepChange,
  boardSize,
  finishLabel = "DONE",
}: TutorialViewProps) {
  const steps = useMemo(() => tutorialSteps(), []);
  const [index, setIndex] = useState(0);
  // Counts step entries. A step entered again is a new scene for the effects,
  // so a turn made there is never taken for one already shown.
  const [entry, setEntry] = useState(0);
  // SKIP appears once step 1's block has been placed, and stays.
  const [skipUnlocked, setSkipUnlocked] = useState(false);
  // The board takes what the text and buttons leave free, so NEXT stays on the
  // screen of a short phone with large text. It only ever gets smaller: the text
  // changes from step to step and the board must not jump with it.
  const [fittedSize, setFittedSize] = useState<number | undefined>(undefined);
  const [playWidth, setPlayWidth] = useState<number | undefined>(undefined);
  const handlePlayAreaLayout = useCallback((event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setPlayWidth(width);
    const next = fitBoardSide({ width, height }, (side) => trayRoom(side, width), MAX_BOARD_SIZE);
    if (next > 0) {
      setFittedSize((current) => (current === undefined ? next : Math.min(current, next)));
    }
  }, []);

  const step = steps[index];

  // Notify on step changes only (skip the initial mount, covered by
  // tutorial_start). Read the callback through a ref so it never re-fires.
  const onStepChangeRef = useRef(onStepChange);
  useEffect(() => {
    onStepChangeRef.current = onStepChange;
  });
  const firstStepRef = useRef(true);
  useEffect(() => {
    if (firstStepRef.current) {
      firstStepRef.current = false;
      return;
    }
    onStepChangeRef.current?.(steps[index].id);
  }, [index, steps]);
  const isInteractive = step.interactiveHand !== undefined;
  const isLast = index === steps.length - 1;

  // Isolated controller for the played steps (never the session one).
  const firstState = useMemo<GameState>(() => stateFor(steps[0]), [steps]);
  const controller = useGameController({ initialState: firstState, now: () => 0 });
  const { state, lastEvents } = controller;
  // Every step is loaded fresh on entry, so a move made here is this visit's.
  const stepPlayed = isInteractive && state.turn > 0;
  // A step that teaches one move is over once that move is made: the game's
  // own refill (which may hold a fuse) is not shown and takes no move.
  const stepDone = stepPlayed && step.targetCells !== undefined;
  if (stepPlayed && !skipUnlocked) {
    setSkipUnlocked(true);
  }

  const reducedMotion = useEffectiveReducedMotion();
  const size = boardSize ?? fittedSize;
  const [cellSize, setCellSize] = useState(boardSize ? cellSizeForBoard(boardSize) : 0);

  // The game screen's own effect layer, praise and sounds, driven by this
  // controller's turns.
  const turn = presentationTurn(state);
  const stageReady = useCandyStageReady();
  const onStage = HAS_CANDY_STAGE && stageReady && !CINEMATIC_RENDERER && !reducedMotion;
  const animator = useEventAnimator({
    turn,
    events: lastEvents,
    grid: state.grid,
    hand: state.hand,
    reducedMotion,
    turnEffects: !onStage,
  });
  const scene = useCandyScene({
    enabled: onStage,
    sessionGeneration: entry,
    turn,
    grid: state.grid,
    hand: state.hand,
    timers: state.activeTimers,
    events: lastEvents,
    combo: state.combo,
    goal: null,
  });
  const cueDelay = useCallback((cue: SemanticFeedbackCue) => cueDelayMs(scene, cue), [scene]);
  const {
    current: activePraise,
    complete: completePraise,
    reset: resetPraise,
  } = usePraiseCelebration({ turn, events: onStage ? NO_EVENTS : lastEvents });
  const feedback = useGameFeedback({
    sessionGeneration: entry,
    turn,
    events: lastEvents,
    status: state.status,
    paused: false,
    combo: state.combo,
    score: state.score,
    previousBest: NO_BEST,
    cueDelay,
    music: false,
  });
  const placement = useMemo(() => {
    const event = lastEvents.find((candidate) => candidate.type === "piecePlaced");
    return event && event.type === "piecePlaced"
      ? { cells: event.cells, nonce: `${entry}:${turn}` }
      : { cells: [] as CellPosition[], nonce: undefined };
  }, [entry, lastEvents, turn]);

  // The drag reads the controller through this, with the step's target cells
  // applied: elsewhere the piece does not fit and goes back to the shelf.
  const guarded = useMemo<PieceDragController>(
    () => ({
      state: controller.state,
      createPlacementIntent: controller.createPlacementIntent,
      clearSelection: controller.clearSelection,
      place: (intent, origin) =>
        !stepDone && onTarget(step, origin) && controller.place(intent, origin),
      previewFor: (intent, origin) => {
        const preview = controller.previewFor(intent, origin);
        return preview && !onTarget(step, origin) ? { ...preview, valid: false } : preview;
      },
    }),
    [controller, step, stepDone],
  );
  const controllerRef = useRef(guarded);
  useEffect(() => {
    controllerRef.current = guarded;
  });
  // The same drag as the game screen, so the first thing a player learns is the
  // real gesture. Tapping the block and then the board still works.
  const hoverTick = useHoverTick();
  const {
    boardRef,
    ghostRef,
    drag,
    dragOrigin,
    returning,
    clearDrag,
    noteCellSize,
    onDragStart,
    onDragMove,
    onDragEnd,
    onDragCancel,
  } = usePieceDrag({
    controllerRef,
    locked: false,
    cellSize,
    boardSize,
    onLock: hoverTick,
    onRejected: () => feedback.emit("invalidPlacement"),
  });
  const handleCellSizeChange = useCallback(
    (next: number) => {
      noteCellSize(next);
      setCellSize(next);
    },
    [noteCellSize],
  );
  const dragPreview = useMemo(
    () => (drag && dragOrigin ? guarded.previewFor(drag.intent, dragOrigin) : null),
    [guarded, drag, dragOrigin],
  );

  const canAdvance = !isInteractive || stepPlayed;
  const canSkip = index > 0 || skipUnlocked;

  const handleSelect = useCallback(
    (handId: string) => {
      controller.selectPiece(handId);
    },
    [controller],
  );

  const handleCellPress = useCallback(
    (position: CellPosition) => {
      if (controller.selectedHandId === null) {
        return;
      }
      if (stepDone || !onTarget(step, position) || !controller.placeAt(position)) {
        feedback.emit("invalidPlacement");
      }
    },
    [controller, feedback, step, stepDone],
  );

  // Entering a step loads it fresh and ends whatever the last one was showing.
  const enterStep = useCallback(
    (next: number) => {
      controller.hydrate(stateFor(steps[next]));
      animator.reset();
      resetPraise();
      clearDrag();
      setEntry((value) => value + 1);
      setIndex(next);
    },
    [animator, clearDrag, controller, resetPraise, steps],
  );

  const handleNext = useCallback(() => {
    if (!canAdvance) {
      return;
    }
    if (isLast) {
      onComplete();
      return;
    }
    enterStep(Math.min(index + 1, steps.length - 1));
  }, [canAdvance, enterStep, index, isLast, onComplete, steps.length]);

  const handleBack = useCallback(() => {
    if (index > 0) {
      enterStep(index - 1);
    }
  }, [enterStep, index]);

  const interactiveBadges = useMemo(() => getTimerBadgePlacements(state), [state]);

  const boardGrid = isInteractive ? state.grid : step.grid;
  const boardBadges = isInteractive ? interactiveBadges : step.badges;
  // A played step glows where its block goes until the move is made; while a
  // block is held, the board shows where it would land instead.
  const boardPreview = isInteractive
    ? dragPreview
      ? dragBoardPreview(dragPreview)
      : stepPlayed
        ? null
        : highlightPreview(step.highlightCells)
    : highlightPreview(step.highlightCells);

  return (
    <View style={styles.screen} testID="tutorial-screen">
      <ReactorBackground />
      <SafeAreaView style={styles.safe} edges={["top", "bottom", "left", "right"]}>
        <View style={styles.header}>
          <Text
            style={styles.progress}
            accessibilityLabel={`Step ${step.id} of ${TUTORIAL_STEP_COUNT}`}
          >
            {`STEP ${step.id} / ${TUTORIAL_STEP_COUNT}`}
          </Text>
          {canSkip ? (
            <Pressable
              onPress={onSkip}
              accessibilityRole="button"
              accessibilityLabel="Skip tutorial"
              style={styles.skipButton}
              hitSlop={8}
              testID="tutorial-skip-button"
            >
              <Text style={styles.skipText}>SKIP</Text>
            </Pressable>
          ) : (
            <View style={styles.skipSpacer} />
          )}
        </View>

        <View style={styles.playArea} onLayout={handlePlayAreaLayout} testID="tutorial-play-area">
          <View
            ref={boardRef}
            collapsable={false}
            // As tall as the board, as on the game screen: the impulse frame
            // inside is "100%" tall and would otherwise fill the play area and
            // push the shelf out of it, under the panel.
            style={[styles.boardWrap, { width: size, height: size }]}
            testID="tutorial-board"
          >
            <BoardGlow />
            <BoardImpulseFrame impulse={animator.boardImpulse} reducedMotion={reducedMotion}>
              <GameBoard
                grid={boardGrid}
                badges={boardBadges}
                preview={boardPreview}
                previewColorId={isInteractive ? drag?.colorId : undefined}
                boardSize={size}
                onCellPress={isInteractive ? handleCellPress : undefined}
                onCellSizeChange={handleCellSizeChange}
                placedCells={onStage ? undefined : placement.cells}
                placementNonce={placement.nonce}
                reducedMotion={reducedMotion}
              />
              <EffectStack
                sequences={animator.sequences}
                cellSize={cellSize}
                reducedMotion={reducedMotion}
                onStarted={animator.startedDrawing}
              />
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

          {isInteractive ? (
            <PieceTray
              hand={stepDone ? NO_PIECES : state.hand}
              selectedHandId={controller.selectedHandId}
              onSelect={handleSelect}
              onDragStart={onDragStart}
              onDragMove={onDragMove}
              onDragEnd={onDragEnd}
              onDragCancel={onDragCancel}
              draggingHandId={drag?.handId ?? null}
              reducedMotion={reducedMotion}
              boardCellSize={cellSize || undefined}
              availableWidth={playWidth}
            />
          ) : null}
        </View>

        <View style={styles.panel}>
          <Text
            style={styles.message}
            accessibilityHint={step.accessibilityHint}
            testID="tutorial-message"
          >
            {step.message}
          </Text>
          {isInteractive && !canAdvance ? (
            <Text style={styles.action} testID="tutorial-action-hint">
              Drag the block onto the board. Tapping it, then a cell, works too.
            </Text>
          ) : null}

          <View style={styles.controls}>
            <Pressable
              onPress={handleBack}
              disabled={index === 0}
              accessibilityRole="button"
              accessibilityLabel="Previous step"
              accessibilityState={{ disabled: index === 0 }}
              style={[styles.navButton, index === 0 && styles.navDisabled]}
              testID="tutorial-back-button"
            >
              <Text style={styles.navText}>BACK</Text>
            </Pressable>
            <Pressable
              onPress={handleNext}
              disabled={!canAdvance}
              accessibilityRole="button"
              accessibilityLabel={isLast ? "Finish tutorial" : "Next step"}
              accessibilityState={{ disabled: !canAdvance }}
              style={[styles.navButton, styles.navPrimary, !canAdvance && styles.navDisabled]}
              testID="tutorial-next-button"
            >
              <Text style={[styles.navText, styles.navPrimaryText]}>
                {isLast ? finishLabel : "NEXT"}
              </Text>
            </Pressable>
          </View>
        </View>
        {onStage ? <CandyStage scene={scene} session={entry} cut={0} ready={NO_CELLS} /> : null}
      </SafeAreaView>
      {drag && cellSize > 0 ? (
        <DragGhost
          key={drag.id}
          ref={ghostRef}
          shapeId={drag.shapeId}
          colorId={drag.colorId}
          cellSize={cellSize}
          initialX={drag.startX}
          initialY={drag.startY}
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

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.appBackground,
  },
  safe: {
    flex: 1,
    paddingHorizontal: spacing.screenPadding,
    gap: spacing.lg,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: spacing.md,
  },
  progress: {
    ...typography.labelCaps,
    color: colors.onSurfaceVariant,
    letterSpacing: 2,
  },
  skipButton: {
    minWidth: 44,
    minHeight: 44,
    alignItems: "flex-end",
    justifyContent: "center",
  },
  skipSpacer: {
    width: 44,
    height: 44,
  },
  skipText: {
    ...typography.buttonText,
    color: colors.onSurfaceVariant,
  },
  playArea: {
    flex: 1,
    gap: spacing.lg,
  },
  boardWrap: {
    alignItems: "center",
    alignSelf: "center",
  },
  panel: {
    position: "relative",
    backgroundColor: colors.surfaceBg,
    borderColor: colors.outlineVariant,
    borderWidth: 1,
    borderRadius: radius.panel,
    padding: spacing.lg,
    gap: spacing.md,
    marginBottom: spacing.lg,
  },
  message: {
    ...typography.body,
    color: colors.onSurface,
    fontSize: 18,
    textAlign: "center",
  },
  action: {
    ...typography.labelCaps,
    color: colors.accent,
    textAlign: "center",
    textTransform: "none",
  },
  controls: {
    flexDirection: "row",
    gap: spacing.md,
  },
  navButton: {
    flex: 1,
    minHeight: 48,
    borderRadius: radius.button,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    alignItems: "center",
    justifyContent: "center",
  },
  navPrimary: {
    borderColor: colors.accent,
    backgroundColor: colors.accent,
  },
  navDisabled: {
    opacity: 0.4,
  },
  navText: {
    ...typography.buttonText,
    color: colors.onSurface,
  },
  navPrimaryText: {
    color: colors.onAccent,
  },
});
