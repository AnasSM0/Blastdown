/** A curve: points of time (0 to 1 over the actor's life) against value. */
export type Track = readonly (readonly [time: number, value: number])[];

/** A place outside the board, found by the stage on the real screen. */
export type Anchor = "score" | "star0" | "star1" | "star2";

/** One picture that moves, turns, grows and fades. Places and sizes are in page
 *  units: the board is 320 wide and its corner is 0, 0. The stage scales them to
 *  the real board. */
export type Actor = {
  sprite: string;
  /** Replaces the picture's colours, keeping its shape. */
  tint?: string;
  /** 0 and 1 move with the board, 2 and 3 stay still above it. 0 goes behind
   *  the blocks. */
  layer: 0 | 1 | 2 | 3;
  start: number;
  life: number;
  x: number;
  y: number;
  w: number;
  h?: number;
  turn?: number;
  /** Radians added over the actor's life, or with its flight when it is thrown. */
  spin?: number;
  /** Thrown hard, then held by the air. Units per second. */
  vx?: number;
  vy?: number;
  gravity?: number;
  /** Distance travelled fast first and slowly at the end. */
  dx?: number;
  dy?: number;
  /** Largest tremble, reached at the end of the actor's life. */
  shake?: number;
  size?: Track;
  /** Height on its own curve; follows `size` without one. */
  tall?: Track;
  alpha?: Track;
  /** Added to `turn`, for a turn that slows down or goes back. */
  turning?: Track;
  /** Counts x and y from this place instead of from the board's corner. */
  anchor?: Anchor;
  /** Goes to this place: `path` says how far along it is. */
  toAnchor?: Anchor;
  path?: Track;
  /** How far the way there bends. */
  bendX?: number;
  bendY?: number;
};

/** A push for a real board cell, so blocks react instead of being painted over. */
export type Nudge = {
  row: number;
  column: number;
  start: number;
  /** `land` squashes a placed block, `hop` pushes a neighbour away and back,
   *  `drop` keeps a cell hidden until `start` and then lets it fall in. */
  kind: "land" | "hop" | "drop";
  dx?: number;
  dy?: number;
  power?: number;
};

/** A push for the whole board. `down` is one press, otherwise it shakes. */
export type Kick = { start: number; life: number; amount: number; zoom: number; down: boolean };

export type Paint = "gold" | "pink" | "blue" | "purple" | "green" | "stone";

export type Words = {
  lines: { text: string; size: number; paint: Paint }[];
  y: number;
  start: number;
  hold: number;
};

export type Label = {
  text: string;
  x: number;
  y: number;
  size: number;
  color: string;
  start: number;
};

/** The fuse number, growing while the board holds its breath. */
export type Badge = {
  text: string;
  x: number;
  y: number;
  start: number;
  life: number;
  hot: boolean;
  /** Size at the end; `late` grows slowly first. */
  grow: number;
  late: boolean;
  shake: number;
};

/** Everything one committed turn shows. Times are milliseconds from its first
 *  frame. */
export type CandyScene = {
  id: string;
  session: number;
  actors: Actor[];
  nudges: Nudge[];
  kicks: Kick[];
  words: Words[];
  labels: Label[];
  badges: Badge[];
  /** Cells with a block on them, counted row by row: layer 0 is hidden there. */
  solid: number[];
  /** The earned star stays hidden in its slot until it has flown there. */
  starVeil: { index: number; until: number } | null;
  /** When the score starts to count, and for how long. */
  countFrom: number;
  countFor: number;
  /** When each part of the turn should be heard. */
  clearAt: number;
  blastAt: number;
  warnAt: number;
  goalAt: number;
};
