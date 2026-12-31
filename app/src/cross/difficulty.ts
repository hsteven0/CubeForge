// How many moves a cube needs and how hard it is to see. Every number is in here. The limits come from design/cross/limits.json.

import type { CrossType } from './options.ts';

/** What makes a solution hard to plan ahead. */
export const SEEING = {
  /** For each needed piece a turn moves. A turn of the bottom counts once for the cross, and a whole pair counts as one and a half. */
  piece: 1,
  wholePair: 1.5,
  /** For each cross edge that can't go in without F and B turns, the way the cube is held. */
  flipped: 1.5,
  /** For each needed piece that is on none of the three sides in view. */
  hidden: 0.7,
};

export const LEVELS = ['Easy', 'Medium', 'Hard'] as const;
export type Level = (typeof LEVELS)[number];

/**
 * The numbers of moves someone can pick. The first one also stands for fewer moves and the last one for more. `number` is what is shown and
 * saved, so never change it.
 */
interface Moves { number: number; from: number; to: number }
export const MOVES: Record<CrossType, readonly Moves[]> = {
  Cross: [{ number: 4, from: 1, to: 4 }, { number: 5, from: 5, to: 5 }, { number: 6, from: 6, to: 6 }, { number: 7, from: 7, to: 8 }],
  'X-Cross': [{ number: 6, from: 1, to: 6 }, { number: 7, from: 7, to: 7 }, { number: 8, from: 8, to: 8 }, { number: 9, from: 9, to: 10 }],
  'XX-Cross': [{ number: 8, from: 1, to: 8 }, { number: 9, from: 9, to: 9 }, { number: 10, from: 10, to: 10 }, { number: 11, from: 11, to: 12 }],
};

/**
 * Between which two values a cube is Medium, for each length of the shortest solution. Below is Easy and above is Hard, a third each. The shortest
 * crosses and X-Crosses have limits of their own, although they share a number in MOVES.
 */
interface Limits { from: number; to: number; medium: readonly [number, number] }
export const LIMITS: Record<CrossType, readonly Limits[]> = {
  Cross: [
    { from: 1, to: 3, medium: [4.4, 5.4] }, { from: 4, to: 4, medium: [6.4, 7.9] }, { from: 5, to: 5, medium: [8.2, 9.5] },
    { from: 6, to: 6, medium: [10.5, 12] }, { from: 7, to: 8, medium: [13.5, 14.9] },
  ],
  'X-Cross': [
    { from: 1, to: 5, medium: [11.2, 13.6] }, { from: 6, to: 6, medium: [13.9, 15.7] }, { from: 7, to: 7, medium: [16.4, 18.2] },
    { from: 8, to: 8, medium: [19.2, 21] }, { from: 9, to: 10, medium: [21.4, 23.4] },
  ],
  'XX-Cross': [
    { from: 1, to: 8, medium: [24.1, 26.7] }, { from: 9, to: 9, medium: [27.4, 29.8] }, { from: 10, to: 10, medium: [29.4, 32.9] },
    { from: 11, to: 12, medium: [33.7, 35.4] },
  ],
};

/** Sums of these numbers aren't exact, like 0.7 + 0.7 + 0.7. */
const NOTHING = 1e-6;
export function levelOf(type: CrossType, moves: number, value: number): Level {
  const all = LIMITS[type];
  const [easy, hard] = (all.find(({ to }) => moves <= to) ?? all.at(-1)!).medium;
  return value < easy - NOTHING ? 'Easy' : value > hard + NOTHING ? 'Hard' : 'Medium';
}
