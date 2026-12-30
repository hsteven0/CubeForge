// What the entered colors of a cube mean: what else is certain, and whether it's a cube that can be solved.
// A square is a place of src/cube/geometry.ts, with yellow on top and green in front.

import { type Color, COLORS } from '../../cube/colors.ts';
import { type CubeState, PIECE_PLACES } from '../../cube/cube.ts';
import { FACES, PLACES } from '../../cube/geometry.ts';
import { possibleColors, stickerKey } from '../knownColors.ts';
import { HELD, letterOf } from '../plan.ts';

/** The color of each of the 54 squares, or null. */
export type Colors = readonly (Color | null)[];
export const CENTERS: Colors = PLACES.map((_, i) => (i % 9 === 4 ? HELD[FACES[Math.floor(i / 9)] as keyof typeof HELD] : null));
export const isFull = (colors: Colors) => colors.every((c) => c !== null);
export const countOf = (colors: Colors) => colors.filter((c) => c !== null).length;
/** An X is a square without a color. */
export const stateOf = (colors: Colors): CubeState => colors.map((c) => (c ? letterOf(c) : 'X')).join('');

const KEYS = PLACES.map(({ cubie, normal }) => stickerKey(cubie, normal));
const known = (colors: Colors) => Object.fromEntries(colors.flatMap((c, i) => (c ? [[KEYS[i], c]] : [])));

/** What can only be one color because of the others. Null when no real cube looks like this. */
export function certain(colors: Colors): Colors | null {
  const possible = possibleColors(known(colors));
  return possible && colors.map((c, i) => c ?? (possible[KEYS[i]]?.length === 1 ? possible[KEYS[i]][0] : null));
}
const canBeSolved = (colors: Colors) => isFull(colors) && possibleColors(known(colors)) !== null;

export interface Verdict {
  /** Only when it can be solved, with sides that were entered turned put right. */
  colors: Colors | null;
  isSolved: boolean;
  /** The colors in the middle of the sides that were put right. */
  turned: readonly Color[];
  problem: Problem | null;
  /** The squares to look at. */
  marked: readonly number[];
}
export type Problem =
  /** Every color with how often it is there, when that isn't 9. */
  | { kind: 'counts'; counts: readonly (readonly [Color, number])[] }
  | { kind: 'missing' | 'twice'; piece: readonly Color[] }
  /** So many pieces are wrong that marking them wouldn't help. */
  | { kind: 'many' }
  /** Every piece is there, but one is twisted or two are swapped. */
  | { kind: 'impossible' };

const TURN = [6, 3, 0, 7, 4, 1, 8, 5, 2];
const PIECES = PIECE_PLACES.filter((places) => places.length > 1);
const nameOf = (colors: readonly (Color | null)[]) => [...colors].sort().join();
const REAL = new Set(PIECES.map((places) => nameOf(places.map((i) => HELD[FACES[Math.floor(i / 9)] as keyof typeof HELD]))));
/** By side, the pieces that can be looked at once the sides up to it are chosen. */
const READY = [0, 1, 2, 3, 4, 5].map((side) => PIECES.filter((places) => Math.max(...places.map((i) => Math.floor(i / 9))) === side));

/** More than this many sides held differently is more likely another mistake, and turning them would only hide it. */
const MOST_TURNED = 2;

/** Every way to turn the sides in place is tried, but only as long as the pieces that touch can exist. The fewest turned sides win. */
function putRight(colors: Colors): { colors: Colors; turned: Color[] } | null {
  const sides = [0, 1, 2, 3, 4, 5].map((side) => {
    const ways = [colors.slice(side * 9, side * 9 + 9)];
    for (let q = 1; q < 4; q++) ways.push(TURN.map((i) => ways[q - 1][i]));
    // Turned, but looking the same, isn't another way.
    return ways.filter((way, q) => ways.findIndex((w) => w.join() === way.join()) === q);
  });
  let best: { colors: Colors; count: number } | null = null;
  const go = (side: number, now: (Color | null)[], used: ReadonlySet<string>, count: number) => {
    if (count > MOST_TURNED || (best && count >= best.count)) return;
    if (side === 6) {
      if (canBeSolved(now)) best = { colors: now, count };
      return;
    }
    sides[side].forEach((way, q) => {
      const next = [...now, ...way];
      const names = new Set(used);
      for (const places of READY[side]) {
        const name = nameOf(places.map((i) => next[i]));
        if (!REAL.has(name) || names.has(name)) return;
        names.add(name);
      }
      go(side + 1, next, names, count + (q ? 1 : 0));
    });
  };
  go(0, [], new Set(), 0);
  const found = best as { colors: Colors } | null;
  return found && { colors: found.colors, turned: [0, 1, 2, 3, 4, 5].filter((s) => found.colors.slice(s * 9, s * 9 + 9).join() !== colors.slice(s * 9, s * 9 + 9).join()).map((s) => colors[s * 9 + 4]!) };
}

const NOTHING = { colors: null, isSolved: false, turned: [], problem: null, marked: [] } as const;
/** With this many marked squares nobody would know where to look. */
const TOO_MANY = 14;

export function check(colors: Colors): Verdict {
  if (canBeSolved(colors)) {
    const isSolved = [0, 1, 2, 3, 4, 5].every((s) => new Set(colors.slice(s * 9, s * 9 + 9)).size === 1);
    return isSolved ? { ...NOTHING, isSolved } : { ...NOTHING, colors };
  }
  const right = putRight(colors);
  if (right) return { ...check(right.colors), turned: right.turned };

  const marked = new Set<number>();
  const seen = new Map<string, readonly number[]>();
  let piece: Problem | null = null;
  for (const places of PIECES) {
    const its = places.map((i) => colors[i]!);
    const name = nameOf(its);
    const twin = seen.get(name);
    if (!REAL.has(name) || twin) {
      piece ??= { kind: twin ? 'twice' : 'missing', piece: its };
      [...places, ...(twin ?? [])].forEach((i) => marked.add(i));
    }
    if (REAL.has(name)) seen.set(name, places);
  }
  const isTooMany = marked.size > TOO_MANY;
  const marks = isTooMany ? [] : [...marked].sort((a, b) => a - b);
  const counts = COLORS.map((c) => [c, colors.filter((x) => x === c).length] as const).filter(([, n]) => n !== 9);
  if (counts.length) return { ...NOTHING, problem: { kind: 'counts', counts: counts.toSorted((a, b) => Number(b[1] > 9) - Number(a[1] > 9)) }, marked: marks };
  return { ...NOTHING, problem: isTooMany ? { kind: 'many' } : piece ?? { kind: 'impossible' }, marked: marks };
}
