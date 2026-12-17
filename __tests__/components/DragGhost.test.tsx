import { render, waitFor } from "@testing-library/react-native";
import { Animated, StyleSheet } from "react-native";

import { DragGhost } from "../../src/components/DragGhost";
import { LEAN_LIMIT, LIFT_SCALES, nextLean, returnShake } from "../../src/ui/pieceInteraction";

const PIECE = {
  shapeId: "line2h",
  colorId: "cyan",
  cellSize: 40,
  initialX: 100,
  initialY: 600,
  valid: true,
};
const flat = (node: { props: { style?: unknown } }) =>
  StyleSheet.flatten(node.props.style as never) as Record<string, unknown>;

describe("the piece in the hand", () => {
  it("pops from its tray size to a little over full size", () => {
    const sizes = LIFT_SCALES.map(([, size]) => size);
    expect(sizes[0]).toBeLessThan(0.8);
    expect(Math.max(...sizes)).toBeGreaterThan(1.1);
    expect(sizes[sizes.length - 1]).toBeCloseTo(1.03);
    expect(LIFT_SCALES[LIFT_SCALES.length - 1][0]).toBeLessThanOrEqual(200);
  });

  it("casts a soft shadow below and to the right of every block", async () => {
    const view = await render(<DragGhost {...PIECE} reducedMotion={false} />);
    const shadow = flat(view.getByTestId("drag-ghost-shadow"));
    expect(shadow.left).toBe(4);
    expect(shadow.top).toBe(10);
    expect(shadow.opacity).toBeCloseTo(0.3);
    expect(view.getByTestId("drag-ghost-shadow").children).toHaveLength(2);
  });

  it("leans with sideways movement, never past the limit, and stands up again", () => {
    let held = { speed: 0, lean: 0 };
    for (let frame = 0; frame < 60; frame++) {
      held = nextLean({ ...held, speed: held.speed + 90 });
      expect(Math.abs(held.lean)).toBeLessThanOrEqual(LEAN_LIMIT);
    }
    expect(held.lean).toBeGreaterThan(LEAN_LIMIT * 0.9);
    for (let frame = 0; frame < 90; frame++) {
      held = nextLean(held);
    }
    expect(Math.abs(held.lean)).toBeLessThan(0.001);
    expect(nextLean({ speed: -90, lean: 0 }).lean).toBeLessThan(0);
  });

  it("gives its tilt in degrees, the only unit Android's animation driver turns", async () => {
    const view = await render(<DragGhost {...PIECE} reducedMotion={false} />);
    const transform = flat(view.getByTestId("drag-ghost-piece")).transform as object[];
    expect(transform).toContainEqual({ rotate: "0deg" });
  });

  it("glides back to its slot and shakes there before it is put away", async () => {
    const done = jest.fn();
    const view = await render(
      <DragGhost {...PIECE} visualLift={30} reducedMotion={false} onReturnComplete={done} />,
    );
    const timing = jest.spyOn(Animated, "timing");
    await view.rerender(
      <DragGhost
        {...PIECE}
        visualLift={30}
        reducedMotion={false}
        returning
        onReturnComplete={done}
      />,
    );
    const asked = timing.mock.calls.map(([, config]) => config);
    timing.mockRestore();
    // The piece hangs 30 above its anchor and is 40 high, at tray size.
    expect(asked).toEqual([
      expect.objectContaining({ duration: 220, toValue: { x: 100, y: 600 + 50 * 0.66 } }),
      expect.objectContaining({ duration: 220, toValue: 0.66 }),
      expect.objectContaining({ delay: 160, duration: 200, toValue: 1 }),
    ]);
    await waitFor(() => expect(done).toHaveBeenCalledTimes(1));
  });

  it("shakes to both sides and ends in place", () => {
    const places = Array.from({ length: 21 }, (_, index) => returnShake(index / 20));
    expect(Math.max(...places)).toBeGreaterThan(2);
    expect(Math.min(...places)).toBeLessThan(-2);
    expect(Math.max(...places.map(Math.abs))).toBeLessThanOrEqual(5);
    expect(places[20]).toBeCloseTo(0);
  });

  it("neither pops, leans nor shakes under reduced motion", async () => {
    const done = jest.fn();
    const view = await render(<DragGhost {...PIECE} reducedMotion onReturnComplete={done} />);
    expect(flat(view.getByTestId("drag-ghost-piece")).transform).toBeUndefined();
    await view.rerender(<DragGhost {...PIECE} reducedMotion returning onReturnComplete={done} />);
    expect(done).toHaveBeenCalledTimes(1);
  });
});
