import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
import { AppState, Platform, type AppStateStatus } from "react-native";

import RootLayout from "../../app/_layout";
import HomeScreen from "../../app/index";
import PrivacyScreen from "../../app/privacy";
import { STATISTICS } from "../../src/config/statistics";
import { AdServiceProvider } from "../../src/services/ads";
import { SettingsProvider } from "../../src/state/SettingsProvider";
import { StatisticsProvider } from "../../src/state/StatisticsProvider";
import { loadStatistics } from "../../src/services/statistics/statisticsStorage";
import { StorageServiceProvider, createMemoryStorageService } from "../../src/services/storage";

const mockConstants = { expoConfig: { extra: { appEnv: "preview" } } };
let mockScreen: () => React.ReactNode = () => null;

jest.mock("expo-constants", () => ({
  __esModule: true,
  default: {
    get expoConfig() {
      return mockConstants.expoConfig;
    },
  },
}));
// The real one needs the phone's audio player.
jest.mock("../../src/services/audio/ExpoAudioService", () => ({
  createExpoAudioService: () =>
    jest.requireActual("../../src/services/audio").createNoOpAudioService(),
}));
// Google's advertisement library is only in the phone's build.
jest.mock("../../src/services/ads/GoogleMobileAdsService", () => ({
  createGoogleMobileAdsService: () =>
    jest.requireActual("../../src/services/ads/MockAdService").createMockAdService(),
}));
// A test build reads Google's sample units from the library's table.
jest.mock("react-native-google-mobile-ads", () => ({
  TestIds: { REWARDED: "sample-rewarded", INTERSTITIAL: "sample-interstitial" },
}));
// The real provider shows nothing until a phone reports its screen's edges.
jest.mock(
  "react-native-safe-area-context",
  () => jest.requireActual("react-native-safe-area-context/jest/mock").default,
);
jest.mock("expo-application", () => ({ nativeBuildVersion: "34" }));
jest.mock("expo-router", () => ({
  Stack: () => mockScreen(),
  useRouter: () => ({
    push: jest.fn(),
    replace: jest.fn(),
    back: jest.fn(),
    canGoBack: () => true,
  }),
  useFocusEffect: jest.fn(),
}));

type Sent = { event: string; properties: Record<string, unknown> };
const developmentFlag = globalThis as { __DEV__?: boolean };
const realFetch = global.fetch;
let sent: Sent[];
const undone: { restore: () => void }[] = [];
let changeAppState: (state: AppStateStatus) => void;

/** A build that sends: a release bundle on Android with a project key. */
function sendingBuild() {
  developmentFlag.__DEV__ = false;
  undone.push(
    jest.replaceProperty(Platform, "OS", "android"),
    // Never the real address, not even with fetch replaced.
    jest.replaceProperty(STATISTICS, "host", "https://stats.example"),
    jest.replaceProperty(STATISTICS, "projectKey", "phc_dummy"),
  );
}

beforeEach(async () => {
  await AsyncStorage.clear();
  sent = [];
  mockScreen = () => null;
  mockConstants.expoConfig.extra.appEnv = "preview";
  global.fetch = jest.fn(async (url: unknown, init?: RequestInit) => {
    if (!String(url).startsWith(STATISTICS.host)) throw new Error("offline");
    sent.push(...(JSON.parse(init?.body as string) as { batch: Sent[] }).batch);
    return { ok: true, status: 200, json: async () => ({ results: {} }) };
  }) as unknown as typeof fetch;
  const listeners = new Set<(state: AppStateStatus) => void>();
  const appState = jest.spyOn(AppState, "addEventListener");
  undone.push({ restore: () => appState.mockRestore() });
  appState.mockImplementation((type, listener) => {
    if (type === "change") listeners.add(listener as (state: AppStateStatus) => void);
    return { remove: () => listeners.delete(listener as (state: AppStateStatus) => void) };
  });
  changeAppState = (state) => listeners.forEach((listener) => listener(state));
});

afterEach(() => {
  developmentFlag.__DEV__ = true;
  global.fetch = realFetch;
  // Not restoreAllMocks: that would also empty the AsyncStorage stand-in.
  for (const undo of undone.splice(0)) undo.restore();
});

const statisticsRequests = () =>
  (global.fetch as jest.Mock).mock.calls.filter(([url]) => String(url).startsWith(STATISTICS.host));

