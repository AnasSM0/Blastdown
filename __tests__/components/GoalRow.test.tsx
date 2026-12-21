import { render } from "@testing-library/react-native";
import { StyleSheet, type ViewStyle } from "react-native";

import { GoalRow } from "../../src/components/GoalRow";
import { resolveRunGoal } from "../../src/ui/runGoal";

function flat(node: { props: Record<string, unknown> }): ViewStyle {
  return (StyleSheet.flatten(node.props.style as ViewStyle) ?? {}) as ViewStyle;
}

async function row(score: number, best = 0, classic = false, shown = score) {
  return render(
    <GoalRow
      goal={resolveRunGoal({ score, best, classic })}
      score={shown}
      classic={classic}
      reducedMotion
    />,
  );
}

describe("GoalRow", () => {
  it("shows the stars held, the next target and how far along it is", async () => {
    const result = await row(2_000);
    expect(result.getAllByTestId("goal-star-on")).toHaveLength(1);
    expect(result.getAllByTestId("goal-star-off")).toHaveLength(2);
    expect(result.getByTestId("goal-target")).toHaveTextContent("3,000");
    expect(flat(result.getByTestId("goal-fill")).width).toBe("50%");
    expect(flat(result.getByTestId("goal-track")).backgroundColor).toBe("#2A3AA0");
    expect(result.getByLabelText("1 star. Next star at 3,000")).toBeTruthy();
  });

  it("speaks every state", async () => {
    expect((await row(10)).getByLabelText("No stars yet. First star at 1,000")).toBeTruthy();
    expect(
      (await row(7_500, 9_000)).getByLabelText("3 stars. Best score 9,000 is next"),
    ).toBeTruthy();
    expect((await row(9_500, 9_000)).getByLabelText("3 stars. New best score")).toBeTruthy();
  });

  it("shows no stars for a run from the old rules", async () => {
    const result = await row(1_200, 2_864, true);
    expect(result.queryAllByTestId("goal-star-on")).toHaveLength(0);
    expect(result.queryAllByTestId("goal-star-off")).toHaveLength(0);
    expect(result.getByLabelText("Best score 2,864 is next")).toBeTruthy();
  });

  it("keeps the bar inside its track while the number is still counting", async () => {
    expect(flat((await row(1_040, 0, false, 900)).getByTestId("goal-fill")).width).toBe("0%");
    expect(flat((await row(0, 0, true)).getByTestId("goal-fill")).width).toBe("100%");
  });

  it("tells stars apart by shape as well as colour and keeps a fixed height", async () => {
    const result = await row(1_200);
    expect(result.getByTestId("goal-star-on")).toHaveTextContent("★");
    expect(result.getAllByTestId("goal-star-off")[0]).toHaveTextContent("☆");
    expect(flat(result.getByTestId("goal-row")).height).toBe(20);
    expect(result.getByTestId("goal-target").props.maxFontSizeMultiplier).toBeLessThanOrEqual(1.2);
  });
});
