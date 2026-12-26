import { render } from "@testing-library/react-native";
import { StyleSheet, type TextStyle, type ViewStyle } from "react-native";
import type { ReactElement } from "react";

import { GameScreenContent } from "../../app/game";
import { ErrorRecoveryView } from "../../src/components/ErrorBoundary/ErrorRecoveryView";
import { HomeScreenView } from "../../src/components/HomeScreen";
import { GameOverOverlay } from "../../src/components/modals/GameOverOverlay";
import { DefuseConfirmCard } from "../../src/components/modals/DefuseConfirmCard";
import { PauseOverlay } from "../../src/components/modals/PauseOverlay";
import { RunConfirmationCard } from "../../src/components/modals/RunConfirmationCard";
import { ResultsView } from "../../src/components/ResultsScreen";
import { SettingsView } from "../../src/components/SettingsScreen/SettingsView";
import { TutorialView } from "../../src/components/Tutorial";
import { tutorialWrapper } from "../fixtures/tutorialProviders";
import { defaultSettings } from "../../src/services/storage/schemas";
import { resolveTheme } from "../../src/ui/themes";

type Rgb = [number, number, number];
type Node = { type: string; props: { style?: unknown }; children: (Node | string)[] | null };

const theme = resolveTheme(undefined);
const noop = jest.fn();
const stats = {
  score: 4200,
  bestCombo: 3,
  linesCleared: 12,
  piecesPlaced: 40,
  piecesDefused: 5,
  explosions: 2,
  rubbleCleared: 4,
};

const home = (canContinue: boolean) => (
  <HomeScreenView
    bestScore={4200}
    classicBestScore={900}
    canContinue={canContinue}
    onPlay={noop}
    onContinue={noop}
    onSettings={noop}
    onHowToPlay={noop}
    onProgress={noop}
    onPrivacy={noop}
    reducedMotion
  />
);

const TutorialProviders = tutorialWrapper();

const SCREENS: [string, ReactElement][] = [
  ["home", home(false)],
  ["home with a run", home(true)],
  [
    "game",
    <GameScreenContent
      key="game"
      controllerOptions={{ seed: "look", now: () => 0 }}
      boardSize={320}
    />,
  ],
  [
    "results",
    <ResultsView
      key="results"
      stats={stats}
      bestScore={9000}
      onPlayAgain={noop}
      onHome={noop}
      reducedMotion
    />,
  ],
  [
    "settings",
    <SettingsView
      key="settings"
      settings={defaultSettings()}
      onToggle={noop}
      onBack={noop}
      onReplayTutorial={noop}
      onPrivacy={noop}
      onFairPlay={noop}
      version={["Build 33", "Updated 23 Dec 2026, 14:05", "emulator check 1"]}
      reducedMotion
    />,
  ],
  [
    "tutorial",
    <TutorialProviders key="tutorial">
      <TutorialView onComplete={noop} onSkip={noop} boardSize={328} />
    </TutorialProviders>,
  ],
  [
    "pause",
    <PauseOverlay
      key="pause"
      onResume={noop}
      onRestart={noop}
      onHome={noop}
      settings={{ soundEnabled: true, musicEnabled: true, hapticsEnabled: true }}
      onToggle={noop}
      reducedMotion
    />,
  ],
  ["defuse", <DefuseConfirmCard key="defuse" onConfirm={noop} onCancel={noop} reducedMotion />],
  [
    "restart",
    <RunConfirmationCard
      key="restart"
      kind="restart"
      title="RESTART THIS RUN?"
      message="Your current run will be replaced."
      confirmLabel="RESTART"
      onConfirm={noop}
      onCancel={noop}
      reducedMotion
    />,
  ],
  ["game over", <GameOverOverlay key="over" score={10} best={20} onEndRun={noop} reducedMotion />],
  ["error", <ErrorRecoveryView key="error" onRetry={noop} />],
];

function parse(color: string): { rgb: Rgb; alpha: number } | null {
  const hex = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(color);
  if (hex) {
    const at = (index: number) => parseInt(hex[1].slice(index, index + 2), 16);
    return { rgb: [at(0), at(2), at(4)], alpha: hex[2] ? parseInt(hex[2], 16) / 255 : 1 };
  }
  const rgba = /^rgba\((\d+), (\d+), (\d+), ([\d.]+)\)$/.exec(color);
  return rgba
    ? { rgb: [Number(rgba[1]), Number(rgba[2]), Number(rgba[3])], alpha: Number(rgba[4]) }
    : null;
}

function over(top: string, under: Rgb): Rgb {
  const color = parse(top);
  if (!color) {
    return under;
  }
  return under.map((v, i) => color.rgb[i] * color.alpha + v * (1 - color.alpha)) as Rgb;
}

function luminance(rgb: Rgb): number {
  const [r, g, b] = rgb.map((v) => {
    const value = v / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: Rgb, b: Rgb): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

/** Every piece of text with its contrast against what is painted behind it. */
function readText(
  node: Node,
  behind: Rgb,
  found: { text: string; ratio: number }[],
  inherited = "#000000",
): typeof found {
  const style = (StyleSheet.flatten(node.props.style as ViewStyle) ?? {}) as ViewStyle & TextStyle;
  const fill = typeof style.backgroundColor === "string" ? style.backgroundColor : null;
  const here = fill && !(fill === theme.appBackground) ? over(fill, behind) : behind;
  const color = typeof style.color === "string" ? style.color : inherited;
  for (const child of node.children ?? []) {
    if (typeof child === "string") {
      found.push({ text: child, ratio: contrast(over(color, here), here) });
    } else {
      readText(child, here, found, color);
    }
  }
  return found;
}

describe.each(SCREENS)("the %s screen", (_name, screen) => {
  it("has readable text at both ends of the background", async () => {
    const result = await render(screen);
    const tree = result.toJSON() as unknown as Node;
    for (const end of [theme.background.base, theme.background.glow]) {
      const texts = readText(tree, parse(end)!.rgb, []);
      expect(texts.length).toBeGreaterThan(0);
      expect(texts.filter(({ ratio }) => ratio < 4.5)).toEqual([]);
    }
  });

  it("uses plain words", async () => {
    const result = await render(screen);
    const words = readText(result.toJSON() as unknown as Node, [0, 0, 0], []).map((t) => t.text);
    expect(words.join(" | ")).not.toMatch(/reactor|telemetry|08×08|state held|active run/i);
  });
});

describe("what the screens say", () => {
  it("tells a new player and a returning player what the big button does", async () => {
    const fresh = await render(home(false));
    expect(fresh.getByText("PLAY")).toBeTruthy();
    expect(fresh.getByText("NEW GAME")).toBeTruthy();
    const back = await render(home(true));
    expect(back.getByText("CONTINUE")).toBeTruthy();
    expect(back.getByText("PICK UP WHERE YOU LEFT OFF")).toBeTruthy();
    expect(back.getByText("BEST SCORE")).toBeTruthy();
  });

  it("shows the stars the best score earned", async () => {
    const result = await render(home(false));
    expect(result.getByTestId("home-stars")).toBeTruthy();
  });

  it("titles the run summary plainly", async () => {
    const result = await render(
      <ResultsView stats={stats} bestScore={9000} onPlayAgain={noop} onHome={noop} reducedMotion />,
    );
    expect(result.getByText("YOUR RUN")).toBeTruthy();
  });
});
