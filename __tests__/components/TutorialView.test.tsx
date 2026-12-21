import { act, fireEvent, render, userEvent } from "@testing-library/react-native";
import { DeviceEventEmitter, StyleSheet } from "react-native";
import { State } from "react-native-gesture-handler";
import { fireGestureHandler, getByGestureTestId } from "react-native-gesture-handler/jest-utils";

import { TutorialView } from "../../src/components/Tutorial";
import { tutorialSteps } from "../../src/features/tutorial/tutorialContent";
import { blockSurface } from "../../src/ui/blockSurface";
import { blockColor, resolveTheme } from "../../src/ui/themes";
import { cellSizeForBoard } from "../../src/ui/boardGeometry";
import { trayMetrics } from "../../src/ui/pieceInteraction";
import { spacing } from "../../src/ui/theme";

describe("TutorialView", () => {
  it("shows step 1 with the exact copy and no Skip until the placement is done", async () => {
    const result = await render(
      <TutorialView onComplete={jest.fn()} onSkip={jest.fn()} boardSize={328} />,
    );
    expect(result.getByTestId("tutorial-message")).toHaveTextContent(
      "Drag a block onto the board.",
    );
    expect(result.queryByTestId("tutorial-skip-button")).toBeNull();
    expect(result.getByTestId("reactor-background")).toBeTruthy();
    // Next is disabled until the player places the block.
    expect(result.getByTestId("tutorial-next-button").props.accessibilityState.disabled).toBe(true);
  });

  it("places a block that is dragged onto the board", async () => {
    const result = await render(
      <TutorialView onComplete={jest.fn()} onSkip={jest.fn()} boardSize={328} />,
    );
    const piece = result.getAllByTestId(/^tray-piece-/)[0];
    const handId = String(piece.props.testID).replace("tray-piece-", "");

    await act(() =>
      fireGestureHandler(getByGestureTestId(`tray-drag-${handId}`), [
        { absoluteX: 24, absoluteY: 78 },
      ]),
    );

    expect(result.queryByTestId(`tray-piece-${handId}`)).toBeNull();
    expect(result.getByTestId("tutorial-next-button").props.accessibilityState.disabled).toBe(
      false,
    );
  });

  it("shows where the held block will land, in its own colour, as in the game", async () => {
    const result = await render(
      <TutorialView onComplete={jest.fn()} onSkip={jest.fn()} boardSize={328} />,
    );
    const tray = result.getAllByTestId(/^tray-piece-/)[0];
    const handId = String(tray.props.testID).replace("tray-piece-", "");
    const piece = tutorialSteps()[0].interactiveHand?.find((held) => held.handId === handId);
    const gesture = getByGestureTestId(`tray-drag-${handId}`);
    const at = (absoluteX: number, absoluteY: number) => ({
      handlerTag: gesture.handlerTag,
      numberOfPointers: 1,
      absoluteX,
      absoluteY,
      x: 20,
      y: 20,
      translationX: 0,
      translationY: 0,
      velocityX: 0,
      velocityY: 0,
    });
    await act(() => {
      DeviceEventEmitter.emit("onGestureHandlerStateChange", {
        ...at(160, 640),
        state: State.BEGAN,
        oldState: State.UNDETERMINED,
      });
      DeviceEventEmitter.emit("onGestureHandlerStateChange", {
        ...at(160, 640),
        state: State.ACTIVE,
        oldState: State.BEGAN,
      });
      DeviceEventEmitter.emit("onGestureHandlerEvent", { ...at(24, 78), state: State.ACTIVE });
    });

    const landing = result.queryAllByTestId(/^preview-/);
    expect(landing.length).toBeGreaterThan(0);
    const theme = resolveTheme(undefined);
    const fill = blockSurface(theme, blockColor(theme, piece?.colorId ?? ""), "previewValid").fill;
    for (const cell of landing) {
      expect(String(cell.props.testID)).toMatch(/^preview-valid-/);
      expect(StyleSheet.flatten(cell.props.style).backgroundColor).toBe(fill);
    }
  });

  it("puts a block back in the tray when it is dropped off the board", async () => {
    const result = await render(
      <TutorialView onComplete={jest.fn()} onSkip={jest.fn()} boardSize={328} />,
    );
    const piece = result.getAllByTestId(/^tray-piece-/)[0];
    const handId = String(piece.props.testID).replace("tray-piece-", "");

    await act(() =>
      fireGestureHandler(getByGestureTestId(`tray-drag-${handId}`), [
        { absoluteX: 900, absoluteY: 900 },
      ]),
    );

    expect(result.getByTestId(`tray-piece-${handId}`)).toBeTruthy();
    expect(result.getByTestId("tutorial-next-button").props.accessibilityState.disabled).toBe(true);
  });

  it("shrinks the board on a short screen so the buttons stay on it, and never jumps back", async () => {
    const result = await render(<TutorialView onComplete={jest.fn()} onSkip={jest.fn()} />);
    const room = async (height: number) => {
      await act(async () => {
        fireEvent(result.getByTestId("tutorial-play-area"), "layout", {
          nativeEvent: { layout: { x: 0, y: 0, width: 328, height } },
        });
      });
      const { width } = StyleSheet.flatten(result.getByTestId("tutorial-board").props.style);
      return Number(width);
    };
    const short = await room(340);
    expect(short).toBeGreaterThan(200);
    // The shelf, sized from this board's own cells, still fits under it.
    const shelf = trayMetrics(cellSizeForBoard(short), 328).shelfHeight;
    expect(short + shelf + spacing.lg).toBeLessThanOrEqual(340);
    // The hint goes away after the first placement and leaves more room.
    expect(await room(400)).toBe(short);
  });

  it("uses the full width when there is room", async () => {
    const result = await render(<TutorialView onComplete={jest.fn()} onSkip={jest.fn()} />);
    await act(async () => {
      fireEvent(result.getByTestId("tutorial-play-area"), "layout", {
        nativeEvent: { layout: { x: 0, y: 0, width: 328, height: 600 } },
      });
    });
    const { width } = StyleSheet.flatten(result.getByTestId("tutorial-board").props.style);
    expect(width).toBe(328);
  });

  it("enables Next and Skip after the instructional placement, then advances", async () => {
    const user = userEvent.setup();
    const result = await render(
      <TutorialView onComplete={jest.fn()} onSkip={jest.fn()} boardSize={328} />,
    );

    await user.press(result.getByTestId("tray-piece-tut-1"));
    await user.press(result.getByTestId("cell-4-4"));

    expect(result.getByTestId("tutorial-skip-button")).toBeTruthy();
    expect(result.getByTestId("tutorial-next-button").props.accessibilityState.disabled).toBe(
      false,
    );

    await user.press(result.getByTestId("tutorial-next-button"));
    expect(result.getByTestId("tutorial-message")).toHaveTextContent(
      "Complete a row or column to clear it.",
    );
  });

  it("walks all six steps and finishes on Done", async () => {
    const onComplete = jest.fn();
    const user = userEvent.setup();
    const result = await render(
      <TutorialView onComplete={onComplete} onSkip={jest.fn()} boardSize={328} />,
    );

    await user.press(result.getByTestId("tray-piece-tut-1"));
    await user.press(result.getByTestId("cell-4-4"));

    const messages = [
      "Complete a row or column to clear it.",
      "Some blocks carry a fuse.",
      "Clear the numbered block before it reaches zero.",
      "Expired pieces create rubble.",
      "Complete its row or column to repair the board.",
    ];
    for (const message of messages) {
      await user.press(result.getByTestId("tutorial-next-button"));
      expect(result.getByTestId("tutorial-message")).toHaveTextContent(message);
    }
    // On the last step the primary button finishes.
    await user.press(result.getByTestId("tutorial-next-button"));
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it("skips (after the placement) via onSkip", async () => {
    const onSkip = jest.fn();
    const user = userEvent.setup();
    const result = await render(
      <TutorialView onComplete={jest.fn()} onSkip={onSkip} boardSize={328} />,
    );
    await user.press(result.getByTestId("tray-piece-tut-1"));
    await user.press(result.getByTestId("cell-4-4"));
    await user.press(result.getByTestId("tutorial-skip-button"));
    expect(onSkip).toHaveBeenCalledTimes(1);
  });
});
