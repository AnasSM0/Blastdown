/**
 * Playtest finding F6 (2027-01-01): whether a Daily try is past its grace is
 * worked out from the date guard's trusted time, never from the raw phone
 * clock. A clock far ahead must not close today's try, and a clock set back
 * must not keep an expired try open to be finished and counted.
 */
import { act } from "@testing-library/react-native";

import { dailyPuzzleFor } from "../../src/domain/daily/dailyPuzzle";
import { createDailyGameState, placePiece } from "../../src/domain/game";
import type { GameState } from "../../src/domain/gameTypes";
import { STORAGE_KEYS } from "../../src/services/storage/keys";
import { defaultDaily } from "../../src/services/storage/schemas";
import {
  HOUR,
  envelope,
  fakeClock,
  makeHarness,
  mountDaily,
  placeSome,
  savedDaily,
} from "../fixtures/daily/dailyHarness";
import { legalMoves } from "../fixtures/daily/dailyTestPlayer";

const T = Date.UTC(2026, 11, 30, 10);
const TODAY = "2026-12-30";
let wall = T;

beforeEach(() => {
  wall = T;
  jest.spyOn(Date, "now").mockImplementation(() => wall);
});
afterEach(() => jest.restoreAllMocks());

function tryWithMoves(count: number): GameState {
  let state = createDailyGameState(dailyPuzzleFor(TODAY), false, T);
  for (let i = 0; i < count; i++) {
    const move = legalMoves(state)[0];
    state = placePiece(state, move.handId, move, T).state;
  }
  return state;
}

describe("F6: Daily expiry from trusted time", () => {
  it.each([17, 24, 48])(
    "a phone clock %i hours ahead does not close today's try",
    async (aheadHours) => {
      wall = T + aheadHours * HOUR;
      const h = makeHarness({ clock: fakeClock({ wallMs: wall, netMs: T }) });
      const mounted = await mountDaily(h);
      await act(async () => {
        await mounted.result.current.session.openDaily();
      });
      await placeSome(mounted, 5);
      await act(async () => {
        await mounted.result.current.session.flushActiveRun();
      });

      wall += 60_000;
      h.clock.reading = { ...h.clock.reading, wallMs: wall, uptimeMs: HOUR + 60_000, netMs: null };
      await act(async () => {
        await mounted.result.current.daily.refresh();
      });

      expect(mounted.result.current.daily.today).toBe(TODAY);
      expect(mounted.result.current.daily.status).toBe("inProgress");
      expect(savedDaily(h.storage).results[TODAY]).toBeUndefined();
      await mounted.unmount();
    },
  );

  it("a clock set back offline does not keep a try open 30 hours later", async () => {
    const h = makeHarness({ clock: fakeClock({ wallMs: T, netMs: T }) });
    const mounted = await mountDaily(h);
    await act(async () => {
      await mounted.result.current.session.openDaily();
    });
    await placeSome(mounted, 3);
    await act(async () => {
      await mounted.result.current.session.flushActiveRun();
    });

    // Same switch-on, 30 hours on, but the phone clock still says 10:00 on the 30th.
    h.clock.reading = {
      wallMs: T,
      netMs: null,
      uptimeMs: HOUR + 30 * HOUR,
      bootCount: 1,
      utcOffsetMinutes: 0,
    };
    await act(async () => {
      await mounted.result.current.daily.refresh();
    });

    expect(mounted.result.current.daily.tryDate).toBeNull();
    const result = savedDaily(h.storage).results[TODAY];
    expect(result?.finished).toBe(false);
    expect(savedDaily(h.storage).streak.count).toBe(0);
    await mounted.unmount();
  });

  it("after a restart with the clock behind the guarded date, the date guard decides", async () => {
    const h = makeHarness({
      clock: fakeClock({ wallMs: T, netMs: null, uptimeMs: HOUR, bootCount: 2 }),
    });
    // The guard already saw 1 January; the try is from 30 December.
    h.storage.seed(
      STORAGE_KEYS.daily,
      JSON.stringify({
        ...defaultDaily(),
        guard: {
          latestDate: "2027-01-01",
          anchor: {
            timeMs: Date.UTC(2027, 0, 1, 9),
            uptimeMs: 40 * HOUR,
            bootCount: 1,
            wallMs: Date.UTC(2027, 0, 1, 9),
            fromInternet: true,
          },
        },
      }),
    );
    h.storage.seed(STORAGE_KEYS.dailyRun, envelope(tryWithMoves(3)));

    const mounted = await mountDaily(h);

    expect(mounted.result.current.daily.today).toBe("2027-01-01");
    expect(mounted.result.current.daily.tryDate).toBeNull();
    expect(savedDaily(h.storage).results[TODAY]?.finished).toBe(false);
    await mounted.unmount();
  });
});
