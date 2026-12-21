import { useEffect, useRef } from "react";
import { AppState, type AppStateStatus } from "react-native";

/** Run `refresh` each time the app comes back to the foreground, so the
 *  Daily's date moves on after midnight or a long pause. */
export function useDailyClock(refresh: () => Promise<void>): void {
  const refreshRef = useRef(refresh);
  useEffect(() => {
    refreshRef.current = refresh;
  });
  useEffect(() => {
    let previous: AppStateStatus = AppState.currentState;
    const subscription = AppState.addEventListener("change", (next) => {
      if (next === "active" && previous !== "active") {
        void refreshRef.current();
      }
      previous = next;
    });
    return () => subscription.remove();
  }, []);
}
