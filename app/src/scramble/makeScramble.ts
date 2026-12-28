import type { CaseSetId, Slot } from '../cases/cases.ts';
import type { CubeState } from '../cube/cube.ts';
import { FACES } from '../cube/geometry.ts';
import { inverse, type Move, parseAlgorithm } from '../cube/notation.ts';
import { combine, FACE_TURNS, inverseOf, isOdd, type Pieces, toPieces, TURN_PIECES } from '../cube/pieces.ts';
import { undoesGoal } from '../cross/goal.ts';
import { givesAway, plainTurns } from './plainTurns.ts';
import { solve } from './solver.ts';

/** What to end up with: any position at all, a case, or a position from the Cross page. */
export type Wanted = 'any' | CasePosition | CrossPosition;

export interface CasePosition {
  set: CaseSetId;
  slot: Slot | null;
  /** The case as in its picture, with everything that doesn't matter in some order. */
  state: CubeState;
  /** Algorithms for it. The scramble must not be one of these backwards. */
  algorithms: readonly string[];
}

/** Everything about this position is decided already. */
export interface CrossPosition {
  set: 'cross';
  position: Pieces;
  slots: readonly Slot[];
  /** Length of the shortest solution. Taking back the end of the scramble must not be one. */
  shortest: number;
}

/** A whole number from 0 up to, but not including, `n`. Every one is equally likely. */
export type Pick = (n: number) => number;

/** Random numbers are fetched many at a time, which is much faster. */
const numbers = new Uint32Array(1024);
let used = numbers.length;

export const fairPick: Pick = (n) => {
  const limit = Math.floor(2 ** 32 / n) * n;
  for (;;) {
    if (used === numbers.length) {
      crypto.getRandomValues(numbers);
      used = 0;
    }
    const value = numbers[used++];
    if (value < limit) return value % n;
  }
};

function shuffled<T>(items: readonly T[], pick: Pick): T[] {
  const left = [...items];
  return items.map(() => left.splice(pick(left.length), 1)[0]);
}

const range = (n: number) => Array.from({ length: n }, (_, i) => i);

/** Puts pieces in random places, turned at random, so that the cube stays possible to solve. */
export function mix(pieces: Pieces, cornersAt: readonly number[], edgesAt: readonly number[], turnThem: boolean, pick: Pick): Pieces {
  const { corners, twists, edges, flips } = structuredClone(pieces);
  shuffled(cornersAt.map((at) => pieces.corners[at]), pick).forEach((piece, i) => { corners[cornersAt[i]] = piece; });
  shuffled(edgesAt.map((at) => pieces.edges[at]), pick).forEach((piece, i) => { edges[edgesAt[i]] = piece; });
  // An odd number of swaps is impossible, so swap two more. That keeps every possible order equally likely.
  if (isOdd(corners) !== isOdd(edges)) {
    const [a, b] = edgesAt;
    [edges[a], edges[b]] = [edges[b], edges[a]];
  }
  if (turnThem) {
    const total = (all: number[], except: number) => all.reduce((sum, t, at) => (at === except ? sum : sum + t), 0);
    for (const at of cornersAt) twists[at] = pick(3);
    for (const at of edgesAt) flips[at] = pick(2);
    // The last one follows from the others.
    const [lastCorner, lastEdge] = [cornersAt.at(-1)!, edgesAt.at(-1)!];
    twists[lastCorner] = (24 - total(twists, lastCorner)) % 3;
    flips[lastEdge] = total(flips, lastEdge) % 2;
  }
  return { corners, twists, edges, flips };
}

export const SOLVED_PIECES: Pieces = { corners: range(8), twists: Array(8).fill(0), edges: range(12), flips: Array(12).fill(0) };

