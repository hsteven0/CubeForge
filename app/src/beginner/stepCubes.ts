// Cubes for the page of one step: everything before it is done, and there is something to do.

import { applyMoves, type CubeState, SOLVED } from '../cube/cube.ts';
import type { Move } from '../cube/notation.ts';
import { casePlan, type Plan, planFor } from './plan.ts';

/** So many things there should be to do, so that it isn't a cube where most pieces are in by luck. */
const ENOUGH = [8, 4, 4, 2, 2, 2, 2];
/** It takes the best one after so many. */
const TRIES = 30;
const MOST_TRIES = 4000;

function mixed(random: () => number): CubeState {
  const moves: Move[] = [];
  while (moves.length < 25) {
    const side = 'URFDLB'[Math.floor(random() * 6)];
    if (moves.at(-1)?.[0] !== side) moves.push(side + ['', "'", '2'][Math.floor(random() * 3)]);
  }
  return applyMoves(SOLVED, moves);
}

/** Where a random cube is when this step begins, or this case of it. Null when it doesn't come up. */
function startOf(step: number, part: string | null, random: () => number): CubeState | null {
  const { chunks, starts } = planFor(mixed(random));
  const at = chunks.findIndex((c) => c.step === step && (part === null || c.part === part));
  return at < 0 ? null : starts[at];
}

export function cubeForStep(step: number, random: () => number = Math.random): Plan {
  let best: Plan | null = null;
  for (let i = 0; i < TRIES || !best; i++) {
    const start = startOf(step, null, random);
    if (!start) continue;
    const plan = planFor(start, step);
    if (!best || plan.chunks.length > best.chunks.length) best = plan;
    if (best.chunks.length >= ENOUGH[step]) break;
  }
  return best;
}

/** Another example of a case. */
export function cubeForCase(step: number, part: string, random: () => number = Math.random): Plan {
  for (let i = 0; i < MOST_TRIES; i++) {
    const start = startOf(step, part, random);
    if (start) return casePlan(start, step);
  }
  throw new Error(`There is no case ${part} in step ${step + 1}.`);
}
