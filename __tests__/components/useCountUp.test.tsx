import { act, renderHook } from "@testing-library/react-native";

import { countUpDuration, useCountUp } from "../../src/hooks/useCountUp";

type Props = { value: number; reducedMotion: boolean; startFrom?: number };

async function counter(initialProps: Props) {
  return renderHook(
    ({ value, reducedMotion, startFrom }: Props) => useCountUp(value, { reducedMotion, startFrom }),
    { initialProps },
  );
}

const advance = (ms: number) => act(() => jest.advanceTimersByTime(ms));

describe("useCountUp", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it("takes longer for bigger gains, up to 600 ms", () => {
    expect([1, 100, 350, 5_000].map(countUpDuration)).toEqual([251, 350, 600, 600]);
  });

  it("passes through values in between and lands on the exact score", async () => {
    const { result, rerender } = await counter({ value: 100, reducedMotion: false });
    expect(result.current).toBe(100);
    await act(() => rerender({ value: 400, reducedMotion: false }));
    await advance(150);
    expect(result.current).toBeGreaterThan(100);
    expect(result.current).toBeLessThan(400);
    await advance(1_000);
    expect(result.current).toBe(400);
  });

  it("continues from the shown number when the next move scores before it finishes", async () => {
    const { result, rerender } = await counter({ value: 100, reducedMotion: false });
    await act(() => rerender({ value: 400, reducedMotion: false }));
    await advance(150);
    const shown = result.current;
    await act(() => rerender({ value: 520, reducedMotion: false }));
    expect(result.current).toBe(shown);
    await advance(32);
    expect(result.current).toBeGreaterThanOrEqual(shown);
    await advance(1_000);
    expect(result.current).toBe(520);
  });

  it("shows a lower score at once, then counts up from it", async () => {
    const { result, rerender } = await counter({ value: 400, reducedMotion: false });
    await act(() => rerender({ value: 350, reducedMotion: false }));
    expect(result.current).toBe(350);
    await advance(50);
    await act(() => rerender({ value: 380, reducedMotion: false }));
    expect(result.current).toBe(350);
    await advance(1_000);
    expect(result.current).toBe(380);
  });

  it("shows the new score at once under reduced motion", async () => {
    const { result, rerender } = await counter({ value: 0, reducedMotion: true });
    await act(() => rerender({ value: 900, reducedMotion: true }));
    expect(result.current).toBe(900);
  });

  it("can count up from a given start", async () => {
    const { result } = await counter({ value: 900, reducedMotion: false, startFrom: 0 });
    expect(result.current).toBe(0);
    await advance(1_000);
    expect(result.current).toBe(900);
  });
});
