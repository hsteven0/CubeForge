// Steps 1 to 3: the white cross, the white corners and the middle layer.

import type { Color } from '../cube/colors.ts';
import type { Vec } from '../cube/geometry.ts';
import { parseAlgorithm, type Move } from '../cube/notation.ts';
import { amount, cheapest, SHORTEST_FIRST, small, type Work } from './chunk.ts';
import { inView, nextPetal, turnsAlone } from './petals.ts';
import { afterMoves, centerOf, cornersOf, edgesOf, faceOf, has, isHome, isSame, nameOf, type Piece, type Pieces, rotated, SIDES, stickerOf, turned } from './pieces.ts';

const [CROSS, CORNERS, MIDDLE] = [0, 1, 2];
const QUARTERS = [0, 1, 2, 3];

/** Its colors besides white and yellow. */
const sideColorsOf = (piece: Piece) => piece.stickers.map((s) => s.color).filter((c) => c !== 'White' && c !== 'Yellow');

/** "white and red edge", or "white, red and green corner". */
function called(piece: Piece): string {
  const isEnd = (color: Color) => color === 'White' || color === 'Yellow';
  const words = piece.stickers.map((s) => s.color).toSorted((a, b) => Number(!isEnd(a)) - Number(!isEnd(b))).map(small);
  return words.length > 2 ? `${words[0]}, ${words[1]} and ${words[2]} corner` : `${words[0]} and ${words[1]} edge`;
}

/** How much work it is to turn the whole cube, and the top, by so many quarters. */
const cubeCost = (quarters: number) => (quarters === 2 ? 1.5 : quarters ? 1.2 : 0);
const topCost = (quarters: number) => (quarters === 2 ? 1.4 : quarters ? 1 : 0);
/** The corner between the front and the right side. */
const isFrontRight = (at: Vec) => at[0] === 1 && at[2] === 1;

export function whiteCross(work: Work): void {
  const whiteEdges = () => edgesOf(work.pieces).filter((e) => has(e, 'White'));
  const isUp = (edge: Piece) => isSame(stickerOf(edge, 'White')!.side, SIDES.U);
  const isDone = (edge: Piece) => isHome(work.pieces, edge);
  if (whiteEdges().every(isDone)) return;
  while (whiteEdges().filter((e) => isUp(e) || isDone(e)).length < 4) bringUp(work);
  for (let n = 0; n < 4 && whiteEdges().some(isUp); n++) turnDown(work, whiteEdges().filter(isUp));
}

/** One white edge goes up, next to the yellow center. */
function bringUp(work: Work): void {
  const { moves, edge } = nextPetal(work.pieces);
  const white = faceOf(stickerOf(edge, 'White')!.side);
  const height = edge.at[1];
  const view = inView(work.pieces, moves, nameOf(edge));
  const looksDown = white === 'D';
  const how = height === 0 || looksDown ? `${view.turnsCube ? 'Then turn' : 'Turn'} the side it’s on${looksDown ? ' twice' : ''}, and white comes to the top.`
    : height === 1 ? 'White is on its side, so it goes down first and comes back up with white on top.'
      : 'White is on its side, so it goes to the middle first and comes up with white on top.';
  work.add({
    step: CROSS, part: height === 0 ? 'mid' : looksDown ? 'down' : height === 1 ? 'flip' : 'low',
    pieces: [nameOf(edge)], ready: view.turnsCube ? 1 : 0, moves: view.moves, title: `Bring the ${called(edge)} up`,
    why: (view.turnsCube ? 'Turn the cube so you can see the edge. ' : '') + how + (moves.length > turnsAlone(edge) ? ' The extra turn is there so the others stay up.' : ''),
  });
}

