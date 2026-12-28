// Which pieces of the first two layers go in when, worked out from where every piece was after each turn. The replay lets the ones
// that go in next glow, and the names of the steps come from it too. The rule is from design\glow.
//
// It looks at each of the 12 pieces by itself, not at "cross, then pair 1, pair 2", so it fits every way to do cross and F2L:
//  1. A piece is in when it's in its place. In the bottom layer that means next to the others, so it doesn't matter when that whole
//     layer is turned away for a while, as in pseudoslotting.
//  2. Every insert takes solved pieces out for a moment. So only some moments count: the ones that put every piece in as early as
//     possible. A cross edge counts most, and a pair once both halves are in, so that a corner that's right by luck changes little.
//  3. Pieces that go in between the same two moments belong together: one cross edge, a pair, a cross edge with its pair, or two pairs.
//  4. When a corner or edge goes in where its other half was waiting, that one belongs to it as well, because both are being worked on.

import { applyMoves, SOLVED } from '../../cube/cube.ts';
import { type Face, FACES } from '../../cube/geometry.ts';
import type { Move } from '../../cube/notation.ts';
import { type Pieces, toPieces } from '../../cube/pieces.ts';

/** The letters of the sides a piece belongs to, in alphabetical order, like "DFR" for a corner and "F" for a center. */
export type PieceName = string;

const sorted = (letters: string) => [...letters].sort().join('');
const CORNERS = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'].map(sorted);
const EDGES = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'].map(sorted);
const oppositeOf = (side: Face) => FACES[(FACES.indexOf(side) + 3) % 6];

export type Kind = 'cross' | 'corner' | 'edge';
interface Piece { name: PieceName; kind: Kind; /** Its number in Pieces. */ number: number; /** The two sides of the pair it belongs to, or nothing for a cross edge. */ pair: string }

/** The 12 pieces of the first two layers with this side at the bottom, or only the cross and some pairs. */
function piecesOf(bottom: Face, pairs?: readonly string[]): Piece[] {
  const top = oppositeOf(bottom);
  const without = (name: string) => name.replace(bottom, '');
  return [
    ...EDGES.flatMap((name, number): Piece[] => (name.includes(top) ? [] : [name.includes(bottom) ? { name, kind: 'cross', number, pair: '' } : { name, kind: 'edge', number, pair: name }])),
    ...CORNERS.flatMap((name, number): Piece[] => (name.includes(bottom) ? [{ name, kind: 'corner', number, pair: without(name) }] : [])),
  ].filter((p) => p.kind === 'cross' || !pairs || pairs.includes(p.pair));
}

/** Where a piece is and how it's turned. */
function placeOf({ corners, twists, edges, flips }: Pieces, { kind, number }: Piece): [place: number, turned: number] {
  const [all, turned] = kind === 'corner' ? [corners, twists] : [edges, flips];
  const place = all.indexOf(number);
  return [place, turned[place]];
}

export interface Arrival {
  /** After this many turns they are in. */
  at: number;
  pieces: PieceName[];
}
export interface Arrivals {
  /** The side of the cross. */
  bottom: Face;
  /** In order. Pieces that were in from the start come first, with 0. */
  groups: Arrival[];
  /** After this many turns all of them are in. */
  end: number;
  /** After how many turns the cross was in. */
  cross: number;
  /** How many pairs are in after each group. The same slot with halves of two pairs in it counts too. */
  pairs: number[];
}

/** How much it's worth that these pieces are in at the end of a part, and weren't at its start. */
const WORTH = { crossEdge: 2, wholePair: 2, halfPair: 0.25 };

/**
 * `states` are the pieces before the first turn and after each one, and `moments` says after how many turns something can be finished,
 * from 0 on. `pairs` leaves out all other ones, for the Cross page. Null when they are never all in.
 */
