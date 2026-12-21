import { act, render } from "@testing-library/react-native";
import { Animated, StyleSheet, type ViewStyle } from "react-native";

import { EffectsLayer } from "../../src/components/effects/EffectsLayer";
import type { GameEvent } from "../../src/domain/events";
import type { GridCell } from "../../src/domain/gameTypes";
import { buildCuePlan, buildEffectPlan } from "../../src/ui/effects/eventEffects";

const grid: GridCell[][] = Array.from({ length: 8 }, (_, row) =>
  Array.from({ length: 8 }, (_unused, column): GridCell => {
    if (row !== 3 || column > 3) return { kind: "empty" };
    return { kind: "timed", pieceInstanceId: column < 2 ? "a" : "b", colorId: "cyan" };
  }),
);

function plan(timers: Record<string, number>, reducedMotion = false) {
  const events: GameEvent[] = [
    { type: "linesCleared", rows: [3], columns: [] },
    ...Object.entries(timers).map(([pieceId, remainingTurns]): GameEvent => ({
      type: "pieceDefused",
      pieceId,
      bonus: 35,
      remainingTurns,
    })),
  ];
  return buildEffectPlan(events, reducedMotion, { previousGrid: grid });
}

function flat(node: { props: Record<string, unknown> }): ViewStyle {
  return StyleSheet.flatten(node.props.style as ViewStyle);
}

afterEach(() => {
  jest.restoreAllMocks();
});

describe("last-second save", () => {
  it("glows on the saved piece and sends one ring out from it", async () => {
    const result = await render(
      <EffectsLayer plan={plan({ a: 1 })} cellSize={40} reducedMotion={false} />,
    );
    expect(result.getAllByTestId("save-glow")).toHaveLength(2);
    expect(result.getAllByTestId("save-ring")).toHaveLength(1);
    // The ordinary defuse marks are replaced, not doubled.
    expect(result.queryByTestId("pulse-ring")).toBeNull();
    expect(result.queryByTestId("defuse-flash-3-0")).toBeNull();
    expect(result.getByTestId("save-ring").props.pointerEvents).toBe("none");
  });

  it("draws one ring for each of two saves, and the plain mark for a calm defuse", async () => {
    const both = await render(
      <EffectsLayer plan={plan({ a: 1, b: 1 })} cellSize={40} reducedMotion={false} />,
    );
    expect(both.getAllByTestId("save-ring")).toHaveLength(2);
    const mixed = await render(
      <EffectsLayer plan={plan({ a: 1, b: 4 })} cellSize={40} reducedMotion={false} />,
    );
    expect(mixed.getAllByTestId("save-ring")).toHaveLength(1);
    expect(mixed.getAllByTestId("pulse-ring")).toHaveLength(1);
  });

  it("rises once, falls once and is gone after 500 ms", async () => {
    // Jest cannot run a native-driver animation, so hold it and move its clock.
    const held = { start: jest.fn(), stop: jest.fn(), reset: jest.fn() };
    const timing = jest
      .spyOn(Animated, "timing")
      .mockReturnValue(held as unknown as Animated.CompositeAnimation);
    const result = await render(
      <EffectsLayer
        plan={{ ...plan({ a: 1 }), clear: null }}
        cellSize={40}
        reducedMotion={false}
      />,
    );
    const save = timing.mock.calls.find(([, config]) => config.duration === 500);
    expect(save?.[1].useNativeDriver).toBe(true);
    const clock = save?.[0] as Animated.Value;
    const seen: number[] = [];
    for (let ms = 0; ms <= 500; ms += 25) {
      await act(() => clock.setValue(ms));
      seen.push(Number(flat(result.getAllByTestId("save-glow")[0]).opacity));
    }
    const peak = seen.indexOf(Math.max(...seen));
    expect(seen.slice(0, peak + 1)).toEqual([...seen.slice(0, peak + 1)].sort((a, b) => a - b));
    expect(seen.slice(peak)).toEqual([...seen.slice(peak)].sort((a, b) => b - a));
    expect(seen[0]).toBe(0);
    expect(seen[seen.length - 1]).toBe(0);
    expect(Number(flat(result.getByTestId("save-ring")).opacity)).toBe(0);
  });

  it("keeps only a still ring in Reduced Motion", async () => {
    const result = await render(
      <EffectsLayer plan={plan({ a: 1 }, true)} cellSize={40} reducedMotion />,
    );
    expect(result.queryAllByTestId("save-glow")).toHaveLength(0);
    expect(flat(result.getByTestId("pulse-ring")).transform).toBeUndefined();
  });

  it("is never used for the rewarded Defuse button", async () => {
    const cue = buildCuePlan("rewardedDefuse", [{ row: 3, column: 0 }], false);
    const result = await render(<EffectsLayer plan={cue} cellSize={40} reducedMotion={false} />);
    expect(result.queryByTestId("save-ring")).toBeNull();
    expect(result.getByTestId("pulse-ring")).toBeTruthy();
  });
});
