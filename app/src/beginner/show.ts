// What to show for every moment of a guide: the marks on the cube, what glows, which stickers have a color, where to look from, and the words.

import { listed } from '../cube/colorNames.ts';
import { type CubeState, PIECE_PLACES, pieceAt } from '../cube/cube.ts';
import { PLACES, type Vec } from '../cube/geometry.ts';
import { type Move, wayBack } from '../cube/notation.ts';
import { nameOf } from '../cube3d/painter.ts';
import type { Arrow, FlatFrame, Marks, SideFrame } from '../cube3d/marks/marks.ts';
import type { Chunk, Frame } from './chunk.ts';
import { gapFor, type GuideStatus, isPartDone, SLOW } from './Guide.ts';
import { DONE, type Group, groupOf, GROUPS, HELD, isHold, letterOf, lettersOf, NEXT, type Plan, sayMove } from './plan.ts';
import { edgesOf, has, isHome, nameOf as nameOfPiece, piecesOf, rotated } from './pieces.ts';

const LAST_LAYER = 3;
const quartersOf = (move: Move) => (move.includes('2') ? 2 : 1) * (move.endsWith("'") ? -1 : 1);
const isWhole = (move: Move) => move[0] === 'y';

/** How long a turn takes says whether there is time for an arrow. */
export function marksFor(status: GuideStatus, turnTime: number): Marks {
  const { plan, at, step, half, back, turning, isPlaying, help } = status;
  const chunk = plan.chunks[at];
  const id = [at, step, half, back.length, isPlaying, help, plan.starts[0]].join();
  if (!chunk || !help) return { block: null, frames: [], sides: [], outlines: [], went: [], isFrontNamed: false, arrow: null, id };
  const isAtEnd = step >= chunk.moves.length;
  return {
    block: chunk.goesTo && (!isAtEnd || turning) ? placeNow(chunk, chunk.goesTo, status) : null,
    ...lastLayerMarks(status, chunk, isAtEnd),
    arrow: help === 2 ? arrowFor(status, chunk, turnTime) : null,
    id,
  };
}

/** Where the piece goes, before the turns of the whole cube that are still to come. */
function placeNow({ moves }: Chunk, to: Vec, { step, half, back }: GuideStatus): Vec {
  let place = to;
  // Up to here it's as if the plan was followed. Then come the turns that weren't in it.
  for (const move of moves.slice(step).toReversed()) if (isWhole(move)) place = rotated(place, 1, quartersOf(move));
  for (const move of half ? [half] : back.map(wayBack)) if (isWhole(move)) place = rotated(place, 1, -quartersOf(move));
  return place;
}

type LastLayerMarks = Pick<Marks, 'frames' | 'sides' | 'outlines' | 'went' | 'isFrontNamed'>;
function lastLayerMarks(status: GuideStatus, chunk: Chunk, isAtEnd: boolean): LastLayerMarks {
  const { plan, at, step, half, back, turning } = status;
  const nothing: LastLayerMarks = { frames: [], sides: [], outlines: [], went: [], isFrontNamed: false };
  const isLast = at === plan.chunks.length - 1;
  const showsResult = isAtEnd && !turning && (chunk.frameAfter !== undefined || (chunk.arrows !== undefined && !isLast));
  // During the algorithm they would only be in the way.
  if (chunk.step < LAST_LAYER || chunk.part === 'top' || isPartDone(status) || !(step <= chunk.ready || showsResult) || back.some((m) => !'Uy'.includes(m[0]))) return nothing;
  const fits = (isAtEnd || step === chunk.ready) && !turning && !back.length && !half;
  const flat = ({ side, places }: Frame): FlatFrame => ({ side, places, fits });
  if (isAtEnd) return { ...nothing, frames: chunk.frameAfter ? [flat(chunk.frameAfter)] : [], went: chunk.arrows ?? [] };
  const { finished, seenThrough, frame, smallFrame, marks = [] } = chunk;
  const sides: SideFrame[] = [];
  if (finished && !fits) sides.push({ kind: 'finished', center: letterOf(finished), name: finished });
  if (seenThrough && frame) sides.push({ kind: 'place', side: frame.side, name: seenThrough, fits });
  return {
    frames: [...(frame && !seenThrough ? [flat(frame)] : []), ...(smallFrame ? [flat(smallFrame)] : [])],
    sides, went: [], isFrontNamed: chunk.part !== 'match',
    outlines: marks.map((stickers) => stickers.map(([piece, color]) => [lettersOf(piece), letterOf(color)] as const)),
  };
}

