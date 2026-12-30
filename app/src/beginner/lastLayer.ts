// Steps 4 to 7: the yellow cross, the yellow face, and then the corners and the edges of the last layer.

import type { Color } from '../cube/colors.ts';
import type { Face, Vec } from '../cube/geometry.ts';
import { parseAlgorithm, type Move } from '../cube/notation.ts';
import { amount, cheapest, type Frame, SHORTEST_FIRST, small, type Work } from './chunk.ts';
import { afterMoves, centerOf, colorOn, faceOf, isSame, isSolved, nameOf, pieceAt, pieceNamed, type Pieces, rotated, SIDES, stickerOf } from './pieces.ts';

const [YELLOW_CROSS, YELLOW_FACE, LAST_CORNERS, LAST_EDGES] = [3, 4, 5, 6];
const ALGORITHM = {
  cross: parseAlgorithm("F R U R' U' F'"),
  face: parseAlgorithm("R U R' U R U2 R'"),
  corners: parseAlgorithm("R U R' U' R' F R2 U' R' U' R U R' F'"),
  edges: parseAlgorithm("R U' R U R U R U' R' U' R2"),
};
type Side = 'L' | 'R' | 'F' | 'B';
const { U, F, L, R, B } = SIDES;

const onTop = (pieces: Pieces, stickers: number) => pieces.filter((p) => p.stickers.length === stickers && p.at[1] === 1);
const isYellowUp = (piece: Pieces[number]) => isSame(stickerOf(piece, 'Yellow')!.side, U);
const names = (pieces: Pieces) => pieces.map(nameOf);

/** The fewest turns of the top that make it true. */
function turnTopUntil(pieces: Pieces, isRight: (pieces: Pieces) => boolean): { ready: Move[]; then: Pieces } {
  for (const quarters of SHORTEST_FIRST) {
    const then = afterMoves(pieces, amount('U', quarters));
    if (isRight(then)) return { ready: amount('U', quarters), then };
  }
  throw new Error('This cube can’t be solved.');
}
/** Around everything that is yellow on top. */
const yellowFrame = (pieces: Pieces, stickers = 3): Frame =>
  ({ side: U, places: pieces.filter((p) => p.at[1] === 1 && p.stickers.length <= stickers && p.stickers.some((s) => s.color === 'Yellow' && isSame(s.side, U))).map((p) => p.at) });

interface CrossWords { done: string; title: string; why: (isReady: boolean) => string; titles: (isReady: boolean) => [string | null, string]; frame?: Frame }
const CROSS_WORDS: Record<'dot' | 'BL' | 'LR', CrossWords> = {
  dot: {
    done: 'Now you have an L', title: 'Only the center is yellow', titles: () => [null, 'This algorithm makes an L'],
    why: () => 'No edge is yellow yet, so it doesn’t matter how you hold the cube. These turns make an L.',
  },
  BL: {
    done: 'Now you have a line', title: 'You have a yellow L', frame: { side: U, places: [U, [0, 1, -1], [-1, 1, 0]] },
    titles: (isReady) => [isReady ? 'You have an L, and it’s lined up already' : 'You have an L. Line it up with the frame', 'This algorithm makes it a line'],
    why: (isReady) => (isReady ? 'The L is where it has to be, at the back and on the left. The next six turns make it a line.' : 'The next six turns only make a line if the L is at the back and on the left. So turn it there first.'),
  },
  LR: {
    done: 'The yellow cross is done', title: 'You have a yellow line', frame: { side: U, places: [[-1, 1, 0], U, [1, 1, 0]] },
    titles: (isReady) => [isReady ? 'You have a line, and it’s lined up already' : 'You have a line. Line it up with the frame', 'This algorithm makes it a cross'],
    why: (isReady) => (isReady ? 'The line goes from left to right, just like it has to. The next six turns make it a cross.' : 'The next six turns only make a cross if the line goes from left to right. So turn it that way first.'),
  },
};

