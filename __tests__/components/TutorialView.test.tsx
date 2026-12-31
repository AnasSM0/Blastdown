import { act, fireEvent, render, userEvent, waitFor } from "@testing-library/react-native";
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
import { createNoOpAudioService } from "../../src/services/audio";
import { tutorialWrapper } from "../fixtures/tutorialProviders";

function renderTutorial(ui: React.ReactElement, audio?: Parameters<typeof tutorialWrapper>[0]) {
  return render(ui, { wrapper: tutorialWrapper(audio) });
}

describe("TutorialView", () => {
  it("shows step 1 with the exact copy and no Skip until the placement is done", async () => {
    const result = await renderTutorial(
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
    const result = await renderTutorial(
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
    const result = await renderTutorial(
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
    const result = await renderTutorial(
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
    const result = await renderTutorial(<TutorialView onComplete={jest.fn()} onSkip={jest.fn()} />);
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

  it("keeps the shelf inside the play area, under a board box no taller than the board", async () => {
    const result = await renderTutorial(<TutorialView onComplete={jest.fn()} onSkip={jest.fn()} />);
    for (const height of [600, 340]) {
      await act(async () => {
        fireEvent(result.getByTestId("tutorial-play-area"), "layout", {
          nativeEvent: { layout: { x: 0, y: 0, width: 328, height } },
        });
      });
      const box = StyleSheet.flatten(result.getByTestId("tutorial-board").props.style);
      const frame = StyleSheet.flatten(result.getByTestId("board-impulse-frame").props.style);
      const side = Number(box.width);
      // How tall the board's box lays out: its own height when it has one;
      // otherwise a frame of "100%" inside it takes the play area's height,
      // as React Native's layout does on Android; otherwise the board's.
      const boxHeight =
        typeof box.height === "number" ? box.height : frame.height === "100%" ? height : side;
      const shelf = trayMetrics(cellSizeForBoard(side), 328).shelfHeight;
      expect(boxHeight + spacing.lg + shelf).toBeLessThanOrEqual(height);
    }
  });

  it("uses the full width when there is room", async () => {
    const result = await renderTutorial(<TutorialView onComplete={jest.fn()} onSkip={jest.fn()} />);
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
    const result = await renderTutorial(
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
    const result = await renderTutorial(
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
    // Steps 2 and 4 are played: their move is made before NEXT.
    const moves: Record<string, [string, string]> = {
      "Complete a row or column to clear it.": ["tut-2", "cell-3-7"],
      "Clear the numbered block before it reaches zero.": ["tut-4", "cell-5-7"],
    };
    for (const message of messages) {
      await user.press(result.getByTestId("tutorial-next-button"));
      expect(result.getByTestId("tutorial-message")).toHaveTextContent(message);
      const move = moves[message];
      if (move) {
        await user.press(result.getByTestId(`tray-piece-${move[0]}`));
        await user.press(result.getByTestId(move[1]));
      }
    }
    // On the last step the primary button finishes.
    await user.press(result.getByTestId("tutorial-next-button"));
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it("skips (after the placement) via onSkip", async () => {
    const onSkip = jest.fn();
    const user = userEvent.setup();
    const result = await renderTutorial(
      <TutorialView onComplete={jest.fn()} onSkip={onSkip} boardSize={328} />,
    );
    await user.press(result.getByTestId("tray-piece-tut-1"));
    await user.press(result.getByTestId("cell-4-4"));
    await user.press(result.getByTestId("tutorial-skip-button"));
    expect(onSkip).toHaveBeenCalledTimes(1);
  });
});

/** Places step 1's block and moves on to step 2. */
async function toStepTwo(result: Awaited<ReturnType<typeof renderTutorial>>) {
  const user = userEvent.setup();
  await user.press(result.getByTestId("tray-piece-tut-1"));
  await user.press(result.getByTestId("cell-4-4"));
  await user.press(result.getByTestId("tutorial-next-button"));
  return user;
}

function nextDisabled(result: Awaited<ReturnType<typeof renderTutorial>>): boolean {
  return result.getByTestId("tutorial-next-button").props.accessibilityState.disabled;
}

describe("TutorialView played steps", () => {
  it("keeps NEXT off on step 2 until the block is placed on the glowing cell", async () => {
    const result = await renderTutorial(
      <TutorialView onComplete={jest.fn()} onSkip={jest.fn()} boardSize={328} />,
    );
    const user = await toStepTwo(result);
    expect(result.getByTestId("tutorial-message")).toHaveTextContent(
      "Complete a row or column to clear it.",
    );
    expect(nextDisabled(result)).toBe(true);
    expect(result.getByTestId("tray-piece-tut-2")).toBeTruthy();

    await user.press(result.getByTestId("tray-piece-tut-2"));
    await user.press(result.getByTestId("cell-3-7"));

    expect(result.queryByTestId("tray-piece-tut-2")).toBeNull();
    expect(nextDisabled(result)).toBe(false);
  });

  it("leaves the shelf empty once a played step's block is placed, on steps 2 and 4", async () => {
    const result = await renderTutorial(
      <TutorialView onComplete={jest.fn()} onSkip={jest.fn()} boardSize={328} />,
    );
    const user = await toStepTwo(result);
    await user.press(result.getByTestId("tray-piece-tut-2"));
    await user.press(result.getByTestId("cell-3-7"));
    expect(result.queryAllByTestId(/^tray-piece-/)).toHaveLength(0);

    await user.press(result.getByTestId("tutorial-next-button"));
    await user.press(result.getByTestId("tutorial-next-button"));
    await user.press(result.getByTestId("tray-piece-tut-4"));
    await user.press(result.getByTestId("cell-5-7"));
    expect(result.queryAllByTestId(/^tray-piece-/)).toHaveLength(0);
  });

  it("places nothing when the block is tapped onto a cell that is not glowing", async () => {
    const result = await renderTutorial(
      <TutorialView onComplete={jest.fn()} onSkip={jest.fn()} boardSize={328} />,
    );
    const user = await toStepTwo(result);
    await user.press(result.getByTestId("tray-piece-tut-2"));
    await user.press(result.getByTestId("cell-0-0"));

    expect(result.getByTestId("tray-piece-tut-2")).toBeTruthy();
    expect(nextDisabled(result)).toBe(true);
  });

  it("sends a block dropped on a cell that is not glowing back to the shelf, with the does-not-fit sound", async () => {
    const audio = createNoOpAudioService();
    const result = await renderTutorial(
      <TutorialView onComplete={jest.fn()} onSkip={jest.fn()} boardSize={328} />,
      audio,
    );
    await toStepTwo(result);
    await waitFor(() => expect(audio.lifecycleCalls).toContain("preload"));

    await act(() =>
      fireGestureHandler(getByGestureTestId("tray-drag-tut-2"), [{ absoluteX: 24, absoluteY: 78 }]),
    );

    expect(result.getByTestId("tray-piece-tut-2")).toBeTruthy();
    expect(nextDisabled(result)).toBe(true);
    expect(audio.cues.map((request) => request.cue)).toContain("invalidPlacement");
  });

  it("clears the row on step 2 with the game's own sound", async () => {
    const audio = createNoOpAudioService();
    const result = await renderTutorial(
      <TutorialView onComplete={jest.fn()} onSkip={jest.fn()} boardSize={328} />,
      audio,
    );
    const user = await toStepTwo(result);
    await waitFor(() => expect(audio.lifecycleCalls).toContain("preload"));
    await user.press(result.getByTestId("tray-piece-tut-2"));
    await user.press(result.getByTestId("cell-3-7"));

    // The whole row is gone, the placed block with it.
    for (let column = 0; column < 8; column++) {
      expect(result.queryByTestId(`block-3-${column}`)).toBeNull();
    }
    await waitFor(() => expect(audio.cues.map((request) => request.cue)).toContain("clearSingle"));
  });

  it("saves the fuse block on step 4 with the game's DEFUSED word and sound", async () => {
    const audio = createNoOpAudioService();
    const result = await renderTutorial(
      <TutorialView onComplete={jest.fn()} onSkip={jest.fn()} boardSize={328} />,
      audio,
    );
    const user = await toStepTwo(result);
    await user.press(result.getByTestId("tray-piece-tut-2"));
    await user.press(result.getByTestId("cell-3-7"));
    await user.press(result.getByTestId("tutorial-next-button"));
    await user.press(result.getByTestId("tutorial-next-button"));
    expect(result.getByTestId("tutorial-message")).toHaveTextContent(
      "Clear the numbered block before it reaches zero.",
    );
    expect(nextDisabled(result)).toBe(true);

    await user.press(result.getByTestId("tray-piece-tut-4"));
    await user.press(result.getByTestId("cell-5-7"));

    expect(nextDisabled(result)).toBe(false);
    expect(result.getByTestId("praise-text")).toHaveTextContent("DEFUSED");
    await waitFor(() =>
      expect(audio.cues.map((request) => request.cue)).toContain("naturalDefuse"),
    );
  });

  it("shows a played step fresh when the player goes BACK to it, and lets it be played again", async () => {
    const result = await renderTutorial(
      <TutorialView onComplete={jest.fn()} onSkip={jest.fn()} boardSize={328} />,
    );
    const user = await toStepTwo(result);
    await user.press(result.getByTestId("tray-piece-tut-2"));
    await user.press(result.getByTestId("cell-3-7"));
    await user.press(result.getByTestId("tutorial-next-button"));
    await user.press(result.getByTestId("tutorial-back-button"));

    expect(result.getByTestId("tutorial-message")).toHaveTextContent(
      "Complete a row or column to clear it.",
    );
    expect(result.getByTestId("tray-piece-tut-2")).toBeTruthy();
    expect(nextDisabled(result)).toBe(true);
    expect(result.getByTestId("block-3-0")).toBeTruthy();

    await user.press(result.getByTestId("tray-piece-tut-2"));
    await user.press(result.getByTestId("cell-3-7"));
    expect(nextDisabled(result)).toBe(false);
  });

  it("keeps SKIP on screen once step 1 is placed, on every step and after going back", async () => {
    const result = await renderTutorial(
      <TutorialView onComplete={jest.fn()} onSkip={jest.fn()} boardSize={328} />,
    );
    const user = await toStepTwo(result);
    expect(result.getByTestId("tutorial-skip-button")).toBeTruthy();
    await user.press(result.getByTestId("tutorial-back-button"));
    expect(result.getByTestId("tutorial-skip-button")).toBeTruthy();
  });

  it("reports the same step ids in the same order on a straight run through", async () => {
    const onStepChange = jest.fn();
    const result = await renderTutorial(
      <TutorialView
        onComplete={jest.fn()}
        onSkip={jest.fn()}
        onStepChange={onStepChange}
        boardSize={328}
      />,
    );
    const user = await toStepTwo(result);
    await user.press(result.getByTestId("tray-piece-tut-2"));
    await user.press(result.getByTestId("cell-3-7"));
    await user.press(result.getByTestId("tutorial-next-button"));
    await user.press(result.getByTestId("tutorial-next-button"));
    await user.press(result.getByTestId("tray-piece-tut-4"));
    await user.press(result.getByTestId("cell-5-7"));
    await user.press(result.getByTestId("tutorial-next-button"));
    await user.press(result.getByTestId("tutorial-next-button"));

    expect(onStepChange.mock.calls.map(([id]) => id)).toEqual([2, 3, 4, 5, 6]);
  });

  it("names its last button DONE, or what the screen asks for", async () => {
    const walk = async (finishLabel?: string) => {
      const result = await renderTutorial(
        <TutorialView
          onComplete={jest.fn()}
          onSkip={jest.fn()}
          boardSize={328}
          finishLabel={finishLabel}
        />,
      );
      const user = await toStepTwo(result);
      await user.press(result.getByTestId("tray-piece-tut-2"));
      await user.press(result.getByTestId("cell-3-7"));
      await user.press(result.getByTestId("tutorial-next-button"));
      await user.press(result.getByTestId("tutorial-next-button"));
      await user.press(result.getByTestId("tray-piece-tut-4"));
      await user.press(result.getByTestId("cell-5-7"));
      await user.press(result.getByTestId("tutorial-next-button"));
      await user.press(result.getByTestId("tutorial-next-button"));
      return result.getByTestId("tutorial-next-button");
    };
    expect(await walk()).toHaveTextContent("DONE");
    expect(await walk("PLAY")).toHaveTextContent("PLAY");
  });
});
