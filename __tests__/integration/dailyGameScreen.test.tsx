/* eslint-disable import/first */
import { act, fireEvent, render, waitFor } from "@testing-library/react-native";

const mockReplace = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({
    push: jest.fn(),
    replace: mockReplace,
    back: jest.fn(),
    navigate: jest.fn(),
    canGoBack: () => false,
  }),
  useFocusEffect: () => undefined,
}));

import GameScreen, { GameScreenContent } from "../../app/game";
import { dailyPuzzleFor } from "../../src/domain/daily/dailyPuzzle";
import { createDailyGameState, createInitialGameState, placePiece } from "../../src/domain/game";
import type { GameState } from "../../src/domain/gameTypes";
import { createMockAdService } from "../../src/services/ads/MockAdService";
import { STORAGE_KEYS } from "../../src/services/storage/keys";
import { defaultDaily } from "../../src/services/storage/schemas";
import { DEC_22_10H, HOUR, makeHarness, mountRoute } from "../fixtures/daily/dailyHarness";
import { legalMoves, playOut } from "../fixtures/daily/dailyTestPlayer";

type View = Awaited<ReturnType<typeof render>>;

const DATE = "2026-12-22";

function dailyStart(practice = false): GameState {
  return createDailyGameState(dailyPuzzleFor(DATE), practice, DEC_22_10H);
}

/** Place first legal moves until `done` holds. */
function advance(state: GameState, done: (state: GameState) => boolean): GameState {
  let current = state;
  let now = current.lastUpdatedAt;
  while (!done(current) && current.status === "playing") {
    const move = legalMoves(current)[0];
    current = placePiece(current, move.handId, move, ++now).state;
  }
  return current;
}

const withFuse = (state: GameState) => Object.keys(state.activeTimers).length > 0;

async function renderState(state: GameState, ads = createMockAdService()) {
  const view = await render(
    <GameScreenContent
      controllerOptions={{ initialState: state }}
      boardSize={328}
      adService={ads}
    />,
  );
  return { view, ads };
}

/** Every text and accessibility label inside the power-up bar, in order. */
function barText(view: View): string[] {
  const texts: string[] = [];
  const walk = (node: unknown) => {
    if (!node) return;
    if (typeof node === "string") {
      texts.push(node);
      return;
    }
    if (Array.isArray(node)) {
      node.forEach(walk);
      return;
    }
    const element = node as {
      props?: { testID?: string; accessibilityLabel?: string; accessibilityHint?: string };
      children?: unknown[];
    };
    if (element.props?.accessibilityLabel) {
      texts.push(
        `[${element.props.testID ?? ""}:${element.props.accessibilityLabel}|${
          element.props.accessibilityHint ?? ""
        }]`,
      );
    }
    (element.children ?? []).forEach(walk);
  };
  walk(view.getByTestId("rewarded-action-bar"));
  return texts;
}

beforeEach(() => {
  mockReplace.mockClear();
});

