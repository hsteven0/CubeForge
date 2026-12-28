// The cube as numbered pieces instead of stickers, which is what solving needs.
//
// Corners: URF UFL ULB UBR DFR DLF DBL DRB
// Edges:   UR UF UL UB DR DF DL DB FR FL BL BR

import { applyMove, type CubeState, SOLVED } from './cube.ts';
import { FACES } from './geometry.ts';

export interface Pieces {
  /** corners[i] = which corner sits at place i. */
  corners: number[];
  /** How far it is twisted, 0 to 2. */
  twists: number[];
  edges: number[];
  /** Whether it is flipped, 0 or 1. */
  flips: number[];
}

const CORNER_PLACES = [
  [8, 9, 20], [6, 18, 38], [0, 36, 47], [2, 45, 11], [29, 26, 15], [27, 44, 24], [33, 53, 42], [35, 17, 51],
];
const EDGE_PLACES = [
  [5, 10], [7, 19], [3, 37], [1, 46], [32, 16], [28, 25], [30, 43], [34, 52], [23, 12], [21, 41], [50, 39], [48, 14],
];
const homeLetter = (place: number) => FACES[Math.floor(place / 9)];

export function toPieces(state: CubeState): Pieces {
  const read = (places: number[][], at: number): [piece: number, turned: number] => {
    const seen = places[at].map((i) => state[i]);
    for (let piece = 0; piece < places.length; piece++) {
      const home = places[piece].map(homeLetter);
      for (let turned = 0; turned < home.length; turned++) {
        if (home.every((letter, n) => seen[(n + turned) % home.length] === letter)) return [piece, turned];
      }
    }
    throw new Error(`No piece has the stickers ${seen.join('')}.`);
  };
  const corners = CORNER_PLACES.map((_, i) => read(CORNER_PLACES, i));
  const edges = EDGE_PLACES.map((_, i) => read(EDGE_PLACES, i));
  return {
    corners: corners.map((c) => c[0]), twists: corners.map((c) => c[1]),
    edges: edges.map((e) => e[0]), flips: edges.map((e) => e[1]),
  };
}

export function toState({ corners, twists, edges, flips }: Pieces): CubeState {
  const state = [...SOLVED];
  const write = (places: number[][], pieces: number[], turned: number[]) => pieces.forEach((piece, at) => {
    places[piece].forEach((home, n) => { state[places[at][(n + turned[at]) % places[at].length]] = homeLetter(home); });
  });
  write(CORNER_PLACES, corners, twists);
  write(EDGE_PLACES, edges, flips);
  return state.join('');
}

/** First `a`, then `b`. */
export function combine(a: Pieces, b: Pieces): Pieces {
  return {
    corners: b.corners.map((from) => a.corners[from]),
    twists: b.corners.map((from, i) => (a.twists[from] + b.twists[i]) % 3),
    edges: b.edges.map((from) => a.edges[from]),
    flips: b.edges.map((from, i) => a.flips[from] ^ b.flips[i]),
  };
}

/** What takes it back. */
export function inverseOf({ corners, twists, edges, flips }: Pieces): Pieces {
  const cornerAt = corners.map((_, piece) => corners.indexOf(piece));
  const edgeAt = edges.map((_, piece) => edges.indexOf(piece));
  return { corners: cornerAt, twists: cornerAt.map((at) => (3 - twists[at]) % 3), edges: edgeAt, flips: edgeAt.map((at) => flips[at]) };
}

/** The 18 turns of one side: U U2 U' R R2 R' F F2 F' D D2 D' L L2 L' B B2 B'. */
export const FACE_TURNS: readonly string[] = [...FACES].flatMap((f) => [f, `${f}2`, `${f}'`]);
export const TURN_PIECES: readonly Pieces[] = FACE_TURNS.map((turn) => toPieces(applyMove(SOLVED, turn)));

/** Whether it takes an odd number of swaps to put them in order. */
export function isOdd(pieces: readonly number[]): boolean {
  let odd = false;
  for (let i = 0; i < pieces.length; i++) for (let j = i + 1; j < pieces.length; j++) if (pieces[i] > pieces[j]) odd = !odd;
  return odd;
}