export function randomPosition(wanted: Wanted, pick: Pick): Pieces {
  if (wanted === 'any') return mix(SOLVED_PIECES, range(8), range(12), true, pick);
  if (wanted.set === 'cross') return wanted.position;
  const pieces = toPieces(wanted.state);
  switch (wanted.set) {
    // Everything matters.
    case 'pll': return pieces;
    // Which pieces are on top doesn't matter, only how they are turned.
    case 'oll': return mix(pieces, range(4), range(4), false, pick);
    // The whole top layer doesn't matter, wherever its pieces are.
    case 'f2l': {
      const isTop = (piece: number) => piece < 4;
      const at = (all: number[]) => all.flatMap((piece, place) => (isTop(piece) ? [place] : []));
      return mix(pieces, at(pieces.corners), at(pieces.edges), true, pick);
    }
  }
}

/** Quarter turns of the four sides. Unlike other turns, these always lead away from short, known algorithms. */
const SIDE_TURNS = ['R', "R'", 'F', "F'", 'L', "L'", 'B', "B'"];

/**
 * In a PLL case everything matters, so the position is always the same and the shortest scrambles would soon
 * repeat. Two random turns to begin with give plenty of different ones, and cost about two turns.
 */
function firstTurns(pick: Pick): Move[] {
  const first = SIDE_TURNS[pick(SIDE_TURNS.length)];
  const others = FACE_TURNS.filter((t) => FACES.indexOf(t[0]) % 3 !== FACES.indexOf(first[0]) % 3);
  return [first, others[pick(others.length)]];
}

/** Whether two turns could have been one, like R R2, also with an L in between. */
const isClumsy = (turns: readonly Move[]) =>
  turns.some((turn, i) => turn[0] === turns[i + 1]?.[0]
    || (turn[0] === turns[i + 2]?.[0] && FACES.indexOf(turn[0]) % 3 === FACES.indexOf(turns[i + 1][0]) % 3));

/**
 * A scramble from one position to another, for a cube that isn't solved. It gives the answer away as little as a
 * usual one. `wanted` is what the scramble is for.
 */
export function makeRoute(from: Pieces, to: Pieces, wanted: Wanted, pick: Pick, time: number): Move[] {
  const isGiveaway = answerCheck(wanted, from);
  for (;;) {
    const solution = solve(combine(inverseOf(from), to), {
      time, faceOrder: shuffled(range(6), pick),
      accept: (turns) => {
        const route = inverse(turns);
        return !isClumsy(route) && !isGiveaway(route);
      },
    });
    if (solution) return inverse(solution);
  }
}

/** Tells whether a scramble ends with an answer backwards. */
function answerCheck(wanted: Wanted, from = SOLVED_PIECES): (scramble: readonly Move[]) => boolean {
  if (wanted === 'any') return () => false;
  if (wanted.set === 'cross') return (scramble) => undoesGoal(from, scramble, wanted.slots, wanted.shortest);
  const answers = wanted.algorithms.map((a) => plainTurns(parseAlgorithm(a)));
  return (scramble) => givesAway(plainTurns(scramble), answers);
}

/** Turns of single sides that take a solved cube to a random position. Looks for a shorter one for `time` ms. */
export function makeScramble(wanted: Wanted, pick: Pick, time: number): Move[] {
  const isGiveaway = answerCheck(wanted);
  for (;;) {
    let position = randomPosition(wanted, pick);
    const first = wanted !== 'any' && wanted.set === 'pll' ? firstTurns(pick) : [];
    // What is left to do after those turns.
    for (const turn of first) position = combine(TURN_PIECES[FACE_TURNS.indexOf(inverse([turn])[0])], position);
    const solution = solve(position, {
      time,
      faceOrder: shuffled(range(6), pick),
      // Fewer than 2 turns would be no scramble. The official rules say the same.
      accept: (turns) => {
        const scramble = [...first, ...inverse(turns)];
        return scramble.length >= 2 && !isClumsy(scramble) && !isGiveaway(scramble);
      },
    });
    if (solution) return [...first, ...inverse(solution)];
  }
}
