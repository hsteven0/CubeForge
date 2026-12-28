import { type CubeState, startOf } from '../cube/cube.ts';
import { type Face, PLACES } from '../cube/geometry.ts';
import { parseAlgorithm } from '../cube/notation.ts';
import f2l from './f2l.json' with { type: 'json' };
import oll from './oll.json' with { type: 'json' };
import pll from './pll.json' with { type: 'json' };

/** The lists of cases. These are also part of every saved name, so never change them. */
export const CASE_SETS = ['f2l', 'oll', 'pll'] as const;
export type CaseSetId = (typeof CASE_SETS)[number];

/** The four places of a pair, seen from above with the front at the bottom. Also part of saved names. */
export const SLOTS = ['FR', 'FL', 'BL', 'BR'] as const;
export type Slot = (typeof SLOTS)[number];
export const SLOT_NAMES: Record<Slot, string> = { FR: 'Front right', FL: 'Front left', BL: 'Back left', BR: 'Back right' };

export interface Case {
  number: number;
  name: string;
  /** The original group name. People can show another one, but this never changes. */
  group: string;
  /** F2L has its own algorithms for every slot. */
  algorithms: string[] | Record<Slot, string[]>;
}

export const CASES: Record<CaseSetId, readonly Case[]> = { f2l, oll, pll };

/** What an algorithm belongs to: a case, and for F2L also a slot. */
export interface Spot { set: CaseSetId; case: Case; slot: Slot | null }

export const spotOf = (set: CaseSetId, c: Case, slot: Slot): Spot => ({ set, case: c, slot: set === 'f2l' ? slot : null });

export const builtIn = ({ case: c, slot }: Spot): readonly string[] =>
  (Array.isArray(c.algorithms) ? c.algorithms : c.algorithms[slot ?? 'FR']);

export const allSpots = (): Spot[] => CASE_SETS.flatMap((set) =>
  CASES[set].flatMap((c) => (set === 'f2l' ? SLOTS.map((slot) => spotOf(set, c, slot)) : [spotOf(set, c, 'FR')])));

/** What the case looks like. It comes from the first built-in algorithm, whichever one is shown. */
export const spotState = (spot: Spot): CubeState => startOf(parseAlgorithm(builtIn(spot)[0]));

/** One mark in a picture of the top layer: a sticker on top, or the edge of one on a side. */
export interface PictureMark {
  x: number;
  y: number;
  width: number;
  height: number;
  /** Which side's color it has, or null when it doesn't matter. */
  sticker: Face | null;
}

/** The top layer seen from above, in a 60 x 60 square. OLL only shows the top color, PLL shows everything. */
export function topPicture(state: CubeState, set: 'oll' | 'pll'): PictureMark[] {
  return PLACES.flatMap(({ cubie: [x, y, z], normal: [nx, ny, nz] }, i) => {
    if (y !== 1) return [];
    const sticker = set === 'pll' || state[i] === 'U' ? (state[i] as Face) : null;
    const cx = 30 + x * 14;
    const cy = 30 + z * 14;
    if (ny) return [{ x: cx - 6.3, y: cy - 6.3, width: 12.6, height: 12.6, sticker }];
    if (!sticker) return [];
    if (nx) return [{ x: nx > 0 ? 52.5 : 3, y: cy - 6, width: 4.5, height: 12, sticker }];
    return [{ x: cx - 6, y: nz > 0 ? 52.5 : 3, width: 12, height: 4.5, sticker }];
  });
}

/** The letters of the two pieces that belong in a slot, and of the centers next to it. */
const SIDES_OF: Record<Slot, readonly [Face, Face]> = { FR: ['F', 'R'], FL: ['F', 'L'], BL: ['B', 'L'], BR: ['B', 'R'] };

export const isInPair = (piece: string, slot: Slot) =>
  piece.length > 1 && !piece.includes('U') && SIDES_OF[slot].every((side) => piece.includes(side));

/** Whether a piece matters for a cross with these pairs. Every center does. */
export const mattersInCross = (slots: readonly Slot[], piece: string): boolean =>
  piece.length === 1 || (piece.length === 2 && piece.includes('D')) || slots.some((slot) => isInPair(piece, slot));

/** Whether a sticker matters for a case. `piece` holds the letters of all stickers on its piece. */
export function matters(set: CaseSetId, slot: Slot, sticker: Face, piece: string): boolean {
  if (set === 'oll') return sticker === 'U';
  if (set === 'pll') return piece.includes('U');
  return isInPair(piece, slot) || (piece.length === 1 && (sticker === 'D' || SIDES_OF[slot].includes(sticker)));
}