function arrowFor({ step, half, back, turning, goal, isPlaying }: GuideStatus, { moves }: Chunk, turnTime: number): Arrow | null {
  if (turning) {
    if (!turning.isForward || turning.isByHand || turnTime < SLOW) return null;
    const badge = turning.part === 'first' || turning.move.includes('2') ? '2×' : turning.part === 'second' ? '1×' : '';
    return { move: turning.move, badge, isGoing: true, once: null };
  }
  if (step >= moves.length || back.length || goal !== null || (isPlaying && turnTime < SLOW)) return null;
  return { move: half ?? moves[step], badge: half ? '1×' : moves[step].includes('2') ? '2×' : '', isGoing: false, once: isPlaying ? gapFor(turnTime) * 0.85 : null };
}

// ---------------------------------------------------------------- the glow

const RIGHT_CENTER = 13;
const FRONT_CENTER = 22;
const [YELLOW, WHITE] = [letterOf('Yellow'), letterOf('White')];

/** Which pieces glow, from where the cube is. */
export function glowFor(status: GuideStatus): (state: CubeState) => readonly string[] {
  const { plan, at, step, turning, help } = status;
  const chunk = plan.chunks[at];
  // At the end of a page about one step, everything it was about. After the last two that would be too much.
  if (!chunk) return plan.only !== undefined && plan.only < 5 ? (state) => finishedPieces(state, GROUPS[plan.only!]) : () => [];
  if (!help) return () => [];
  if (step >= chunk.moves.length && !turning) return isPartDone(status) ? (state) => finishedPieces(state, groupOf(chunk)) : () => [];
  // The centers that show where it goes, as long as they're in sight.
  const centers = (state: CubeState) => [
    ...(chunk.centers ?? []).map(letterOf).filter((letter) => state[RIGHT_CENTER] === letter || state[FRONT_CENTER] === letter),
    ...(chunk.pair && step >= chunk.pair.from ? [lettersOf(chunk.pair.corner)] : []),
  ];
  if (chunk.step < LAST_LAYER) {
    const pieces = chunk.pieces.map(lettersOf);
    return (state) => [...pieces, ...centers(state)];
  }
  // On the last layer the glow says what to look for: the front, so it's clear how to hold it.
  if (step > chunk.ready) return () => [];
  return chunk.part === 'match' ? centers : (state) => [state[FRONT_CENTER]];
}

/** Everything a part was about, together with the centers it matches. Only what's in sight, because what shines through from the back would cover it. */
function finishedPieces(state: CubeState, group: Group): string[] {
  const isFromBelow = group === 'cross' || group === 'corners';
  return PIECE_PLACES.filter((places) => places.some((i) => PLACES[i].normal[0] > 0 || PLACES[i].normal[2] > 0 || PLACES[i].normal[1] === (isFromBelow ? -1 : 1)))
    .map((places) => pieceAt(state, PLACES[places[0]].cubie))
    .filter((piece) => {
      const [isWhite, isYellow, size] = [piece.includes(WHITE), piece.includes(YELLOW), piece.length];
      const isSideCenter = size === 1 && !isYellow;
      switch (group) {
        case 'daisy': return isWhite && size === 2;
        case 'cross': return (isWhite && size < 3) || isSideCenter;
        case 'corners': return isWhite || isSideCenter;
        case 'middle': return !isWhite && !isYellow && size < 3;
        case 'yellow cross': return isYellow && size < 3;
        case 'yellow face': return isYellow;
        default: return isYellow && size === 3;
      }
    }).map(nameOf);
}

