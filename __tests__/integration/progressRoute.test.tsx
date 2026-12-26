import { fireEvent, render, waitFor } from "@testing-library/react-native";

import ProgressScreen from "../../app/progress";
import {
  createMemoryStorageService,
  STORAGE_KEYS,
  StorageServiceProvider,
} from "../../src/services/storage";
import { defaultProfile } from "../../src/services/storage/schemas";
import { ProfileProvider } from "../../src/state/ProfileProvider";
import { SettingsProvider } from "../../src/state/SettingsProvider";

const mockBack = jest.fn();
const mockReplace = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({
    back: mockBack,
    replace: mockReplace,
    push: jest.fn(),
    canGoBack: () => true,
  }),
}));
jest.mock("expo-status-bar", () => ({ StatusBar: () => null }));

describe("the My Progress route", () => {
  it("shows the saved totals and goes back", async () => {
    const storage = createMemoryStorageService();
    storage.seed(
      STORAGE_KEYS.profile,
      JSON.stringify({ ...defaultProfile(0), totalRuns: 48, bestScore: 5_300, bestCombo: 6 }),
    );
    const result = await render(
      <StorageServiceProvider service={storage}>
        <SettingsProvider>
          <ProfileProvider>
            <ProgressScreen />
          </ProfileProvider>
        </SettingsProvider>
      </StorageServiceProvider>,
    );
    await waitFor(() =>
      expect(result.getByTestId("progress-total-runs-played")).toHaveTextContent("Runs played48"),
    );
    expect(result.getByTestId("progress-total-best-score")).toHaveTextContent("Best score5,300");
    expect(result.getByTestId("progress-month-title")).toBeTruthy();

    await fireEvent.press(result.getByTestId("progress-back"));
    expect(mockBack).toHaveBeenCalledTimes(1);
  });
});
