import { act, renderHook } from "@testing-library/react-native";

import type { GameEvent } from "../../src/domain/events";
import type { GridCell } from "../../src/domain/gameTypes";
import { useCandyScene } from "../../src/hooks/useCandyScene";

const eight = [0, 1, 2, 3, 4, 5, 6, 7];
const full = (): GridCell[][] =>
  eight.map(() => eight.map((): GridCell => ({ kind: "normal", colorId: "green" })));
const empty = (): GridCell[][] => eight.map(() => eight.map((): GridCell => ({ kind: "empty" })));

// Stable, as the game's own state is between renders.
const NO_HAND: never[] = [];
const NO_TIMERS = {};

type Props = { grid: GridCell[][]; events: GameEvent[] };

function mount(initial: Props) {
  return renderHook(
    (props: Props) =>
      useCandyScene({
        enabled: true,
        sessionGeneration: 1,
        turn: 9,
        hand: NO_HAND,
        timers: NO_TIMERS,
        combo: 1,
        goal: null,
        ...props,
      }),
    { initialProps: initial },
  );
}

describe("useCandyScene and the continue (stage 4a)", () => {
  it("plays the continue's blast as its own scene, without a turn", async () => {
    const { result, rerender } = await mount({ grid: full(), events: [] });
    expect(result.current).toBeNull();

    await act(async () => {
      rerender({
        grid: empty(),
        events: [{ type: "reviveApplied", rows: [0, 2], columns: [0, 2] }],
      });
    });

    expect(result.current?.id).toBe("s1:t9:continue");
    expect(result.current?.actors.length).toBeGreaterThan(0);
  });

  it("makes no new scene for another change without a turn", async () => {
    const { result, rerender } = await mount({ grid: full(), events: [] });

    await act(async () => {
      rerender({ grid: empty(), events: [] });
    });

    expect(result.current).toBeNull();
  });
});