export function yellowCross(work: Work): void {
  for (let n = 0; n < 5; n++) {
    const { pieces } = work;
    const edges = onTop(pieces, 2);
    const yellow = edges.filter(isYellowUp);
    if (yellow.length === 4) return;
    const shape = (now: Pieces) => (['B', 'L', 'R', 'F'] as const).filter((side) => isYellowUp(pieceAt(now, U, SIDES[side]))).join('');
    const { ready, then } = yellow.length ? turnTopUntil(pieces, (now) => ['BL', 'LR'].includes(shape(now))) : { ready: [], then: pieces };
    const part = yellow.length ? (shape(then) as 'BL' | 'LR') : 'dot';
    const words = CROSS_WORDS[part];
    const isReady = !ready.length;
    work.add({
      step: YELLOW_CROSS, part, done: words.done, title: words.title, titles: words.titles(isReady), why: words.why(isReady), frame: words.frame,
      // Only the edges count, because a corner may be yellow by luck.
      frameAfter: yellowFrame(afterMoves(then, ALGORITHM.cross), 2),
      pieces: names(yellow.length ? yellow : edges), ready: ready.length, moves: [...ready, ...ALGORITHM.cross],
    });
  }
}

export function yellowFace(work: Work): void {
  for (let n = 0; n < 6; n++) {
    const { pieces } = work;
    const count = onTop(pieces, 3).filter(isYellowUp).length;
    if (count === 4) return;
    const frontLeft = (now: Pieces) => pieceAt(now, U, F, L);
    const looks = (now: Pieces) => stickerOf(frontLeft(now), 'Yellow')!.side;
    const { ready, then } = turnTopUntil(pieces, (now) =>
      (count ? isSame(looks(now), count === 1 ? U : F) : !onTop(now, 3).some((c) => isSame(stickerOf(c, 'Yellow')!.side, F))));
    const isReady = !ready.length;
    const [one, other] = onTop(then, 3).filter(isYellowUp);
    const isAcross = count === 2 && one.at[0] !== other.at[0] && one.at[2] !== other.at[2];
    const isLastRound = isSame(pieceAt(then, U, F, R).stickers.find((s) => s.color === 'Yellow')!.side, F);
    const words = count === 1 ? {
      titles: [isReady ? 'The yellow shape is lined up already' : 'Line up the yellow shape with the frame', 'This algorithm turns the other corners'] as const,
      title: 'One corner is yellow on top',
      done: isLastRound ? 'The whole top is yellow' : 'Still one corner. Do it once more',
      why: (isReady ? 'The yellow corner is in front on the left, just like it has to be.' : 'The next turns only work if the yellow corner is in front on the left, like in the frame.')
        + (isLastRound ? ' The corner next to it shows yellow in front, so this is the last round.' : ' The corner next to it doesn’t show yellow in front, so it takes two rounds.'),
    } : count ? {
      titles: [isAcross ? (isReady ? 'It’s lined up, with yellow in front too' : 'Line it up, with yellow in front too') : isReady ? 'The yellow shape is lined up already' : 'Line up the yellow shape with the frame', 'This algorithm gets one corner up'] as const,
      title: 'Two corners are yellow on top',
      done: 'Now one corner is yellow on top',
      why: (isAcross
        ? isReady ? 'The two corners are across from each other, so the shape fits two ways. This is the right one, with yellow in front.' : 'The two corners are across from each other, so the shape fits two ways. Take the one with yellow in the small frame in front.'
        : isReady ? 'It fits the frame already.' : 'Turn the top until it fits the frame.') + ' After the next turns, exactly one corner is yellow on top.',
    } : {
      titles: [isReady ? 'The front has no yellow, so you can start' : 'Turn the top until the front has no yellow', 'This algorithm gets one corner up'] as const,
      title: 'No corner is yellow on top',
      done: 'Now one corner is yellow on top',
      why: (isReady ? 'You see no yellow in front, just like it has to be.' : 'Turn the top until you see no yellow in front.') + ' After the next turns, exactly one corner is yellow on top.',
    };
    const isYellowAt = (x: number, z: number) => then.some((p) => isSame(p.at, [x, 1, z]) && p.stickers.some((s) => s.color === 'Yellow' && isSame(s.side, U)));
    work.add({
      step: YELLOW_FACE, part: String(count), ...words, pieces: [nameOf(frontLeft(then))],
      frame: count ? yellowFrame(then) : { side: F, places: [[-1, 1, 1], [0, 1, 1], [1, 1, 1]] }, smallFrame: isAcross ? { side: F, places: [[-1, 1, 1]] } : undefined,
      frameAfter: yellowFrame(afterMoves(then, ALGORITHM.face)),
      pattern: [-1, 0, 1].flatMap((z) => [-1, 0, 1].map((x) => (isYellowAt(x, z) ? '1' : '0'))).join(''),
      ready: ready.length, moves: [...ready, ...ALGORITHM.face],
    });
  }
}

