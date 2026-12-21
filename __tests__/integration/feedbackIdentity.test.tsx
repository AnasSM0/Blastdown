import { act, fireEvent, render, renderHook, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { Pressable, Text } from "react-native";

import { useFeedback } from "../../src/hooks/useFeedback";
import { AudioServiceProvider } from "../../src/services/audio/AudioServiceProvider";
import { createNoOpAudioService } from "../../src/services/audio/NoOpAudioService";
import { createMemoryStorageService, StorageServiceProvider } from "../../src/services/storage";
import { SettingsProvider, useSettings } from "../../src/state/SettingsProvider";

function fixture() {
  const audio = createNoOpAudioService();
  const storage = createMemoryStorageService();
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <StorageServiceProvider service={storage}>
        <SettingsProvider>
          <AudioServiceProvider service={audio}>{children}</AudioServiceProvider>
        </SettingsProvider>
      </StorageServiceProvider>
    );
  }
  return { audio, Wrapper };
}

function PickupButton() {
  const feedback = useFeedback();
  const { loaded } = useSettings();
  return (
    <Pressable testID="pickup" disabled={!loaded} onPress={() => feedback.emit("piecePickup")}>
      <Text>{loaded ? "ready" : "loading"}</Text>
    </Pressable>
  );
}

describe("imperative feedback event identities", () => {
  it("does not confuse independent emitters' first events", async () => {
    const { audio, Wrapper } = fixture();
    const { result } = await renderHook(
      () => ({ first: useFeedback(), second: useFeedback(), loaded: useSettings().loaded }),
      { wrapper: Wrapper },
    );
    await waitFor(() => expect(result.current.loaded).toBe(true));
    await act(async () => {
      result.current.first.emit("piecePickup");
      result.current.second.emit("piecePickup");
    });
    expect(audio.cues).toHaveLength(2);
    expect(new Set(audio.cues.map((cue) => cue.identity)).size).toBe(2);
  });

  it("keeps a fresh screen's pickup audible with the same application service", async () => {
    const { audio, Wrapper } = fixture();
    const view = await render(<PickupButton key="first-screen" />, { wrapper: Wrapper });
    await view.findByText("ready");
    await fireEvent.press(view.getByTestId("pickup"));
    await view.rerender(<PickupButton key="returned-screen" />);
    await view.findByText("ready");
    await fireEvent.press(view.getByTestId("pickup"));
    expect(audio.cues).toHaveLength(2);
    expect(new Set(audio.cues.map((cue) => cue.identity)).size).toBe(2);
    expect(audio.lifecycleCalls).not.toContain("release");
  });

  it("still deduplicates a caller-supplied committed event identity", async () => {
    const { audio, Wrapper } = fixture();
    const { result } = await renderHook(
      () => ({ first: useFeedback(), second: useFeedback(), loaded: useSettings().loaded }),
      { wrapper: Wrapper },
    );
    await waitFor(() => expect(result.current.loaded).toBe(true));
    await act(async () => {
      result.current.first.emit("validPlacement", { identity: "s0:t1" });
      result.current.second.emit("validPlacement", { identity: "s0:t1" });
    });
    expect(audio.cues).toEqual([
      { identity: "s0:t1", cue: "validPlacement", semitones: undefined },
    ]);
  });
});
