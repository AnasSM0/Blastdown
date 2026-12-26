import { act, fireEvent, render, userEvent, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";

import { AnalyticsServiceProvider } from "../../src/services/analytics/AnalyticsServiceProvider";
import { createMemoryAnalyticsService } from "../../src/services/analytics/MemoryAnalyticsService";
import { AudioServiceProvider } from "../../src/services/audio";
import {
  createMemoryStorageService,
  STORAGE_KEYS,
  StorageServiceProvider,
} from "../../src/services/storage";
import { defaultProfile } from "../../src/services/storage/schemas";
import { GameSessionProvider } from "../../src/state/GameSessionProvider";
import { ProfileProvider } from "../../src/state/ProfileProvider";
import { SettingsProvider } from "../../src/state/SettingsProvider";

const mockReplace = jest.fn();
const mockBack = jest.fn();

jest.mock("expo-router", () => ({
  useRouter: () => ({
    push: jest.fn(),
    back: mockBack,
    replace: mockReplace,
    canGoBack: () => true,
  }),
}));

jest.mock("expo-status-bar", () => ({ StatusBar: () => null }));

type Analytics = ReturnType<typeof createMemoryAnalyticsService>;
type Storage = ReturnType<typeof createMemoryStorageService>;

function openTutorial(tutorialCompleted: boolean) {
  const storage = createMemoryStorageService();
  storage.seed(STORAGE_KEYS.profile, JSON.stringify({ ...defaultProfile(0), tutorialCompleted }));
  const analytics = createMemoryAnalyticsService();
  function Providers({ children }: { children: ReactNode }) {
    return (
      <StorageServiceProvider service={storage}>
        <SettingsProvider>
          <AudioServiceProvider>
            <AnalyticsServiceProvider service={analytics}>
              <ProfileProvider>
                <GameSessionProvider>{children}</GameSessionProvider>
              </ProfileProvider>
            </AnalyticsServiceProvider>
          </AudioServiceProvider>
        </SettingsProvider>
      </StorageServiceProvider>
    );
  }
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const TutorialScreen = require("../../app/tutorial").default;
  return { storage, analytics, screen: render(<TutorialScreen />, { wrapper: Providers }) };
}

/** The board is sized from the room it is given, which tests have to report. */
async function layOut(result: Awaited<ReturnType<typeof render>>) {
  await act(async () => {
    fireEvent(result.getByTestId("tutorial-play-area"), "layout", {
      nativeEvent: { layout: { x: 0, y: 0, width: 328, height: 700 } },
    });
  });
}

/** Plays every step through to the last one. */
async function walkToLastStep(result: Awaited<ReturnType<typeof render>>) {
  await layOut(result);
  const user = userEvent.setup();
  const play = async (handId: string, cell: string) => {
    await user.press(result.getByTestId(`tray-piece-${handId}`));
    await user.press(result.getByTestId(cell));
  };
  const next = () => user.press(result.getByTestId("tutorial-next-button"));
  await play("tut-1", "cell-4-4");
  await next();
  await play("tut-2", "cell-3-7");
  await next();
  await next();
  await play("tut-4", "cell-5-7");
  await next();
  await next();
  return next;
}

async function savedProfile(storage: Storage) {
  const raw = await storage.getItem(STORAGE_KEYS.profile);
  return raw ? JSON.parse(raw) : null;
}

function count(analytics: Analytics, name: Parameters<Analytics["count"]>[0]) {
  return analytics.count(name);
}

describe("the tutorial's last button", () => {
  beforeEach(() => {
    mockReplace.mockClear();
    mockBack.mockClear();
  });

  it("reads PLAY for a first-time player and starts their first run", async () => {
    const { storage, analytics, screen } = openTutorial(false);
    const result = await screen;
    const finish = await walkToLastStep(result);
    await waitFor(() =>
      expect(result.getByTestId("tutorial-next-button")).toHaveTextContent("PLAY"),
    );

    await finish();

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/game"));
    expect(mockBack).not.toHaveBeenCalled();
    expect(count(analytics, "tutorial_complete")).toBe(1);
    expect(count(analytics, "run_start")).toBe(1);
    await waitFor(async () => expect((await savedProfile(storage))?.tutorialCompleted).toBe(true));
  });

  it("starts one run however fast PLAY is pressed twice", async () => {
    const { analytics, screen } = openTutorial(false);
    const result = await screen;
    await walkToLastStep(result);
    await waitFor(() =>
      expect(result.getByTestId("tutorial-next-button")).toHaveTextContent("PLAY"),
    );

    await act(async () => {
      fireEvent.press(result.getByTestId("tutorial-next-button"));
      fireEvent.press(result.getByTestId("tutorial-next-button"));
    });

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/game"));
    expect(mockReplace).toHaveBeenCalledTimes(1);
    expect(count(analytics, "tutorial_complete")).toBe(1);
    expect(count(analytics, "run_start")).toBe(1);
  });

  it("reads DONE when opened again later, and ends as it always has", async () => {
    const { analytics, screen } = openTutorial(true);
    const result = await screen;
    const finish = await walkToLastStep(result);
    expect(result.getByTestId("tutorial-next-button")).toHaveTextContent("DONE");

    await finish();

    expect(mockBack).toHaveBeenCalledTimes(1);
    expect(mockReplace).not.toHaveBeenCalledWith("/game");
    expect(count(analytics, "tutorial_complete")).toBe(1);
    expect(count(analytics, "run_start")).toBe(0);
  });

  it("skips as it always has, for a first-time player too", async () => {
    const { analytics, screen } = openTutorial(false);
    const result = await screen;
    await layOut(result);
    const user = userEvent.setup();
    await user.press(result.getByTestId("tray-piece-tut-1"));
    await user.press(result.getByTestId("cell-4-4"));
    await user.press(result.getByTestId("tutorial-skip-button"));

    expect(mockBack).toHaveBeenCalledTimes(1);
    expect(mockReplace).not.toHaveBeenCalledWith("/game");
    expect(analytics.events.filter((event) => event.name === "tutorial_skip")).toEqual([
      { name: "tutorial_skip", step: 1 },
    ]);
    expect(count(analytics, "run_start")).toBe(0);
  });
});
