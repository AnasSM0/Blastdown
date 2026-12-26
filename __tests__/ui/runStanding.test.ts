import { runStanding } from "../../src/ui/runStanding";

describe("runStanding", () => {
  it("claims a new best only when the old best is beaten", () => {
    expect(runStanding(500, 500, false)).not.toBe("NEW BEST!");
    expect(runStanding(501, 500, false)).toBe("NEW BEST!");
  });

  it("calls a first ever run that scored a new best", () => {
    expect(runStanding(300, 0, false)).toBe("NEW BEST!");
  });

  it("claims nothing for a run that scored nothing", () => {
    expect(runStanding(0, 0, false)).not.toBe("NEW BEST!");
  });

  it("names the nearest thing to beat otherwise", () => {
    expect(runStanding(900, 2_864, false)).toBe("100 to your first star");
    expect(runStanding(1_200, 1_300, false)).toBe("100 to your best");
    expect(runStanding(2_950, 9_000, false)).toBe("50 to the next star");
    expect(runStanding(1_200, 2_864, true)).toBe("1,664 to your best");
  });

  it("says nothing when the best is met and every star is past", () => {
    expect(runStanding(9_000, 9_000, false)).toBe("");
  });
});
