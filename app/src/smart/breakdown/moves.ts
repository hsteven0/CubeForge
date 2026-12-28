// From single quarter turns, as the cube reports them, to moves as people count them.

import { FACES } from '../../cube/geometry.ts';
import type { Move } from '../../cube/notation.ts';

export interface CountedMove {
  move: Move;
  /** Which quarter turns it is made of: one, or two for a half turn. */
  quarters: number[];
}

const axisOf = (move: Move) => FACES.indexOf(move[0]) % 3;

/**
 * Two quarters of one side in the same direction are one half turn. Turns of the opposite side in between don't matter,
 * because the cube reports a slice as both sides mixed together.
 */
export function toCountedMoves(quarters: readonly Move[], from = 0, to = quarters.length): CountedMove[] {
  const all: CountedMove[] = [];
  for (let i = from; i < to; i++) {
    const move = quarters[i];
    let merged = false;
    for (let k = all.length - 1; k >= 0 && axisOf(all[k].move) === axisOf(move); k--) {
      if (all[k].move !== move) continue;
      all[k] = { move: `${move[0]}2`, quarters: [...all[k].quarters, i] };
      merged = true;
      break;
    }
    if (!merged) all.push({ move, quarters: [i] });
  }
  return all;
}