describe("statistics in the running game", () => {
  it("count the day when the game opens, and a run started from Home", async () => {
    sendingBuild();
    mockScreen = () => <HomeScreen />;
    const result = await render(<RootLayout />);
    await waitFor(() => expect(sent.map((entry) => entry.event)).toEqual(["day_active"]));
    expect(sent[0].properties).toMatchObject({ dayN: 0, build: "34", kind: "test" });

    await waitFor(() =>
      expect(result.getByTestId("play-button").props.accessibilityState.disabled).toBe(false),
    );
    await fireEvent.press(result.getByTestId("play-button"));
    await act(async () => changeAppState("background"));
    await waitFor(() => expect(sent.map((entry) => entry.event)).toContain("run_start"));
  });

  it("mark the store version as a release", async () => {
    sendingBuild();
    mockConstants.expoConfig.extra.appEnv = "production";
    await render(<RootLayout />);
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0].properties.kind).toBe("release");
  });

  it.each([
    ["a development build", () => (developmentFlag.__DEV__ = true)],
    ["a build without a project key", () => (STATISTICS.projectKey = null)],
    ["an iPhone", () => (Platform.OS = "ios")],
  ])("send nothing from %s", async (_what, make) => {
    sendingBuild();
    make();
    await render(<RootLayout />);
    await act(async () => changeAppState("background"));
    await act(async () => changeAppState("active"));
    expect(statisticsRequests()).toEqual([]);
    expect(await AsyncStorage.getItem("blastdown/statistics/v1")).toBeNull();
  });
});

async function renderPrivacy(storage = createMemoryStorageService()) {
  const result = await render(
    <StorageServiceProvider service={storage}>
      <StatisticsProvider>
        <SettingsProvider>
          <AdServiceProvider>
            <PrivacyScreen />
          </AdServiceProvider>
        </SettingsProvider>
      </StatisticsProvider>
    </StorageServiceProvider>,
  );
  const statisticsSwitch = () => result.getByLabelText("Share anonymous statistics");
  // Android's switch calls its value `on`.
  const isOn = () => statisticsSwitch().props.value ?? statisticsSwitch().props.on;
  return { result, storage, statisticsSwitch, isOn };
}

describe("the statistics switch", () => {
  it.each([
    ["a build that sends", sendingBuild],
    ["a development build", () => {}],
  ])("is on at first, turns off and stays off, in %s", async (_what, make) => {
    make();
    const first = await renderPrivacy();
    expect(first.isOn()).toBe(true);

    await fireEvent(first.statisticsSwitch(), "valueChange", false);
    expect(first.isOn()).toBe(false);
    await waitFor(async () =>
      expect(await loadStatistics(first.storage)).toMatchObject({
        enabled: false,
        queue: { events: [], heldSessionEnd: null },
      }),
    );

    await first.result.unmount();
    const second = await renderPrivacy(first.storage);
    await waitFor(() => expect(second.isOn()).toBe(false));
    await fireEvent(second.statisticsSwitch(), "valueChange", true);
    await waitFor(async () => expect((await loadStatistics(first.storage)).enabled).toBe(true));
  });
});

describe("the privacy screen's text", () => {
  it.each([
    [
      "ON THIS DEVICE",
      "BlastDown stores your active run, settings, tutorial status, best score, play totals, Daily Puzzle results and streak locally. BlastDown has no account system or cloud save.",
    ],
    [
      "ADVERTISING",
      "Optional Freeze, Defuse, Undo, continue and streak restore ads, and the ads shown between some runs, use Google Mobile Ads. The advertising SDK may process device identifiers, approximate location derived from network information, diagnostics, interactions, and ad performance data under your consent choices and Google's policies.",
    ],
    [
      "DAILY PUZZLE",
      "To confirm today's date the game asks a Google server for the time. The request says nothing about you. The optional reminder is scheduled on this device only.",
    ],
    [
      "ANONYMOUS STATISTICS",
      "Helps us see what works: how often the game is played, how runs end, which features are used. No name, account, advertising ID or device number is sent.",
    ],
  ])("says under %s what the owner approved", async (heading, body) => {
    const { result } = await renderPrivacy();
    expect(result.getByText(heading)).toBeTruthy();
    expect(result.getByText(body)).toBeTruthy();
  });
});
