/* eslint-disable import/first */
/**
 * Device playtest findings 8 and 9 (planner items D5 and D6, 2027-01-01).
 * Android Back on a question closes that question: on the "Defuse this
 * piece?" card it opened Pause on top of the card, and on Home's new-game
 * question it left the app.
 */
import { act, fireEvent } from "@testing-library/react-native";
import { BackHandler } from "react-native";

jest.mock("expo-router", () => ({
  useRouter: () => ({
    replace: jest.fn(),
    push: jest.fn(),
    back: jest.fn(),
    navigate: jest.fn(),
    canGoBack: () => true,
  }),
  useFocusEffect: () => {},
}));

import GameScreen from "../../app/game";
import HomeScreen from "../../app/index";
import { createInitialGameState } from "../../src/domain/game";
import type { GameState } from "../../src/domain/gameTypes";
import { createMockAdService } from "../../src/services/ads/MockAdService";
import type { AdService, RewardedResult } from "../../src/services/ads/types";
import { SCREEN_NOW, mountApp } from "../fixtures/screenHarness";

type Handler = () => boolean | null | undefined;
let handlers: Handler[] = [];
let backSpy: jest.SpyInstance;

beforeEach(() => {
  handlers = [];
  backSpy = jest.spyOn(BackHandler, "addEventListener").mockImplementation((_event, handler) => {
    const entry = handler as Handler;
    handlers.push(entry);
    return {
      remove: jest.fn(() => {
        handlers = handlers.filter((item) => item !== entry);
      }),
    };
  });
});
afterEach(() => backSpy.mockRestore());

/** Android Back: the newest handler first, until one takes it. Returns
 *  whether the app kept it (false: Android leaves the app). */
function pressBack(): boolean {
  for (const handler of [...handlers].reverse()) {
    if (handler()) return true;
  }
  return false;
}

function withFuse(): GameState {
  const base = createInitialGameState("back-on-questions", SCREEN_NOW);
  const grid = base.grid.map((row) => [...row]);
  grid[0][0] = { kind: "timed", pieceInstanceId: "a", colorId: "cyan" };
  return {
    ...base,
    turn: 1,
    piecesPlaced: 1,
    grid,
    activeTimers: {
      a: {
        id: "a",
        shapeId: "single",
        remainingTurns: 3,
        placedOnTurn: 1,
        colorId: "cyan",
        core: { row: 0, column: 0 },
      },
    },
  };
}

describe("D5: Back on the Defuse card", () => {
  it("closes the card and does not open Pause", async () => {
    const app = await mountApp();
    await act(async () => {
      app.p().session.startNewRun();
    });
    await act(async () => {
      app.p().session.controller.hydrate(withFuse());
    });
    await app.show(<GameScreen />);
    await fireEvent.press(app.view.getByTestId("defuse-button"));
    expect(app.view.queryByTestId("defuse-confirm")).not.toBeNull();

    let kept = false;
    await act(async () => {
      kept = pressBack();
    });
    expect(kept).toBe(true);
    expect(app.view.queryByTestId("defuse-confirm")).toBeNull();
    expect(app.view.queryByTestId("pause-overlay")).toBeNull();
    expect(app.p().session.controller.state.rewardedDefuseUses).toBe(0);
    await app.view.unmount();
  });
});

describe("D6: Back on Home's new-game question", () => {
  it("closes the question and keeps the saved run", async () => {
    const app = await mountApp({ run: withFuse() });
    await app.show(<HomeScreen />);
    expect(app.p().session.canContinue).toBe(true);
    await fireEvent.press(app.view.getByTestId("play-button"));
    expect(app.view.queryByTestId("new-game-confirm")).not.toBeNull();

    let kept = false;
    await act(async () => {
      kept = pressBack();
    });
    expect(kept).toBe(true);
    expect(app.view.queryByTestId("new-game-confirm")).toBeNull();
    expect(app.p().session.canContinue).toBe(true);
    await app.view.unmount();
  });
});

// Second review of the device items, M1: while Defuse's advertisement is being
// asked for, Back does not close the card (its CANCEL is off then too).
describe("D5 follow-up: Back while Defuse's advertisement is out", () => {
  it("keeps the card", async () => {
    const ads: AdService = {
      ...createMockAdService(),
      showRewarded: () => new Promise<RewardedResult>(() => {}),
    };
    const app = await mountApp({ ads });
    await act(async () => {
      app.p().session.startNewRun();
    });
    await act(async () => {
      app.p().session.controller.hydrate({ ...withFuse(), rewardedDefuseUses: 1 });
    });
    await app.show(<GameScreen />);
    await fireEvent.press(app.view.getByTestId("defuse-button"));
    await fireEvent.press(await app.view.findByTestId("defuse-confirm-button"));
    await act(async () => {});
    let kept = false;
    await act(async () => {
      kept = pressBack();
    });
    expect(kept).toBe(true);
    expect(app.view.queryByTestId("defuse-confirm")).not.toBeNull();
    await app.view.unmount();
  });
});
