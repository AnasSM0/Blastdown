import { act, render } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import { ComboHeat } from "../../src/components/ComboHeat";

const flat = (node: { props: { style?: unknown } }) =>
  StyleSheet.flatten(node.props.style as never) as Record<string, unknown>;

describe("the glow around the board", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  it("starts at combo 2", async () => {
    const view = await render(<ComboHeat combo={1} reducedMotion={false} />);
    expect(view.queryByTestId("combo-heat")).toBeNull();
    await view.rerender(<ComboHeat combo={2} reducedMotion={false} />);
    expect(view.getByTestId("combo-heat")).toBeTruthy();
    expect(view.getByTestId("combo-heat").props.pointerEvents).toBe("none");
  });

  it("changes colour as the combo grows and keeps the last one", async () => {
    const view = await render(<ComboHeat combo={2} reducedMotion={false} />);
    const color = () => flat(view.getAllByTestId("combo-heat-ring")[0]).borderColor;
    const seen = [color()];
    for (const combo of [3, 4, 5, 9]) {
      await view.rerender(<ComboHeat combo={combo} reducedMotion={false} />);
      seen.push(color());
    }
    expect(new Set(seen).size).toBe(4);
    expect(seen[3]).toBe(seen[4]);
  });

  it("fades out and is gone when the combo ends", async () => {
    const view = await render(<ComboHeat combo={4} reducedMotion={false} />);
    const hot = flat(view.getAllByTestId("combo-heat-ring")[0]).borderColor;
    await view.rerender(<ComboHeat combo={0} reducedMotion={false} />);
    expect(flat(view.getAllByTestId("combo-heat-ring")[0]).borderColor).toBe(hot);
    await act(async () => jest.advanceTimersByTime(600));
    expect(view.queryByTestId("combo-heat")).toBeNull();
  });

  it("stays away under reduced motion", async () => {
    const view = await render(<ComboHeat combo={5} reducedMotion />);
    expect(view.queryByTestId("combo-heat")).toBeNull();
  });
});
