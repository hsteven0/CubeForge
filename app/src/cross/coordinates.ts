// Numbering for the pieces the solver cares about, always seen the same way:
// the cross at the bottom (edges DR DF DL DB) and one pair in the front right slot (edge FR, corner DFR).
// Another slot is turned to the front right first. The tables use these numbers, so never change them.

import { applyMoves, SOLVED } from '../cube/cube.ts';
import { FACES } from '../cube/geometry.ts';
import { combine, FACE_TURNS, inverseOf, type Pieces, toPieces, TURN_PIECES } from '../cube/pieces.ts';
import type { Slot } from '../cases/cases.ts';

export const TURN_COUNT = FACE_TURNS.length;
/** Places the four cross edges can be in. */
const ARRANGEMENTS = 12 * 11 * 10 * 9;
export const CROSS_POSITIONS = ARRANGEMENTS * 16;
/** The slot's edge has 8 places left and 2 ways to flip, its corner 8 places and 3 ways to twist. */
export const XCROSS_POSITIONS = CROSS_POSITIONS * 16 * 24;

const CROSS_EDGES = [4, 5, 6, 7];
const SLOT_EDGE = 8;
const SLOT_CORNER = 4;

const placesOf: number[][] = [];
const arrangementAt = new Int32Array(12 ** 4).fill(-1);
const packPlaces = (p: readonly number[]) => ((p[0] * 12 + p[1]) * 12 + p[2]) * 12 + p[3];
for (let packed = 0; packed < 12 ** 4; packed++) {
  const p = [Math.floor(packed / 1728), Math.floor(packed / 144) % 12, Math.floor(packed / 12) % 12, packed % 12];
  if (new Set(p).size === 4) arrangementAt[packed] = placesOf.push(p) - 1;
}

/** Where a piece goes: goesTo[turn][place]. */
const edgeGoesTo = TURN_PIECES.map((t) => Array.from({ length: 12 }, (_, at) => t.edges.indexOf(at)));
const cornerGoesTo = TURN_PIECES.map((t) => Array.from({ length: 8 }, (_, at) => t.corners.indexOf(at)));

// All of these are indexed [value * TURN_COUNT + turn].
export const arrangementTurn = new Uint16Array(ARRANGEMENTS * TURN_COUNT);
/** Which of the four cross edges flip, one bit each. */
export const arrangementFlip = new Uint8Array(ARRANGEMENTS * TURN_COUNT);
/** value = place * 2 + flip */
export const edgeTurn = new Uint8Array(24 * TURN_COUNT);
/** value = place * 3 + twist */
export const cornerTurn = new Uint8Array(24 * TURN_COUNT);
/** freeRank[arrangement * 12 + place] = 0 to 7 among the places without a cross edge. */
export const freeRank = new Uint8Array(ARRANGEMENTS * 12).fill(255);

for (let a = 0; a < ARRANGEMENTS; a++) {
  const places = placesOf[a];
  let rank = 0;
  for (let at = 0; at < 12; at++) if (!places.includes(at)) freeRank[a * 12 + at] = rank++;
  for (let t = 0; t < TURN_COUNT; t++) {
    const to = places.map((at) => edgeGoesTo[t][at]);
    arrangementTurn[a * TURN_COUNT + t] = arrangementAt[packPlaces(to)];
    arrangementFlip[a * TURN_COUNT + t] = to.reduce((bits, at, i) => bits | (TURN_PIECES[t].flips[at] << i), 0);
  }
}
for (let value = 0; value < 24; value++) {
  for (let t = 0; t < TURN_COUNT; t++) {
    const edge = edgeGoesTo[t][value >> 1];
    edgeTurn[value * TURN_COUNT + t] = edge * 2 + ((value & 1) ^ TURN_PIECES[t].flips[edge]);
    const corner = cornerGoesTo[t][Math.floor(value / 3)];
    cornerTurn[value * TURN_COUNT + t] = corner * 3 + (((value % 3) + TURN_PIECES[t].twists[corner]) % 3);
  }
}

export interface Coordinates { arrangement: number; flips: number; edge: number; corner: number }

export function coordinatesOf({ corners, twists, edges, flips }: Pieces): Coordinates {
  const places = CROSS_EDGES.map((e) => edges.indexOf(e));
  const edge = edges.indexOf(SLOT_EDGE);
  const corner = corners.indexOf(SLOT_CORNER);
  return {
    arrangement: arrangementAt[packPlaces(places)],
    flips: places.reduce((bits, at, i) => bits | (flips[at] << i), 0),
    edge: edge * 2 + flips[edge],
    corner: corner * 3 + twists[corner],
  };
}

export const HOME = coordinatesOf(toPieces(SOLVED));

export const crossIndex = (arrangement: number, flips: number) => arrangement * 16 + flips;

export const xcrossIndex = (arrangement: number, flips: number, edge: number, corner: number) =>
  ((arrangement * 8 + freeRank[arrangement * 12 + (edge >> 1)]) * 32 + flips * 2 + (edge & 1)) * 24 + corner;

export interface SlotView {
  /** The same cube, held so that the slot is at the front right. */
  see: (pieces: Pieces) => Pieces;
  /** For each turn seen that way, which turn it is without turning the cube. */
  real: Uint8Array;
  /** The other way around. */
  seen: Uint8Array;
}

function viewWith(rotations: string[]): SlotView {
  const turned = applyMoves(SOLVED, rotations);
  const rotation = toPieces(turned);
  const back = inverseOf(rotation);
  const real = Uint8Array.from({ length: TURN_COUNT }, (_, t) => FACES.indexOf(turned[Math.floor(t / 3) * 9 + 4]) * 3 + (t % 3));
  return { see: (pieces) => combine(back, combine(pieces, rotation)), real, seen: real.map((_, t) => real.indexOf(t)) };
}

export const SLOT_VIEWS: Record<Slot, SlotView> = {
  FR: viewWith([]), BR: viewWith(['y']), BL: viewWith(['y', 'y']), FL: viewWith(["y'"]),
};

