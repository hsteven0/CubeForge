import { type Slot, SLOTS } from '../cases/cases.ts';
import type { Move } from '../cube/notation.ts';
import { combine, type Pieces, TURN_PIECES } from '../cube/pieces.ts';
import { mix, type Pick, randomPosition, SOLVED_PIECES } from '../scramble/makeScramble.ts';
import { goalCorners, goalEdges, isGoalDone } from './goal.ts';
import type { CrossSolver } from './solver.ts';

export type Lengths = readonly [shortest: number, longest: number];
export interface WantedCross {
  /** The pairs that were picked. */
  pairs: readonly Slot[];
  /** How many pairs to solve. The ones that weren't picked are random. */
  count: number;
  /** How many moves a shortest solution may take, or null for any number. */
  lengths: Lengths | null;
}
export interface FoundCross { position: Pieces; slots: Slot[]; solution: Move[] }

/** Up to here, positions with pairs are so rare that they are made instead of searched for. */
const RARE = 5;

/** A random position in which the cross and the pairs take as many moves as wanted. Every such position is equally likely. */
export function findPosition(solver: CrossSolver, { pairs, count, lengths }: WantedCross, pick: Pick): FoundCross {
  const slots = pairs.slice(0, count);
  while (slots.length < count) {
    const free = SLOTS.filter((s) => !slots.includes(s));
    slots.push(free[pick(free.length)]);
  }
  const [shortest, longest] = lengths ?? [1, Infinity];
  const isRare = count > 0 && longest <= RARE;
  for (;;) {
    const position = isRare ? withRandomRest(positionNear(slots, longest, pick), slots, pick) : randomPosition('any', pick);
    const solution = solver.solve(position, slots, longest);
    if (solution && solution.length >= shortest) return { position, slots, solution };
  }
}

const isIn = (pieces: readonly number[]) => (piece: number) => pieces.includes(piece);

/** Keeps the pieces to solve where they are, and puts all others in random places. */
function withRandomRest(position: Pieces, slots: readonly Slot[], pick: Pick): Pieces {
  const others = (all: readonly number[], isWanted: (piece: number) => boolean) => all.flatMap((piece, at) => (isWanted(piece) ? [] : [at]));
  return mix(position, others(position.corners, isIn(goalCorners(slots))), others(position.edges, isIn(goalEdges(slots))), true, pick);
}

/** Where the pieces to solve are and how they are turned, as text. */
const nameOf = ({ corners, twists, edges, flips }: Pieces, slots: readonly Slot[]) => [
  ...goalEdges(slots).map((e) => edges.indexOf(e) * 2 + flips[edges.indexOf(e)]),
  ...goalCorners(slots).map((c) => corners.indexOf(c) * 3 + twists[corners.indexOf(c)]),
].join();

/**
 * A position at most `turns` turns from solved. It is one that is a turn closer, and then a random turn. Some can be
 * reached in more ways than others, so the more ways there are, the less often one is accepted. That makes it fair.
 */
function positionNear(slots: readonly Slot[], turns: number, pick: Pick): Pieces {
  const closer = positionsWithin(slots, turns - 1);
  const list = [...closer.values()];
  for (;;) {
    const position = combine(list[pick(list.length)], TURN_PIECES[pick(TURN_PIECES.length)]);
    const ways = TURN_PIECES.filter((turn) => closer.has(nameOf(combine(position, turn), slots))).length;
    if (!isGoalDone(position, slots) && pick(ways) === 0) return position;
  }
}

let within: { key: string; positions: Map<string, Pieces> } | null = null;

/** One example of every way the pieces to solve can be, at most `turns` turns from solved. The last list is kept. */
function positionsWithin(slots: readonly Slot[], turns: number): Map<string, Pieces> {
  const key = `${slots} ${turns}`;
  if (within?.key === key) return within.positions;
  const positions = new Map([[nameOf(SOLVED_PIECES, slots), SOLVED_PIECES]]);
  let last = [SOLVED_PIECES];
  for (let n = 0; n < turns; n++) {
    const next: Pieces[] = [];
    for (const from of last) for (const turn of TURN_PIECES) {
      const to = combine(from, turn);
      const name = nameOf(to, slots);
      if (positions.has(name)) continue;
      positions.set(name, to);
      next.push(to);
    }
    last = next;
  }
  within = { key, positions };
  return positions;
}