/** Which stickers have their color: what's done already, the piece it's about, and all centers. The rest is gray, also at the end of a page that teaches one step. */
export function showsFor(plan: Plan, at: number, isLearning = false): (sticker: string, piece: string) => boolean {
  const chunk = plan.chunks[at];
  const { only } = plan;
  if (!chunk) return isLearning && only !== undefined && only < 4 ? (sticker, piece) => isInLayers(only, sticker, piece) : () => true;
  if (isHold(chunk)) return () => true;
  const { step } = chunk;
  const pieces = piecesOf(plan.starts[at], HELD);
  /** In which step a piece without yellow gets its place. */
  const stepOf = (p: (typeof pieces)[number]) => (has(p, 'White') ? (p.stickers.length === 2 ? 0 : 1) : 2);
  const seen = new Set([
    ...pieces.filter((p) => !has(p, 'Yellow') && (isHome(pieces, p) ? stepOf(p) <= step : step === 0 && stepOf(p) === 0)).map(nameOfPiece),
    ...chunk.pieces,
  ].map(lettersOf));
  return (sticker, letters) => {
    const piece = nameOf(letters);
    if (piece.length === 1) return true;
    if (step < LAST_LAYER) return seen.has(piece);
    if (!piece.includes(YELLOW)) return true;
    const isYellow = sticker === YELLOW;
    return step === 3 ? isYellow && piece.length === 2 : step === 4 ? isYellow : step === 5 ? piece.length === 3 || isYellow : true;
  };
}

/** Whether a sticker of a solved piece belongs to the steps up to this one. */
export function isInLayers(step: number, sticker: string, piece: string): boolean {
  if (piece.length === 1) return true;
  if (piece.includes(WHITE)) return piece.length === 2 || step >= 1;
  if (!piece.includes(YELLOW)) return step >= 2;
  return step === 3 ? piece.length === 2 && sticker === YELLOW : step === 4 ? sticker === YELLOW : step === 5 ? piece.length === 3 || sticker === YELLOW : step === 6;
}

// ---------------------------------------------------------------- the camera

/** Where to look from: the usual way, more from above where only yellow counts, right on the finished top, or from below, where white is. */
export type Look = 'usual' | 'above' | 'higher' | 'top' | 'below';
export function lookFor(status: GuideStatus): Look {
  const chunk = status.plan.chunks[status.at];
  if (!chunk) return (['below', 'below', 'usual', 'top', 'top'] as const)[status.plan.only ?? 2] ?? 'usual';
  const group = groupOf(chunk);
  if (isPartDone(status)) {
    if (group === 'cross' || group === 'corners') return 'below';
    if (group === 'yellow cross' || group === 'yellow face') return 'top';
  }
  return chunk.step === 3 ? 'above' : chunk.step === 4 ? 'higher' : 'usual';
}

// ---------------------------------------------------------------- the words

/** The next turn, or how to get back. Empty when there is nothing to turn. */
export function sayNow(status: GuideStatus): { text: string; isBad: boolean } {
  const { plan, at, step, half, back, turning } = status;
  const chunk = plan.chunks[at];
  const fine = (text: string) => ({ text, isBad: false });
  if (!chunk || status.help < 2 || isPartDone(status)) return fine('');
  // While the cube turns, it's about that turn.
  if (turning?.isForward && !turning.isByHand) return fine(turning.part === 'second' ? 'And once more' : sayMove(turning.part === 'first' ? chunk.moves[step] : turning.move));
  if (back.length) return { text: `Go back: ${sayMove(back[0]).toLowerCase()}`, isBad: true };
  if (step >= chunk.moves.length) return fine(isHold(chunk) ? '' : 'Step done');
  return fine(half ? 'And once more' : sayMove(chunk.moves[step]));
}

/** What to do right now: first line it up, then the algorithm. A turn that's still running belongs to the part it started in. */
export function titleFor(status: GuideStatus): string {
  const { plan, at, turning } = status;
  const chunk = plan.chunks[at];
  if (isPartDone(status)) return DONE[groupOf(chunk) as keyof typeof DONE][0];
  const step = turning?.isForward && !turning.isByHand && turning.part !== 'first' ? status.step - 1 : status.step;
  return (step >= chunk.moves.length && chunk.done) || chunk.titles?.[step >= (chunk.ready || 1) ? 1 : 0] || chunk.title;
}
/** What was reached, and what comes next. */
export const afterPart = ({ plan, at }: GuideStatus): string =>
  daisyWithHome(plan, at) ?? `${DONE[groupOf(plan.chunks[at]) as keyof typeof DONE][1]} ${NEXT[groupOf(plan.chunks[at + 1]) as keyof typeof NEXT]}`;

