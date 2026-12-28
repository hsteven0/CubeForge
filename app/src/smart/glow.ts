// Which pieces glow on a page. For a replay that's in Replay.ts.

import type { Slot } from '../cases/cases.ts';
import { type Color, sideColors } from '../cube/colors.ts';
import { applyMove, type CubeState, holdStraight, PIECE_PLACES, SOLVED, turnBack } from '../cube/cube.ts';
import type { Face } from '../cube/geometry.ts';
import type { Move } from '../cube/notation.ts';
import { toPieces } from '../cube/pieces.ts';
import { nameOf } from '../cube3d/painter.ts';
import { goesIn, type PieceName, withCenters } from './breakdown/goesIn.ts';

/** The places of each piece, by its name. */
const HOMES = new Map(PIECE_PLACES.map((places) => [nameOf(places.map((i) => SOLVED[i]).join('')), places]));
/** Whether these pieces are where they belong, however the cube is held. */
const areIn = (state: CubeState, pieces: readonly PieceName[]) => {
  const held = holdStraight(state);
  return pieces.every((p) => HOMES.get(p)!.every((i) => held[i] === SOLVED[i]));
};

/** For F2L: the pair of this slot, until it's in. */
export function pairUntilIn(slot: Slot): (state: CubeState) => readonly PieceName[] {
  const pair = [nameOf(`D${slot}`), nameOf(slot)];
  return (state) => (areIn(state, pair) ? [] : pair);
}

export interface CrossGlow {
  /** The pieces to start with, without the centers they belong to. */
  first: readonly PieceName[];
  /** The same with the centers. */
  start: readonly PieceName[];
  /** What goes in next, for a cube that does the solution. Away from it, what was next before that stays. */
  next: () => (state: CubeState) => readonly PieceName[];
}

/** For a solution of a cross with these pairs, with the cross at the bottom. */
export function crossGlow(start: CubeState, solution: readonly Move[], pairs: readonly Slot[]): CrossGlow | null {
  const states = [start];
  for (const move of solution) states.push(applyMove(states.at(-1)!, move));
  const found = goesIn(states.map(toPieces), solution, 'D' as Face, [...states.keys()], pairs.map(nameOf));
  if (!found) return null;
  // Pieces that are in from the start have nothing left to do.
  const parts = found.groups.filter((g) => g.at).map(({ at, pieces }) => ({ at, pieces, all: withCenters(pieces, 'D' as Face) }));
  const after = states.map((_, done) => parts.find((g) => g.at > done)?.all ?? []);
  return {
    first: parts[0]?.pieces ?? [], start: after[0],
    next: () => {
      let done = 0;
      return (state) => {
        const now = states.indexOf(turnBack(state));
        if (now >= 0) done = now;
        return after[done];
      };
    },
  };
}

/** The hint about where to start. A single edge has a name of its own. */
export function startText(pieces: readonly PieceName[], top: Color, front: Color): string {
  if (pieces.length !== 1) return 'Start with the glowing pieces';
  const colors = sideColors(top, front);
  const other = [...pieces[0]].find((side) => side !== 'D') as Face;
  return `Start with the ${colors.D.toLowerCase()} and ${colors[other].toLowerCase()} edge, it's glowing`;
}
