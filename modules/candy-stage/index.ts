import { requireNativeView, requireOptionalNativeModule } from "expo";
import type { ComponentType } from "react";
import type { StyleProp, ViewStyle } from "react-native";

import type { EncodedScene } from "../../src/ui/effects/candy";

export type CandyStageNativeProps = {
  /** The turn to play. The same scene is never played twice. */
  scene: EncodedScene | null;
  /** The current run. Scenes of an earlier run stop at once. */
  session: number;
  /** How many moves the run has taken back. When it changes, every scene stops
   *  at once: the board they belong to is gone. */
  cut: number;
  /** Cells that tremble because the held piece would clear them, counted row by
   *  row. */
  ready: readonly number[];
  style?: StyleProp<ViewStyle>;
};

const stage = requireOptionalNativeModule<{
  state?: () => number;
  uptimeMs?: () => number;
  bootCount?: () => number | null;
}>("CandyStage");

/** Our own Android view that draws effects on one canvas. Null where a build
 *  does not have it: iOS, web, tests and older development clients. */
export const CandyStageNative: ComponentType<CandyStageNativeProps> | null = stage
  ? requireNativeView<CandyStageNativeProps>("CandyStage")
  : null;

export type CandyStageState = "loading" | "ready" | "failed";

/** Whether the stage can draw yet. Its pictures load when the app first asks,
 *  and a phone that cannot load them reports "failed" for good. */
export function candyStageState(): CandyStageState {
  if (!stage) {
    return "failed";
  }
  if (typeof stage.state !== "function") {
    return "ready";
  }
  const state = stage.state();
  return state > 0 ? "ready" : state < 0 ? "failed" : "loading";
}

/** Milliseconds since the phone was switched on, which changing the clock does
 *  not move. Null where the build does not have it: iOS, web, tests and older
 *  development clients. */
export function uptimeMs(): number | null {
  if (!stage || typeof stage.uptimeMs !== "function") {
    return null;
  }
  const value = stage.uptimeMs();
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
}

/** How many times the phone has been switched on (Android's boot count),
 *  which changing the clock does not touch. Null on any failure and where the
 *  build does not have it: iOS, web, tests and older development clients. */
export function bootCount(): number | null {
  if (!stage || typeof stage.bootCount !== "function") {
    return null;
  }
  try {
    const value = stage.bootCount();
    return typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : null;
  } catch {
    return null;
  }
}
