// Makes scrambles away from the window, so searching never holds up the timer or the cube.
import type { Move } from '../cube/notation.ts';
import type { Pieces } from '../cube/pieces.ts';
import { fairPick, makeRoute, makeScramble, type Wanted } from './makeScramble.ts';
import { prepareSolver } from './solver.ts';

export interface ScrambleRequest { id: number; wanted: Wanted; time: number; route?: { from: Pieces; to: Pieces } }
export type ScrambleReply = { id: number; moves: Move[] } | { id: number; problem: string };

prepareSolver();

addEventListener('message', ({ data: { id, wanted, time, route } }: MessageEvent<ScrambleRequest>) => {
  let reply: ScrambleReply;
  try {
    reply = { id, moves: route ? makeRoute(route.from, route.to, wanted, fairPick, time) : makeScramble(wanted, fairPick, time) };
  } catch (error) {
    reply = { id, problem: error instanceof Error ? error.message : String(error) };
  }
  postMessage(reply);
});
