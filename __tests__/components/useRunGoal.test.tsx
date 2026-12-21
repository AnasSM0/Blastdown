import { act, renderHook } from "@testing-library/react-native";

import { useRunGoal } from "../../src/hooks/useRunGoal";

type Props = {
  score: number;
  best: number;
  classic: boolean;
  sessionGeneration: number;
  turn: number;
};

const base: Props = { score: 0, best: 0, classic: false, sessionGeneration: 1, turn: 0 };

describe("useRunGoal", () => {
  it("shows the moment in the turn that caused it and drops it on the next turn", async () => {
    const { result, rerender } = await renderHook((props: Props) => useRunGoal(props), {
      initialProps: { ...base, score: 980, turn: 10 },
    });
    expect(result.current.moment).toBeNull();
    await act(() => rerender({ ...base, score: 1_040, turn: 11 }));
    expect(result.current.moment).toEqual({ kind: "star", stars: 1 });
    expect(result.current.goal.target).toBe(3_000);
    await act(() => rerender({ ...base, score: 1_044, turn: 12 }));
    expect(result.current.moment).toBeNull();
  });

  it("does not celebrate a star again after an undo takes the score back under it", async () => {
    // Turns here are presentation turns: they move on across an undo.
    const { result, rerender } = await renderHook((props: Props) => useRunGoal(props), {
      initialProps: { ...base, score: 980, turn: 10 },
    });
    await act(() => rerender({ ...base, score: 1_040, turn: 11 }));
    expect(result.current.moment).toEqual({ kind: "star", stars: 1 });
    await act(() => rerender({ ...base, score: 980, turn: 12 }));
    expect(result.current.moment).toBeNull();
    await act(() => rerender({ ...base, score: 1_040, turn: 13 }));
    expect(result.current.moment).toBeNull();
  });

  it("celebrates nothing when a saved run opens above a star", async () => {
    const { result, rerender } = await renderHook((props: Props) => useRunGoal(props), {
      initialProps: { ...base, score: 3_500, turn: 40 },
    });
    expect(result.current.moment).toBeNull();
    expect(result.current.goal.stars).toBe(2);
    await act(() => rerender({ ...base, score: 3_504, turn: 41 }));
    expect(result.current.moment).toBeNull();
  });

  it("starts again for a new run", async () => {
    const { result, rerender } = await renderHook((props: Props) => useRunGoal(props), {
      initialProps: { ...base, score: 1_100, turn: 12 },
    });
    await act(() => rerender({ ...base, sessionGeneration: 2 }));
    expect(result.current.moment).toBeNull();
    await act(() => rerender({ ...base, score: 1_010, turn: 1, sessionGeneration: 2 }));
    expect(result.current.moment).toEqual({ kind: "star", stars: 1 });
  });
});
