import { act, fireEvent, render, waitFor } from "@testing-library/react-native";

import { GameScreenContent } from "../../app/game";
import { createInitialGameState } from "../../src/domain/game";
import type { GameState, GridCell } from "../../src/domain/gameTypes";
import { createNoOpAudioService } from "../../src/services/audio";
import { useEffectiveReducedMotion } from "../../src/hooks/useEffectiveReducedMotion";
import { candyStageState } from "../../modules/candy-stage";

jest.mock("../../modules/candy-stage", () => {
  const { createElement } = jest.requireActual("react");
  const { View } = jest.requireActual("react-native");
  return {
    CandyStageNative: (props: object) => createElement(View, { ...props, testID: "stage" }),
    candyStageState: jest.fn(() => "ready"),
  };
});
jest.mock("../../src/hooks/useEffectiveReducedMotion", () => ({
  useEffectiveReducedMotion: jest.fn(() => false),
}));
const reducedMotion = jest.mocked(useEffectiveReducedMotion);
const stageState = jest.mocked(candyStageState);

const NOW = 1_752_800_000_000;

/** One single away from clearing row 0, with a second single to follow. */
function clearingState(score = 0): GameState {
  const grid = Array.from({ length: 8 }, () =>
    Array.from({ length: 8 }, (): GridCell => ({ kind: "empty" })),
  );
  for (let column = 1; column < 8; column++) {
    grid[0][column] = { kind: "normal", colorId: "cyan" };
  }
  return {
    ...createInitialGameState("candy-seed", NOW),
    grid,
    score,
    hand: [
      { handId: "h-clear", shapeId: "single", colorId: "amber", live: false },
      { handId: "h-next", shapeId: "single", colorId: "purple", live: false },
    ],
  };
}

async function game(initialState: GameState) {
  const audio = createNoOpAudioService();
  const result = await render(
    <GameScreenContent
      controllerOptions={{
        seed: "candy-seed",
        now: () => NOW,
        nextSeed: () => "again",
        initialState,
      }}
      boardSize={328}
      audioService={audio}
    />,
  );
  await waitFor(() => expect(result.getByTestId("stage")).toBeTruthy());
  const place = async (handId: string, cell: string) => {
    await fireEvent.press(result.getByTestId(`tray-piece-${handId}`));
    await fireEvent.press(result.getByTestId(`cell-${cell}`));
  };
  const scene = () => result.getByTestId("stage").props.scene;
  const cues = () => audio.cues.map((cue) => cue.cue);
  return { result, place, scene, cues };
}

const wait = (ms: number) => act(async () => jest.advanceTimersByTime(ms));

