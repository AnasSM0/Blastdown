import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
import * as Haptics from "expo-haptics";
import { Animated, DeviceEventEmitter, StyleSheet } from "react-native";
import { State } from "react-native-gesture-handler";
import { getByGestureTestId } from "react-native-gesture-handler/jest-utils";

import { GameScreenContent } from "../../app/game";
import { createInitialGameState } from "../../src/domain/game";
import type { GameState, GridCell as Cell } from "../../src/domain/gameTypes";
import { getShapeById } from "../../src/domain/shapes";
import { createNoOpAudioService } from "../../src/services/audio/NoOpAudioService";
import {
  BOARD_CONTENT_INSET,
  cellSizeForBoard,
  fingerPointForDragOrigin,
  type Point,
} from "../../src/ui/boardGeometry";
import { DRAG_GHOST_OPACITY, dragLiftForCell } from "../../src/ui/pieceInteraction";
import { blockSurface } from "../../src/ui/blockSurface";
import { spacing } from "../../src/ui/theme";
import { blockColor, resolveTheme } from "../../src/ui/themes";
import { DRAG_GHOST_OVER_BOARD_OPACITY, HOVER_TICK_MIN_GAP_MS } from "../../src/config/drag";

const NOW = 1_752_800_000_000;
const BOARD = 328;
const CELL = cellSizeForBoard(BOARD);
const LAYOUT = {
  contentLeft: BOARD_CONTENT_INSET,
  contentTop: BOARD_CONTENT_INSET,
  cellSize: CELL,
  pitch: CELL + spacing.gridGutter,
  size: 8,
};
/** Below the board: no cell under the piece. */
const OFF_BOARD: Point = { x: 160, y: 640 };

/** Where the finger is when the piece's first block sits over this cell,
 *  nudged a little off the cell's exact middle. */
function over(shapeId: string, row: number, column: number, nudge = 6): Point {
  const cells = getShapeById(shapeId)?.cells ?? [];
  const bounds = {
    maxRow: Math.max(...cells.map((cell) => cell.row)),
    maxColumn: Math.max(...cells.map((cell) => cell.column)),
  };
  const point = fingerPointForDragOrigin({ row, column }, bounds, dragLiftForCell(CELL), LAYOUT);
  return { x: point.x + nudge, y: point.y + nudge };
}

/** Row 0 is one block short of clearing; (3,3) is taken. */
function guidanceState(): GameState {
  const grid = Array.from({ length: 8 }, () =>
    Array.from({ length: 8 }, (): Cell => ({ kind: "empty" })),
  );
  for (let column = 1; column < 8; column++) {
    grid[0][column] = { kind: "normal", colorId: "purple" };
  }
  grid[3][3] = { kind: "normal", colorId: "amber" };
  return {
    ...createInitialGameState("drag-guidance", NOW),
    grid,
    hand: [
      { handId: "dot", shapeId: "single", colorId: "cyan", live: true },
      { handId: "bar", shapeId: "line2h", colorId: "pink", live: true },
    ],
  };
}

function options() {
  return {
    seed: "drag-guidance",
    now: () => NOW,
    nextSeed: () => "restart",
    initialState: guidanceState(),
  };
}

async function hold(handId: string) {
  const gesture = getByGestureTestId(`tray-drag-${handId}`);
  const at = (point: Point) => ({
    handlerTag: gesture.handlerTag,
    numberOfPointers: 1,
    absoluteX: point.x,
    absoluteY: point.y,
    x: 20,
    y: 20,
    translationX: 0,
    translationY: 0,
    velocityX: 0,
    velocityY: 0,
  });
  await act(() => {
    DeviceEventEmitter.emit("onGestureHandlerStateChange", {
      ...at(OFF_BOARD),
      state: State.BEGAN,
      oldState: State.UNDETERMINED,
    });
    DeviceEventEmitter.emit("onGestureHandlerStateChange", {
      ...at(OFF_BOARD),
      state: State.ACTIVE,
      oldState: State.BEGAN,
    });
  });
  return {
    move: (point: Point) =>
      act(() => {
        DeviceEventEmitter.emit("onGestureHandlerEvent", { ...at(point), state: State.ACTIVE });
      }),
    release: (point: Point) =>
      act(() => {
        DeviceEventEmitter.emit("onGestureHandlerStateChange", {
          ...at(point),
          state: State.END,
          oldState: State.ACTIVE,
        });
      }),
  };
}

type View = Awaited<ReturnType<typeof render>>;

const THEME = resolveTheme(undefined);
/** How a good landing in this piece colour is filled. */
const fillOf = (colorId: string) =>
  blockSurface(THEME, blockColor(THEME, colorId), "previewValid").fill;

/** The board cells drawn as a landing, with how they are filled. */
function shadow(view: View) {
  return view.queryAllByTestId(/^preview-/).map((node) => {
    const [, state, row, column] = /^preview-(\w+)-(\d)-(\d)$/.exec(node.props.testID) ?? [];
    const style = StyleSheet.flatten(node.props.style) as { backgroundColor?: string };
    return { at: `${row},${column}`, state, fill: style.backgroundColor };
  });
}

