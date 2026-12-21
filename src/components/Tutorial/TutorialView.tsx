import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { BoardGlow } from "../BoardGlow";
import { DragGhost } from "../DragGhost";
import { GameBoard } from "../GameBoard";
import { PieceTray } from "../PieceTray";
import { createInitialGameState } from "../../domain/game";
import type { GameState } from "../../domain/gameTypes";
import type { CellPosition } from "../../domain/placement";
import { getTimerBadgePlacements, type PlacementPreview } from "../../domain/selectors";
import { useEffectiveReducedMotion } from "../../hooks/useEffectiveReducedMotion";
import { useGameController } from "../../hooks/useGameController";
import { useHoverTick } from "../../hooks/useHaptics";
import { usePieceDrag } from "../../hooks/usePieceDrag";
import { cellSizeForBoard, fitBoardSide } from "../../ui/boardGeometry";
import { dragBoardPreview, trayMetrics } from "../../ui/pieceInteraction";
import { tutorialSteps, TUTORIAL_STEP_COUNT } from "../../features/tutorial/tutorialContent";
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
};

/** Same limit as the game screen, so the board does not balloon on tablets. */
const MAX_BOARD_SIZE = 420;
/** Room kept under a board of this size for the piece shelf, on every step, so
 *  the board keeps one size through the whole tutorial. The shelf is sized from
 *  the board's cells, as on the game screen. */
function trayRoom(boardSide: number, width: number): number {
  return trayMetrics(cellSizeForBoard(boardSide), width).shelfHeight + spacing.lg;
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
 *  Uses its own isolated controller for the interactive step, so it can never
 *  touch the persisted active run. Persistence of completion is the caller's
 *  responsibility (onComplete / onSkip). */
export function TutorialView({ onComplete, onSkip, onStepChange, boardSize }: TutorialViewProps) {
  const steps = useMemo(() => tutorialSteps(), []);
  const [index, setIndex] = useState(0);
  const [placed, setPlaced] = useState(false);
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

  // Isolated controller for the interactive first step (never the session one).
  const interactiveInitial = useMemo<GameState>(
    () => ({
      ...createInitialGameState("tutorial", 0),
      grid: steps[0].grid,
      hand: steps[0].interactiveHand ?? [],
    }),
    [steps],
  );
  const controller = useGameController({ initialState: interactiveInitial, now: () => 0 });

  const reducedMotion = useEffectiveReducedMotion();
  const size = boardSize ?? fittedSize;
  const [cellSize, setCellSize] = useState(boardSize ? cellSizeForBoard(boardSize) : 0);
  const controllerRef = useRef(controller);
  useEffect(() => {
    controllerRef.current = controller;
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
  } = usePieceDrag({ controllerRef, locked: false, cellSize, boardSize, onLock: hoverTick });
  const handleCellSizeChange = useCallback(
    (next: number) => {
      noteCellSize(next);
      setCellSize(next);
    },
    [noteCellSize],
  );
  const dragPreview = useMemo(
    () => (drag && dragOrigin ? controller.previewFor(drag.intent, dragOrigin) : null),
    [controller, drag, dragOrigin],
  );

  const interactivePlaced = controller.state.turn > 0;
  const canAdvance = !isInteractive || placed || interactivePlaced;
  const canSkip = index > 0 || placed || interactivePlaced;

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
      if (controller.placeAt(position)) {
        setPlaced(true);
      }
    },
    [controller],
  );

  const handleNext = useCallback(() => {
    if (!canAdvance) {
      return;
    }
    if (isLast) {
      onComplete();
      return;
    }
    setIndex((value) => Math.min(value + 1, steps.length - 1));
  }, [canAdvance, isLast, onComplete, steps.length]);

  const handleBack = useCallback(() => {
    setIndex((value) => Math.max(value - 1, 0));
  }, []);

  const interactiveBadges = useMemo(
    () => getTimerBadgePlacements(controller.state),
    [controller.state],
  );

  const boardGrid = isInteractive ? controller.state.grid : step.grid;
  const boardBadges = isInteractive ? interactiveBadges : step.badges;
  const boardPreview = isInteractive
    ? dragPreview && dragBoardPreview(dragPreview)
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
            style={[styles.boardWrap, { width: size }]}
            testID="tutorial-board"
          >
            <BoardGlow />
            <GameBoard
              grid={boardGrid}
              badges={boardBadges}
              preview={boardPreview}
              previewColorId={isInteractive ? drag?.colorId : undefined}
              boardSize={size}
              onCellPress={isInteractive ? handleCellPress : undefined}
              onCellSizeChange={handleCellSizeChange}
              reducedMotion={reducedMotion}
            />
          </View>

          {isInteractive ? (
            <PieceTray
              hand={controller.state.hand}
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
                {isLast ? "DONE" : "NEXT"}
              </Text>
            </Pressable>
          </View>
        </View>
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
