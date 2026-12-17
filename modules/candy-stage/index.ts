import { requireNativeView, requireOptionalNativeModule } from "expo";
import type { ComponentType } from "react";
import type { StyleProp, ViewStyle } from "react-native";

import type { EncodedScene } from "../../src/ui/effects/candy";

export type CandyStageNativeProps = {
  /** The turn to play. The same scene is never played twice. */
  scene: EncodedScene | null;
  /** The current run. Scenes of an earlier run stop at once. */
  session: number;
  style?: StyleProp<ViewStyle>;
};

/** Our own Android view that draws effects on one canvas. Null where a build
 *  does not have it: iOS, web, tests and older development clients. */
export const CandyStageNative: ComponentType<CandyStageNativeProps> | null =
  requireOptionalNativeModule("CandyStage")
    ? requireNativeView<CandyStageNativeProps>("CandyStage")
    : null;
