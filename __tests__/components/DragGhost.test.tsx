import { act, render, waitFor } from "@testing-library/react-native";
import { createRef } from "react";
import { Animated, StyleSheet } from "react-native";

import { DragGhost, type DragGhostHandle } from "../../src/components/DragGhost";
import { DRAG_GHOST_OVER_BOARD_OPACITY } from "../../src/config/drag";
import {
  DRAG_GHOST_INVALID_OPACITY,
  DRAG_GHOST_OPACITY,
  LEAN_LIMIT,
  LIFT_SCALES,
  nextLean,
  returnShake,
} from "../../src/ui/pieceInteraction";

const PIECE = {
  shapeId: "line2h",
  colorId: "cyan",
  cellSize: 40,
  initialX: 100,
  initialY: 600,
  valid: true,
};
/** Its slot: not where the finger came down, and drawn at 24 a block there. */
const HOME = { x: 130, y: 640, cellSize: 24 };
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
        home={HOME}
        onReturnComplete={done}
      />,
    );
    const asked = timing.mock.calls.map(([, config]) => config);
    timing.mockRestore();
    // The piece hangs 30 above its anchor and is 40 high, at the slot's own size.
    expect(asked).toEqual([
      expect.objectContaining({ duration: 220, toValue: { x: 130, y: 640 + 50 * 0.6 } }),
      expect.objectContaining({ duration: 220, toValue: 0.6 }),
      expect.objectContaining({ delay: 160, duration: 200, toValue: 1 }),
    ]);
    await waitFor(() => expect(done).toHaveBeenCalledTimes(1));
  });

  it("stands up on the way home, however fast the finger was", async () => {
    // Every frame by hand: how far it leans is a matter of frames, not of time.
    const frames: FrameRequestCallback[] = [];
    const ask = jest.spyOn(global, "requestAnimationFrame").mockImplementation((callback) => {
      frames.push(callback);
      return frames.length;
    });
    const set = jest.spyOn(Animated.Value.prototype, "setValue");
    const ghost = createRef<DragGhostHandle>();
    const props = { ...PIECE, ref: ghost, reducedMotion: false };
    const view = await render(<DragGhost {...props} />);
    const leanAfter = async (count: number) => {
      set.mockClear();
      await act(async () => {
        for (let frame = 0; frame < count; frame += 1) frames.splice(0).forEach((run) => run(0));
      });
      return Math.abs(set.mock.calls.at(-1)?.[0] ?? Number.NaN);
    };
    await act(async () => ghost.current?.moveTo(700, 600));
    expect(await leanAfter(8)).toBeGreaterThan(LEAN_LIMIT * 0.8);
    await view.rerender(<DragGhost {...props} returning home={HOME} />);
    expect(await leanAfter(13)).toBeLessThan(0.02);
    ask.mockRestore();
    set.mockRestore();
  });

  it("lets the landing show through it over the grid, and fades more where it cannot land", async () => {
    const opacity = async (props: { valid: boolean; overBoard?: boolean }) => {
      const view = await render(<DragGhost {...PIECE} {...props} />);
      return flat(view.getByTestId("drag-ghost-block-0-0")).opacity;
    };
    expect(await opacity({ valid: true })).toBe(DRAG_GHOST_OPACITY);
    expect(await opacity({ valid: true, overBoard: true })).toBe(DRAG_GHOST_OVER_BOARD_OPACITY);
    expect(await opacity({ valid: false, overBoard: true })).toBe(DRAG_GHOST_INVALID_OPACITY);
    expect(DRAG_GHOST_OVER_BOARD_OPACITY).toBeLessThan(DRAG_GHOST_OPACITY);
    expect(DRAG_GHOST_OVER_BOARD_OPACITY).toBeGreaterThan(DRAG_GHOST_INVALID_OPACITY);
  });

  it("drops its dark shadow over the grid, where the landing shows instead", async () => {
    const view = await render(<DragGhost {...PIECE} reducedMotion={false} />);
    expect(view.getByTestId("drag-ghost-shadow")).toBeTruthy();
    await view.rerender(<DragGhost {...PIECE} reducedMotion={false} overBoard />);
    expect(view.queryByTestId("drag-ghost-shadow")).toBeNull();
    await view.rerender(<DragGhost {...PIECE} reducedMotion={false} />);
    expect(view.getByTestId("drag-ghost-shadow")).toBeTruthy();
  });

  describe("over the board", () => {
    // Every frame by hand, as above.
    let frames: FrameRequestCallback[];
    let ask: jest.SpyInstance;
    let set: jest.SpyInstance;
    beforeEach(() => {
      frames = [];
      ask = jest.spyOn(global, "requestAnimationFrame").mockImplementation((callback) => {
        frames.push(callback);
        return frames.length;
      });
      set = jest.spyOn(Animated.Value.prototype, "setValue");
    });
    afterEach(() => {
      ask.mockRestore();
      set.mockRestore();
    });
    const leanAfter = async (count: number) => {
      set.mockClear();
      await act(async () => {
        for (let frame = 0; frame < count; frame += 1) frames.splice(0).forEach((run) => run(0));
      });
      const last = set.mock.calls.at(-1)?.[0];
      return last === undefined ? 0 : Math.abs(last);
    };

    it("stands upright once it is over the grid, after leaning on the way", async () => {
      const ghost = createRef<DragGhostHandle>();
      await render(<DragGhost {...PIECE} ref={ghost} reducedMotion={false} />);
      await act(async () => ghost.current?.moveTo(400, 500, 400));
      expect(await leanAfter(8)).toBeGreaterThan(LEAN_LIMIT * 0.8);
      await act(async () => ghost.current?.moveTo(420, 300, 420, true));
      expect(await leanAfter(20)).toBeLessThan(0.002);
    });

    it("does not lean however fast the finger moves across the grid", async () => {
      const ghost = createRef<DragGhostHandle>();
      await render(<DragGhost {...PIECE} ref={ghost} reducedMotion={false} />);
      for (const x of [100, 300, 500, 700, 900]) {
        await act(async () => ghost.current?.moveTo(x, 300, x, true));
        expect(await leanAfter(2)).toBeLessThan(0.002);
      }
    });

    it("leans again when it leaves the grid", async () => {
      const ghost = createRef<DragGhostHandle>();
      await render(<DragGhost {...PIECE} ref={ghost} reducedMotion={false} />);
      await act(async () => ghost.current?.moveTo(100, 300, 100, true));
      await act(async () => ghost.current?.moveTo(700, 600, 700, false));
      expect(await leanAfter(8)).toBeGreaterThan(LEAN_LIMIT * 0.8);
    });

    it("never leans under reduced motion, on or off the grid", async () => {
      const ghost = createRef<DragGhostHandle>();
      await render(<DragGhost {...PIECE} ref={ghost} reducedMotion />);
      await act(async () => ghost.current?.moveTo(700, 600, 700, false));
      await act(async () => ghost.current?.moveTo(100, 300, 100, true));
      expect(frames).toHaveLength(0);
    });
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
