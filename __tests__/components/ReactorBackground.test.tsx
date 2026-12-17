import { render } from "@testing-library/react-native";

import { ReactorBackground } from "../../src/components/ReactorBackground";

describe("ReactorBackground", () => {
  it("is one plain surface with no grid, rings or brackets", async () => {
    const result = await render(<ReactorBackground />);
    expect(result.getByTestId("reactor-background").children).toHaveLength(0);
  });

  it("never intercepts touches (sits purely behind gameplay)", async () => {
    const result = await render(<ReactorBackground />);
    expect(result.getByTestId("reactor-background").props.pointerEvents).toBe("none");
  });

  it("runs from the darker colour down to the warmer one, over a solid fill", async () => {
    const result = await render(<ReactorBackground />);
    const style = result.getByTestId("reactor-background").props.style;
    const flattened = Array.isArray(style) ? Object.assign({}, ...style) : style;
    expect(flattened.backgroundColor).toBe("#1A1014");
    expect(flattened.experimental_backgroundImage).toBe(
      "linear-gradient(180deg, #1A1014, #341A2A)",
    );
  });
});
