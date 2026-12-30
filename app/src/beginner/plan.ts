// A cube to solve, with everything there is to do. It is always held with yellow on top.

import { applyMove, applyMoves, type CubeState } from '../cube/cube.ts';
import { sideColors, type Color } from '../cube/colors.ts';
import { type Face, FACES } from '../cube/geometry.ts';
import type { Move } from '../cube/notation.ts';
import { type Chunk, STEPS } from './chunk.ts';
import { piecesOf } from './pieces.ts';
import { solve } from './solver.ts';

/** The colors a state stands for in beginner mode. Turning the whole cube moves them along. */
export const HELD = sideColors('Yellow', 'Green');
const LETTERS = Object.fromEntries(Object.entries(HELD).map(([letter, color]) => [color, letter])) as Record<Color, Face>;
export const letterOf = (color: Color) => LETTERS[color];
/** From the solver's name of a piece to the one the cube on screen uses. */
export const lettersOf = (name: string) => name.split(',').map((color) => LETTERS[color as Color]).toSorted().join('');

export interface Plan {
  chunks: readonly Chunk[];
  /** Where the cube is before each chunk, and at the end. */
  starts: readonly CubeState[];
  /** It ends after this step, on the page of that step. */
  only?: number;
}
/** With `only` it stops once that step is done. */
export function planFor(start: CubeState, only?: number): Plan {
  const all = solve(piecesOf(start, HELD));
  return planOf(start, only === undefined ? all : all.filter((c) => c.step <= only), only);
}
/** Before the seven steps: how to hold a real cube. */
export const isHold = (chunk: Chunk | undefined) => chunk?.part === 'hold';
/** By where yellow is: the turn that brings it to the top. From below it goes over the side, so the front stays in front. */
const YELLOW_UP: Record<Face, readonly [moves: readonly Move[], where: string]> = {
  U: [[], ''], F: [['x'], 'in front'], B: [["x'"], 'at the back'], L: [['z'], 'on the left'], R: [["z'"], 'on the right'], D: [['z2'], 'at the bottom'],
};
/** For a real cube held in any way. First yellow comes to the top, and then it goes on like always. With yellow on top already it only shows how to hold it. */
export function planWithHold(start: CubeState): Plan {
  const [moves, where] = YELLOW_UP[FACES[[...FACES].findIndex((_, i) => start[i * 9 + 4] === letterOf('Yellow'))] as Face];
  const then = planFor(applyMoves(start, moves));
  const chunk: Chunk = {
    step: -1, part: 'hold', pieces: [], moves, ready: 0, goesTo: null, title: moves.length ? 'Bring yellow to the top' : 'Hold your cube like this',
    why: moves.length ? `Yellow is on top in all seven steps, and it’s ${where} now.` : `Put yellow on top and ${HELD[start[22] as Face].toLowerCase()} in front. Only look at the center of each side.`,
  };
  return { chunks: [chunk, ...then.chunks], starts: [start, ...then.starts] };
}
/** An example of a case. In the first three steps it's one piece, and later ones go on until their step is done. */
export function casePlan(start: CubeState, step: number): Plan {
  const all = solve(piecesOf(start, HELD));
  return planOf(start, step < 3 ? all.slice(0, 1) : all.filter((c) => c.step === step), step);
}
function planOf(start: CubeState, chunks: readonly Chunk[], only?: number): Plan {
  const starts = [start];
  for (const chunk of chunks) starts.push(applyMoves(starts.at(-1)!, chunk.moves));
  return { chunks, starts, ...(only !== undefined && { only }) };
}
/** The position after each move of a chunk, and before the first one. */
export function placesIn(plan: Plan, at: number): CubeState[] {
  const places = [plan.starts[at]];
  for (const move of plan.chunks[at].moves) places.push(applyMove(places.at(-1)!, move));
  return places;
}

/** What belongs together. The first step has two parts: the daisy, and the cross. */
export type Group = 'daisy' | 'cross' | 'corners' | 'middle' | 'yellow cross' | 'yellow face' | 'last corners' | 'last edges';
export const GROUPS: readonly Group[] = ['cross', 'corners', 'middle', 'yellow cross', 'yellow face', 'last corners', 'last edges'];
export const groupOf = (chunk: Chunk): Group => (chunk.step === 0 && chunk.part !== 'cross' ? 'daisy' : GROUPS[chunk.step]);
/** The chunk after this one belongs to something else. */
export const endsGroup = ({ chunks }: Plan, at: number) => at + 1 < chunks.length && !isHold(chunks[at]) && groupOf(chunks[at]) !== groupOf(chunks[at + 1]);
export const stepName = (chunk: Chunk) => (isHold(chunk) ? 'Before the first step' : groupOf(chunk) === 'daisy' ? 'Daisy' : STEPS[chunk.step]);

/** What is said when a part is done, and what comes next. */
export const DONE: Record<Exclude<Group, 'last edges'>, readonly [title: string, text: string]> = {
  daisy: ['The daisy is done', 'All four white edges are around the yellow center.'],
  cross: ['The white cross is done', 'All four edges match the center on their side.'],
  corners: ['The first layer is done', 'White is finished, and the colors match all the way around.'],
  middle: ['Two layers are done', 'Only the top is left now.'],
  'yellow cross': ['The yellow cross is done', 'All four yellow edges are up.'],
  'yellow face': ['The top is all yellow', 'Every yellow sticker on top looks up.'],
  'last corners': ['The corners are right', 'All four of them match the center on their sides.'],
};
export const NEXT: Record<Exclude<Group, 'daisy'>, string> = {
  cross: 'For the cross, each one first has to meet the center in its own color.',
  corners: 'Next, the corners. Each one has to match the two sides it goes between.',
  middle: 'Next, four edges go in between the corners.',
  'yellow cross': 'Next comes the yellow cross. It takes the same six turns, up to three times.',
  'yellow face': 'Next, the corners turn until the whole top is yellow.',
  'last corners': 'Next, the top corners go where they belong.',
  'last edges': 'Next, the last edges, and then it’s solved.',
};

/** Turns of the whole cube don't count, and a double turn counts as one. */
export const countTurns = (moves: readonly string[]) => moves.filter((m) => !'xyz'.includes(m[0])).length;

const WORDS: Record<string, readonly [what: string, way: string, otherWay: string]> = {
  U: ['the top', 'to the left', 'to the right'], D: ['the bottom', 'to the right', 'to the left'], R: ['the right side', 'up', 'down'], L: ['the left side', 'down', 'up'],
  F: ['the front', 'to the right', 'to the left'], B: ['the back', 'to the left', 'to the right'], y: ['the whole cube', 'to the left', 'to the right'],
};
const TIP: Record<string, string> = { x: 'Tip the whole cube away from you', "x'": 'Tip the whole cube towards you', z: 'Tip the whole cube to the right', "z'": 'Tip the whole cube to the left', z2: 'Turn the whole cube upside down, sideways' };
export function sayMove(move: string): string {
  if (TIP[move]) return TIP[move];
  const [what, way, otherWay] = WORDS[move[0]];
  return `Turn ${what} ${move.includes('2') ? 'twice' : move.endsWith("'") ? otherWay : way}`;
}
