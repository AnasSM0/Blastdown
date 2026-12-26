/* eslint-disable import/first */
import type { ComponentProps } from "react";
import { render } from "@testing-library/react-native";
import { StyleSheet, Text } from "react-native";

let mockHeight = 640;
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => ({ width: 360, height: mockHeight, scale: 3, fontScale: 1.3 }),
}));

import { HomeScreenView } from "../../src/components/HomeScreen";

function viewProps(overrides: Partial<ComponentProps<typeof HomeScreenView>> = {}) {
  return {
    bestScore: 2600,
    canContinue: true,
    onPlay: jest.fn(),
    onContinue: jest.fn(),
    onSettings: jest.fn(),
    onHowToPlay: jest.fn(),
    onProgress: jest.fn(),
    onPrivacy: jest.fn(),
    ...overrides,
  };
}

const card = <Text testID="daily-card-stub">card</Text>;

beforeEach(() => {
  mockHeight = 640;
});

// Seen on the emulator at 360x640 with font scale 1.3 and the restore offer
// open: NEW GAME was cut off and HOW TO PLAY and the privacy link were off
// screen. The look spec hides the block picture first, then the stars.
describe("Home on a short screen with the Daily card", () => {
  it("hides the block picture and then the best-score stars", async () => {
    const view = await render(<HomeScreenView {...viewProps({ dailyCard: card })} />);
    expect(view.queryByTestId("home-blocks", { includeHiddenElements: true })).toBeNull();
    expect(view.queryByTestId("home-stars")).toBeNull();
    expect(view.getByTestId("best-score")).toBeTruthy();
  });

  it("can still reach every button when the content is taller than the screen", async () => {
    const view = await render(<HomeScreenView {...viewProps({ dailyCard: card })} />);
    const scroll = view.getByTestId("home-scroll");
    expect(StyleSheet.flatten(scroll.props.contentContainerStyle)).toMatchObject({
      flexGrow: 1,
      justifyContent: "space-between",
    });
    expect(view.getByTestId("play-button")).toBeTruthy();
    expect(view.getByTestId("how-to-play-button")).toBeTruthy();
    expect(view.getByTestId("privacy-link")).toBeTruthy();
  });

  it("keeps the stars without the Daily card", async () => {
    const view = await render(<HomeScreenView {...viewProps()} />);
    expect(view.getByTestId("home-stars")).toBeTruthy();
  });

  it("keeps the picture and the stars on a tall screen", async () => {
    mockHeight = 900;
    const view = await render(<HomeScreenView {...viewProps({ dailyCard: card })} />);
    expect(view.getByTestId("home-blocks", { includeHiddenElements: true })).toBeTruthy();
    expect(view.getByTestId("home-stars")).toBeTruthy();
  });
});