/** One of the white edges on top goes down next to its center. */
function turnDown(work: Work, edges: readonly Piece[]): void {
  const { pieces } = work;
  // The cube is held so that the center is in front or on the right, and the edge's own color is in sight too, before the top is turned.
  const ways = edges.flatMap((edge) => {
    const [color] = sideColorsOf(edge);
    const to = centerOf(pieces, color);
    const from = stickerOf(edge, color)!.side;
    const top = QUARTERS.find((k) => isSame(rotated(from, 1, -k), to))!;
    return QUARTERS.flatMap((cube) => {
      const [center, own] = [to, from].map((side) => faceOf(rotated(side, 1, -cube)));
      const isSeen = (face: string) => face === 'F' || face === 'R';
      if (!isSeen(center) || (top !== 2 && !isSeen(own)) || (top === 2 && center !== 'F')) return [];
      return [{ edge, color, top, cube, center, cost: topCost(top) + cubeCost(cube) + (center === 'R' ? 0.1 : 0) }];
    });
  });
  const { edge, color, top, cube, center } = cheapest(ways);
  const name = small(color);
  const hold = cube ? `Turn the cube so ${top === 2 ? `the ${name} center is in front` : `you can see its ${name} side and the ${name} center`}. ` : '';
  work.add({
    step: CROSS, part: 'cross', pieces: [nameOf(edge)], centers: [color],
    titles: [null, 'Now turn it down to white'], done: `${color} is where it belongs`,
    ready: (top ? 1 : 0) + (cube ? 1 : 0), moves: [...amount('y', cube), ...amount('U', top), `${center}2`],
    title: top ? `Match ${name} to the ${name} center` : `${color} already matches its center`,
    why: top && cube ? `${hold}Then turn the top until ${top === 2 ? `the edge’s ${name} side meets it` : 'they meet'}, and it can go down to white.`
      : top ? `Turn the top until the edge’s ${name} side meets the ${name} center. Then it can go down to white.`
        : cube ? `${hold}They match already, so the edge can go down to white.`
          : `The edge’s ${name} side is right above the ${name} center, so it can go down to white.`,
  });
}

const TAKE_OUT = parseAlgorithm("R U R'");
/** By where white looks once the corner is above its place. */
const PUT_IN: Record<string, readonly [moves: Move[], looks: string]> = {
  R: [parseAlgorithm("R U R'"), 'to the right, so the right side picks it up.'],
  F: [parseAlgorithm("F' U' F"), 'to the front, so the front picks it up.'],
  U: [parseAlgorithm("R U2 R' U' R U R'"), 'up, so it gets tipped over first.'],
};

export function whiteCorners(work: Work): void {
  for (let n = 0; n < 12; n++) {
    const { pieces } = work;
    const wrong = cornersOf(pieces).filter((c) => has(c, 'White') && !isHome(pieces, c));
    if (!wrong.length) return;
    /** Where it belongs, in the middle layer above it. */
    const placeFor = (corner: Piece): Vec => {
      const [a, b] = sideColorsOf(corner).map((color) => centerOf(pieces, color));
      return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
    };
    const ways = wrong.flatMap((corner) => {
      const isOnTop = corner.at[1] === 1;
      const target: Vec = isOnTop ? placeFor(corner) : [corner.at[0], 0, corner.at[2]];
      return QUARTERS.filter((cube) => isFrontRight(rotated(target, 1, -cube))).flatMap((cube) =>
        QUARTERS.filter((top) => (isOnTop ? isFrontRight(rotated(rotated(corner.at, 1, -cube), 1, -top)) : !top))
          .map((top) => ({ corner, isOnTop, cube, top, cost: (isOnTop ? 0 : 20) + cubeCost(cube) + topCost(top) })));
    });
    const { corner, isOnTop, cube, top } = cheapest(ways);
    const name = nameOf(corner);
    const ready = [...amount('y', cube), ...(isOnTop ? amount('U', top) : [])];
    if (!isOnTop) {
      work.add({
        step: CORNERS, part: 'out', done: 'Now it can go in the right way', pieces: [name], ready: ready.length, moves: [...ready, ...TAKE_OUT],
        title: `Take the ${called(corner)} out`,
        why: `It’s at the bottom already, but ${isSame(placeFor(corner), [corner.at[0], 0, corner.at[2]]) ? 'turned the wrong way' : 'in the wrong corner'}, so it has to come up to the top first.`,
      });
      continue;
    }
    const white = faceOf(stickerOf(afterMoves(pieces, ready).find((p) => nameOf(p) === name)!, 'White')!.side);
    const [moves, looks] = PUT_IN[white];
    const centers = sideColorsOf(corner);
    const [a, b] = centers.map(small);
    work.add({
      step: CORNERS, part: white, done: 'The corner is in', pieces: [name], centers, ready: ready.length, moves: [...ready, ...moves],
      title: `Put the corner between ${a} and ${b}`,
      why: `Its ${a} and ${b} sides have to match the two sides it goes between. White looks ${looks}`,
    });
  }
}