/** The two top corners of a side, the left or front one first in this order. */
const cornersAt = (pieces: Pieces, side: Side) =>
  (['L', 'R', 'F', 'B'] as const).filter((other) => other !== side && !SIDES[other].some((v, i) => v && SIDES[side][i])).map((other) => pieceAt(pieces, U, SIDES[side], SIDES[other]));
const cornerColor = (pieces: Pieces, side: Side) => colorOn(cornersAt(pieces, side)[0], SIDES[side]);
/** Both corners show the same color there. */
const doCornersMatch = (pieces: Pieces, side: Side) => {
  const [a, b] = cornersAt(pieces, side).map((c) => colorOn(c, SIDES[side]));
  return a === b;
};
const quartersTo = (from: Vec, to: Vec) => [0, 1, 2, 3].find((k) => isSame(rotated(from, 1, -k), to))!;

/**
 * First the two corners that show the same color go above the center of that color. Then they're right, and the cube is held so that they're on
 * the left, where the algorithm leaves them alone.
 */
export function lastCorners(work: Work): void {
  for (let n = 0; n < 6; n++) {
    const { pieces } = work;
    const matching = (['L', 'R', 'F', 'B'] as const).filter((side) => doCornersMatch(pieces, side));
    if (!matching.length) {
      work.add({
        step: LAST_CORNERS, part: 'none', done: 'Now two corners match', titles: [null, 'This algorithm makes two of them match'],
        pieces: names(onTop(pieces, 3)), ready: 0, moves: ALGORITHM.corners, title: 'No two corners match',
        why: 'No side has two corners in the same color, so it doesn’t matter how you hold the cube. After these turns, one side has.',
      });
      continue;
    }
    const isAll = matching.length === 4;
    const right = matching.find((side) => isSame(SIDES[side], centerOf(pieces, cornerColor(pieces, side))));
    if (!right) matchCorners(work, matching, isAll);
    else if (isAll) return;
    else swapCorners(work, right);
  }
}

function matchCorners(work: Work, matching: readonly Side[], isAll: boolean): void {
  const { pieces } = work;
  const isSeen = (face: Face) => face === 'F' || face === 'R';
  const { side, color, top, cube, center } = cheapest(matching.flatMap((from) => {
    const its = cornerColor(pieces, from);
    const to = centerOf(pieces, its);
    const quarters = quartersTo(SIDES[from], to);
    return [0, 1, 2, 3].flatMap((hold) => {
      const [goal, now] = [to, SIDES[from]].map((v) => faceOf(rotated(v, 1, -hold)));
      if (!isSeen(goal) || (quarters !== 2 && !isSeen(now)) || (quarters === 2 && goal !== 'F')) return [];
      return [{ side: from, color: its, top: quarters, cube: hold, center: goal, cost: (quarters === 2 ? 1.4 : 1) + (hold === 2 ? 1.5 : hold ? 1.2 : 0) + (goal === 'R' ? 0.1 : 0) }];
    });
  }));
  const name = small(color);
  const moves = [...amount('y', cube), ...amount('U', top)];
  const corners = names(cornersAt(pieces, side));
  const frame: Frame = { side: SIDES[center], places: center === 'F' ? [[-1, 1, 1], [1, 1, 1]] : [[1, 1, 1], [1, 1, -1]] };
  work.add({
    step: LAST_CORNERS, part: 'match', pieces: corners, centers: [color], marks: corners.map((corner) => [[corner, color] as const]), frame, frameAfter: frame,
    titles: [isAll ? `Match the ${name} corners to their center` : `Match both ${name} corners to their center`, null], done: `Both ${name} corners are in place`,
    ready: moves.length, moves, title: 'Put two corners in place',
    why: `${isAll ? 'All the corners are in the right order already.' : `Look at the sides of the top corners: on one side, both are ${name}.`} Turn the top until the ${name} ones are right above the ${name} center.`,
  });
}