const COUNTS = ['', 'One white edge is', 'Two white edges are', 'Three white edges are'];
/** The end of a daisy that has fewer than four edges, because the others are in their place in the cross already. Otherwise null. */
function daisyWithHome({ chunks, starts }: Plan, at: number): string | null {
  if (groupOf(chunks[at]) !== 'daisy') return null;
  const pieces = piecesOf(starts[at + 1], HELD);
  const home = edgesOf(pieces).filter((e) => has(e, 'White') && isHome(pieces, e)).map((e) => e.stickers.find((s) => s.color !== 'White')!.color.toLowerCase());
  if (!home.length) return null;
  return `${COUNTS[4 - home.length]} around the yellow center, and the ${listed(home)} ${home.length > 1 ? 'ones are already where they belong' : 'one is already where it belongs'}. `
    + 'For the cross, each one on top first has to meet the center in its own color.';
}

/** The moves of a chunk in their groups, like "Line it up" and "Then this algorithm". */
export function moveGroups({ step, part, moves, ready }: Chunk): { name: string; from: number; to: number }[] {
  const all = moves.length;
  if (part === 'hold') return [{ name: 'Turn the cube', from: 0, to: all }];
  const cube = moves[0][0] === 'y' ? 1 : 0;
  if (part === 'match' || part === 'cross' || (step > 0 && step < LAST_LAYER && ready)) {
    return [
      { name: 'Turn the cube', from: 0, to: cube },
      { name: step === 1 ? 'Bring it above its place' : part === 'out' ? 'Line it up' : 'Match the colors', from: cube, to: ready },
      { name: step ? (part === 'out' ? 'Take it out' : 'Put it in') : 'Turn it down', from: ready, to: all },
    ].filter((g) => g.to > g.from);
  }
  if (ready && ready < all) {
    return [
      { name: cube && ready === 1 ? 'Turn the cube' : 'Line it up', from: 0, to: ready },
      { name: step < LAST_LAYER ? (part === 'out' ? 'Take it out' : step ? 'Put it in' : 'Bring it up') : 'Then this algorithm', from: ready, to: all },
    ];
  }
  return [{ name: step >= LAST_LAYER && part !== 'top' ? 'This algorithm' : all > 1 ? 'These turns' : 'One turn', from: 0, to: all }];
}

/** The way through the yellow cross and the yellow face: every picture one can come by, and which one it is now. Rows of three, seen from above. */
export function yellowWay({ plan, at, step: moved, turning }: GuideStatus): { pictures: { shape: string; name: string }[]; now: number } | null {
  const { chunks } = plan;
  const chunk = chunks[at];
  if (chunk?.step !== 3 && chunk?.step !== 4) return null;
  const first = chunks.find((c) => c.step === 4 && c.part !== '1');
  const list: { part: string; shape: string; name: string }[] = chunk.step === 3
    ? [{ part: 'dot', shape: '000010000', name: 'Dot' }, { part: 'BL', shape: '010110000', name: 'L' }, { part: 'LR', shape: '000111000', name: 'Line' }, { part: '', shape: '010111010', name: 'Cross' }]
    : [...(first ? [{ part: first.part, shape: first.pattern!, name: first.part === '2' ? 'Two up' : 'None up' }] : []), { part: '1', shape: '010111110', name: 'One up' }, { part: '', shape: '111111111', name: 'All up' }];
  const isThere = moved >= chunk.moves.length && !turning;
  const next = chunks[at + 1];
  const part = isThere && next ? (next.step === chunk.step ? next.part : '') : chunk.part;
  return { pictures: list, now: list.findIndex((p) => p.part === part) };
}
export const YELLOW_WAY = {
  3: 'Every time, the same six turns bring you one picture further. But they only work if the cube looks like the picture, so you line it up first.',
  4: 'Count the corners that are yellow on top. The same turns bring you from picture to picture, if you line it up first.',
} as const;

/** The colors of a piece in words, white first. */
export const colorsOf = (name: string) => name.split(',').toSorted((a, b) => Number(a !== 'White') - Number(b !== 'White'));
