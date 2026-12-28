// Finds out which case an algorithm solves.
//
// Run backwards from solved, an algorithm makes the position it solves. If only one pair is out of
// place that is an F2L case, and if only the top layer is, it's OLL or PLL. The whole pattern is
// then looked up in the patterns of the built-in cases. Names are never compared.

import { allSpots, isInPair, type Slot, SLOTS, type Spot, spotState } from '../cases/cases.ts';
import { applyMoves, type CubeState, PIECE_PLACES, SOLVED, startOf } from '../cube/cube.ts';
import { FACES, PLACES } from '../cube/geometry.ts';
import { inverse, join, type Move, readAlgorithm } from '../cube/notation.ts';

export const LONGEST = 50;
const TURNS = [[], ['U'], ["U'"], ['U2']] as const;
/** The order to name broken parts in: the cross, then from left to right. */
const PARTS = ['cross', 'BL', 'FL', 'BR', 'FR'] as const;

export type Broken = 'cross' | Slot;

export interface Match {
  spot: Spot;
  /** The algorithm with any missing turn added. */
  moves: Move[];
  /** The turn that was missing at the start or the end. */
  before: Move | null;
  after: Move | null;
}

export type CheckResult =
  | { kind: 'empty' }
  | { kind: 'unreadable'; moves: Move[]; text: string }
  | { kind: 'too-long'; moves: Move[] }
  /** The cube ends as it began, apart from turning the top or the whole cube. */
  | { kind: 'does-nothing'; moves: Move[] }
  | { kind: 'breaks'; moves: Move[]; broken: Broken[] }
  /** Sorted, best first. There is always at least one. */
  | { kind: 'solves'; moves: Move[]; matches: Match[] };

/** What the position looks like, or which parts of the first two layers are out of place. */
function look(state: CubeState): { pattern: string } | { solved: true } | { broken: Broken[] } {
  const broken = new Set<Broken>();
  for (const places of PIECE_PLACES) {
    const piece = places.map((i) => state[i]).join('');
    if (piece.length === 1 || piece.includes('U') || places.every((i) => state[i] === SOLVED[i])) continue;
    broken.add(SLOTS.find((slot) => isInPair(piece, slot)) ?? 'cross');
  }
  if (broken.size) {
    const [only] = broken;
    if (broken.size > 1 || only === 'cross') return { broken: PARTS.filter((b) => broken.has(b)) };
    // Where every sticker of the pair is. The rest of the top layer doesn't matter yet.
    const pair = PIECE_PLACES.flatMap((places) => {
      const piece = places.map((i) => state[i]).join('');
      return isInPair(piece, only) ? places.map((i) => state[i] + i) : [];
    });
    return { pattern: `f2l ${only} ${pair}` };
  }
  const top = PLACES.flatMap(({ cubie }, i) => (cubie[1] === 1 ? [i] : []));
  if (top.every((i) => state[i] === SOLVED[i])) return { solved: true };
  const oriented = top.every((i) => PLACES[i].normal[1] !== 1 || state[i] === 'U');
  return { pattern: oriented ? `pll ${top.map((i) => state[i]).join('')}` : `oll ${top.filter((i) => state[i] === 'U')}` };
}

let index: Map<string, Spot[]> | null = null;
function spotsWith(pattern: string): Spot[] {
  index ??= Map.groupBy(allSpots(), (spot) => {
    const seen = look(spotState(spot));
    if (!('pattern' in seen)) throw new Error(`${spot.case.name} does not start from a case.`);
    return seen.pattern;
  });
  return index.get(pattern) ?? [];
}

/** The side that is on top after the moves, so that a last turn of the top layer uses the right letter. */
const topAfter = (moves: readonly Move[]) => {
  const state = applyMoves(SOLVED, moves);
  return [...FACES].find((_, side) => state[side * 9 + 4] === 'U')!;
};

function checkMoves(moves: Move[]): CheckResult {
  if (!moves.length) return { kind: 'empty' };
  if (moves.length > LONGEST) return { kind: 'too-long', moves };
  const start = startOf(moves);
  const seen = look(start);
  if ('broken' in seen) return { kind: 'breaks', moves, broken: seen.broken };
  if ('solved' in seen) return { kind: 'does-nothing', moves };

  const matches: Match[] = [];
  const top = seen.pattern.startsWith('pll') ? topAfter(moves) : null;
  for (const last of top ? TURNS : [TURNS[0]]) {
    const after = last.map((m) => top + m.slice(1));
    const complete = join(moves, after);
    if (!complete.length) return { kind: 'does-nothing', moves };
    const from = after.length ? startOf(complete) : start;
    for (const first of TURNS) {
      // Turning first and then solving `from` is the same as starting from `from` turned back.
      const position = look(applyMoves(from, inverse(first)));
      if ('solved' in position) return { kind: 'does-nothing', moves };
      if (!('pattern' in position)) continue;
      for (const spot of spotsWith(position.pattern)) {
        matches.push({ spot, moves: join(first, complete), before: first[0] ?? null, after: after[0] ?? null });
      }
    }
  }
  if (!matches.length) throw new Error(`No case for "${moves.join(' ')}".`); // The tests prove this can't happen.
  const added = (m: Match) => (m.before ? 1 : 0) + (m.after ? 1 : 0);
  return { kind: 'solves', moves, matches: matches.sort((a, b) => added(a) - added(b)) };
}

/** Leaves out a number like "3." and a name like "T Perm:" at the start. */
const withoutName = (text: string) => text.replace(/^\s*\d+[.)]\s+/, '').replace(/^[^:]*:/, '');

export function checkAlgorithm(text: string): CheckResult {
  const { moves, unreadable } = readAlgorithm(withoutName(text));
  return unreadable === undefined ? checkMoves(moves) : { kind: 'unreadable', moves, text: unreadable };
}

