/* eslint-disable import/first */
/**
 * Playtest finding F13 (2027-01-01): two presses of Defuse's confirm before
 * the screen redraws gave the second defuse free, because "free" was decided
 * from the last drawn state. Freeze and Undo are checked the same way.
 */
import { act, fireEvent } from "@testing-library/react-native";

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
import { createInitialGameState } from "../../src/domain/game";
import type { GameState } from "../../src/domain/gameTypes";
import { createMockAdService } from "../../src/services/ads/MockAdService";
import type { AdService, RewardedPlacement, RewardedResult } from "../../src/services/ads/types";
import { SCREEN_NOW, mountApp } from "../fixtures/screenHarness";

/** A normal run with two fuses on the board and one move to undo. */
function twoFuses(overrides: Partial<GameState> = {}): GameState {
  const base = createInitialGameState("double-taps", SCREEN_NOW);
  const grid = base.grid.map((row) => [...row]);
  const fuse = (id: string, row: number, remainingTurns: number) => {
    grid[row][0] = { kind: "timed", pieceInstanceId: id, colorId: "cyan" };
    return {
      id,
      shapeId: "single",
      remainingTurns,
      placedOnTurn: 1,
      colorId: "cyan" as const,
      core: { row, column: 0 },
    };
  };
  const state: GameState = {
    ...base,
    turn: 2,
    piecesPlaced: 2,
    grid,
    activeTimers: { a: fuse("a", 0, 2), b: fuse("b", 3, 4) },
    ...overrides,
  };
  return { ...state, undo: { ...state, undo: null, turn: 1, piecesPlaced: 1 } };
}

/** Records every reward advertisement asked for; none ever answers. */
function recordingAds() {
  const asked: RewardedPlacement[] = [];
  const ads: AdService = {
    ...createMockAdService(),
    showRewarded: (placement) => {
      asked.push(placement);
      return new Promise<RewardedResult>(() => {});
    },
  };
  return { ads, asked };
}

async function openWith(state: GameState, ads: AdService) {
  const app = await mountApp({ ads });
  await act(async () => {
    app.p().session.startNewRun();
  });
  await act(async () => {
    app.p().session.controller.hydrate(state);
  });
  await app.show(<GameScreen />);
  return app;
}

describe("F13: two presses before the screen redraws", () => {
  it("Defuse's confirm pressed twice gives one free defuse and asks for no advertisement", async () => {
    const { ads, asked } = recordingAds();
    const app = await openWith(twoFuses(), ads);
    await fireEvent.press(app.view.getByTestId("defuse-button"));
    const confirm = await app.view.findByTestId("defuse-confirm-button");
    await act(async () => {
      fireEvent.press(confirm);
      fireEvent.press(confirm);
    });
    expect(app.p().session.controller.state.rewardedDefuseUses).toBe(1);
    expect(asked).toEqual([]);
    await app.view.unmount();
  });

  it("Freeze pressed twice gives one free freeze", async () => {
    const { ads, asked } = recordingAds();
    const app = await openWith(twoFuses(), ads);
    const freeze = app.view.getByTestId("freeze-button");
    await act(async () => {
      fireEvent.press(freeze);
      fireEvent.press(freeze);
    });
    expect(app.p().session.controller.state.rewardedFreezeUses).toBe(1);
    expect(asked).toEqual([]);
    await app.view.unmount();
  });

  it("Undo pressed twice gives one free undo", async () => {
    const { ads, asked } = recordingAds();
    const app = await openWith(twoFuses(), ads);
    const undo = app.view.getByTestId("undo-button");
    await act(async () => {
      fireEvent.press(undo);
      fireEvent.press(undo);
    });
    expect(app.p().session.controller.state.undoUses).toBe(1);
    expect(asked).toEqual([]);
    await app.view.unmount();
  });
});
