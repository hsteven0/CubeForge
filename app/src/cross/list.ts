// The list of solutions for one cube: the nicest to turn first. How it's rated is in costs.ts, and how hard one is to see in difficulty.ts.

import { type Slot, SLOTS } from '../cases/cases.ts';
import type { Move } from '../cube/notation.ts';
import { combine, FACE_TURNS, type Pieces, TURN_PIECES } from '../cube/pieces.ts';
import { algSpeed, type Grips, HALF_WRIST, type Start } from './algSpeed.ts';
import { cornerTurn, edgeTurn, TURN_COUNT } from './coordinates.ts';
import { COSTS, LIST } from './costs.ts';
import { type Level, levelOf, SEEING } from './difficulty.ts';
import { goalCorners, goalEdges, isGoalDone } from './goal.ts';
import { type Front, FRONTS, inHands, sideInFront, slotInHands } from './holding.ts';
import type { CrossType } from './options.ts';

export interface Solution {
  /** As the hands turn them, with that side in front. */
  moves: Move[];
  front: Front;
  /** Lower is nicer. */
  rating: number;
  regrips: number;
  /** How the cube is picked up. */
  start: Grips;
  endsHome: boolean;
  /** Other pairs it solves too, with the usual side in front. */
  also: Slot[];
}
export interface SolutionList {
  /** The nicest first. */
  solutions: Solution[];
  /** Length of the shortest one there is. One of these is always in the list. */
  shortest: number;
  /** Which one is the easiest to see, and how hard that is. */
  easiest: number;
  level: Level;
}

const HOME: Start = { grips: [0, 0], cost: 0 };
/** A function, so that changed costs count at once. */
const starts = (): Start[] => [
  HOME,
  { grips: [0, 1], cost: COSTS.thumbOnTop }, { grips: [1, 0], cost: COSTS.thumbOnTop },
  { grips: [0, -1], cost: COSTS.thumbAtBottom }, { grips: [-1, 0], cost: COSTS.thumbAtBottom },
];
const isHome = ([left, right]: Grips) => left === 0 && right === 0;
/** So close together two ratings are the same. */
const SAME = 1e-9;

type Rated = Pick<Solution, 'rating' | 'regrips' | 'start' | 'endsHome'>;

/** How nice the turns are for the hands, with the best way to pick the cube up. With `inHand` it's in home grip already. */
export function rateTurns(moves: readonly Move[], inHand = false): Rated {
  let best: (Rated & { total: number }) | null = null;
  const look = (found: ReturnType<typeof algSpeed>, saved: number) => {
    const endsHome = isHome(found.end);
    const total = found.speed + (endsHome ? 0 : COSTS.notHomeAtEnd) - saved;
    if (!best || total < best.total - SAME) best = { total, rating: 0, regrips: found.regrips, start: found.start, endsHome };
  };
  const isFlick = moves[0][0] === 'B' && moves[0][1] !== '2';
  for (const start of inHand ? [HOME] : starts()) look(algSpeed(moves, [start]), isFlick && !isHome(start.grips) ? COSTS.backTurn : 0);
  // One thumb on the back is only for a first half turn of that side. That ends in home grip, so the rest is rated from there.
  if (!inHand && moves.length > 1 && (moves[0] === 'R2' || moves[0] === 'L2')) {
    look({ ...algSpeed(moves.slice(1), [{ grips: [0, 0], cost: COSTS.thumbOnBack + HALF_WRIST }]), start: moves[0] === 'R2' ? [0, 2] : [2, 0] }, 0);
  }
  const { total, regrips, start, endsHome } = best!;
  const backTurns = moves.filter((m) => m[0] === 'B').length;
  const halfTurns = moves.filter((m) => m === 'F2' || m === 'B2').length;
  return { rating: total + regrips * COSTS.regrip + backTurns * COSTS.backTurn + Math.max(0, halfTurns - 1) * COSTS.moreHalfTurns, regrips, start, endsHome };
}
/** Added for pairs that don't end up in the back. */
const pairsInFront = (slots: readonly Slot[], front: Front) => (slots.length - slots.filter((s) => slotInHands(s, front)[0] === 'B').length) * COSTS.pairInFront;

/** In how many turns two solutions differ: the fewest that have to be put in, left out or swapped. */
export function difference(a: readonly unknown[], b: readonly unknown[]): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  a.forEach((x, i) => {
    const next = [i + 1];
    b.forEach((y, k) => next.push(Math.min(row[k + 1] + 1, next[k] + 1, row[k] + (x === y ? 0 : 1))));
    row = next;
  });
  return row[b.length];
}

// ---------------------------------------------------------------- how hard it is to see