describe("the game with the candy stage", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    reducedMotion.mockReturnValue(false);
    stageState.mockReturnValue("ready");
  });
  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  it("gives the stage one scene a turn and leaves the older effects out", async () => {
    const { result, place, scene } = await game(clearingState());
    expect(scene()).toBeNull();

    await place("h-clear", "0-0");
    const first = scene();
    expect(first.numbers.length).toBeGreaterThan(0);
    expect(JSON.parse(first.text).words[0].lines[0].text).toBe("NICE");
    expect(result.queryByTestId("effects-layer")).toBeNull();
    expect(result.queryByTestId("praise-overlay")).toBeNull();

    await place("h-next", "5-5");
    expect(scene().id).not.toBe(first.id);
    expect(result.getAllByTestId("stage")).toHaveLength(1);
  });

  it("says the words to a screen reader", async () => {
    const { result, place } = await game(clearingState());
    await place("h-clear", "0-0");
    expect(result.getByTestId("candy-words").props.children).toBe("NICE");
  });

  it("counts when the points arrive and lands on the exact score", async () => {
    const { result, place } = await game(clearingState());
    await place("h-clear", "0-0");
    const score = () => result.getByTestId("score-value");
    expect(score().props.accessibilityLabel).toBe("Score 126");
    await wait(300);
    expect(score().props.children).toBe("0");
    // A second piece lands before the points of the first have arrived.
    await place("h-next", "5-5");
    await wait(60);
    expect(score().props.children).toBe("0");
    await wait(2_000);
    expect(score().props.children).toBe("127");
  });

  it("holds the goal row until the star has landed", async () => {
    const { result, place } = await game(clearingState(950));
    await place("h-clear", "0-0");
    expect(result.queryAllByTestId("goal-star-on")).toHaveLength(0);
    expect(result.getByTestId("goal-target").props.children).toBe("1,000");
    await wait(3_000);
    expect(result.getAllByTestId("goal-star-on")).toHaveLength(1);
    expect(result.getByTestId("goal-target").props.children).toBe("3,000");
  });

  it("plays the sound as the blocks pop, not as the piece lands", async () => {
    const { place, cues } = await game(clearingState());
    await wait(0);
    await place("h-clear", "0-0");
    const before = cues();
    expect(before).not.toContain("clearSingle");
    await wait(60);
    expect(cues()).toContain("clearSingle");
  });

  it("drops a waiting sound when the player pauses", async () => {
    const { result, place, cues } = await game(clearingState());
    await place("h-clear", "0-0");
    await fireEvent.press(result.getByTestId("pause-button"));
    await wait(1_000);
    expect(cues()).not.toContain("clearSingle");
  });

  it("does not play a finished turn again when reduced motion is switched on and off", async () => {
    const { result, place, scene } = await game(clearingState());
    await place("h-clear", "0-0");
    expect(scene()).not.toBeNull();
    await wait(3_000);

    // The pause menu's switch, on and then off again.
    reducedMotion.mockReturnValue(true);
    await result.rerender(
      <GameScreenContent
        controllerOptions={{ seed: "candy-seed", now: () => NOW, nextSeed: () => "again" }}
        boardSize={328}
        audioService={createNoOpAudioService()}
      />,
    );
    expect(result.queryByTestId("stage")).toBeNull();
    reducedMotion.mockReturnValue(false);
    await result.rerender(
      <GameScreenContent
        controllerOptions={{ seed: "candy-seed", now: () => NOW, nextSeed: () => "again" }}
        boardSize={328}
        audioService={createNoOpAudioService()}
      />,
    );

    expect(scene()).toBeNull();
  });

  it("keeps the calm effects and words under reduced motion", async () => {
    reducedMotion.mockReturnValue(true);
    const audio = createNoOpAudioService();
    const result = await render(
      <GameScreenContent
        controllerOptions={{
          seed: "candy-seed",
          now: () => NOW,
          nextSeed: () => "again",
          initialState: clearingState(),
        }}
        boardSize={328}
        audioService={audio}
      />,
    );
    await fireEvent.press(result.getByTestId("tray-piece-h-clear"));
    await fireEvent.press(result.getByTestId("cell-0-0"));
    expect(result.queryByTestId("stage")).toBeNull();
    expect(result.getByTestId("effects-layer")).toBeTruthy();
    expect(result.getByTestId("praise-overlay")).toBeTruthy();
    expect(result.getByTestId("score-value").props.children).toBe("126");
  });

  const bare = (audio = createNoOpAudioService()) =>
    render(
      <GameScreenContent
        controllerOptions={{
          seed: "candy-seed",
          now: () => NOW,
          nextSeed: () => "again",
          initialState: clearingState(),
        }}
        boardSize={328}
        audioService={audio}
      />,
    );

  it("shows a turn with the older effects, and its sound at once, while the stage is not ready", async () => {
    stageState.mockReturnValue("loading");
    const audio = createNoOpAudioService();
    const result = await bare(audio);
    await fireEvent.press(result.getByTestId("tray-piece-h-clear"));
    await fireEvent.press(result.getByTestId("cell-0-0"));

    expect(result.queryByTestId("stage")).toBeNull();
    expect(result.getByTestId("effects-layer")).toBeTruthy();
    expect(result.getByTestId("praise-overlay")).toBeTruthy();
    expect(audio.cues.map((cue) => cue.cue)).toContain("clearSingle");
    await wait(2_000);
    expect(result.getByTestId("score-value").props.children).toBe("126");
  });

  it("moves to the stage once its pictures are loaded, without replaying the last turn", async () => {
    stageState.mockReturnValue("loading");
    const result = await bare();
    await fireEvent.press(result.getByTestId("tray-piece-h-clear"));
    await fireEvent.press(result.getByTestId("cell-0-0"));

    stageState.mockReturnValue("ready");
    await wait(400);
    expect(result.getByTestId("stage").props.scene).toBeNull();

    await fireEvent.press(result.getByTestId("tray-piece-h-next"));
    await fireEvent.press(result.getByTestId("cell-5-5"));
    expect(result.getByTestId("stage").props.scene.numbers.length).toBeGreaterThan(0);
  });

  it("stays on the older effects, and stops asking, when the stage could not load", async () => {
    stageState.mockReturnValue("failed");
    const result = await bare();
    const asked = stageState.mock.calls.length;
    await wait(2_000);

    expect(stageState.mock.calls.length).toBe(asked);
    await fireEvent.press(result.getByTestId("tray-piece-h-clear"));
    await fireEvent.press(result.getByTestId("cell-0-0"));
    expect(result.queryByTestId("stage")).toBeNull();
    expect(result.getByTestId("effects-layer")).toBeTruthy();
  });

  it("tells the stage which blocks are about to clear", async () => {
    const { result } = await game(clearingState());
    const ready = () => result.getByTestId("stage").props.ready;
    expect(ready()).toEqual([]);
    await fireEvent.press(result.getByTestId("tray-piece-h-clear"));
    await fireEvent(result.getByTestId("cell-0-0"), "pressIn");
    // The blocks of row 0; its empty first cell has nothing to move.
    expect(ready()).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it("names the places the stage has to find", async () => {
    const { result } = await game(clearingState());
    const ids: string[] = [];
    const walk = (node: ReturnType<typeof result.toJSON>) => {
      for (const one of Array.isArray(node) ? node : [node]) {
        if (one && typeof one !== "string") {
          if (typeof one.props.nativeID === "string") ids.push(one.props.nativeID);
          one.children?.forEach((child: unknown) =>
            walk(child as ReturnType<typeof result.toJSON>),
          );
        }
      }
    };
    walk(result.toJSON());
    expect(ids).toEqual(
      expect.arrayContaining([
        "candy-frame",
        "candy-board",
        "candy-cell-0-0",
        "candy-cell-7-7",
        "candy-score",
        "candy-star0",
        "candy-star1",
        "candy-star2",
      ]),
    );
  });

  it("tells the stage to stop the undone move's scene", async () => {
    const { result, place } = await game(clearingState());
    await place("h-clear", "0-0");
    const before = result.getByTestId("stage").props.cut;
    await fireEvent.press(result.getByTestId("undo-button"));
    expect(result.getByTestId("stage").props.cut).not.toBe(before);
  });

  it("drops a waiting sound when the move is undone", async () => {
    const { result, place, cues } = await game(clearingState());
    await wait(0);
    await place("h-clear", "0-0");
    await fireEvent.press(result.getByTestId("undo-button"));
    await wait(1_000);
    expect(cues()).not.toContain("clearSingle");
  });
});
