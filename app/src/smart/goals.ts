import type { Slot } from '../cases/cases.ts';
import { type CubeState, isTopOriented, SOLVED } from '../cube/cube.ts';
import { PLACES } from '../cube/geometry.ts';
import { toPieces } from '../cube/pieces.ts';
import { isGoalDone } from '../cross/goal.ts';

const isSolved = (state: CubeState) => state === SOLVED;
/** Everything below the top layer. The other pairs were done already, so the last one has to be in as well. */
const areTwoLayersDone = (state: CubeState) => PLACES.every(({ cubie }, i) => cubie[1] === 1 || state[i] === SOLVED[i]);

/** When a smart cube stops the timer. */
export const GOALS = { solve: isSolved, pll: isSolved, oll: isTopOriented, f2l: areTwoLayersDone } as const;
export const crossGoal = (pairs: readonly Slot[]) => (state: CubeState) => isGoalDone(toPieces(state), pairs);
