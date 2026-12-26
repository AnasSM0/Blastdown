import type { ReactNode } from "react";

import { AudioServiceProvider, createNoOpAudioService } from "../../src/services/audio";
import type { RecordingAudioService } from "../../src/services/audio";
import { StorageServiceProvider, createMemoryStorageService } from "../../src/services/storage";
import { SettingsProvider } from "../../src/state/SettingsProvider";

/** What the tutorial needs around it in the app: saved settings and the sound
 *  service. Its played steps make the game's own sounds. */
export function tutorialWrapper(audio: RecordingAudioService = createNoOpAudioService()) {
  const storage = createMemoryStorageService();
  return function TutorialProviders({ children }: { children: ReactNode }) {
    return (
      <StorageServiceProvider service={storage}>
        <SettingsProvider>
          <AudioServiceProvider service={audio}>{children}</AudioServiceProvider>
        </SettingsProvider>
      </StorageServiceProvider>
    );
  };
}
