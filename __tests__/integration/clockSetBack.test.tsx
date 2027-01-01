/**
 * Playtest finding F1 (2027-01-01), through the providers: setting the phone
 * clock back must neither delete an honest run nor reopen the Daily's scored
 * try again and again.
 */
import { act } from "@testing-library/react-native";

import { STORAGE_KEYS } from "../../src/services/storage/keys";
import {
  HOUR,
  fakeClock,
  makeHarness,
  mountDaily,
  placeSome,
  savedRun,
} from "../fixtures/daily/dailyHarness";

const T = Date.UTC(2026, 11, 30, 10);
let wall = T;

beforeEach(() => {
  wall = T;
  jest.spyOn(Date, "now").mockImplementation(() => wall);
});
afterEach(() => jest.restoreAllMocks());

type Mounted = Awaited<ReturnType<typeof mountDaily>>;
const held = (m: Mounted) => m.result.current.session.controller.state;

describe("F1: clock set back", () => {
  it.each([60_000, 24 * HOUR])(
    "keeps a normal run when the clock goes back %i ms before its start",
    async (back) => {
      const h = makeHarness({ clock: fakeClock({ wallMs: T }) });
      const first = await mountDaily(h);
      await act(async () => {
        first.result.current.session.startNewRun();
      });
      await placeSome(first, 5);
      wall = T - back;
      await placeSome(first, 1);
      await act(async () => {
        await first.result.current.session.flushActiveRun();
      });
      const placed = held(first).piecesPlaced;
      await first.unmount();

      const again = await mountDaily(h);
      expect(again.result.current.session.canContinue).toBe(true);
      expect(held(again).piecesPlaced).toBe(placed);
      expect(h.storage.store.has(STORAGE_KEYS.activeRun)).toBe(true);
      expect(savedRun(h.storage, "activeRun")?.lastUpdatedAt).toBeGreaterThanOrEqual(
        held(again).startedAt,
      );
      await again.unmount();
    },
  );

  it("resumes the one scored Daily try instead of opening a new one each time", async () => {
    const h = makeHarness({ clock: fakeClock({ wallMs: T, netMs: T }) });
    const first = await mountDaily(h);
    await act(async () => {
      await first.result.current.session.openDaily();
    });
    await placeSome(first, 12);
    const startedAt = held(first).startedAt;
    let placed = held(first).piecesPlaced;

    for (let round = 0; round < 3; round++) {
      const current = round === 0 ? first : await mountDaily(h);
      if (round > 0) {
        let opened = false;
        await act(async () => {
          opened = await current.result.current.session.openDaily();
        });
        expect(opened).toBe(true);
        // The same try, resumed where it was left.
        expect(held(current).daily?.practice).toBe(false);
        expect(held(current).startedAt).toBe(startedAt);
        expect(held(current).piecesPlaced).toBe(placed);
      }
      wall -= HOUR;
      await placeSome(current, 1);
      placed = held(current).piecesPlaced;
      await act(async () => {
        await current.result.current.session.flushActiveRun();
      });
      await current.unmount();
    }

    expect(h.analytics.count("daily_start")).toBe(1);
    expect(savedRun(h.storage, "dailyRun")?.piecesPlaced).toBe(placed);
  });
});
