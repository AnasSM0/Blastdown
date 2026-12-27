import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { reportCaught } from "../services/diagnostics/reportError";
import { loadProfile, saveProfile } from "../services/storage/progressStorage";
import { defaultProfile, type PersistedProfile } from "../services/storage/schemas";
import { useStorageService } from "../services/storage/StorageServiceProvider";

type ProfileUpdater = (current: PersistedProfile) => PersistedProfile;

export type ProfileContextValue = {
  /** The player profile — best score, Bolts, cumulative stats, tutorial. */
  profile: PersistedProfile;
  /** True once the persisted profile has loaded (before this, `profile` is the
   *  default and must not be written back). */
  loaded: boolean;
  /** Apply a pure update and persist it. An update made before the stored
   *  profile has loaded waits for it, so it is never lost. Resolves to whether
   *  the update reached storage; it never rejects. The updater must be pure,
   *  because it can run again on a profile that was read late. */
  updateProfile: (updater: ProfileUpdater) => Promise<boolean>;
  /** The newest profile, including an update applied in this same event, which
   *  `profile` only shows after the next render; null until it has loaded. */
  readProfile: () => PersistedProfile | null;
};

const ProfileContext = createContext<ProfileContextValue | null>(null);

/** Loads and persists the player profile, separate from any GameState. Profile
 *  and Bolts never live on GameState — this is their only home. */
export function ProfileProvider({
  children,
  now = Date.now,
}: {
  children: ReactNode;
  now?: () => number;
}) {
  const storage = useStorageService();
  const [profile, setProfile] = useState<PersistedProfile>(() => defaultProfile(now()));
  const [loaded, setLoaded] = useState(false);
  const loadedRef = useRef(false);
  const waitingRef = useRef<(() => void)[]>([]);
  // The newest profile, readable outside render, so an update is applied and
  // saved exactly once.
  const profileRef = useRef(profile);
  // Updates made since the stored profile could not be read; null once it is
  // known. Until then nothing is written, so defaults never replace real data.
  const unreadRef = useRef<ProfileUpdater[] | null>(null);
  const rereadRef = useRef<Promise<boolean> | null>(null);

  const show = useCallback((next: PersistedProfile) => {
    profileRef.current = next;
    setProfile(next);
  }, []);

  const save = useCallback(async (): Promise<boolean> => {
    try {
      await saveProfile(storage, profileRef.current);
      return true;
    } catch (error) {
      reportCaught("persistence", error, { op: "saveProfile" });
      return false;
    }
  }, [storage]);

  /** Read the stored profile again and replay the updates made without it. */
  const reread = useCallback(async (): Promise<boolean> => {
    try {
      const stored = await loadProfile(storage, now());
      const updates = unreadRef.current ?? [];
      unreadRef.current = null;
      show(updates.reduce((current, update) => ({ ...update(current), updatedAt: now() }), stored));
    } catch (error) {
      reportCaught("persistence", error, { op: "loadProfile" });
      return false;
    } finally {
      rereadRef.current = null;
    }
    return save();
  }, [now, save, show, storage]);

  const applyUpdate = useCallback(
    (updater: ProfileUpdater): Promise<boolean> => {
      show({ ...updater(profileRef.current), updatedAt: now() });
      if (unreadRef.current === null) {
        return save();
      }
      unreadRef.current.push(updater);
      rereadRef.current ??= reread();
      return rereadRef.current;
    },
    [now, reread, save, show],
  );

  const updateProfile = useCallback(
    (updater: ProfileUpdater): Promise<boolean> =>
      loadedRef.current
        ? applyUpdate(updater)
        : new Promise((resolve) => {
            waitingRef.current.push(() => resolve(applyUpdate(updater)));
          }),
    [applyUpdate],
  );

  useEffect(() => {
    let cancelled = false;
    const finishLoading = () => {
      loadedRef.current = true;
      setLoaded(true);
      waitingRef.current.splice(0).forEach((run) => run());
    };
    void (async () => {
      let stored: PersistedProfile;
      try {
        stored = await loadProfile(storage, now());
      } catch (error) {
        // Load failure: keep the default profile (already in state) so the
        // player is never blocked; record for diagnostics. The next update
        // reads again before anything is written.
        reportCaught("persistence", error, { op: "loadProfile" });
        if (!cancelled) {
          unreadRef.current = [];
          finishLoading();
        }
        return;
      }
      if (cancelled) {
        return;
      }
      show(stored);
      finishLoading();
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const readProfile = useCallback(() => (loadedRef.current ? profileRef.current : null), []);
  const value = useMemo<ProfileContextValue>(
    () => ({ profile, loaded, updateProfile, readProfile }),
    [profile, loaded, updateProfile, readProfile],
  );

  return <ProfileContext.Provider value={value}>{children}</ProfileContext.Provider>;
}

export function useProfile(): ProfileContextValue {
  const value = useContext(ProfileContext);
  if (!value) {
    throw new Error("useProfile must be used within a ProfileProvider");
  }
  return value;
}

/** The profile where there is one; null in a tree without a ProfileProvider
 *  (a screen mounted on its own in a test). */
export function useOptionalProfile(): ProfileContextValue | null {
  return useContext(ProfileContext);
}
