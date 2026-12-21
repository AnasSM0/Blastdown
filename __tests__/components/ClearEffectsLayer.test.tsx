import { act, render } from "@testing-library/react-native";
import { Animated, StyleSheet } from "react-native";

import { EffectsLayer } from "../../src/components/effects/EffectsLayer";
import { EffectStack } from "../../src/components/effects/EffectStack";
import type { GameEvent } from "../../src/domain/events";
import type { EffectSequence } from "../../src/ui/effects/effectQueue";
import {
  buildEffectPlan,
  identifyExplosionPresentation,
  MAX_BOARD_PARTICLES,
} from "../../src/ui/effects/eventEffects";
import { buildEffectScene } from "../../src/rendering/cinematic/effects/effectScene";
import { sceneGeometry } from "../../src/rendering/cinematic/geometry";
import { cinematicPalette } from "../../src/rendering/cinematic/palette";
import { resolveTheme } from "../../src/ui/themes";

function plan(rows: number[], columns: number[] = [], reducedMotion = false) {
  const events: GameEvent[] = [{ type: "linesCleared", rows, columns }];
  return buildEffectPlan(events, reducedMotion);
}

afterEach(() => {
  jest.restoreAllMocks();
});

describe("fallback premium clear presentation", () => {
  it("coordinates row and column lanes through one shared clear clock", async () => {
    const timing = jest.spyOn(Animated, "timing");
    const result = await render(
      <EffectsLayer plan={plan([3], [4])} cellSize={38} reducedMotion={false} />,
    );

    expect(result.getByTestId("clear-lane-row-3")).toBeTruthy();
    expect(result.getByTestId("clear-lane-column-4")).toBeTruthy();
    expect(result.getByTestId("clear-sweep-row-3")).toBeTruthy();
    expect(result.getByTestId("clear-sweep-column-4")).toBeTruthy();
    expect(timing).toHaveBeenCalledTimes(1);
    timing.mockRestore();
  });

  it("renders an intersection cell once, with stronger coordinated emphasis", async () => {
    const result = await render(
      <EffectsLayer plan={plan([0], [0])} cellSize={38} reducedMotion={false} />,
    );
    expect(result.getAllByTestId("clear-flash-0-0")).toHaveLength(1);
    expect(result.getByTestId("clear-flash-0-0").props.accessibilityHint).toBe(
      "Row and column intersection",
    );
  });

  it("represents clear lanes on all four board edges", async () => {
    const result = await render(
      <EffectsLayer plan={plan([0, 7], [0, 7])} cellSize={38} reducedMotion={false} />,
    );

    for (const testID of [
      "clear-lane-row-0",
      "clear-lane-row-7",
      "clear-lane-column-0",
      "clear-lane-column-7",
    ]) {
      expect(result.getByTestId(testID)).toBeTruthy();
    }
  });

  it("keeps static lane and cell feedback but removes travelling sweeps in Reduced Motion", async () => {
    const result = await render(
      <EffectsLayer plan={plan([2], [6], true)} cellSize={38} reducedMotion />,
    );
    expect(result.getByTestId("clear-lane-row-2")).toBeTruthy();
    expect(result.getByTestId("clear-lane-column-6")).toBeTruthy();
    expect(result.queryAllByTestId(/^clear-sweep-/)).toHaveLength(0);
    expect(result.getAllByTestId(/^clear-flash-/).length).toBeGreaterThan(0);
  });

  it("gives fallback and cinematic renderers equivalent semantic geometry", async () => {
    const sharedPlan = plan([1], [6]);
    const fallback = await render(
      <EffectsLayer plan={sharedPlan} cellSize={38} reducedMotion={false} />,
    );
    const cinematic = buildEffectScene(
      sharedPlan,
      sceneGeometry(328, 8),
      cinematicPalette(resolveTheme(undefined)),
      false,
    );

    expect(fallback.getAllByTestId(/^clear-lane-/)).toHaveLength(cinematic.blooms.length);
    expect(fallback.getAllByTestId(/^clear-sweep-/)).toHaveLength(cinematic.sweeps.length);
    expect(fallback.getAllByTestId(/^clear-flash-/)).toHaveLength(cinematic.flashes.length);
  });
});

describe("clear shards", () => {
  it("draws every planned shard from the one clear clock, out of the way of touches", async () => {
    const timing = jest.spyOn(Animated, "timing");
    const result = await render(
      <EffectsLayer plan={plan([3])} cellSize={40} reducedMotion={false} />,
    );
    const shards = result.getAllByTestId("clear-shard");
    expect(shards).toHaveLength(24);
    expect(timing).toHaveBeenCalledTimes(1);
    expect(timing.mock.calls[0][1]).toMatchObject({ useNativeDriver: true, duration: 450 });
    for (const shard of shards) {
      expect(shard.props.pointerEvents).toBe("none");
    }
    timing.mockRestore();
  });

  it("is invisible before its cell breaks and when the clear ends", async () => {
    // Jest cannot run a native-driver animation, so hold it and move its clock.
    const held = { start: jest.fn(), stop: jest.fn(), reset: jest.fn() };
    const timing = jest
      .spyOn(Animated, "timing")
      .mockReturnValue(held as unknown as Animated.CompositeAnimation);
    const result = await render(
      <EffectsLayer plan={plan([3])} cellSize={40} reducedMotion={false} />,
    );
    const opacities = () =>
      result
        .getAllByTestId("clear-shard")
        .map((shard) => Number(StyleSheet.flatten(shard.props.style).opacity));
    const clock = timing.mock.calls[0][0] as Animated.Value;
    expect(Math.max(...opacities())).toBe(0);
    await act(() => clock.setValue(200));
    expect(Math.min(...opacities())).toBeGreaterThan(0.5);
    await act(() => clock.setValue(450));
    expect(Math.max(...opacities())).toBe(0);
  });

  it("draws no shards in Reduced Motion", async () => {
    const result = await render(
      <EffectsLayer plan={plan([3], [], true)} cellSize={40} reducedMotion />,
    );
    expect(result.queryAllByTestId("clear-shard")).toHaveLength(0);
  });

  it("keeps explosion debris and gives shards only the room that is left", async () => {
    const cells = Array.from({ length: 8 }, (_, column) => ({ row: 0, column }));
    const blast = buildEffectPlan(
      [
        { type: "linesCleared", rows: [4, 5, 6], columns: [] },
        { type: "explosionStarted", explosionId: "x", pieceId: "p", sourceCells: [cells[0]] },
        { type: "rubbleCreated", explosionId: "x", cells },
      ],
      false,
    );
    const sequence: EffectSequence = {
      id: "s1:t1",
      priority: "critical",
      plan: blast,
      explosion: identifyExplosionPresentation(blast.explosion, "s1:t1", 1, 1),
    } as EffectSequence;
    const result = await render(
      <EffectStack sequences={[sequence]} cellSize={40} reducedMotion={false} />,
    );
    expect(result.getAllByTestId("burst-cell")).toHaveLength(8);
    expect(result.getAllByTestId("clear-shard")).toHaveLength(MAX_BOARD_PARTICLES - 8);
  });
});
