// Shortest Cross, X-Cross and XX-Cross solutions. Every turn of a side counts as one move.
//
// The cross is always at the bottom, so it only depends on the letters of a position, never on its colors.

import type { Slot } from '../cases/cases.ts';
import { FACE_TURNS, type Pieces } from '../cube/pieces.ts';
import type { Move } from '../cube/notation.ts';
import {
  arrangementFlip, arrangementTurn, type Coordinates, coordinatesOf, cornerTurn, crossIndex, edgeTurn, HOME, SLOT_VIEWS, TURN_COUNT, xcrossIndex,
} from './coordinates.ts';
import type { Tables } from './tableInfo.ts';
import { readTable } from './tables.ts';

/** Change in distance, from the difference of two remainders. */
const STEP = [0, 1, -1];
const XCROSS_HOME = xcrossIndex(HOME.arrangement, HOME.flips, HOME.edge, HOME.corner);

export class CrossSolver {
  private readonly tables: Tables;

  constructor(tables: Tables) {
    this.tables = tables;
  }

  /** A shortest solution for the cross and the pairs in these slots, or null when it needs more than `longest` moves. */
  solve(pieces: Pieces, slots: readonly Slot[], longest = Infinity): Move[] | null {
    const turns = slots.length === 0 ? this.solveCross(coordinatesOf(pieces))
      : slots.length === 1 ? this.solveXCross(pieces, slots[0])
        : this.solveXXCross(pieces, slots, longest);
    return turns && turns.length <= longest ? turns.map((t) => FACE_TURNS[t]) : null;
  }

  /** The table is exact, so every step just takes a turn that brings it one closer. */
  private solveCross({ arrangement, flips }: Coordinates): number[] {
    const { cross } = this.tables;
    const turns: number[] = [];
    while (arrangement !== HOME.arrangement || flips !== HOME.flips) {
      const closer = (readTable(cross, crossIndex(arrangement, flips)) + 2) % 3;
      for (let t = 0; ; t++) {
        if (t === TURN_COUNT) throw new Error('The cross table is damaged.');
        const at = arrangement * TURN_COUNT + t;
        const a = arrangementTurn[at];
        const f = flips ^ arrangementFlip[at];
        if (readTable(cross, crossIndex(a, f)) !== closer) continue;
        arrangement = a;
        flips = f;
        turns.push(t);
        break;
      }
    }
    return turns;
  }

  private solveXCross(pieces: Pieces, slot: Slot): number[] {
    const view = SLOT_VIEWS[slot];
    return this.descend(coordinatesOf(view.see(pieces))).map((t) => view.real[t]);
  }

  /** Walks down an exact distance to zero, so the number of turns is that distance. */
  private descend({ arrangement, flips, edge, corner }: Coordinates): number[] {
    const { xcross } = this.tables;
    const turns: number[] = [];
    let index = xcrossIndex(arrangement, flips, edge, corner);
    while (index !== XCROSS_HOME) {
      const closer = (readTable(xcross, index) + 2) % 3;
      for (let t = 0; ; t++) {
        if (t === TURN_COUNT) throw new Error('The X-Cross table is damaged.');
        const at = arrangement * TURN_COUNT + t;
        const a = arrangementTurn[at];
        const f = flips ^ arrangementFlip[at];
        const e = edgeTurn[edge * TURN_COUNT + t];
        const c = cornerTurn[corner * TURN_COUNT + t];
        const next = xcrossIndex(a, f, e, c);
        if (readTable(xcross, next) !== closer) continue;
        [arrangement, flips, edge, corner, index] = [a, f, e, c, next];
        turns.push(t);
        break;
      }
    }
    return turns;
  }

  /**
   * Looks for longer and longer solutions. Both X-Crosses have to be solved, so the larger of their two exact
   * distances is never more than the answer, and the first solution found is a shortest one.
   */
  private solveXXCross(pieces: Pieces, slots: readonly Slot[], longest: number): number[] | null {
    const { xcross } = this.tables;
    const [viewA, viewB] = slots.map((s) => SLOT_VIEWS[s]);
    const a = coordinatesOf(viewA.see(pieces));
    const b = coordinatesOf(viewB.see(pieces));
    const startA = this.descend(a).length;
    if (startA > longest) return null;
    const startB = this.descend(b).length;
    const path: number[] = [];

    const search = (
      left: number, lastFace: number,
      arrA: number, flipA: number, edgeA: number, cornerA: number, distA: number,
      arrB: number, flipB: number, edgeB: number, cornerB: number, distB: number,
    ): boolean => {
      if (distA === 0 && distB === 0) return true;
      for (let face = 0; face < 6; face++) {
        // Never the same side twice. Opposite sides only in one order, because U D and D U are the same.
        if (face === lastFace || face + 3 === lastFace) continue;
        for (let t = face * 3; t < face * 3 + 3; t++) {
          const ta = viewA.seen[t];
          const atA = arrA * TURN_COUNT + ta;
          const arrA2 = arrangementTurn[atA];
          const flipA2 = flipA ^ arrangementFlip[atA];
          const edgeA2 = edgeTurn[edgeA * TURN_COUNT + ta];
          const cornerA2 = cornerTurn[cornerA * TURN_COUNT + ta];
          const distA2 = distA + STEP[(readTable(xcross, xcrossIndex(arrA2, flipA2, edgeA2, cornerA2)) - (distA % 3) + 3) % 3];
          if (distA2 >= left) continue;
          const tb = viewB.seen[t];
          const atB = arrB * TURN_COUNT + tb;
          const arrB2 = arrangementTurn[atB];
          const flipB2 = flipB ^ arrangementFlip[atB];
          const edgeB2 = edgeTurn[edgeB * TURN_COUNT + tb];
          const cornerB2 = cornerTurn[cornerB * TURN_COUNT + tb];
          const distB2 = distB + STEP[(readTable(xcross, xcrossIndex(arrB2, flipB2, edgeB2, cornerB2)) - (distB % 3) + 3) % 3];
          if (distB2 >= left) continue;
          path.push(t);
          if (search(left - 1, face, arrA2, flipA2, edgeA2, cornerA2, distA2, arrB2, flipB2, edgeB2, cornerB2, distB2)) return true;
          path.pop();
        }
      }
      return false;
    };

    for (let limit = Math.max(startA, startB); limit <= longest; limit++) {
      if (search(limit, -1, a.arrangement, a.flips, a.edge, a.corner, startA, b.arrangement, b.flips, b.edge, b.corner, startB)) return path;
    }
    return null;
  }
}
