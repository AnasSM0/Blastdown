import { render, userEvent } from "@testing-library/react-native";

import { GameScreenContent, computeBoardSide, roomBelowBoard } from "../../app/game";

const NOW = 1_752_800_000_000;
const options = { seed: "layout-seed", now: () => NOW };

describe("computeBoardSide (responsive board geometry)", () => {
  it("returns the largest square fitting the width on a tall screen, capped", () => {
    // Width-bound (tall screen): board = full inner width.
    expect(computeBoardSide({ width: 320, height: 900 })).toBe(320);
    // Capped at the max on very large screens.
    expect(computeBoardSide({ width: 1200, height: 2000 })).toBe(420);
  });

  it.each([
    [320, 430],
    [320, 470],
    [372, 520],
    [800, 460],
    [800, 500],
  ])(
    "leaves room for the piece shelf and the power-ups under the board (%i x %i)",
    (width, height) => {
      const side = computeBoardSide({ width, height });
      const below = roomBelowBoard(side, width);
      expect(side).toBeGreaterThan(0);
      expect(side).toBeLessThan(width);
      // The shelf and the power-ups always fit beneath the board...
      expect(side + below).toBeLessThanOrEqual(height);
      // ...and the board takes all the height that is left.
      expect(side + below).toBeGreaterThan(height - 2);
    },
  );

  it("shows no board when the screen cannot hold the shelf and the power-ups", () => {
    expect(computeBoardSide({ width: 800, height: 180 })).toBe(0);
  });

  it("returns 0 until the content box is measured (nothing renders that frame)", () => {
    expect(computeBoardSide({ width: 0, height: 0 })).toBe(0);
    expect(computeBoardSide({ width: 300, height: 0 })).toBe(0);
  });

  it.each([280, 320, 350, 372])(
    "never exceeds the safe inner width for a %ipx gameplay content box",
    (innerWidth) => {
      const side = computeBoardSide({ width: innerWidth, height: 720 });
      expect(side).toBeLessThanOrEqual(innerWidth);
      expect(side).toBeLessThanOrEqual(420);
    },
  );
});

describe("board glow (Bright dusk)", () => {
  it("lights the board from behind with a soft glow that never takes a touch", async () => {
    const result = await render(<GameScreenContent controllerOptions={options} boardSize={320} />);
    const glow = result.getByTestId("board-glow");
    expect(glow.props.pointerEvents).toBe("none");
    const style = Array.isArray(glow.props.style)
      ? Object.assign({}, ...glow.props.style)
      : glow.props.style;
    expect(String(style.experimental_backgroundImage)).toMatch(/^radial-gradient\(/);
    expect(String(style.experimental_backgroundImage).toUpperCase()).toContain("#9FB0FF");
  });
});

describe("gameplay composition (P1-1)", () => {
  it.each([320, 360, 390, 420])(
    "renders exactly a 64-cell board plus HUD, tray, and action dock at width %ipx",
    async (boardSize) => {
      const result = await render(
        <GameScreenContent controllerOptions={options} boardSize={boardSize} />,
      );

      // Board is exactly 8×8 = 64 cells, at every supported width.
      expect(result.getAllByTestId(/^cell-\d+-\d+$/)).toHaveLength(64);

      // All four vertical zones are present and reachable.
      expect(result.getByTestId("score-header")).toBeTruthy();
      expect(result.getByTestId("game-board")).toBeTruthy();
      expect(result.getByTestId("piece-tray")).toBeTruthy();
      expect(result.getByTestId("rewarded-action-bar")).toBeTruthy();
      expect(result.getByTestId("gameplay-content")).toBeTruthy();

      // Pause and reward controls remain reachable.
      expect(result.getByTestId("pause-button")).toBeTruthy();
      expect(result.getByTestId("freeze-button")).toBeTruthy();
      expect(result.getByTestId("defuse-button")).toBeTruthy();
    },
  );

  it("threads the persisted best score into the HUD and renders the reactor background (P1-2)", async () => {
    const result = await render(
      <GameScreenContent controllerOptions={options} boardSize={320} best={42_130} />,
    );
    expect(result.getByTestId("best-value")).toHaveTextContent("42,130");
    expect(result.getByTestId("reactor-background")).toBeTruthy();
    // Board is still exactly 64 cells — the background is purely decorative.
    expect(result.getAllByTestId(/^cell-\d+-\d+$/)).toHaveLength(64);
  });

  it("centers the board/tray/dock group in surplus tall-screen space", async () => {
    const result = await render(<GameScreenContent controllerOptions={options} boardSize={320} />);
    const contentStyle = Array.isArray(result.getByTestId("gameplay-content").props.style)
      ? Object.assign({}, ...result.getByTestId("gameplay-content").props.style)
      : result.getByTestId("gameplay-content").props.style;
    expect(contentStyle.justifyContent).toBe("center");
  });

  it("defaults the HUD best to 0 when no profile value is supplied", async () => {
    const result = await render(<GameScreenContent controllerOptions={options} boardSize={320} />);
    expect(result.getByTestId("best-value")).toHaveTextContent("0");
  });

  it("keeps tap placement working after the layout restructure", async () => {
    const user = userEvent.setup();
    const result = await render(<GameScreenContent controllerOptions={options} boardSize={320} />);

    const trayPieces = result.getAllByTestId(/^tray-piece-/);
    const firstHandId = trayPieces[0].props.testID.replace("tray-piece-", "");
    await user.press(trayPieces[0]);
    await user.press(result.getByTestId("cell-0-0"));

    // The piece was placed: it left the tray and the board still has 64 cells.
    expect(result.queryByTestId(`tray-piece-${firstHandId}`)).toBeNull();
    expect(result.getAllByTestId(/^cell-\d+-\d+$/)).toHaveLength(64);
  });
});
