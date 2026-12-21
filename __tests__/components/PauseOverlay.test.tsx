import { fireEvent, render } from "@testing-library/react-native";

import { PauseOverlay } from "../../src/components/modals/PauseOverlay";

function props() {
  return {
    onResume: jest.fn(),
    onRestart: jest.fn(),
    onHome: jest.fn(),
    settings: { soundEnabled: true, musicEnabled: true, hapticsEnabled: true },
    onToggle: jest.fn(),
  };
}

describe("PauseOverlay", () => {
  it("fires resume, restart, and home", async () => {
    const p = props();
    const result = await render(<PauseOverlay {...p} />);
    await fireEvent.press(result.getByTestId("resume-button"));
    await fireEvent.press(result.getByTestId("pause-restart-button"));
    await fireEvent.press(result.getByTestId("pause-home-button"));
    expect(p.onResume).toHaveBeenCalledTimes(1);
    expect(p.onRestart).toHaveBeenCalledTimes(1);
    expect(p.onHome).toHaveBeenCalledTimes(1);
  });

  it("shows the sound, music and haptics choices the player has made", async () => {
    const result = await render(
      <PauseOverlay
        {...props()}
        settings={{ soundEnabled: false, musicEnabled: true, hapticsEnabled: false }}
      />,
    );
    expect(result.getByTestId("toggle-sound").props.value).toBe(false);
    expect(result.getByTestId("toggle-music").props.value).toBe(true);
    expect(result.getByTestId("toggle-haptics").props.value).toBe(false);
  });

  it("changes a setting when its switch is flipped", async () => {
    const p = props();
    const result = await render(<PauseOverlay {...p} />);
    await fireEvent(result.getByTestId("toggle-sound"), "valueChange", false);
    await fireEvent(result.getByTestId("toggle-music"), "valueChange", false);
    await fireEvent(result.getByTestId("toggle-haptics"), "valueChange", false);
    expect(p.onToggle.mock.calls).toEqual([
      ["soundEnabled", false],
      ["musicEnabled", false],
      ["hapticsEnabled", false],
    ]);
  });

  it("shows whether the player has asked for less motion", async () => {
    const result = await render(<PauseOverlay {...props()} reducedMotion />);
    expect(result.getByTestId("toggle-reduced-motion").props.value).toBe(true);
    const off = await render(<PauseOverlay {...props()} />);
    expect(off.getByTestId("toggle-reduced-motion").props.value).toBe(false);
  });

  it("lets the player switch reduced motion on and off", async () => {
    const p = props();
    const result = await render(<PauseOverlay {...p} />);
    const toggle = result.getByTestId("toggle-reduced-motion");
    expect(toggle.props.disabled).toBeFalsy();
    await fireEvent(toggle, "valueChange", true);
    expect(p.onToggle.mock.calls).toEqual([["reducedMotion", true]]);
  });

  it("is announced as Paused", async () => {
    const result = await render(<PauseOverlay {...props()} />);
    expect(result.getByLabelText(/paused/i)).toBeTruthy();
  });
});