const TO_THE_RIGHT = parseAlgorithm("U R U' R' U' F' U F");
const TO_THE_LEFT = parseAlgorithm("U' L' U L U F U' F'");

export function middleLayer(work: Work): void {
  for (let n = 0; n < 12; n++) {
    const { pieces } = work;
    const wrong = edgesOf(pieces).filter((e) => !has(e, 'White') && !has(e, 'Yellow') && !isHome(pieces, e));
    if (!wrong.length) return;
    const onTop = wrong.filter((e) => e.at[1] === 1);
    if (!onTop.length) {
      const { edge, cube } = cheapest(wrong.map((e) => {
        const quarters = QUARTERS.find((k) => isFrontRight(rotated(e.at, 1, -k)))!;
        return { edge: e, cube: quarters, cost: quarters === 2 ? 1.5 : quarters ? 1 : 0 };
      }));
      work.add({
        step: MIDDLE, part: 'out', done: 'Now it can go in the right way', pieces: [nameOf(edge)], ready: cube ? 1 : 0, moves: [...amount('y', cube), ...TO_THE_RIGHT],
        title: `Take the ${called(edge)} out`, why: 'Every edge that’s left is stuck in the middle. Putting any top edge in pushes this one out.',
      });
      continue;
    }
    const { edge, side, up, top, cube } = cheapest(onTop.map((e) => {
      const [beside, above] = [0, 1].map((height) => e.stickers.find((s) => s.side[1] === height)!);
      const to = centerOf(pieces, beside.color);
      const quarters = QUARTERS.find((k) => isSame(rotated(beside.side, 1, -k), to))!;
      const hold = SHORTEST_FIRST.find((k) => isSame(rotated(to, 1, -k), SIDES.F))!;
      return { edge: e, side: beside.color, up: above.color, top: quarters, cube: hold, cost: topCost(quarters) + cubeCost(hold) };
    }));
    const ready = [...amount('y', cube), ...amount('U', top)];
    const linedUp = afterMoves(pieces, ready);
    const goes = faceOf(centerOf(linedUp, up)) as 'R' | 'L';
    const algorithm = goes === 'R' ? TO_THE_RIGHT : TO_THE_LEFT;
    const [front, other] = [side, up].map(small);
    work.add({
      step: MIDDLE, part: goes, done: `The ${called(edge)} is in`, pieces: [nameOf(edge)], ready: ready.length, moves: [...ready, ...algorithm],
      title: `Put the ${called(edge)} in`, centers: [side, up],
      titles: ready.length ? [`Match ${front} to the ${front} center`, null] : undefined,
      pair: pairUp(linedUp, algorithm, side, up, ready.length),
      why: `${ready.length ? `Put the ${front} center in front, and the ${front} side of the edge right above it.` : `The ${front} side of the edge is right above the ${front} center already.`} Its top is ${other}, and ${other} is on the ${goes === 'R' ? 'right' : 'left'}, so it goes in there.`,
    });
  }
}

/** The algorithm takes the corner out, puts the edge next to it, and both go in together. This is from when on they stay together. */
function pairUp(start: Pieces, moves: readonly Move[], a: Color, b: Color, before: number): { from: number; corner: string } {
  const positions = [start];
  for (const move of moves) positions.push(turned(positions.at(-1)!, move));
  const both = (pieces: Pieces) => pieces.filter((p) => has(p, a) && has(p, b));
  const cornerIn = (pieces: Pieces) => both(pieces).find((p) => p.stickers.length === 3 && has(p, 'White'))!;
  const areTogether = (pieces: Pieces) => {
    const corner = cornerIn(pieces);
    const edge = both(pieces).find((p) => p.stickers.length === 2)!;
    return [a, b].every((color) => isSame(stickerOf(corner, color)!.side, stickerOf(edge, color)!.side))
      && corner.at.reduce((sum, v, i) => sum + Math.abs(v - edge.at[i]), 0) === 1;
  };
  return { from: positions.findLastIndex((p, i) => i < positions.length - 1 && !areTogether(p)) + 1 + before, corner: nameOf(cornerIn(start)) };
}
