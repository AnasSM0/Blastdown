import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { createDefaultAdService } from "./defaultAdService";
import type { AdService } from "./types";

const AdServiceContext = createContext<AdService | null>(null);

/** One reward advertisement at a time, app-wide. While one is being asked for
 *  or shown, `pending` is true on every screen, so none of them can start a
 *  second or leave for another screen under it (device playtest item D2). */
export type RewardGate = {
  pending: boolean;
  /** Claims the gate; false when a request is already out. */
  tryBegin: () => boolean;
  end: () => void;
};

const RewardGateContext = createContext<RewardGate | null>(null);

/** Supplies the app's single `AdService`. Production native builds use Google
 *  Mobile Ads; development/tests use the deterministic mock. Tests may inject
 *  a service for an individual tree. */
export function AdServiceProvider({
  children,
  service,
}: {
  children: ReactNode;
  service?: AdService;
}) {
  // A caller-supplied service is stable by contract; the selected default is
  // created once per provider mount.
  const value = useMemo(() => service ?? createDefaultAdService(), [service]);
  const inFlightRef = useRef(false);
  const [pending, setPending] = useState(false);
  const tryBegin = useCallback(() => {
    if (inFlightRef.current) return false;
    inFlightRef.current = true;
    setPending(true);
    return true;
  }, []);
  const end = useCallback(() => {
    inFlightRef.current = false;
    setPending(false);
  }, []);
  const gate = useMemo<RewardGate>(() => ({ pending, tryBegin, end }), [end, pending, tryBegin]);
  return (
    <AdServiceContext.Provider value={value}>
      <RewardGateContext.Provider value={gate}>{children}</RewardGateContext.Provider>
    </AdServiceContext.Provider>
  );
}

/** The app-wide reward gate, or null outside an AdServiceProvider. */
export function useOptionalRewardGate(): RewardGate | null {
  return useContext(RewardGateContext);
}

export function useAdService(): AdService {
  const service = useContext(AdServiceContext);
  if (!service) {
    throw new Error("useAdService must be used within an AdServiceProvider");
  }
  return service;
}
