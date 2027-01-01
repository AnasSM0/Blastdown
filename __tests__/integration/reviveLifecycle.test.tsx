import { fireEvent, render, waitFor } from "@testing-library/react-native";

import { GameScreenContent } from "../../app/game";
import { dailyPuzzleFor } from "../../src/domain/daily/dailyPuzzle";
import { createDailyGameState } from "../../src/domain/game";
import type { GameState } from "../../src/domain/gameTypes";
import { createMockAdService } from "../../src/services/ads/MockAdService";
import type { AdService } from "../../src/services/ads/types";
import { CONTINUE_NO_AD_LINE } from "../../src/components/modals/RunEndPanel";
import { CONTINUE_NOW, endedRunWithFuses } from "../fixtures/continueBoards";

function renderOver(adService: AdService, onResults = jest.fn(), state = endedRunWithFuses()) {
  return render(
    <GameScreenContent
      controllerOptions={{ seed: "continue-seed", now: () => CONTINUE_NOW, initialState: state }}
      boardSize={328}
      adService={adService}
      onResults={onResults}
    />,
  );
}

const PANEL_WAIT = { timeout: 3000 };

describe("the continue on the run-end panel (stage 4a)", () => {
  it("offers CONTINUE once a normal run ends with its continue unused", async () => {
    const result = await renderOver(createMockAdService());

    const button = await result.findByTestId("run-end-continue", {}, PANEL_WAIT);
    expect(button).toHaveTextContent(/CONTINUE/);
    expect(result.getByTestId("run-end-panel")).toHaveTextContent(
      /Watch an ad to blast open space/,
    );
  });

  it("the panel gets the continue advertisement ready as soon as it offers CONTINUE (final review)", async () => {
    const service = createMockAdService();
    const preload = jest.spyOn(service, "preloadRewarded");
    const result = await renderOver(service);

    await result.findByTestId("run-end-continue", {}, PANEL_WAIT);

    expect(preload).toHaveBeenCalledTimes(1);
    expect(preload).toHaveBeenCalledWith("rewarded_continue");
  });

  it("a panel without CONTINUE gets nothing ready (final review)", async () => {
    const service = createMockAdService();
    const preload = jest.spyOn(service, "preloadRewarded");
    const result = await renderOver(service, jest.fn(), {
      ...endedRunWithFuses(),
      reviveUsed: true,
    });

    await result.findByTestId("run-end-panel", {}, PANEL_WAIT);

    expect(preload).not.toHaveBeenCalled();
  });

  it("an earned continue resumes the same run with the same score and hand", async () => {
    const service = createMockAdService();
    const result = await renderOver(service);

    await fireEvent.press(await result.findByTestId("run-end-continue", {}, PANEL_WAIT));

    await waitFor(() => expect(result.queryByTestId("run-end-panel")).toBeNull());
    expect(service.shown).toEqual(["rewarded_continue"]);
    expect(result.getByTestId("score-value")).toHaveTextContent("1,234");
    expect(result.getByTestId("tray-piece-stuck-0")).toBeTruthy();
    // Rows 0 and 2 and columns 0 and 2 are gone; row 1 column 1 stays.
    expect(result.queryByTestId("block-0-1")).toBeNull();
    expect(result.queryByTestId("block-2-6")).toBeNull();
    expect(result.queryByTestId("block-4-0")).toBeNull();
    expect(result.queryByTestId("block-6-2")).toBeNull();
    expect(result.getByTestId("block-1-1")).toBeTruthy();
    expect(result.getByTestId("block-7-7")).toBeTruthy();
  });

  it("a closed advertisement leaves the panel and the offer", async () => {
    const service = createMockAdService({ rewarded: { rewarded_continue: "closed" } });
    const result = await renderOver(service);

    await fireEvent.press(await result.findByTestId("run-end-continue", {}, PANEL_WAIT));

    await waitFor(() => expect(service.shown).toEqual(["rewarded_continue"]));
    expect(result.getByTestId("run-end-panel")).toBeTruthy();
    expect(result.getByTestId("run-end-continue")).toBeTruthy();
    expect(result.getByTestId("block-0-1")).toBeTruthy();
  });

  it("an unavailable advertisement shows the no-ad line", async () => {
    const service = createMockAdService({ rewarded: { rewarded_continue: "unavailable" } });
    const onResults = jest.fn();
    const result = await renderOver(service, onResults);

    await fireEvent.press(await result.findByTestId("run-end-continue", {}, PANEL_WAIT));

    expect(await result.findByTestId("run-end-no-ad")).toHaveTextContent(CONTINUE_NO_AD_LINE);
    expect(result.queryByTestId("run-end-continue")).toBeNull();
    // The other ways on still act.
    await fireEvent.press(result.getByTestId("run-end-results"));
    expect(onResults).toHaveBeenCalledTimes(1);
  });

  it("an advertisement that fails shows the no-ad line", async () => {
    const service = createMockAdService({ rewarded: { rewarded_continue: "error" } });
    const result = await renderOver(service);

    await fireEvent.press(await result.findByTestId("run-end-continue", {}, PANEL_WAIT));

    expect(await result.findByTestId("run-end-no-ad")).toHaveTextContent(CONTINUE_NO_AD_LINE);
  });

  it("PLAY AGAIN still starts a new run after a closed advertisement", async () => {
    const service = createMockAdService({ rewarded: { rewarded_continue: "closed" } });
    const onRestart = jest.fn();
    const result = await render(
      <GameScreenContent
        controllerOptions={{ initialState: endedRunWithFuses(), now: () => CONTINUE_NOW }}
        boardSize={328}
        adService={service}
        onRestart={onRestart}
      />,
    );

    await fireEvent.press(await result.findByTestId("run-end-continue", {}, PANEL_WAIT));
    await waitFor(() => expect(service.shown).toEqual(["rewarded_continue"]));
    await fireEvent.press(result.getByTestId("run-end-play-again"));

    expect(onRestart).toHaveBeenCalledTimes(1);
  });

  it("the second ending of a continued run offers no CONTINUE", async () => {
    const result = await renderOver(createMockAdService(), jest.fn(), {
      ...endedRunWithFuses(),
      reviveUsed: true,
    });

    expect(await result.findByTestId("run-end-panel", {}, PANEL_WAIT)).toBeTruthy();
    expect(result.queryByTestId("run-end-continue")).toBeNull();
    expect(result.queryByTestId("run-end-no-ad")).toBeNull();
    expect(result.getByTestId("run-end-results")).toBeTruthy();
  });

  it("a Daily ending never offers CONTINUE", async () => {
    const daily: GameState = {
      ...createDailyGameState(dailyPuzzleFor("2026-12-22"), false, CONTINUE_NOW),
      status: "gameOver",
    };
    const service = createMockAdService();
    const result = await renderOver(service, jest.fn(), daily);

    expect(await result.findByText("NO MOVES LEFT", {}, PANEL_WAIT)).toBeTruthy();
    expect(result.queryByTestId("run-end-panel")).toBeNull();
    expect(result.queryByTestId("run-end-continue")).toBeNull();
    expect(service.shown).toEqual([]);
  });

  it("opens results from see results", async () => {
    const service = createMockAdService();
    const onResults = jest.fn();
    const result = await renderOver(service, onResults);

    await fireEvent.press(await result.findByTestId("run-end-results", {}, PANEL_WAIT));

    expect(onResults).toHaveBeenCalledTimes(1);
    expect(service.shown).toEqual([]);
  });
});