describe("A Daily on the game screen", () => {
  it("shows no AD mark at any power-up state", async () => {
    const start = dailyStart();
    const fused = advance(start, withFuse);
    const spent = { ...fused, rewardedFreezeUses: 1, rewardedDefuseUses: 1, undoUses: 1 };
    for (const state of [start, fused, spent]) {
      const { view } = await renderState(state);
      expect(view.queryByText("AD")).toBeNull();
      expect(barText(view).join(" ")).not.toMatch(/ad\b/i);
      await view.unmount();
    }
  });

  it("captions read FREE while a power-up is unused, USED once spent", async () => {
    const caption = (view: View, id: string) =>
      view.getByTestId(`${id}-button-caption`).props.children;
    const fused = advance(dailyStart(), withFuse);
    const { view } = await renderState(fused);
    expect(["freeze", "defuse", "undo"].map((id) => caption(view, id))).toEqual([
      "FREE",
      "FREE",
      "FREE",
    ]);
    await view.unmount();
    const spent = { ...fused, rewardedFreezeUses: 1, rewardedDefuseUses: 1, undoUses: 1 };
    const again = await renderState(spent);
    expect(["freeze", "defuse", "undo"].map((id) => caption(again.view, id))).toEqual([
      "USED",
      "USED",
      "USED",
    ]);
  });

  it("Freeze applies without showing an advertisement", async () => {
    const { view, ads } = await renderState(advance(dailyStart(), withFuse));
    await act(async () => {
      await fireEvent.press(view.getByTestId("freeze-button"));
    });
    await waitFor(() => expect(view.getByTestId("freeze-moves-label")).toBeTruthy());
    expect(ads.shown).toEqual([]);
  });

  it("Defuse asks without an advertisement and applies without one", async () => {
    const { view, ads } = await renderState(advance(dailyStart(), withFuse));
    await act(async () => {
      await fireEvent.press(view.getByTestId("defuse-button"));
    });
    expect(view.queryByText(/watch/i)).toBeNull();
    await act(async () => {
      await fireEvent.press(view.getByTestId("defuse-confirm-button"));
    });
    await waitFor(() => expect(view.queryByTestId("defuse-confirm")).toBeNull());
    expect(ads.shown).toEqual([]);
  });

  it("the header counts the pieces down from 33 to 0", async () => {
    const start = dailyStart();
    const first = await renderState(start);
    expect(first.view.getByTestId("goal-target").props.children).toBe("33 LEFT");
    await first.view.unmount();
    const five = advance(start, (state) => state.piecesPlaced === 5);
    const middle = await renderState(five);
    expect(middle.view.getByTestId("goal-target").props.children).toBe("28 LEFT");
    await middle.view.unmount();
    const finished = playOut(start, { prefer: "first", powerUps: false }).state;
    expect(finished.hand).toHaveLength(0);
    const last = await renderState(finished);
    expect(last.view.getByTestId("goal-target").props.children).toBe("0 LEFT");
  });

  it("the header names the Daily and its date where BEST is, and PRACTICE for a practice try", async () => {
    const scored = await renderState(dailyStart());
    expect(scored.view.getByTestId("hud-side-label").props.children).toBe("DAILY");
    expect(scored.view.getByTestId("best-value").props.children).toBe("22 Dec");
    await scored.view.unmount();
    const practice = await renderState(dailyStart(true));
    expect(practice.view.getByTestId("hud-side-label").props.children).toBe("PRACTICE");
    expect(practice.view.getByTestId("best-value").props.children).toBe("22 Dec");
  });

  it("a version 2 try that places every piece shows its first star as it ends", async () => {
    const start = createDailyGameState(dailyPuzzleFor("2026-12-29"), false, DEC_22_10H);
    const finished = playOut(start, { prefer: "first", powerUps: false }).state;
    expect(finished.hand).toHaveLength(0);
    const { view } = await renderState({ ...finished, score: 2_000 });
    expect(view.getAllByTestId("goal-star-on")).toHaveLength(1);
  });

  it("a version 1 try that places every piece below the first target shows no star", async () => {
    const finished = playOut(dailyStart(), { prefer: "first", powerUps: false }).state;
    expect(finished.hand).toHaveLength(0);
    const { view } = await renderState({ ...finished, score: 2_000 });
    expect(view.queryAllByTestId("goal-star-on")).toHaveLength(0);
  });

  it("stars use the Daily's own targets", async () => {
    const start = dailyStart();
    // The normal targets would give one star here; the Daily's give two.
    const { view } = await renderState({ ...start, score: 2_950 });
    expect(view.getAllByTestId("goal-star-on")).toHaveLength(2);
  });
});

describe("A normal run on the game screen", () => {
  it("shows its power-up labels, with the first Freeze and Defuse free", async () => {
    const fresh = await renderState(createInitialGameState("probe-seed", 1_000));
    expect(barText(fresh.view)).toEqual([
      "[freeze-button:Freeze fuses for one move, 3 left|Not available right now]",
      "❄",
      "FREEZE",
      "NO FUSE",
      "[defuse-button:Defuse the lowest-timer piece, 2 left|Not available right now]",
      "⚡",
      "DEFUSE",
      "NO FUSE",
      "[undo-button:Undo the last move, free|Not available right now]",
      "↶",
      "UNDO",
      "NO MOVE",
    ]);
    await fresh.view.unmount();
    const fused = await renderState(advance(createInitialGameState("probe-seed", 1_000), withFuse));
    expect(barText(fused.view)).toEqual([
      "[freeze-button:Freeze fuses for one move, 3 left|]",
      "❄",
      "FREEZE",
      "FREE",
      "[defuse-button:Defuse the lowest-timer piece, 2 left|]",
      "⚡",
      "DEFUSE",
      "FREE",
      "[undo-button:Undo the last move, free|]",
      "↶",
      "UNDO",
      "FREE",
    ]);
    await fused.view.unmount();
    const fusedState = advance(createInitialGameState("probe-seed", 1_000), withFuse);
    const spent = await renderState({
      ...fusedState,
      rewardedFreezeUses: 1,
      rewardedDefuseUses: 1,
    });
    expect(barText(spent.view).slice(0, 10)).toEqual([
      "[freeze-button:Freeze fuses for one move, 2 left|Watch a rewarded ad to use this]",
      "❄",
      "FREEZE",
      "2 LEFT",
      "AD",
      "[defuse-button:Defuse the lowest-timer piece, 1 left|Watch a rewarded ad to use this]",
      "⚡",
      "DEFUSE",
      "1 LEFT",
      "AD",
    ]);
  });
});

