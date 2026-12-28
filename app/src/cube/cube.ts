// The cube itself: 54 stickers and how every turn moves them. Nothing here draws anything.
//
// A state is a text of 54 letters, one per place in PLACES, naming the side each sticker belongs to.
// It never says which color that is. In the default layout, which is also the GAN's own:
// U = white, R = red, F = green, D = yellow, L = orange, B = blue.

import { FACES, placeAfterTurn, PLACES, type Vec } from './geometry.ts';
import { inverse, type Move } from './notation.ts';

export type CubeState = string;

export const SOLVED: CubeState = [...FACES].map((face) => face.repeat(9)).join('');

export interface Turn {
  /** 0 = x, 1 = y, 2 = z. */
  axis: number;
  /** Which of the three layers along that axis turn. */
  layers: readonly number[];
  /** Quarter turns, counterclockwise seen from the positive end of the axis. 2 and -2 differ only in direction. */
  quarters: number;
}

const TURNS: Record<string, readonly [axis: number, layers: readonly number[], direction: number]> = {
  U: [1, [1], -1], D: [1, [-1], 1], R: [0, [1], -1], L: [0, [-1], 1], F: [2, [1], -1], B: [2, [-1], 1],
  u: [1, [0, 1], -1], d: [1, [0, -1], 1], r: [0, [0, 1], -1], l: [0, [0, -1], 1], f: [2, [0, 1], -1], b: [2, [0, -1], 1],
  M: [0, [0], 1], E: [1, [0], 1], S: [2, [0], -1],
  x: [0, [-1, 0, 1], -1], y: [1, [-1, 0, 1], -1], z: [2, [-1, 0, 1], -1],
};

export function turnOf(move: Move): Turn {
  const [axis, layers, direction] = TURNS[move[0]];
  return { axis, layers, quarters: direction * (move.includes('2') ? 2 : 1) * (move.endsWith("'") ? -1 : 1) };
}

/** For each place, the place its new sticker comes from. */
const sources = new Map<Move, number[]>();

function sourcesOf(move: Move): number[] {
  let from = sources.get(move);
  if (!from) {
    const { axis, layers, quarters } = turnOf(move);
    from = PLACES.map((_, i) => i);
    PLACES.forEach(({ cubie }, i) => {
      if (layers.includes(cubie[axis])) from![placeAfterTurn(i, axis, quarters)] = i;
    });
    sources.set(move, from);
  }
  return from;
}

export function applyMove(state: CubeState, move: Move): CubeState {
  let next = '';
  for (const from of sourcesOf(move)) next += state[from];
  return next;
}

export const applyMoves = (state: CubeState, moves: readonly Move[]): CubeState => moves.reduce(applyMove, state);

/** The same cube, renamed so that every center is on its own side again. */
export function holdStraight(state: CubeState): CubeState {
  const centers = [...FACES].map((_, i) => state[i * 9 + 4]);
  return [...state].map((sticker) => FACES[centers.indexOf(sticker)]).join('');
}

/** All 24 ways to hold a cube, as rotations from the usual one. */
export const ROTATIONS: readonly (readonly Move[])[] = ['', 'x', 'x2', "x'", 'z', "z'"].flatMap((a) =>
  ['', 'y', 'y2', "y'"].map((b) => [a, b].filter(Boolean)));

/**
 * The whole cube turned until every center is back on its side. Unlike holdStraight, every sticker keeps its name, so
 * this is how a smart cube sees itself: rotations are nothing to it, and a slice is two turns.
 */
export const turnBack = (state: CubeState): CubeState =>
  (state[4] === 'U' && state[22] === 'F' ? state : ROTATIONS.map((r) => applyMoves(state, r)).find((s) => s[4] === 'U' && s[22] === 'F')!);

/** The position an algorithm starts from: run backwards from solved, with the cube held straight. */
export const startOf = (algorithm: readonly Move[]): CubeState =>
  holdStraight(applyMoves(SOLVED, inverse(algorithm)));

/** The top is one color and the two layers below it are solved. */
export function isTopOriented(state: CubeState): boolean {
  const held = holdStraight(state);
  return PLACES.every(({ cubie, normal }, i) => (cubie[1] === 1 && normal[1] !== 1) || held[i] === SOLVED[i]);
}

/** A cube that remembers its turns, so they can be taken back one by one. */
export class TurnableCube {
  state: CubeState;
  private readonly past: { state: CubeState; move: Move }[] = [];

  constructor(state: CubeState = SOLVED) {
    this.state = state;
  }

  get turns(): Move[] {
    return this.past.map((p) => p.move);
  }

  turn(move: Move): void {
    this.past.push({ state: this.state, move });
    this.state = applyMove(this.state, move);
  }

  /** Takes back the last turn and returns it, or undefined when there is nothing to undo. */
  undo(): Move | undefined {
    const last = this.past.pop();
    if (last) this.state = last.state;
    return last?.move;
  }
}

/** The places on each of the 26 pieces, in the order of the first one. */
export const PIECE_PLACES: readonly (readonly number[])[] = [...Map.groupBy(PLACES.keys(), (i) => String(PLACES[i].cubie)).values()];
const PIECE_AT = new Map(PIECE_PLACES.map((places) => [String(PLACES[places[0]].cubie), places]));

/** The letters of all stickers on the piece that sits there. */
export const pieceAt = (state: CubeState, cubie: Vec): string =>
  (PIECE_AT.get(String(cubie)) ?? []).map((i) => state[i]).join('');
