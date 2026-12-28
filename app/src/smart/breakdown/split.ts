// Finds Cross, F2L, OLL and PLL in a solve. It only looks at where the stickers were after every turn.

import { type CubeState, SOLVED } from '../../cube/cube.ts';
import { type Face, FACES } from '../../cube/geometry.ts';
import { toPieces } from '../../cube/pieces.ts';
import { type Arrivals, goesIn, namesOf, pairsInCross } from './goesIn.ts';
import { toCountedMoves } from './moves.ts';

export type Group = 'cross' | 'f2l' | 'oll' | 'pll';

export interface Step {
  group: Group;
  name: string;
  /** Its quarter turns: from this one, up to but not including that one. */
  from: number;
  to: number;
  /** Nothing had to be done. */
  skipped?: boolean;
  /** How often someone had to look, when that was more than once. */
  looks?: number;
}

export interface Split {
  /** The side the cross is on. */
  bottom: Face;
  steps: Step[];
  /** Which pieces of the first two layers went in when. Null when only the beginning is known. */
  glow: Arrivals | null;
}

/** For each side: the edges of its cross, and the corner and edge of its four pairs. */
const SIDES = [...FACES].map((letter) => {
  const solved = toPieces(SOLVED);
  // The letters of every piece, from where its stickers are.
  const CORNERS = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
  const EDGES = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];
  const opposite = FACES[(FACES.indexOf(letter) + 3) % 6];
  return {
    letter: letter as Face,
    top: FACES.indexOf(opposite) * 9,
    cross: solved.edges.filter((e) => EDGES[e].includes(letter)),
    pairs: solved.corners.filter((c) => CORNERS[c].includes(letter)).map((corner) => {
      const others = [...CORNERS[corner]].filter((l) => l !== letter);
      return { corner, edge: EDGES.findIndex((e) => others.every((l) => e.includes(l))) };
    }),
  };
});

/** More pairs than this together with the cross means it was solved in another way, for example in blocks. */
const MOST_PAIRS_IN_CROSS = 3;
/** When only the stickers count, three could just as well be blocks. */
const MOST_PAIRS_AT_START = 2;
/** The last quarter turns before three pairs and the cross are in. They show how the last block went in. */
const LAST_BLOCK = 3;
/** A real cross is done early. Without this, some other ways to solve a cube would look like one. */
const LATEST_CROSS = 0.6;
/** A pause inside OLL or PLL that means looking again: at least this long, in ms, and this much longer than usual. */
const LOOK = { least: 350, times: 2.2 };

/** A pause between two quarters that makes them two turns: at least this long, in ms, and this much longer than usual. */
const PAUSE = { least: 250, times: 2 };

interface Reached { cross: number; pairs: number[] }

/**
 * After which turns something can be finished. Not in the middle of a half turn, because that is one move. But when
 * someone clearly paused there, it was two turns.
 */
function stops(turns: readonly string[], times: readonly number[]): boolean[] {
  const gaps = turns.map((_, i) => (i ? times[i] - times[i - 1] : 0));
  const usual = gaps.slice(1).toSorted((a, b) => a - b)[(gaps.length - 1) >> 1] ?? 0;
  const pause = Math.max(PAUSE.least, usual * PAUSE.times);
  const isStop = Array<boolean>(turns.length + 1).fill(true);
  for (const { quarters } of toCountedMoves(turns)) {
    const [first, second] = quarters;
    if (second === undefined || gaps.slice(first + 1, second + 1).some((gap) => gap >= pause)) continue;
    isStop.fill(false, first + 1, second + 1);
  }
  return isStop;
}

/** For one side, after how many turns the cross and 1 to 4 pairs were done for the first time. */
function reached(side: (typeof SIDES)[number], states: readonly ReturnType<typeof toPieces>[], isStop: readonly boolean[]): Reached {
  const at: Reached = { cross: Infinity, pairs: [Infinity, Infinity, Infinity, Infinity] };
  states.forEach(({ corners, twists, edges, flips }, i) => {
    if (!isStop[i] || !side.cross.every((e) => edges[e] === e && !flips[e])) return;
    at.cross = Math.min(at.cross, i);
    const done = side.pairs.filter(({ corner, edge }) => corners[corner] === corner && !twists[corner] && edges[edge] === edge && !flips[edge]).length;
    for (let n = 0; n < done; n++) at.pairs[n] = Math.min(at.pairs[n], i);
  });
  return at;
}

/**
 * How late the cross and the pairs were done, all of them together. The real cross color gets there step by step, while
 * other sides mostly fall into place at the end. Only looking at the last pair isn't enough, because by chance another
 * side can be done first, and after a skipped OLL and PLL all of them are done at the same moment.
 */
const lateness = ({ cross, pairs }: Reached) => cross + pairs.reduce((sum, p) => sum + p, 0);

/**
 * An XXX-Cross looks much like the end of a method with blocks, such as Petrus or ZZ. But there all edges of the last layer are the right way
 * around by then, so that the last blocks only take turns of the top and of two opposite sides.
 */
function isInBlocks({ cross, end, ...glow }: Arrivals, turns: readonly string[], { letter, top }: (typeof SIDES)[number], state: CubeState): boolean {
  if (pairsInCross({ cross, end, ...glow }) < 3 || ![1, 3, 5, 7].every((i) => state[top + i] === FACES[top / 9])) return false;
  const last = turns.slice(Math.max(0, cross - LAST_BLOCK), end).filter((t) => t[0] !== FACES[top / 9]);
  return new Set(last.map((t) => FACES.indexOf(t[0]) % 3)).size < 2 && !last.some((t) => t[0] === letter);
}

