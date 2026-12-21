import { FUSE_MIN_CELLS } from "../../../src/config/balance";
import { DAILY_VERSIONS } from "../../../src/config/daily";
import { buildDailyDeal } from "../../../src/domain/daily/dailyDeal";
import { createInitialRngState } from "../../../src/domain/seededRandom";
import { getShapeById } from "../../../src/domain/shapes";

const version = DAILY_VERSIONS[0];
const seeds = Array.from({ length: 500 }, (_, index) => createInitialRngState(`deal-${index}`));

describe("daily fixed deal", () => {
  it("deals 11 hands of 3 with ids by hand and slot", () => {
    for (const seed of seeds) {
      const deal = buildDailyDeal(seed, version);
      expect(deal).toHaveLength(11);
      deal.forEach((hand, handIndex) => {
        expect(hand).toHaveLength(3);
        hand.forEach((piece, slot) => {
          expect(piece.handId).toBe(`hand-${handIndex}-${slot}`);
          expect(getShapeById(piece.shapeId)).toBeDefined();
        });
      });
    }
  });

  it("gives every hand 1 or 2 fuses, 2 in about 35% of hands", () => {
    let hands = 0;
    let twos = 0;
    for (const seed of seeds) {
      for (const hand of buildDailyDeal(seed, version)) {
        const live = hand.filter((piece) => piece.live);
        expect(live.length).toBeGreaterThanOrEqual(1);
        expect(live.length).toBeLessThanOrEqual(2);
        for (const piece of live) {
          expect(getShapeById(piece.shapeId)!.cells.length).toBeGreaterThanOrEqual(FUSE_MIN_CELLS);
        }
        hands += 1;
        if (live.length === 2) twos += 1;
      }
    }
    expect(twos / hands).toBeGreaterThanOrEqual(0.28);
    expect(twos / hands).toBeLessThanOrEqual(0.42);
  });

  it("never repeats a shape inside a hand", () => {
    for (const seed of seeds) {
      for (const hand of buildDailyDeal(seed, version)) {
        expect(new Set(hand.map((piece) => piece.shapeId)).size).toBe(hand.length);
      }
    }
  });

  it("uses large shapes from the first hand", () => {
    const firstHands = seeds.flatMap((seed) => buildDailyDeal(seed, version)[0]);
    expect(firstHands.some((piece) => getShapeById(piece.shapeId)!.category === "large")).toBe(
      true,
    );
  });

  it("gives the same deal for the same seed", () => {
    for (const seed of seeds.slice(0, 50)) {
      expect(buildDailyDeal(seed, version)).toEqual(buildDailyDeal(seed, version));
    }
  });
});
