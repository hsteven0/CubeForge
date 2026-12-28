// The 54 sticker places of a cube, in space. x = right, y = up, z = towards you.

export type Vec = readonly [number, number, number];

/** The six sides, in the order their stickers are stored. Each side is read row by row while looking at it. */
export const FACES = 'URFDLB';
export type Face = 'U' | 'R' | 'F' | 'D' | 'L' | 'B';

export interface Place {
  /** Which small cube it is on, each number -1, 0 or 1. */
  cubie: Vec;
  /** Which way the sticker points. */
  normal: Vec;
}

const SIDES: { normal: Vec; right: Vec; down: Vec }[] = [
  { normal: [0, 1, 0], right: [1, 0, 0], down: [0, 0, 1] }, // U
  { normal: [1, 0, 0], right: [0, 0, -1], down: [0, -1, 0] }, // R
  { normal: [0, 0, 1], right: [1, 0, 0], down: [0, -1, 0] }, // F
  { normal: [0, -1, 0], right: [1, 0, 0], down: [0, 0, -1] }, // D
  { normal: [-1, 0, 0], right: [0, 0, 1], down: [0, -1, 0] }, // L
  { normal: [0, 0, -1], right: [-1, 0, 0], down: [0, -1, 0] }, // B
];

export const PLACES: readonly Place[] = SIDES.flatMap(({ normal, right, down }) =>
  Array.from({ length: 9 }, (_, i) => {
    const col = (i % 3) - 1;
    const row = Math.floor(i / 3) - 1;
    const at = (k: 0 | 1 | 2) => normal[k] + right[k] * col + down[k] * row;
    return { cubie: [at(0), at(1), at(2)] as const, normal };
  }));

/** Rotates a point around an axis (0 = x, 1 = y, 2 = z), counterclockwise seen from its positive end. */
export function rotate([x, y, z]: Vec, axis: number, angle: number): Vec {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  if (axis === 0) return [x, y * c - z * s, y * s + z * c];
  if (axis === 1) return [x * c + z * s, y, z * c - x * s];
  return [x * c - y * s, x * s + y * c, z];
}

const round = (v: Vec): Vec => [Math.round(v[0]), Math.round(v[1]), Math.round(v[2])];
const keyOf = (place: Place) => `${round(place.cubie)}/${round(place.normal)}`;
const INDEX = new Map(PLACES.map((place, i) => [keyOf(place), i]));

export function placeAfterTurn(index: number, axis: number, quarters: number): number {
  const angle = (quarters * Math.PI) / 2;
  const { cubie, normal } = PLACES[index];
  return INDEX.get(keyOf({ cubie: rotate(cubie, axis, angle), normal: rotate(normal, axis, angle) }))!;
}