const ORDINALS = ['first', 'second', 'third', 'fourth'];
const capital = (text: string) => text[0].toUpperCase() + text.slice(1);
const listOf = (words: string[]) => (words.length < 2 ? words.join() : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`);

/** The cross and as many pairs as there are, up to `pairs`. */
function firstSteps(at: Reached, inCross: number, pairs: number): Step[] {
  const steps: Step[] = [{ group: 'cross', name: ['Cross', 'X-Cross', 'XX-Cross'][inCross], from: 0, to: at.cross }];
  for (let n = inCross; n < pairs;) {
    let next = n + 1;
    while (next < 4 && at.pairs[next] === at.pairs[n]) next++;
    steps.push({ group: 'f2l', name: capital(`${listOf(ORDINALS.slice(n, next))} pair${next - n > 1 ? 's' : ''}`), from: steps.at(-1)!.to, to: at.pairs[n] });
    n = next;
  }
  return steps;
}

const pairsIn = (at: Reached) => at.pairs.filter((p) => p === at.cross).length;

/**
 * The steps that are certain when only the beginning of a solve is known: the cross and the pairs, once at least one
 * pair was done before any other side had a cross. By coincidence another one can have a pair later.
 */
export function splitStart(states: readonly CubeState[], turns: readonly string[], times: readonly number[]): Split | null {
  const pieces = states.map(toPieces);
  const isStop = stops(turns, times);
  const all = SIDES.map((side) => ({ side, at: reached(side, pieces, isStop) })).sort((a, b) => a.at.pairs[0] - b.at.pairs[0]);
  const [{ side, at }, ...others] = all;
  if (at.pairs[0] === Infinity || others.some((o) => o.at.cross <= at.pairs[0]) || pairsIn(at) > MOST_PAIRS_AT_START) return null;
  return { bottom: side.letter, steps: firstSteps(at, pairsIn(at), at.pairs.filter((p) => p < Infinity).length), glow: null };
}

/**
 * `states` are the positions before the first turn and after each one, `turns` the turns themselves and `times` when
 * they were. Returns null when the solve doesn't follow these steps.
 */
export function splitSolve(states: readonly CubeState[], turns: readonly string[], times: readonly number[]): Split | null {
  const end = turns.length;
  if (states[end] !== SOLVED || !end) return null;
  const pieces = states.map(toPieces);
  const isStop = stops(turns, times);
  const all = SIDES.map((side) => ({ side, at: reached(side, pieces, isStop) })).sort((a, b) => lateness(a.at) - lateness(b.at));
  const { side, at } = all[0];
  const [, , , f2l] = at.pairs;
  // Three pairs that fall into place at once weren't solved as pairs.
  const atOnce = Math.max(...at.pairs.map((p) => (p === at.cross ? 0 : at.pairs.filter((q) => q === p).length)));
  if (pairsIn(at) > MOST_PAIRS_IN_CROSS || atOnce > 2 || at.cross > end * LATEST_CROSS) return null;
  // The rule for the glow finds the steps. It isn't fooled by a bottom layer that is turned away for a while.
  const glow = goesIn(pieces, turns, side.letter, isStop.flatMap((is, i) => (is ? [i] : [])));
  if (!glow) return null;
  let steps: Step[] = [];
  // When the cross was complete before, it didn't end later. Some algorithms for a pair take one of its edges along for a long time.
  if (glow.cross <= at.cross && pairsInCross(glow) <= MOST_PAIRS_IN_CROSS && !isInBlocks(glow, turns, side, states[glow.end])) {
    for (const { name, group, to } of namesOf(glow)) steps.push({ name, group, from: steps.at(-1)?.to ?? 0, to });
    // A last turn of the bottom layer still belongs to it.
    steps.at(-1)!.to = f2l;
  } else if (pairsIn(at) <= MOST_PAIRS_AT_START) steps = firstSteps(at, pairsIn(at), 4);
  else return null;

  const letter = FACES[side.top / 9];
  const areLayersDone = (i: number) => side.cross.every((e) => pieces[i].edges[e] === e && !pieces[i].flips[e])
    && side.pairs.every(({ corner, edge }) => pieces[i].corners[corner] === corner && !pieces[i].twists[corner] && pieces[i].edges[edge] === edge && !pieces[i].flips[edge]);
  const isTopDone = (i: number) => [...states[i].slice(side.top, side.top + 9)].every((s) => s === letter);
  let oll = f2l;
  while (!(isStop[oll] && areLayersDone(oll) && isTopDone(oll))) oll++;

  /** Counts pauses at moments where the two layers were done, so where someone could look at the top again. */
  const looks = (from: number, to: number) => {
    const gaps = Array.from({ length: Math.max(0, to - from - 1) }, (_, k) => times[from + k + 1] - times[from + k]);
    const usual = gaps.toSorted((a, b) => a - b)[gaps.length >> 1] ?? 0;
    let count = 1;
    gaps.forEach((gap, k) => {
      const i = from + k + 1;
      // Only turning the top so far is still the first look.
      if (gap >= LOOK.least && gap >= usual * LOOK.times && areLayersDone(i) && turns.slice(from, i).some((t) => t[0] !== letter)) count++;
    });
    return count > 1 ? { looks: count } : {};
  };
  steps.push(oll === f2l ? { group: 'oll', name: 'OLL', from: f2l, to: f2l, skipped: true } : { group: 'oll', name: 'OLL', from: f2l, to: oll, ...looks(f2l, oll) });
  // Only the top left to turn means there was nothing to do.
  const onlyTop = turns.slice(oll).every((t) => t[0] === letter);
  steps.push(onlyTop ? { group: 'pll', name: 'PLL', from: oll, to: end, skipped: true } : { group: 'pll', name: 'PLL', from: oll, to: end, ...looks(oll, end) });
  return { bottom: side.letter, steps, glow };
}
