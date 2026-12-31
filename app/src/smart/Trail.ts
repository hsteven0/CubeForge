// What was turned on a smart cube since it was in a certain position, on whatever page that was.

import type { CubeState } from '../cube/cube.ts';
import type { Move } from '../cube/notation.ts';
import { addStep, mod4, type Step } from '../scramble/plainTurns.ts';
import { stepOf, writeSteps } from './ScrambleGuide.ts';
import type { SmartCube } from './SmartCube.ts';

/** Nobody tries longer than this. */
const LONGEST = 600;

export class Trail {
  /** The first position, and every turn with where it led. */
  private start: CubeState | null = null;
  private turns: { move: Move; state: CubeState }[] = [];
  private readonly stops: (() => void)[];

  /** Has to listen before anyone who asks. */
  constructor(cube: SmartCube) {
    this.stops = [
      cube.on('turn', ({ move, state }) => {
        this.turns.push({ move, state });
        if (this.turns.length > LONGEST) this.start = this.turns.shift()!.state;
      }),
      cube.on('jump', ({ state }) => {
        // After connecting again it's often where it was. Otherwise nobody knows what happened in between, or the sides have other names now.
        if (state === this.last) return;
        this.start = state;
        this.turns = [];
      }),
    ];
  }

  stop(): void {
    this.stops.forEach((s) => s());
  }

  private get last(): CubeState | null {
    return this.turns.at(-1)?.state ?? this.start;
  }

  /** Every turn since it was last like this, or null when it wasn't as far as anyone knows. */
  since(state: CubeState): Move[] | null {
    const at = this.turns.findLastIndex((t) => t.state === state);
    if (at < 0 && this.start !== state) return null;
    return this.turns.slice(at + 1).map((t) => t.move);
  }
}

const stepsOf = (moves: readonly Move[]) => {
  const steps: Step[] = [];
  for (const move of moves) addStep(steps, stepOf(move));
  return steps;
};
/** Without turns that cancel out. Only for turns of single sides. */
export const tidy = (moves: readonly Move[]): Move[] => writeSteps(stepsOf(moves));
/** The turns that lead back, as few as there are without solving anything. */
export const wayBackFrom = (moves: readonly Move[]): Move[] =>
  writeSteps(stepsOf(moves).toReversed().map(({ axis, amounts: [a, b] }) => ({ axis, amounts: [mod4(-a), mod4(-b)] })));
