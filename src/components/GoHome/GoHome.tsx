import { useRouter } from "expo-router";
import { useEffect } from "react";

/** A route with nothing for the player: it shows nothing and goes Home
 *  (device playtest finding 11). */
export function GoHome() {
  const router = useRouter();
  useEffect(() => {
    router.replace("/");
  }, [router]);
  return null;
}
