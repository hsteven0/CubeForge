// The cube as pieces instead of stickers, because a beginner looks for pieces. Places and directions are the ones of src/cube/geometry.ts.

import { applyMoves, type CubeState, SOLVED, turnOf } from '../cube/cube.ts';
import { type Color, sideColors, type SideColors } from '../cube/colors.ts';
import { type Face, PLACES, type Vec } from '../cube/geometry.ts';
import type { Move } from '../cube/notation.ts';

export interface Sticker {
  readonly color: Color;
  /** Which way it points. */
  readonly side: Vec;
}
/** A center has one sticker, an edge two and a corner three. */
export interface Piece {
  readonly at: Vec;
  readonly stickers: readonly Sticker[];
}
export type Pieces = readonly Piece[];

/** Which way each side points. */
export const SIDES: Record<Face, Vec> = { U: [0, 1, 0], D: [0, -1, 0], R: [1, 0, 0], L: [-1, 0, 0], F: [0, 0, 1], B: [0, 0, -1] };
export const isSame = (a: Vec, b: Vec) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
export const faceOf = (side: Vec) => (Object.keys(SIDES) as Face[]).find((face) => isSame(SIDES[face], side))!;

/** Always 0 to 3. */
export const mod4 = (n: number) => ((n % 4) + 4) % 4;

/** Quarter turns around an axis (0 = x, 1 = y, 2 = z), counterclockwise seen from its positive end. */
export function rotated(v: Vec, axis: number, quarters: number): Vec {
  let [x, y, z] = v;
  for (let left = mod4(quarters); left; left--) [x, y, z] = axis === 0 ? [x, -z, y] : axis === 1 ? [z, y, -x] : [-y, x, z];
  return [x, y, z];
}

export function turned(pieces: Pieces, move: Move): Pieces {
  const { axis, layers, quarters } = turnOf(move);
  return pieces.map((piece) => (layers.includes(piece.at[axis])
    ? { at: rotated(piece.at, axis, quarters), stickers: piece.stickers.map(({ color, side }) => ({ color, side: rotated(side, axis, quarters) })) }
    : piece));
}
export const afterMoves = (pieces: Pieces, moves: readonly Move[]): Pieces => moves.reduce(turned, pieces);

const NUMBERS = [-1, 0, 1];
/** Every piece with the places of its stickers in src/cube/geometry.ts, from left to right, bottom to top and back to front. */
const CUBIES = NUMBERS.flatMap((x) => NUMBERS.flatMap((y) => NUMBERS.map((z): Vec => [x, y, z])))
  .map((at) => [0, 1, 2].map((axis) => PLACES.findIndex(({ cubie, normal }) => isSame(cubie, at) && normal[axis] !== 0)).filter((i) => i >= 0))
  .filter((places) => places.length);

/**
 * The pieces of a position, held with these colors on its sides. They come in the order they have on the solved cube, so the solver chooses the
 * same way however the position came about.
 */
export function piecesOf(state: CubeState, colors: SideColors): Pieces {
  const now = new Map(CUBIES.map((places) => [places.map((i) => state[i]).toSorted().join(''), places]));
  return CUBIES.map((home) => {
    const letters = home.map((i) => SOLVED[i] as Face);
    const places = now.get(letters.toSorted().join(''))!;
    return {
      at: PLACES[places[0]].cubie,
      stickers: letters.map((letter) => ({ color: colors[letter], side: PLACES[places.find((i) => state[i] === letter)!].normal })),
    };
  });
}
export const solvedPieces = (top: Color = 'Yellow', front: Color = 'Green') => piecesOf(SOLVED, sideColors(top, front));
/** A solved cube with yellow on top, after these moves. */
export const setUp = (front: Color, moves: readonly Move[]) => piecesOf(applyMoves(SOLVED, moves), sideColors('Yellow', front));

/** The same wherever it is: its colors in alphabetical order. */
export const nameOf = (piece: Piece) => piece.stickers.map((s) => s.color).toSorted().join();
export const stickerOf = (piece: Piece, color: Color) => piece.stickers.find((s) => s.color === color);
export const has = (piece: Piece, color: Color) => stickerOf(piece, color) !== undefined;
export const pieceNamed = (pieces: Pieces, name: string) => pieces.find((p) => nameOf(p) === name)!;
/** The piece that touches all of these sides. */
export function pieceAt(pieces: Pieces, ...sides: Vec[]): Piece {
  const [x, y, z] = [0, 1, 2].map((axis) => sides.reduce((sum, side) => sum + side[axis], 0));
  return pieces.find((p) => isSame(p.at, [x, y, z]))!;
}
/** The color it shows on this side. */
export const colorOn = (piece: Piece, side: Vec) => piece.stickers.find((s) => isSame(s.side, side))!.color;
/** Which way the center of this color points. */
export const centerOf = (pieces: Pieces, color: Color) => pieces.find((p) => p.stickers.length === 1 && p.stickers[0].color === color)!.stickers[0].side;
export const isHome = (pieces: Pieces, piece: Piece) => piece.stickers.every((s) => isSame(s.side, centerOf(pieces, s.color)));
export const isSolved = (pieces: Pieces) => pieces.every((p) => isHome(pieces, p));

export const edgesOf = (pieces: Pieces) => pieces.filter((p) => p.stickers.length === 2);
export const cornersOf = (pieces: Pieces) => pieces.filter((p) => p.stickers.length === 3);
