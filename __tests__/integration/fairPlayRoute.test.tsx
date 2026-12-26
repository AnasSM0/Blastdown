import { fireEvent, render } from "@testing-library/react-native";

import FairPlayScreen from "../../app/fair-play";
import { createMemoryStorageService, StorageServiceProvider } from "../../src/services/storage";
import { SettingsProvider } from "../../src/state/SettingsProvider";
import {
  FAIR_PLAY_DAILY,
  FAIR_PLAY_INTRO,
  FAIR_PLAY_RULES_HEADING,
  fairPlayRules,
} from "../../src/ui/fairPlayCopy";

const mockBack = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({ back: mockBack, replace: jest.fn(), push: jest.fn(), canGoBack: () => true }),
}));
jest.mock("expo-status-bar", () => ({ StatusBar: () => null }));

async function renderFairPlay() {
  return render(
    <StorageServiceProvider service={createMemoryStorageService()}>
      <SettingsProvider>
        <FairPlayScreen />
      </SettingsProvider>
    </StorageServiceProvider>,
  );
}

describe("the fair-play screen", () => {
  it("shows the intro, the heading, the four rules as a list and the Daily paragraph, in order", async () => {
    const view = await renderFairPlay();
    expect(view.getByText("FAIR PLAY")).toBeTruthy();
    const texts = [FAIR_PLAY_INTRO, FAIR_PLAY_RULES_HEADING, ...fairPlayRules(), FAIR_PLAY_DAILY];
    const shown = view
      .getAllByTestId(/^fair-play-(intro|heading|rule-\d|daily)$/)
      .map((node) => String(node.props.testID));
    expect(shown).toEqual([
      "fair-play-intro",
      "fair-play-heading",
      "fair-play-rule-1",
      "fair-play-rule-2",
      "fair-play-rule-3",
      "fair-play-rule-4",
      "fair-play-daily",
    ]);
    for (const text of texts) {
      expect(view.getByText(text)).toBeTruthy();
    }
    expect(view.getByTestId("fair-play-rule-1").props.accessibilityLabel).toBe(
      `Rule 1 of 4. ${fairPlayRules()[0]}`,
    );
  });

  it("goes back", async () => {
    const view = await renderFairPlay();
    await fireEvent.press(view.getByTestId("fair-play-back"));
    expect(mockBack).toHaveBeenCalledTimes(1);
  });
});
