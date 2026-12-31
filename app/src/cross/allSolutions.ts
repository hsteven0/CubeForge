// Every way to solve a cross in up to so many turns, without turns that do nothing. It uses the same tables as the solver.

import type { Slot } from '../cases/cases.ts';
import type { Pieces } from '../cube/pieces.ts';
import { arrangementFlip, arrangementTurn, coordinatesOf, cornerTurn, crossIndex, edgeTurn, SLOT_VIEWS, TURN_COUNT, xcrossIndex } from './coordinates.ts';
import type { CrossSolver } from './solver.ts';
import type { Tables } from './tableInfo.ts';
import { readTable } from './tables.ts';

/** Change in distance, from the difference of two remainders. */
const STEP = [0, 1, -1];
/** How often it looks at the clock, in positions. */
const LOOK = 4096;

/** Thrown when it takes too long. */
export class TooLong extends Error {}

/**
 * All solutions as numbers of turns, with at most `longest` turns. They stop as soon as it's solved. With `until` it gives up at that time,
 * by performance.now().
 */
export function allSolutions(tables: Tables, solver: CrossSolver, pieces: Pieces, slots: readonly Slot[], longest: number, until = Infinity): number[][] {
  // For a cross alone the table of the cross is enough. Otherwise every pair is looked at with the cross, and all of them have to get there.
  const parts = slots.length ? slots.map((slot) => ({ view: SLOT_VIEWS[slot], distance: solver.solve(pieces, [slot])!.length })) : [{ view: null, distance: solver.solve(pieces, [])!.length }];
  const views = parts.map(({ view }) => view?.seen);
  const count = parts.length;
  // One row for each depth: arrangement, flips, edge, corner and distance of each part.
  const at = Array.from({ length: longest + 1 }, () => new Int32Array(count * 5));
  parts.forEach(({ view, distance }, i) => {
    const c = coordinatesOf(view ? view.see(pieces) : pieces);
    at[0].set([c.arrangement, c.flips, c.edge, c.corner, distance], i * 5);
  });
  const { cross, xcross } = tables;
  const found: number[][] = [];
  const path: number[] = [];
  let seen = 0;

  const step = (from: Int32Array, to: Int32Array, turn: number, left: number): boolean => {
    for (let i = 0; i < count; i++) {
      const seenTurn = views[i]?.[turn] ?? turn;
      const o = i * 5;
      const move = from[o] * TURN_COUNT + seenTurn;
      const arrangement = arrangementTurn[move];
      const flips = from[o + 1] ^ arrangementFlip[move];
      const edge = edgeTurn[from[o + 2] * TURN_COUNT + seenTurn];
      const corner = cornerTurn[from[o + 3] * TURN_COUNT + seenTurn];
      const rest = views[i] ? readTable(xcross, xcrossIndex(arrangement, flips, edge, corner)) : readTable(cross, crossIndex(arrangement, flips));
      const distance = from[o + 4] + STEP[(rest - (from[o + 4] % 3) + 3) % 3];
      if (distance >= left) return false;
      to[o] = arrangement;
      to[o + 1] = flips;
      to[o + 2] = edge;
      to[o + 3] = corner;
      to[o + 4] = distance;
    }
    return true;
  };
  const search = (depth: number, lastFace: number): void => {
    const now = at[depth];
    let isDone = true;
    for (let i = 0; i < count; i++) if (now[i * 5 + 4]) isDone = false;
    if (isDone) {
      found.push([...path]);
      return;
    }
    if (++seen % LOOK === 0 && performance.now() > until) throw new TooLong();
    const left = longest - depth;
    if (!left) return;
    for (let face = 0; face < 6; face++) {
      // Never the same side twice. Opposite sides only in one order, because U D and D U are the same.
      if (face === lastFace || face + 3 === lastFace) continue;
      for (let turn = face * 3; turn < face * 3 + 3; turn++) {
        if (!step(now, at[depth + 1], turn, left)) continue;
        path.push(turn);
        search(depth + 1, face);
        path.pop();
      }
    }
  };
  search(0, -1);
  return found;
}
