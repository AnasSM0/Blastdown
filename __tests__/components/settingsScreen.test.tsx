import { act, fireEvent, render, waitFor } from "@testing-library/react-native";

import { createMemoryStorageService } from "../../src/services/storage/StorageService";
import { StorageServiceProvider } from "../../src/services/storage/StorageServiceProvider";
import { loadSettings } from "../../src/services/storage/settingsStorage";
import { SettingsProvider } from "../../src/state/SettingsProvider";
import { STORAGE_KEYS } from "../../src/services/storage/keys";
import { defaultDaily } from "../../src/services/storage/schemas";
import { makeHarness, mountRoute, savedDaily, type Harness } from "../fixtures/daily/dailyHarness";

const mockBack = jest.fn();
const mockPush = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({ back: mockBack, push: mockPush, replace: jest.fn(), canGoBack: () => true }),
}));

const mockVersion = jest.fn();
jest.mock("../../src/services/updates", () => ({ readRunningVersion: () => mockVersion() }));

beforeEach(() => mockVersion.mockReturnValue({ build: "33", source: "updates-off" }));

async function renderSettings(storage = createMemoryStorageService()) {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const SettingsScreen = require("../../app/settings").default;
  const utils = await render(
    <StorageServiceProvider service={storage}>
      <SettingsProvider>
        <SettingsScreen />
      </SettingsProvider>
    </StorageServiceProvider>,
  );
  return { ...utils, storage };
}

describe("settings screen", () => {
  beforeEach(() => {
    mockBack.mockClear();
    mockPush.mockClear();
  });

  it("persists a toggle change through the provider", async () => {
    const { getByTestId, storage } = await renderSettings();

    await fireEvent(getByTestId("setting-soundEnabled"), "valueChange", false);

    await waitFor(async () => {
      const stored = await loadSettings(storage);
      expect(stored.soundEnabled).toBe(false);
    });
  });

  it("navigates back", async () => {
    const { getByTestId } = await renderSettings();
    await fireEvent.press(getByTestId("settings-back-button"));
    expect(mockBack).toHaveBeenCalledTimes(1);
  });

  it("has no Themes route and navigates to the tutorial replay", async () => {
    const { getByTestId, queryByTestId } = await renderSettings();
    expect(queryByTestId("settings-themes-button")).toBeNull();

    await fireEvent.press(getByTestId("settings-replay-tutorial-button"));
    expect(mockPush).toHaveBeenCalledWith("/tutorial");
  });

  it("opens the fair-play page from its row", async () => {
    const { getByTestId } = await renderSettings();
    expect(getByTestId("settings-fair-play")).toHaveTextContent(/FAIR PLAY/);
    await fireEvent.press(getByTestId("settings-fair-play"));
    expect(mockPush).toHaveBeenCalledWith("/fair-play");
  });

  it("uses the shared reactor environment", async () => {
    const { getByTestId } = await renderSettings();
    expect(getByTestId("reactor-background")).toBeTruthy();
    expect(getByTestId("settings-content")).toBeTruthy();
  });
});

describe("settings screen: version", () => {
  it("shows the build alone when updates are off", async () => {
    const { getByTestId, getByText } = await renderSettings();
    expect(getByText("Build 33")).toBeTruthy();
    expect(getByTestId("settings-version").children).toHaveLength(1);
  });

  it("shows a pushed version's time and note", async () => {
    mockVersion.mockReturnValue({
      build: "33",
      source: "pushed",
      publishedAt: new Date(2026, 11, 23, 14, 5),
      note: "emulator check 1",
    });
    const { getByText } = await renderSettings();
    expect(getByText("Build 33")).toBeTruthy();
    expect(getByText("Updated 23 Dec 2026, 14:05")).toBeTruthy();
    expect(getByText("emulator check 1")).toBeTruthy();
  });
});

describe("settings screen: Daily reminder", () => {
  async function renderWithDaily(harness: Harness) {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const SettingsScreen = require("../../app/settings").default;
    const mounted = await mountRoute(harness, SettingsScreen);
    await mounted.show();
    return mounted;
  }

  it("shows no Daily reminder row without the Daily", async () => {
    const { queryByTestId } = await renderSettings();
    expect(queryByTestId("setting-dailyReminder")).toBeNull();
  });

  it("reflects the stored choice", async () => {
    const harness = makeHarness();
    harness.storage.seed(STORAGE_KEYS.daily, JSON.stringify({ ...defaultDaily(), reminder: "on" }));
    const { view } = await renderWithDaily(harness);
    await waitFor(() => expect(view.getByTestId("setting-dailyReminder").props.value).toBe(true));
  });

  it("turning it on asks the phone and stores on; turning it off stores off", async () => {
    const harness = makeHarness();
    const { view } = await renderWithDaily(harness);
    expect(view.getByTestId("setting-dailyReminder").props.value).toBe(false);
    await act(async () => {
      await fireEvent(view.getByTestId("setting-dailyReminder"), "valueChange", true);
    });
    await waitFor(() => expect(savedDaily(harness.storage).reminder).toBe("on"));
    expect(harness.reminders.asked).toBe(1);
    expect(view.getByTestId("setting-dailyReminder").props.value).toBe(true);
    await act(async () => {
      await fireEvent(view.getByTestId("setting-dailyReminder"), "valueChange", false);
    });
    await waitFor(() => expect(savedDaily(harness.storage).reminder).toBe("off"));
  });
});
