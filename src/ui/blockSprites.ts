import type { ImageSourcePropType } from "react-native";

import type { PieceColorId } from "../config/balance";

/** The block pictures of the Gloss look, baked by `art/blocks/bake_blocks.py`.
 *  Every picture is drawn over the block's solid colour, so a block is visible
 *  even before its picture has loaded. */
const BLOCK_SPRITES: Record<PieceColorId, ImageSourcePropType> = {
  cyan: require("../../assets/blocks/cyan.png"),
  purple: require("../../assets/blocks/purple.png"),
  amber: require("../../assets/blocks/amber.png"),
  green: require("../../assets/blocks/green.png"),
  pink: require("../../assets/blocks/pink.png"),
};

export const RUBBLE_SPRITE: ImageSourcePropType = require("../../assets/blocks/rubble.png");

/** Null for an unknown colour: the caller then draws the plain block. */
export function blockSprite(colorId: string): ImageSourcePropType | null {
  return Object.hasOwn(BLOCK_SPRITES, colorId) ? BLOCK_SPRITES[colorId as PieceColorId] : null;
}
