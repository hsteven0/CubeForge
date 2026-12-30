// An example of every case a beginner can run into, sorted by the seven steps.

import type { Color } from '../cube/colors.ts';
import { applyMoves, type CubeState, SOLVED } from '../cube/cube.ts';
import { type Move, parseAlgorithm } from '../cube/notation.ts';
import examples from './cases.json' with { type: 'json' };

export interface Example {
  step: number;
  part: string;
  /** The front color while the cube is set up from solved, with yellow on top. */
  front: Color;
  setup: readonly Move[];
}

export const EXAMPLES: readonly Example[] = (examples as unknown as Record<string, [front: string, moves: string]>[]).flatMap((parts, step) =>
  Object.entries(parts).map(([part, [front, moves]]) => ({ step, part, front: front as Color, setup: parseAlgorithm(moves) })));

/** Turns of the whole cube that bring a color to the front. Green is there already. */
const TO_FRONT: Partial<Record<Color, Move[]>> = { Orange: ['y'], Blue: ['y2'], Red: ["y'"] };
/** The same start as a position of the cube on screen. */
export const caseStart = (front: Color, setup: readonly Move[]): CubeState => applyMoves(SOLVED, [...(TO_FRONT[front] ?? []), ...setup]);