function swapCorners(work: Work, right: Side): void {
  const { pieces } = work;
  const color = cornerColor(pieces, right);
  const name = small(color);
  const cube = quartersTo(SIDES[right], L);
  work.add({
    step: LAST_CORNERS, part: 'two', pieces: names(cornersAt(pieces, right)), centers: [color], finished: color, seenThrough: 'Left', frame: { side: L, places: [] },
    titles: [cube ? `Turn the cube so ${name} is on the left` : `${color} is on the left already`, 'This algorithm swaps the two on the right'],
    done: 'Now all four corners are right', ready: cube ? 1 : 0, moves: [...amount('y', cube), ...ALGORITHM.corners], title: 'Swap the other two',
    why: `The two ${name} corners are right already. When ${name} is on the left, the next turns leave them alone and swap the two on the right.`,
  });
}

const EDGES_FIRST_BACK = ['B', 'L', 'R', 'F'] as const;
const isSideDone = (pieces: Pieces, side: Side) => colorOn(pieceAt(pieces, U, SIDES[side]), SIDES[side]) === cornerColor(pieces, side);

export function lastEdges(work: Work): void {
  for (let n = 0; n < 4; n++) {
    const ready = EDGES_FIRST_BACK.filter((side) => isSideDone(work.pieces, side));
    if (ready.length === 4) break;
    if (ready.length) moveThreeEdges(work, ready[0]);
    else {
      work.add({
        step: LAST_EDGES, part: 'none', done: edgesDone(work.pieces, false), titles: [null, 'This algorithm finishes one side'],
        pieces: names((['L', 'R', 'F', 'B'] as const).map((side) => pieceAt(work.pieces, U, SIDES[side]))), ready: 0, moves: ALGORITHM.edges, title: 'No side is done',
        why: 'No edge matches its corners, so any side can be in front. After this, one side is done.',
      });
    }
  }
  const { ready } = turnTopUntil(work.pieces, isSolved);
  if (ready.length) {
    work.add({
      step: LAST_EDGES, part: 'top', pieces: names([...onTop(work.pieces, 2), ...onTop(work.pieces, 3)]), ready: 0, moves: ready,
      title: 'Turn the top into place', why: 'Everything on top is right. It only has to line up with the rest.',
    });
  }
}

/** What to say after the algorithm, from how the cube is held now. */
function edgesDone(pieces: Pieces, wasOneDone: boolean): string {
  const after = afterMoves(pieces, ALGORITHM.edges);
  return EDGES_FIRST_BACK.every((side) => isSideDone(after, side)) ? 'The cube is solved' : wasOneDone ? 'All three moved. Once more and it’s solved' : 'Now one side is done';
}

function moveThreeEdges(work: Work, done: Side): void {
  const turnCube = amount('y', quartersTo(SIDES[done], B));
  const pieces = afterMoves(work.pieces, turnCube);
  const after = afterMoves(pieces, ALGORITHM.edges);
  const color: Color = colorOn(pieceAt(pieces, U, B), B);
  const inFront = colorOn(pieceAt(pieces, U, F), F);
  work.add({
    step: LAST_EDGES, part: 'one', done: edgesDone(pieces, true), title: 'One side is done', finished: color, seenThrough: 'Back', frame: { side: B, places: [] },
    arrows: [L, R, F].map((side) => pieceAt(pieces, U, side)).map((edge) => [edge.at, pieceNamed(after, nameOf(edge)).at] as const),
    titles: [turnCube.length ? `${color} is finished. Turn it to the back` : `${color} is finished, and at the back already`, 'This algorithm moves the other three edges'],
    pieces: names([pieceAt(pieces, U, B), pieceAt(pieces, U, B, L), pieceAt(pieces, U, B, R)]), ready: turnCube.length, moves: [...turnCube, ...ALGORITHM.edges],
    why: (turnCube.length ? 'The next turns move three edges and leave the back alone. So the finished side goes there, where nothing happens to it.' : 'The next turns move three edges and leave the back alone. The finished side is there already, so nothing happens to it.')
      + (isSame(centerOf(pieces, inFront), R) ? ' The edge in front belongs on the right, so this is the last round.' : ' The edge in front belongs on the left, so it takes two rounds.'),
  });
}
