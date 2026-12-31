// A solution may start with another side in front. The cross stays at the bottom, so there are four ways to hold the cube.

import type { Slot } from '../cases/cases.ts';
import { SLOTS } from '../cases/cases.ts';
import type { Face } from '../cube/geometry.ts';
import type { Move } from '../cube/notation.ts';

/** Which side is in front: the usual one, or the one on its left, in the back or on its right. */
export type Front = 0 | 1 | 2 | 3;
export const FRONTS: readonly Front[] = [0, 1, 2, 3];
/** A pair that was picked has to end up in the hands where it was picked, so the usual side stays in front. */
export const ONLY_USUAL: readonly Front[] = [0];
const SIDES: readonly Face[] = ['F', 'L', 'B', 'R'];
export const sideInFront = (front: Front): Face => SIDES[front];
export const frontOf = (side: string): Front => SIDES.indexOf(side as Face) as Front;
/** The turn of the whole cube that brings it there. */
export const TURN_TO: readonly Move[] = ['', "y'", 'y2', 'y'];

const RING = 'FRBL';
const shifted = (letter: string, by: number) => (RING.includes(letter) ? RING[(RING.indexOf(letter) + by + 4) % 4] : letter);
/** What the turns are called with that side in front, and the other way around. */
export const inHands = (moves: readonly Move[], front: Front): Move[] => moves.map((m) => shifted(m[0], front) + m.slice(1));
export const asUsual = (moves: readonly Move[], front: Front): Move[] => moves.map((m) => shifted(m[0], -front) + m.slice(1));
/** Which slot of the cube this one is then, as seen by whoever holds it. */
export const slotInHands = (slot: Slot, front: Front): Slot => {
  const sides = [...slot].map((s) => shifted(s, front));
  return SLOTS.find((s) => [...s].every((side) => sides.includes(side)))!;
};
