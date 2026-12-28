// What an algorithm does to the sides of the cube, without wide moves, slices and rotations.
// Two algorithms with the same plain turns are the same thing in your hands.

import { applyMove, type CubeState, SOLVED, turnOf } from '../cube/cube.ts';
import { FACES } from '../cube/geometry.ts';
import type { Move } from '../cube/notation.ts';

/** Turns of two opposite sides at once. Amounts are clockwise quarter turns, 0 to 3. */
export interface Step { axis: number; amounts: readonly [first: number, opposite: number] }

export const mod4 = (n: number) => ((n % 4) + 4) % 4;
/** Places of the centers at the positive and negative end of x, y and z. */
const ENDS = [[1, 4], [0, 3], [2, 5]].map((sides) => sides.map((side) => side * 9 + 4));

export function plainTurns(moves: readonly Move[]): Step[] {
  const steps: Step[] = [];
  let held = SOLVED;
  for (const move of moves) {
    addStep(steps, plainStep(held, move));
    held = applyMove(held, move);
  }
  return steps;
}

/** What one move does to the sides, when the cube is held like this. Only the centers of `held` matter. */
export function plainStep(held: CubeState, move: Move): Step {
  const { axis, layers, quarters } = turnOf(move);
  // The centers decide which way the cube is held. When they turn along, the sides that stay behind
  // have turned the other way as seen from them.
  const withCenters = layers.includes(0) ? quarters : 0;
  const amounts: [number, number] = [0, 0];
  let side = 0;
  [1, -1].forEach((end, i) => {
    const turned = (layers.includes(end) ? quarters : 0) - withCenters;
    const face = FACES.indexOf(held[ENDS[axis][i]]);
    side = face % 3;
    amounts[face < 3 ? 0 : 1] = mod4(-end * turned);
  });
  return { axis: side, amounts };
}

/** How far a side can be on its way to an amount. A half turn may go either way. */
export const onTheWay = (amount: number): readonly number[] => (amount === 2 ? [0, 1, 3, 2] : amount ? [0, amount] : [0]);

export function addStep(steps: Step[], step: Step): void {
  const last = steps.at(-1);
  const joined = last?.axis === step.axis;
  const amounts = joined ? [mod4(last.amounts[0] + step.amounts[0]), mod4(last.amounts[1] + step.amounts[1])] as const : step.amounts;
  if (joined) steps.pop();
  if (amounts[0] || amounts[1]) steps.push({ axis: step.axis, amounts });
}

const backwards = (steps: readonly Step[]): Step[] =>
  steps.toReversed().map(({ axis, amounts: [a, b] }) => ({ axis, amounts: [mod4(-a), mod4(-b)] }));

const sameStep = (a: Step, b: Step) => a.axis === b.axis && a.amounts[0] === b.amounts[0] && a.amounts[1] === b.amounts[1];
const onlyTurnsTop = ({ axis, amounts }: Step) => axis === 0 && amounts[1] === 0;
/** The step holds this turn, and maybe one of the opposite side or, for the top, any turn at all. */
const holds = (step: Step, { axis, amounts }: Step) =>
  step.axis === axis && amounts.every((n, i) => !n || step.amounts[i] === n || (axis === 0 && i === 0));

/** Whether a scramble ends with one of these algorithms backwards, so that undoing its end is the answer. */
export function givesAway(scramble: readonly Step[], solutions: readonly (readonly Step[])[]): boolean {
  return solutions.some((solution) => {
    const answer = backwards(solution);
    if (answer.length > 1 && onlyTurnsTop(answer[0])) answer.shift();
    const end = scramble.slice(-answer.length);
    // The first step may have joined a turn from before it.
    return end.length === answer.length && end.every((step, i) => (i ? sameStep(step, answer[i]) : holds(step, answer[i])));
  });
}
