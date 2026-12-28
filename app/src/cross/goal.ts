import { type Slot, SLOTS } from '../cases/cases.ts';
import type { Move } from '../cube/notation.ts';
import { FACES } from '../cube/geometry.ts';
import { combine, FACE_TURNS, type Pieces, TURN_PIECES } from '../cube/pieces.ts';

/** Numbers of the pieces to solve, which are also their places. */
export const goalEdges = (slots: readonly Slot[]) => [4, 5, 6, 7, ...slots.map((s) => 8 + SLOTS.indexOf(s))];
export const goalCorners = (slots: readonly Slot[]) => slots.map((s) => 4 + SLOTS.indexOf(s));

/** Whether the cross and the pairs in these slots are done. */
export const isGoalDone = ({ corners, twists, edges, flips }: Pieces, slots: readonly Slot[]) =>
  goalEdges(slots).every((e) => edges[e] === e && !flips[e]) && goalCorners(slots).every((c) => corners[c] === c && !twists[c]);

const turnedWith = (pieces: Pieces, move: Move) => combine(pieces, TURN_PIECES[FACE_TURNS.indexOf(move)]);
const areOpposite = (a: Move, b: Move) => a[0] !== b[0] && FACES.indexOf(a[0]) % 3 === FACES.indexOf(b[0]) % 3;

/**
 * Whether taking back the last moves of a scramble already solves the goal, in as many moves as the shortest
 * solution or one more. Then the scramble gives the answer away. It covers every solution, not only the one shown.
 */
export function undoesGoal(solved: Pieces, scramble: readonly Move[], slots: readonly Slot[], shortest: number): boolean {
  const before: Pieces[] = [solved];
  for (const move of scramble) before.push(turnedWith(before.at(-1)!, move));
  for (let back = 1; back <= Math.min(shortest + 1, scramble.length); back++) {
    const at = scramble.length - back;
    if (isGoalDone(before[at], slots)) return true;
    // Two opposite sides can be turned in either order, so the other one may be the last to take back.
    if (at > 0 && areOpposite(scramble[at - 1], scramble[at]) && isGoalDone(turnedWith(before[at - 1], scramble[at]), slots)) return true;
  }
  return false;
}
