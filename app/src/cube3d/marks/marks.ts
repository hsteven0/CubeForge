// What can be drawn over the cube to show someone what to do. Every piece here says what, and src/cube3d/marks has how. None of them knows
// why it's there.

import type { Move } from '../../cube/notation.ts';
import type { Vec } from '../../cube/geometry.ts';

/** A frame around places on one side. Striped until it fits, and then solid in the accent color. */
export interface FlatFrame { side: Vec; places: readonly Vec[]; fits: boolean }

/** A frame around a whole side. What's behind the cube is faint. */
export type SideFrame =
  /** A place to turn a side to. It stays where it is. */
  | { kind: 'place'; side: Vec; name: string; fits: boolean }
  /** The side with this center, wherever it is. It goes along when the whole cube turns. The name shows while the side can't be seen. */
  | { kind: 'finished'; center: string; name: string };

export interface Arrow {
  move: Move;
  /** How many turns are left of a double one. */
  badge: '' | '2×' | '1×';
  /** The turn is on its way, so the arrow goes along with the layer. */
  isGoing: boolean;
  /** Draws itself once in this time, in ms, and stays. Otherwise it starts again and again. */
  once: number | null;
  /** How much of it is there, from 0 to 1, when someone else keeps the time. */
  drawn?: number;
  /** It's there while the camera moves, too. */
  duringGlide?: boolean;
}

/** A big round arrow on the side that turns, seen straight on. It turns along with the side. */
export interface RoundArrow { move: Move; drawn: number; strength: number; /** The turn was made. */ isDone: boolean }
/** A mouse pointer that holds on to the cube. `away` is 1 while it only comes, and 0 when it's there. */
export interface Pointer { at: Vec; strength: number; away: number; holds: boolean }

export interface Marks {
  /** The place where a piece goes: a striped block that shows through the cube. */
  block: Vec | null;
  /** From 0 to 1. */
  blockStrength?: number;
  frames: readonly FlatFrame[];
  sides: readonly SideFrame[];
  /** Lines around stickers that belong together: the letters of a piece, and the letter of its sticker. */
  outlines: readonly (readonly (readonly [piece: string, sticker: string])[])[];
  /** Where edges of the top just went. */
  went: readonly (readonly [Vec, Vec])[];
  isFrontNamed: boolean;
  /** The names of all sides in sight. */
  names?: boolean;
  /** Thin lines around single stickers. */
  rings?: readonly { cubie: Vec; side: Vec }[];
  ringStrength?: number;
  round?: RoundArrow;
  pointer?: Pointer;
  arrow: Arrow | null;
  /** As long as this stays the same, an arrow that draws itself goes on. */
  id: string;
}
export const NO_MARKS: Marks = { block: null, frames: [], sides: [], outlines: [], went: [], isFrontNamed: false, arrow: null, id: '' };
