// Finds a cube that fits the options, with its list of solutions, and the nicest way to go on from any position.

import type { Slot } from '../cases/cases.ts';
import { FACES } from '../cube/geometry.ts';
import type { Move } from '../cube/notation.ts';
import { FACE_TURNS, type Pieces } from '../cube/pieces.ts';
import type { Pick } from '../scramble/makeScramble.ts';
import { allSolutions, TooLong } from './allSolutions.ts';
import { COSTS } from './costs.ts';
import { findPosition, type Lengths, type WantedCross } from './findPosition.ts';
import { type Front, FRONTS, ONLY_USUAL } from './holding.ts';
import { makeList, rateTurns, type Solution, type SolutionList } from './list.ts';
import { CROSS_TYPES, type Seen } from './options.ts';
import type { CrossSolver } from './solver.ts';
import type { Tables } from './tableInfo.ts';

export interface WantedList extends Omit<WantedCross, 'lengths'> {
  /** One for each number of moves that was picked, or null for any number. They all come up equally often. */
  lengths: readonly Lengths[] | null;
  see: Seen;
}
export interface FoundList { position: Pieces; slots: Slot[]; list: SolutionList }

export function listFor(tables: Tables, solver: CrossSolver, position: Pieces, slots: readonly Slot[], shortest = solver.solve(position, slots)!.length, fronts: readonly Front[] = FRONTS): SolutionList {
  return makeList(CROSS_TYPES[slots.length], position, slots, allSolutions(tables, solver, position, slots, shortest + 1), fronts);
}

/** Looks until one fits. How hard a cube is to see is only known once it has its list. `goOn` is asked between two cubes, and with false it gives up. */
export async function findList(tables: Tables, solver: CrossSolver, wanted: WantedList, pick: Pick, goOn: () => Promise<boolean> = async () => true): Promise<FoundList | null> {
  // Picked once, before looking for one that is as hard to see as wanted. Otherwise the ones that are found quickly would come up more often.
  const lengths = wanted.lengths && wanted.lengths[pick(wanted.lengths.length)];
  // One picked pair is enough. A cross alone has none, but its options remember the ones for later.
  const fronts = wanted.pairs.slice(0, wanted.count).length ? ONLY_USUAL : FRONTS;
  for (;;) {
    const { position, slots, solution } = findPosition(solver, { ...wanted, lengths }, pick);
    const list = listFor(tables, solver, position, slots, solution.length, fronts);
    if (wanted.see === 'Any' || wanted.see === list.level) return { position, slots, list };
    if (!(await goOn())) return null;
  }
}

/** Looking for one turn longer than the shortest takes at most this long, in ms. */
const LONGEST_LOOK = 1000;

/**
 * The nicest solution for a cube that is in the hands already: it starts in home grip, and the whole cube isn't turned. `names` says what each
 * side of URFDLB is called the way it's held. Null when it's solved.
 */
export function solveFromHere(tables: Tables, solver: CrossSolver, position: Pieces, slots: readonly Slot[], names: string = FACES, longestLook = LONGEST_LOOK): Solution | null {
  const { length } = solver.solve(position, slots)!;
  if (!length) return null;
  let all: number[][];
  try {
    all = allSolutions(tables, solver, position, slots, length + 1, performance.now() + longestLook);
  } catch (error) {
    if (!(error instanceof TooLong)) throw error;
    all = allSolutions(tables, solver, position, slots, length);
  }
  const nameOf = (side: string) => names[FACES.indexOf(side)];
  // The pairs end up in the same places every time, so they make no difference here. They only keep the ratings comparable.
  const inFront = slots.filter((s) => ![...s].map(nameOf).includes('B')).length * COSTS.pairInFront;
  let best: Solution | null = null;
  for (const turns of all) {
    const moves: Move[] = turns.map((t) => nameOf(FACE_TURNS[t][0]) + FACE_TURNS[t].slice(1));
    const rated = rateTurns(moves, true);
    if (!best || rated.rating + inFront < best.rating) best = { ...rated, rating: rated.rating + inFront, moves, front: 0, also: [] };
  }
  return best;
}