describe("drag guidance", () => {
  const audio = createNoOpAudioService();
  let tick: jest.SpyInstance;
  let place: jest.SpyInstance;

  beforeEach(() => {
    jest.useFakeTimers();
    audio.reset();
    tick = jest.spyOn(Haptics, "impactAsync");
    place = jest.spyOn(Animated.ValueXY.prototype, "setValue");
  });
  afterEach(() => {
    tick.mockRestore();
    place.mockRestore();
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  async function open() {
    const view = await render(
      <GameScreenContent controllerOptions={options()} boardSize={BOARD} audioService={audio} />,
    );
    await waitFor(() => expect(audio.musicCalls).toContain("start"));
    return view;
  }

  /** Lets the minimum gap between ticks pass. */
  const later = () => act(() => jest.advanceTimersByTime(HOVER_TICK_MIN_GAP_MS + 5));

  it("lets the held block follow the finger, not the cell", async () => {
    await open();
    const drag = await hold("dot");
    const finger = over("single", 5, 5);
    await drag.move(finger);
    expect(place.mock.calls.at(-1)?.[0]).toEqual({ x: finger.x, y: finger.y });
  });

  it("lets the landing show through the held block over the grid", async () => {
    const view = await open();
    const drag = await hold("dot");
    const held = () =>
      (
        StyleSheet.flatten(view.getByTestId("drag-ghost-block-0-0").props.style) as {
          opacity?: number;
        }
      ).opacity;
    await drag.move(OFF_BOARD);
    expect(held()).toBe(DRAG_GHOST_OPACITY);
    await drag.move(over("single", 5, 5));
    expect(held()).toBe(DRAG_GHOST_OVER_BOARD_OPACITY);
  });

  it("draws the landing in the piece's colour on the cells it will fill", async () => {
    const view = await open();
    const drag = await hold("bar");
    await drag.move(over("line2h", 5, 2));
    expect(shadow(view)).toEqual([
      { at: "5,2", state: "valid", fill: fillOf("pink") },
      { at: "5,3", state: "valid", fill: fillOf("pink") },
    ]);
  });

  it("lights the lanes that would clear together with the landing", async () => {
    const view = await open();
    const drag = await hold("dot");
    await drag.move(over("single", 0, 0));
    expect(shadow(view)).toEqual([{ at: "0,0", state: "valid", fill: fillOf("cyan") }]);
    expect(view.getByTestId("preclear-row-0")).toBeTruthy();
  });

  it("draws no landing where the block does not fit, nor off the edge", async () => {
    const view = await open();
    const drag = await hold("bar");
    await drag.move(over("line2h", 3, 2));
    expect(shadow(view)).toEqual([]);
    await drag.move(over("line2h", 6, 7));
    expect(shadow(view)).toEqual([]);
    expect(view.getAllByTestId(/^drag-ghost-bad-/)).toHaveLength(2);
  });

  it("lands exactly where the landing showed", async () => {
    const view = await open();
    const drag = await hold("bar");
    const finger = over("line2h", 6, 1);
    await drag.move(finger);
    expect(shadow(view).map((cell) => cell.at)).toEqual(["6,1", "6,2"]);
    await drag.release(finger);
    const filled = view
      .queryAllByTestId(/^block-6-\d$/)
      .map((node) => String(node.props.testID).replace("block-", "").replace("-", ","));
    expect(filled).toEqual(["6,1", "6,2"]);
  });

  it("ticks once for each new spot where the block fits, and makes no sound", async () => {
    await open();
    const drag = await hold("dot");
    tick.mockClear();
    const cues = audio.cues.length;

    await drag.move(over("single", 5, 5));
    expect(tick).toHaveBeenCalledTimes(1);
    await later();
    await drag.move(over("single", 5, 5, 9));
    expect(tick).toHaveBeenCalledTimes(1);
    await later();
    await drag.move(over("single", 3, 3));
    expect(tick).toHaveBeenCalledTimes(1);
    await later();
    await drag.move(over("single", 6, 6));
    expect(tick).toHaveBeenCalledTimes(2);
    await later();
    await drag.move(OFF_BOARD);
    expect(tick).toHaveBeenCalledTimes(2);
    await later();
    await drag.move(over("single", 6, 6));
    expect(tick).toHaveBeenCalledTimes(3);
    expect(tick).toHaveBeenLastCalledWith(Haptics.ImpactFeedbackStyle.Light);
    expect(audio.cues.length).toBe(cues);
  });

  it("gives one tick for two new spots inside the minimum gap", async () => {
    await open();
    const drag = await hold("dot");
    tick.mockClear();
    await drag.move(over("single", 5, 5));
    await drag.move(over("single", 6, 6));
    expect(tick).toHaveBeenCalledTimes(1);
    await later();
    await drag.move(over("single", 7, 7));
    expect(tick).toHaveBeenCalledTimes(2);
  });

  it("does not tick with Haptics off", async () => {
    const view = await open();
    await fireEvent.press(view.getByTestId("pause-button"));
    await fireEvent(view.getByTestId("toggle-haptics"), "valueChange", false);
    await fireEvent.press(view.getByTestId("resume-button"));
    const drag = await hold("dot");
    tick.mockClear();
    await drag.move(over("single", 5, 5));
    await later();
    await drag.move(over("single", 6, 6));
    expect(tick).not.toHaveBeenCalled();
  });
});
