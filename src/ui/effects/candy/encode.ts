import { spriteIndex } from "./sprites";
import type { Actor, Anchor, CandyScene, Track } from "./types";

/** Numbers per actor. The order below is read back by `Scene.kt`. */
export const ACTOR_STRIDE = 26;

const ANCHORS: readonly Anchor[] = ["score", "star0", "star1", "star2"];
const NONE = -1;

export type EncodedScene = {
  id: string;
  session: number;
  numbers: number[];
  /** Curves one after another: point count, then time and value of each point. */
  tracks: number[];
  /** Words, labels, badges and pushes, as JSON. */
  text: string;
};

/** One flat list instead of an object per picture, so a busy scene reaches the
 *  stage quickly. Equal curves are stored once. */
export function encodeScene(scene: CandyScene): EncodedScene {
  const numbers: number[] = [];
  const tracks: number[] = [];
  const known = new Map<string, number>();

  const trackAt = (track: Track | undefined): number => {
    if (!track) {
      return NONE;
    }
    const key = track.join(";");
    const found = known.get(key);
    if (found !== undefined) {
      return found;
    }
    const at = tracks.length;
    tracks.push(track.length, ...track.flat());
    known.set(key, at);
    return at;
  };
  const anchorAt = (anchor: Anchor | undefined) => (anchor ? ANCHORS.indexOf(anchor) : NONE);
  const colorOf = (tint: string | undefined) => (tint ? parseInt(tint.slice(1), 16) : NONE);

  const push = (actor: Actor) => {
    numbers.push(
      spriteIndex(actor.sprite),
      colorOf(actor.tint),
      actor.layer,
      actor.start,
      actor.life,
      actor.x,
      actor.y,
      actor.w,
      actor.h ?? actor.w,
      actor.turn ?? 0,
      actor.spin ?? 0,
      actor.vx ?? 0,
      actor.vy ?? 0,
      actor.gravity ?? 0,
      actor.dx ?? 0,
      actor.dy ?? 0,
      actor.shake ?? 0,
      trackAt(actor.size),
      trackAt(actor.tall),
      trackAt(actor.alpha),
      trackAt(actor.turning),
      anchorAt(actor.anchor),
      anchorAt(actor.toAnchor),
      trackAt(actor.path),
      actor.bendX ?? 0,
      actor.bendY ?? 0,
    );
  };
  scene.actors.forEach(push);

  const { id, session, words, labels, badges, nudges, kicks, solid, starVeil } = scene;
  return {
    id,
    session,
    numbers,
    tracks,
    text: JSON.stringify({ words, labels, badges, nudges, kicks, solid, starVeil }),
  };
}