export function goesIn(states: readonly Pieces[], turns: readonly Move[], bottom: Face, moments: readonly number[], pairs?: readonly string[]): Arrivals | null {
  const pieces = piecesOf(bottom, pairs);
  // Where everything is when the bottom layer is turned away by 0 to 3 quarters.
  const turnedAway = [0, 1, 2, 3].map((n) => toPieces(applyMoves(SOLVED, Array<Move>(n).fill(bottom))));
  const homes = turnedAway.map((state) => pieces.map((p) => placeOf(state, p)));
  const isIn = (t: number, i: number, away: number) => {
    const [place, turned] = placeOf(states[t], pieces[i]);
    // An edge of a pair isn't in the bottom layer, so it's at home or not.
    const home = homes[away][i];
    return place === home[0] && turned === home[1];
  };
  const last = moments.findIndex((t) => pieces.every((_, i) => isIn(t, i, 0)));
  if (last < 0) return null;

  // How far the bottom layer is turned away at each moment, going by the turns that still bring it back.
  const inAt: number[] = [];
  let away = 0;
  for (let m = last; m >= 0; m--) {
    inAt[m] = pieces.reduce((set, _, i) => (isIn(moments[m], i, away) ? set | (1 << i) : set), 0);
    for (let t = moments[m]; m && t > moments[m - 1]; t--) {
      const turn = turns[t - 1];
      if (turn[0] === bottom) away = (away + 4 - (turn.endsWith('2') ? 2 : turn.endsWith("'") ? 3 : 1)) % 4;
    }
  }

  const setOf = (which: (p: Piece) => boolean) => pieces.reduce((set, p, i) => (which(p) ? set | (1 << i) : set), 0);
  const crossSet = setOf((p) => p.kind === 'cross');
  const pairSets = [...new Set(pieces.map((p) => p.pair).filter(Boolean))].map((pair) => setOf((p) => p.pair === pair));
  const worth = (now: number, before: number) => {
    let sum = 0;
    for (let left = now & ~before & crossSet; left; left &= left - 1) sum += WORTH.crossEdge;
    for (const pair of pairSets) {
      if ((now & pair) === pair && (before & pair) !== pair) sum += WORTH.wholePair;
      if (now & pair && !(before & pair)) sum += WORTH.halfPair;
    }
    return sum;
  };

  // The best way to get these pieces in by a moment: the last moment before it that counts, and the best way to that one.
  interface Way { cost: number; before: Way | null; moment: number; added: number }
  const known = new Map<number, Way>();
  const best = (moment: number, set: number): Way | null => {
    if (!set) return null;
    if (!moment) return { cost: 0, before: null, moment: 0, added: set };
    const key = moment * 4096 + set;
    const found = known.get(key);
    if (found) return found;
    let way: Way | null = null;
    for (let earlier = moment - 1; earlier >= 0; earlier--) {
      const kept = set & inAt[earlier];
      const before = best(earlier, kept);
      const cost = (before?.cost ?? 0) + moment * worth(set, kept);
      if (!way || cost < way.cost) way = { cost, before, moment, added: set & ~kept };
    }
    known.set(key, way!);
    return way;
  };
  const parts: Way[] = [];
  for (let way = best(last, (1 << pieces.length) - 1); way; way = way.before) if (way.added) parts.unshift(way);

  const arrived = pieces.map((_, i) => moments[parts.find((p) => p.added & (1 << i))!.moment]);
  /** The two sides of the slot a piece sits in. */
  const slotAt = (t: number, i: number) => {
    const [place] = placeOf(states[t], pieces[i]);
    return (pieces[i].kind === 'corner' ? CORNERS : EDGES)[place].replace(bottom, '');
  };
  const isHere = (t: number, i: number) => pieces[i].kind !== 'cross' && arrived[i] <= t;
  const groups = parts.map(({ moment, added }): Arrival => {
    const at = moments[moment];
    const here = pieces.flatMap((_, i) => (added & (1 << i) ? [i] : []));
    if (at) for (const i of [...here]) {
      const half = pieces.findIndex((_, k) => k !== i && isHere(at, i) && isHere(at, k) && slotAt(at, k) === slotAt(at, i));
      if (half >= 0 && !here.includes(half)) here.push(half);
    }
    return { at, pieces: here.map((i) => pieces[i].name) };
  });
  const pairNames = [...new Set(pieces.map((p) => p.pair).filter(Boolean))];
  return {
    bottom, groups, end: moments[last],
    cross: Math.max(...arrived.filter((_, i) => pieces[i].kind === 'cross')),
    pairs: groups.map(({ at }) => {
      const whole = pairNames.filter((pair) => pieces.every((p, i) => p.pair !== pair || arrived[i] <= at)).length;
      const slots = pieces.flatMap((_, i) => (isHere(at, i) ? [slotAt(at, i)] : []));
      return Math.max(whole, slots.filter((s, i) => slots.indexOf(s) !== i).length);
    }),
  };
}

/** In a cross the centers these pieces belong to glow too, because they show where it goes. The one of the cross itself says nothing new. */
export const withCenters = (pieces: readonly PieceName[], bottom: Face): PieceName[] => [...pieces, ...new Set(pieces.flatMap((p) => [...p]).filter((side) => side !== bottom))];

/**
 * What glows in a replay after `done` quarter turns, during a step that goes from one number of them to another: the pieces that go in
 * next. While a step that has just ended is still on screen, its own last ones.
 */
export function goingIn({ groups, end }: Arrivals, done: number, from: number, to: number): readonly PieceName[] {
  if (from >= end) return [];
  return (done >= to ? groups.findLast((g) => g.at && g.at <= to) : groups.find((g) => g.at > done))?.pieces ?? [];
}

const NAMES = ['Cross', 'X-Cross', 'XX-Cross', 'XXX-Cross', 'XXXX-Cross'];
const ORDINALS = ['First', 'Second', 'Third', 'Fourth'];

/** After how many turns there are 1, 2, 3 and 4 pairs that stay. */
const pairsDone = ({ groups, pairs }: Arrivals) => ORDINALS.map((_, n) => groups[pairs.findIndex((__, i) => pairs.slice(i).every((p) => p > n))]?.at ?? Infinity);
/** How many pairs went in before the cross was complete. */
export const pairsInCross = (arrivals: Arrivals) => pairsDone(arrivals).filter((t) => t <= arrivals.cross).length;

/** The names and ends of the cross and the pairs. Pairs that go in together share a step. */
export function namesOf(arrivals: Arrivals): { name: string; group: 'cross' | 'f2l'; to: number }[] {
  const { cross } = arrivals;
  const done = pairsDone(arrivals);
  const inCross = pairsInCross(arrivals);
  const steps: ReturnType<typeof namesOf> = [{ name: NAMES[inCross], group: 'cross', to: cross }];
  for (let n = inCross; n < 4 && done[n] < Infinity;) {
    const together = done.filter((t) => t === done[n]).length;
    const words = ORDINALS.slice(n, n + together).map((w, i) => (i ? w.toLowerCase() : w));
    const list = words.length > 2 ? `${words.slice(0, -1).join(', ')} and ${words.at(-1)}` : words.join(' and ');
    steps.push({ name: `${list} pair${together > 1 ? 's' : ''}`, group: 'f2l', to: done[n] });
    n += together;
  }
  return steps;
}
