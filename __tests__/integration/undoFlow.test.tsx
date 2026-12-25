import { fireEvent, render, waitFor } from "@testing-library/react-native";

import { GameScreenContent } from "../../app/game";
import { createInitialGameState } from "../../src/domain/game";
import type { GameState, GridCell } from "../../src/domain/gameTypes";
import { createMockAdService } from "../../src/services/ads/MockAdService";
import type { AdService } from "../../src/services/ads/types";
import { createMemoryAnalyticsService, type AnalyticsService } from "../../src/services/analytics";
import { createNoOpAudioService, type AudioService } from "../../src/services/audio";

const NOW = 1_752_800_000_000;

/** A live run with three plain singles in hand and an empty board. */
function singlesRun(): GameState {
  const grid: GridCell[][] = Array.from({ length: 8 }, () =>
    Array.from({ length: 8 }, (): GridCell => ({ kind: "empty" })),
  );
  return {
    ...createInitialGameState("undo-flow", NOW),
    grid,
    hand: [
      { handId: "h1", shapeId: "single", colorId: "amber", live: false },
      { handId: "h2", shapeId: "single", colorId: "green", live: false },
      { handId: "h3", shapeId: "single", colorId: "cyan", live: false },
    ],
  };
}

async function renderRun(adService: AdService, audio: AudioService, analytics?: AnalyticsService) {
  const result = await render(
    <GameScreenContent
      controllerOptions={{ seed: "undo-flow", now: () => NOW, initialState: singlesRun() }}
      boardSize={328}
      adService={adService}
      audioService={audio}
      analytics={analytics}
    />,
  );
  await waitFor(() => expect(result.getByTestId("undo-button")).toBeTruthy());
  return result;
}

async function place(
  result: Awaited<ReturnType<typeof renderRun>>,
  handId: string,
  cell: string,
): Promise<void> {
  await fireEvent.press(result.getByTestId(`tray-piece-${handId}`));
  await fireEvent.press(result.getByTestId(cell));
}

describe("Undo on the game screen", () => {
  it("has nothing to undo before the first move", async () => {
    const result = await renderRun(createMockAdService(), createNoOpAudioService());
    expect(result.getByTestId("undo-button").props.accessibilityState.disabled).toBe(true);
    expect(result.getByTestId("undo-button-caption")).toHaveTextContent("NO MOVE");
  });

  it("takes back the move for free the first time, with no ad", async () => {
    const ads = createMockAdService();
    const audio = createNoOpAudioService();
    const result = await renderRun(ads, audio);
    await place(result, "h1", "cell-5-5");
    expect(result.queryByTestId("tray-piece-h1")).toBeNull();
    expect(result.getByTestId("undo-button-caption")).toHaveTextContent("FREE");

    await fireEvent.press(result.getByTestId("undo-button"));

    expect(result.getByTestId("tray-piece-h1")).toBeTruthy();
    expect(ads.shown).toEqual([]);
    expect(audio.cues.some(({ cue }) => cue === "undoApplied")).toBe(true);
    // One step only.
    expect(result.getByTestId("undo-button").props.accessibilityState.disabled).toBe(true);
  });

  it("plays the next move's sound after an undo, not skipping it as already heard", async () => {
    const audio = createNoOpAudioService();
    const result = await renderRun(createMockAdService(), audio);
    await waitFor(() => expect(audio.musicCalls).toContain("start"));
    await place(result, "h1", "cell-5-5");
    await fireEvent.press(result.getByTestId("undo-button"));
    await place(result, "h1", "cell-5-5");

    const placements = audio.cues.filter(({ cue }) => cue === "validPlacement");
    expect(placements).toHaveLength(2);
    expect(new Set(placements.map(({ identity }) => identity)).size).toBe(2);
  });

  it("asks for a rewarded ad for the second undo", async () => {
    const ads = createMockAdService({ rewarded: { rewarded_undo: "earned" } });
    const result = await renderRun(ads, createNoOpAudioService());
    await place(result, "h1", "cell-5-5");
    await fireEvent.press(result.getByTestId("undo-button"));
    await place(result, "h1", "cell-5-5");
    expect(result.getByTestId("undo-button-caption")).toHaveTextContent("2 LEFT");
    expect(result.getByTestId("undo-button-reward")).toBeTruthy();

    await fireEvent.press(result.getByTestId("undo-button"));

    await waitFor(() => expect(result.getByTestId("tray-piece-h1")).toBeTruthy());
    expect(ads.shown).toEqual(["rewarded_undo"]);
  });

  it("keeps the move when the ad is not watched", async () => {
    const ads = createMockAdService({ rewarded: { rewarded_undo: "closed" } });
    const result = await renderRun(ads, createNoOpAudioService());
    await place(result, "h1", "cell-5-5");
    await fireEvent.press(result.getByTestId("undo-button"));
    await place(result, "h1", "cell-5-5");

    await fireEvent.press(result.getByTestId("undo-button"));

    await waitFor(() => expect(ads.shown).toEqual(["rewarded_undo"]));
    expect(result.queryByTestId("tray-piece-h1")).toBeNull();
  });

  it.each(["earned", "closed", "unavailable", "error"] as const)(
    "notes the ad offer once and its outcome once when the ad is %s, and the free undo not at all",
    async (outcome) => {
      const ads = createMockAdService({ rewarded: { rewarded_undo: outcome } });
      const analytics = createMemoryAnalyticsService();
      const result = await renderRun(ads, createNoOpAudioService(), analytics);
      await place(result, "h1", "cell-5-5");
      await fireEvent.press(result.getByTestId("undo-button"));
      expect(analytics.count("undo_offer")).toBe(0);
      expect(analytics.count("undo_result")).toBe(0);

      await place(result, "h1", "cell-5-5");
      await fireEvent.press(result.getByTestId("undo-button"));
      await waitFor(() =>
        expect(analytics.byName("undo_result")).toEqual([
          { name: "undo_result", result: outcome === "error" ? "failed" : outcome },
        ]),
      );
      expect(analytics.count("undo_offer")).toBe(1);
    },
  );
});