/** From these places, counted with how it's flipped, an edge can go in with turns of these sides alone. */
function placesFrom(edge: number, sides: string): Set<number> {
  const all = new Set([edge * 2]);
  for (const place of all) for (let t = 0; t < TURN_COUNT; t++) if (sides.includes(FACE_TURNS[t][0])) all.add(edgeTurn[place * TURN_COUNT + t]);
  return all;
}
const CROSS = goalEdges([]);
/** With the usual side or the one behind it in front, and with one of the other two. */
const NOT_FLIPPED = ['UDRL', 'UDFB'].map((sides) => new Map(CROSS.map((e) => [e, placesFrom(e, sides)])));
const turnOf = (side: string) => FACE_TURNS.indexOf(side);
const edgeOf = ({ edges, flips }: Pieces, e: number) => edges.indexOf(e) * 2 + flips[edges.indexOf(e)];
const cornerOf = ({ corners, twists }: Pieces, c: number) => corners.indexOf(c) * 3 + twists[corners.indexOf(c)];

export interface Seeing { value: number; cross: number; pairs: number; flipped: number; hidden: number }
/** `turns` are the ones with the usual side in front. */
export function seeing(position: Pieces, turns: readonly number[], front: Front, slots: readonly Slot[]): Seeing {
  const cross = CROSS.map((e) => edgeOf(position, e));
  const pairEdges = goalEdges(slots).slice(CROSS.length).map((e) => edgeOf(position, e));
  const pairCorners = goalCorners(slots).map((c) => cornerOf(position, c));
  // A piece is on a side when turning that side moves it.
  const view = ['U', sideInFront(front), sideInFront(((front + 3) % 4) as Front)].map(turnOf);
  const isHidden = (table: Uint8Array) => (place: number) => view.every((t) => table[place * TURN_COUNT + t] === place);
  const hidden = [...cross, ...pairEdges].filter(isHidden(edgeTurn)).length + pairCorners.filter(isHidden(cornerTurn)).length;
  const flipped = CROSS.filter((e, i) => !NOT_FLIPPED[front % 2].get(e)!.has(cross[i])).length;

  let [crossMoves, pairMoves] = [0, 0];
  const turnAll = (places: number[], table: Uint8Array, turn: number) => places.map((place, i) => {
    places[i] = table[place * TURN_COUNT + turn];
    return places[i] !== place;
  });
  for (const turn of turns) {
    const moved = turnAll(cross, edgeTurn, turn).filter(Boolean).length * SEEING.piece;
    crossMoves += FACE_TURNS[turn][0] === 'D' ? Math.min(moved, SEEING.piece) : moved;
    const edges = turnAll(pairEdges, edgeTurn, turn);
    const corners = turnAll(pairCorners, cornerTurn, turn);
    edges.forEach((edge, i) => { pairMoves += edge && corners[i] ? SEEING.wholePair : edge || corners[i] ? SEEING.piece : 0; });
  }
  return { value: crossMoves + pairMoves + SEEING.flipped * flipped + SEEING.hidden * hidden, cross: crossMoves, pairs: pairMoves, flipped, hidden };
}

// ---------------------------------------------------------------- the list

interface Candidate extends Rated { turns: readonly number[]; moves: Move[]; front: Front }

/**
 * `all` are all solutions up to one turn longer than the shortest, with the usual side in front. `fronts` are the ways the cube may be held for
 * them, and nothing else is rated.
 */
export function makeList(type: CrossType, position: Pieces, slots: readonly Slot[], all: readonly (readonly number[])[], fronts: readonly Front[] = FRONTS): SolutionList {
  const shortest = Math.min(...all.map((turns) => turns.length));
  const rated = all.flatMap((turns) => {
    const usual = turns.map((t) => FACE_TURNS[t]);
    return fronts.map((front): Candidate => {
      const moves = inHands(usual, front);
      const found = rateTurns(moves);
      return { ...found, turns, moves, front, rating: found.rating + (front ? COSTS.otherFront : 0) + pairsInFront(slots, front) };
    });
  }).sort((a, b) => a.rating - b.rating);

  const picked: Candidate[] = [];
  for (const one of rated) {
    if (picked.every((p) => difference(p.turns, one.turns) >= LIST.apart)) picked.push(one);
    if (picked.length === LIST.most) break;
  }
  if (!picked.some((p) => p.turns.length === shortest)) {
    if (picked.length === LIST.most) picked.pop();
    picked.push(rated.find((r) => r.turns.length === shortest)!);
  }

  const values = picked.map(({ turns, front }) => seeing(position, turns, front, slots).value);
  const easiest = values.reduce((best, value, i) => (value < values[best] - SAME ? i : best), 0);
  const after = (turns: readonly number[]) => turns.reduce((p, t) => combine(p, TURN_PIECES[t]), position);
  const solutions = picked.map(({ turns, moves, front, rating, regrips, start, endsHome }): Solution => {
    const end = after(turns);
    return { moves, front, rating, regrips, start, endsHome, also: SLOTS.filter((s) => !slots.includes(s) && isGoalDone(end, [...slots, s])) };
  });
  return { solutions, shortest, easiest, level: levelOf(type, shortest, values[easiest]) };
}
