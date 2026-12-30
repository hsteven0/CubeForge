// The first half of the white cross: bringing the white edges up around the yellow center. Only four edges matter here, so they are
// numbers and every short way can be tried.

import { turnOf } from '../cube/cube.ts';
import type { Vec } from '../cube/geometry.ts';
import type { Move } from '../cube/notation.ts';
import { amount, SHORTEST_FIRST } from './chunk.ts';
import { afterMoves, centerOf, edgesOf, has, isSame, pieceNamed, type Piece, type Pieces, rotated, SIDES, stickerOf } from './pieces.ts';

/** Every place of an edge and way round: where one sticker points, then the other. */
const PLACES: (readonly [Vec, Vec])[] = Object.values(SIDES).flatMap((a) => Object.values(SIDES).filter((b) => !a.some((v, i) => v && b[i])).map((b) => [a, b] as const));
const keyOf = (a: Vec, b: Vec) => `${a.map(Math.round)}/${b.map(Math.round)}`.replaceAll('-0', '0');
const NUMBER = new Map(PLACES.map(([a, b], i) => [keyOf(a, b), i]));
const numberOf = (a: Vec, b: Vec) => NUMBER.get(keyOf(a, b))!;
const isUp = (edge: number) => PLACES[edge][0][1] === 1;

const TURNED = ['U', 'R', 'F', 'L', 'D', 'B'];
const MOVES: Move[] = TURNED.flatMap((side) => ['', "'", '2'].map((n) => side + n));
/** For each move, where every place goes. */
const AFTER = MOVES.map((move) => {
  const { axis, layers, quarters } = turnOf(move);
  return PLACES.map(([a, b], i) => (layers.includes(a[axis] + b[axis]) ? numberOf(rotated(a, axis, quarters), rotated(b, axis, quarters)) : i));
});
/** How hard a side is to turn, and a half turn on top of that. */
const EFFORT: Record<string, number> = { U: 1, R: 1, F: 1, L: 1.15, D: 1.3, B: 1.6 };
const HALF = 1.3;
/** Opposite sides can go in any order, so only one of them is tried. */
const SAME_AS: Record<number, number> = { 3: 1, 4: 0, 5: 2 };

const placeOf = (edge: Piece) => numberOf(stickerOf(edge, 'White')!.side, edge.stickers.find((s) => s.color !== 'White')!.side);

/** The easiest of the shortest ways to get one more white edge up, or home, without losing one. */
export function nextPetal(pieces: Pieces): { moves: Move[]; edge: Piece } {
  const edges = edgesOf(pieces).filter((e) => has(e, 'White'));
  const start = edges.map(placeOf);
  const home = edges.map((e) => numberOf(SIDES.D, centerOf(pieces, e.stickers.find((s) => s.color !== 'White')!.color)));
  const isFine = (place: number, i: number) => isUp(place) || place === home[i];
  const fine = start.filter(isFine).length;
  let best: { cost: number; moves: Move[]; edge: number } | null = null;
  const moves: Move[] = [];
  const search = (places: number[], left: number, cost: number, last: number) => {
    if (!left) {
      if (places.filter(isFine).length > fine && (!best || cost < best.cost)) {
        const edge = places.findIndex((place, i) => isUp(place) && !isFine(start[i], i));
        if (edge >= 0) best = { cost, moves: [...moves], edge };
      }
      return;
    }
    for (let m = 0; m < MOVES.length; m++) {
      const side = Math.floor(m / 3);
      if (side === last || (SAME_AS[last] !== undefined && SAME_AS[last] === side)) continue;
      moves.push(MOVES[m]);
      search(places.map((place) => AFTER[m][place]), left - 1, cost + EFFORT[TURNED[side]] * (m % 3 === 2 ? HALF : 1), side);
      moves.pop();
    }
  };
  for (let length = 1; length < 7; length++) {
    search(start, length, 0, -1);
    if (best) return { moves: (best as { moves: Move[] }).moves, edge: edges[(best as { edge: number }).edge] };
  }
  throw new Error('This cube can’t be solved.');
}

/** The fewest turns this one edge would need if the others didn't matter. */
export function turnsAlone(edge: Piece): number {
  let places = [placeOf(edge)];
  for (let turns = 0; turns < 5; turns++) {
    if (places.some(isUp)) return turns;
    places = [...new Set(places.flatMap((place) => AFTER.map((after) => after[place])))];
  }
  return 5;
}

const AROUND = 'FRBL';
const IN_SIGHT = [SIDES.U, SIDES.F, SIDES.R];
const stickersInSight = (pieces: Pieces, name: string) => pieceNamed(pieces, name).stickers.filter((s) => IN_SIGHT.some((side) => isSame(side, s.side)));
/** Turning the whole cube first, by quarters. */
const TURN_COST = [0, 1, 0.6, 1.4];

/**
 * The same turns with the cube held in the way where you see most of it: the top, the front and the right side face you. The back never
 * turns, the left side only if there's no better way, and the edge and the place it goes to are in sight. Not turning the cube is best if
 * that's just as good.
 */
export function inView(pieces: Pieces, moves: readonly Move[], name: string): { moves: Move[]; turnsCube: boolean } {
  let best: { cost: number; moves: Move[]; turnsCube: boolean } | null = null;
  for (const k of SHORTEST_FIRST) {
    const seen = moves.map((move) => {
      const i = AROUND.indexOf(move[0]);
      return i < 0 ? move : AROUND[(i - k + 4) % 4] + move.slice(1);
    });
    const start = afterMoves(pieces, amount('y', k));
    const from = stickersInSight(start, name);
    const to = stickersInSight(afterMoves(start, seen), name);
    const cost = TURN_COST[k] + seen.reduce((sum, move) => sum + (move[0] === 'B' ? 12 : move[0] === 'L' ? 3 : 0), 0)
      + (from.length ? (from.some((s) => s.color === 'White') ? 0 : 0.4) : 7) + (to.length > 1 ? 0 : 3);
    if (!best || cost < best.cost - 1e-6) best = { cost, moves: [...amount('y', k), ...seen], turnsCube: k > 0 };
  }
  return best!;
}