describe("The Daily game route", () => {
  async function openTry(kind: "daily" | "practice", harness = makeHarness()) {
    if (kind === "practice") {
      // Practice needs today's puzzle done first.
      harness.storage.seed(
        STORAGE_KEYS.daily,
        JSON.stringify({
          ...defaultDaily(),
          results: { [DATE]: { score: 2000, stars: 0, finished: true, allPlaced: true } },
          streak: {
            count: 1,
            lastFinishedDate: DATE,
            longest: 1,
            bridgedThrough: null,
            held: null,
          },
        }),
      );
    }
    const mounted = await mountRoute(harness, GameScreen);
    await act(async () => {
      const opened =
        kind === "daily"
          ? await mounted.refs.session!.openDaily()
          : await mounted.refs.session!.openPractice();
      expect(opened).toBe(true);
    });
    await mounted.show();
    await waitFor(() => expect(mounted.view.getByTestId("score-header")).toBeTruthy());
    return { ...mounted, harness };
  }

  async function playToEnd(refs: Awaited<ReturnType<typeof openTry>>["refs"]) {
    const moves = playOut(refs.session!.controller.state, {
      prefer: "first",
      powerUps: false,
    }).moves;
    for (const move of moves) {
      await act(async () => {
        refs.session!.controller.place(move.handId, move);
      });
    }
    expect(refs.session!.controller.state.status).toBe("gameOver");
  }

  it("a finished scored try shows SEE RESULTS, no END RUN, and opens the Daily results", async () => {
    const { view, refs } = await openTry("daily");
    await playToEnd(refs);
    await waitFor(() => expect(view.getByTestId("daily-results-button")).toBeTruthy());
    expect(view.queryByTestId("end-run-button")).toBeNull();
    // A Daily keeps its own ending: the normal run's panel never shows.
    expect(view.getByTestId("game-over-overlay")).toBeTruthy();
    expect(view.queryByTestId("run-end-label")).toBeNull();
    await new Promise((resolve) => setTimeout(resolve, 900));
    expect(view.queryByTestId("run-end-panel")).toBeNull();
    await act(async () => {
      await fireEvent.press(view.getByTestId("daily-results-button"));
    });
    expect(mockReplace).toHaveBeenCalledWith("/daily-results");
  });

  it("a finished practice try keeps END RUN, which opens the Daily results", async () => {
    const { view, refs } = await openTry("practice");
    await playToEnd(refs);
    await waitFor(() => expect(view.getByTestId("end-run-button")).toBeTruthy());
    await act(async () => {
      await fireEvent.press(view.getByTestId("end-run-button"));
    });
    expect(mockReplace).toHaveBeenCalledWith("/daily-results");
  });

  it("the pause menu has no restart in a scored try", async () => {
    const { view } = await openTry("daily");
    await act(async () => {
      await fireEvent.press(view.getByTestId("pause-button"));
    });
    expect(view.getByTestId("pause-overlay")).toBeTruthy();
    expect(view.queryByTestId("pause-restart-button")).toBeNull();
    expect(view.getByTestId("pause-home-button")).toBeTruthy();
  });

  it("restart in practice starts a fresh practice try, not a normal run", async () => {
    const { view, refs } = await openTry("practice");
    await act(async () => {
      const move = legalMoves(refs.session!.controller.state)[0];
      refs.session!.controller.place(move.handId, move);
    });
    await act(async () => {
      await fireEvent.press(view.getByTestId("pause-button"));
    });
    await act(async () => {
      await fireEvent.press(view.getByTestId("pause-restart-button"));
    });
    await act(async () => {
      await fireEvent.press(view.getByTestId("restart-confirm-button"));
    });
    await waitFor(() => expect(refs.session!.controller.state.piecesPlaced).toBe(0));
    expect(refs.session!.loaded).toBe("practice");
    expect(refs.session!.controller.state.daily?.practice).toBe(true);
  });

  it("leaves for Home when the held try expires", async () => {
    const { refs, harness } = await openTry("daily");
    harness.clock.reading = {
      ...harness.clock.reading,
      wallMs: DEC_22_10H + 42 * HOUR,
      uptimeMs: (harness.clock.reading.uptimeMs ?? 0) + 42 * HOUR,
      netMs: DEC_22_10H + 42 * HOUR,
    };
    await act(async () => {
      await refs.daily!.refresh();
    });
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/"));
  });

  it("stays while the date is in doubt", async () => {
    const { refs, harness } = await openTry("daily");
    harness.clock.reading = {
      ...harness.clock.reading,
      wallMs: DEC_22_10H + 42 * HOUR,
      uptimeMs: null,
      netMs: null,
    };
    await act(async () => {
      await refs.daily!.refresh();
    });
    expect(mockReplace).not.toHaveBeenCalledWith("/");
  });

  it("does not leave for Home when the try finishes and its date clears", async () => {
    const { view, refs } = await openTry("daily");
    await playToEnd(refs);
    await waitFor(() => expect(refs.daily!.tryDate).toBeNull());
    await waitFor(() => expect(view.getByTestId("daily-results-button")).toBeTruthy());
    expect(mockReplace).not.toHaveBeenCalledWith("/");
  });

  it("writes nothing to the profile while a Daily is played", async () => {
    const { refs, harness } = await openTry("daily");
    const before = harness.storage.store.get(STORAGE_KEYS.profile);
    await playToEnd(refs);
    await waitFor(() => expect(refs.daily!.tryDate).toBeNull());
    expect(harness.storage.store.get(STORAGE_KEYS.profile)).toBe(before);
  });
});
