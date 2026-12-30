// Solves any cube the way a beginner does, one piece at a time, and says why. Yellow is on top from start to end, so the cube never has to be
// flipped. The method, the turns and the texts are the ones of design/beginner/solver.js.

import { turnOf } from '../cube/cube.ts';
import type { Move } from '../cube/notation.ts';
import { type Chunk, Work } from './chunk.ts';
import { middleLayer, whiteCorners, whiteCross } from './firstLayers.ts';
import { lastCorners, lastEdges, yellowCross, yellowFace } from './lastLayer.ts';
import { mod4, type Pieces } from './pieces.ts';

/** Everything there is to do, in order. The cube is held with yellow on top. */
export function solve(pieces: Pieces): Chunk[] {
  const work = new Work(pieces);
  for (const step of [whiteCross, whiteCorners, middleLayer, yellowCross, yellowFace, lastCorners, lastEdges]) step(work);
  return work.chunks;
}

const AROUND = 'FRBL';
/** The same turns without turning the whole cube, so a position can be made from a solved cube. */
export function withoutTurningCube(moves: readonly Move[]): Move[] {
  let held = 0;
  return moves.flatMap((move) => {
    if (move[0] === 'y') {
      held -= turnOf(move).quarters;
      return [];
    }
    const i = AROUND.indexOf(move[0]);
    return [i < 0 ? move : AROUND[mod4(i + held)] + move.slice(1)];
  });
}
