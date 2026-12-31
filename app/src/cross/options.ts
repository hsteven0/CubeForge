// What to solve on the Cross page, and how hard it should be.

import { type Slot, SLOTS } from '../cases/cases.ts';
import { type Level, LEVELS, MOVES } from './difficulty.ts';
import type { Lengths } from './findPosition.ts';

/** These are part of every saved solve, so never change them. */
export const CROSS_TYPES = ['Cross', 'X-Cross', 'XX-Cross'] as const;
export type CrossType = (typeof CROSS_TYPES)[number];
export const PAIRS_IN: Record<CrossType, number> = { Cross: 0, 'X-Cross': 1, 'XX-Cross': 2 };

export const SEEN = ['Any', ...LEVELS] as const;
export type Seen = 'Any' | Level;

export interface CrossOptions {
  type: CrossType;
  /** The pairs that were picked. The rest are random. */
  pairs: readonly Slot[];
  /** How many moves the shortest solution may take, for each type, from the numbers in MOVES. None means any. */
  moves: Readonly<Record<CrossType, readonly number[]>>;
  /** How hard it may be to see, next to cubes that need as many moves. */
  see: Seen;
  /** +2 and DNF for a long inspection. */
  competition: boolean;
}

export const USUAL_OPTIONS: CrossOptions = {
  type: 'X-Cross', pairs: ['BR'], moves: { Cross: [5, 6], 'X-Cross': [7, 8], 'XX-Cross': [9, 10] }, see: 'Any', competition: false,
};

/** The numbers that were picked, or none when that's all of them. */
const pickedOf = ({ type, moves }: Pick<CrossOptions, 'type' | 'moves'>) => (moves[type].length === MOVES[type].length ? [] : moves[type]);

/** The lengths to look for, one for each number that was picked, or null when any position will do. */
export function lengthsFor(options: Pick<CrossOptions, 'type' | 'moves'>): readonly Lengths[] | null {
  const picked = pickedOf(options);
  return picked.length ? MOVES[options.type].filter(({ number }) => picked.includes(number)).map(({ from, to }): Lengths => [from, to]) : null;
}

/** Changes some options and keeps the others in line with them. */
export function changeOptions(options: CrossOptions, change: Partial<CrossOptions>): CrossOptions {
  const next = { ...options, ...change };
  // Cross itself has no pairs, but keeps them for later.
  if (PAIRS_IN[next.type]) next.pairs = next.pairs.slice(0, PAIRS_IN[next.type]);
  return next;
}

/** Turns one of the numbers on or off, for the type that is chosen. */
export function toggleMoves({ type, moves }: CrossOptions, number: number): CrossOptions['moves'] {
  const now = moves[type];
  return { ...moves, [type]: now.includes(number) ? now.filter((n) => n !== number) : [...now, number].sort((a, b) => a - b) };
}

/** Whether these make other scrambles than those. */
export const makesOthers = (a: CrossOptions, b: CrossOptions) =>
  JSON.stringify([a.type, a.pairs, lengthsFor(a), a.see]) !== JSON.stringify([b.type, b.pairs, lengthsFor(b), b.see]);

// ---------------------------------------------------------------- in words

/** What stands on the button of a number: the first and the last one mean more than one. */
export const numberLabel = (type: CrossType, number: number) => {
  const all = MOVES[type];
  return number === all[0].number ? `≤${number}` : number === all.at(-1)!.number ? `${number}+` : `${number}`;
};

/** Like "7 or 8 moves", or null for any number. */
export function movesInWords(options: Pick<CrossOptions, 'type' | 'moves'>): string | null {
  const picked = pickedOf(options);
  if (!picked.length) return null;
  const all = MOVES[options.type].map(({ number }) => number);
  const at = all.flatMap((number, i) => (picked.includes(number) ? [i] : []));
  const [first, last] = [at[0], at.at(-1)!];
  const isRow = last - first === at.length - 1;
  if (isRow && first === 0) return `${all[last]} moves or fewer`;
  if (isRow && last === all.length - 1) return `${all[first]} moves or more`;
  if (isRow && at.length > 2) return `${all[first]} to ${all[last]} moves`;
  const words = at.map((i) => (i === 0 ? `up to ${all[i]}` : i === all.length - 1 ? `${all[i]} or more` : `${all[i]}`));
  return `${words.length > 1 ? `${words.slice(0, -1).join(', ')} or ${words.at(-1)}` : words[0]} moves`;
}

/** Short, for the button in the Trainer: "X-Cross, 7 or 8, hard". */
export function optionsInWords(options: CrossOptions): string {
  const moves = movesInWords(options)?.replace(' moves', '').replace(/ or (fewer|more)$/, (_, which) => (which === 'more' ? '+' : ' or fewer'));
  return [options.type, ...(moves ? [moves] : []), ...(options.see === 'Any' ? [] : [options.see.toLowerCase()])].join(', ');
}

// ---------------------------------------------------------------- saved

/** Until 2.1 there was Easy, Medium and Hard for the number of moves, "Longest solution" with Custom, and "Random". These are the lengths they stood for. */
const BEFORE: Record<string, Record<CrossType, Lengths>> = {
  Easy: { Cross: [1, 4], 'X-Cross': [1, 6], 'XX-Cross': [1, 8] },
  Medium: { Cross: [5, 6], 'X-Cross': [7, 8], 'XX-Cross': [9, 10] },
  Hard: { Cross: [7, 8], 'X-Cross': [9, 10], 'XX-Cross': [11, 12] },
};
const numbersIn = (type: CrossType, [shortest, longest]: Lengths) => {
  const all = MOVES[type];
  const numbers = all.filter(({ from, to }, i) => to >= shortest && (from <= longest || i === 0)).map(({ number }) => number);
  return numbers.length === all.length ? [] : numbers;
};
const forEachType = (make: (type: CrossType) => readonly number[]): CrossOptions['moves'] => ({ Cross: make('Cross'), 'X-Cross': make('X-Cross'), 'XX-Cross': make('XX-Cross') });

function movesFrom21(saved: Record<string, unknown>): CrossOptions['moves'] {
  const { difficulty, longest } = saved;
  if (saved.scrambles === 'random') return forEachType(() => []);
  if (difficulty === 'Custom' && Number.isInteger(longest)) return forEachType((type) => numbersIn(type, [1, longest as number]));
  const lengths = Object.hasOwn(BEFORE, String(difficulty)) ? BEFORE[String(difficulty)] : null;
  return lengths ? forEachType((type) => numbersIn(type, lengths[type])) : USUAL_OPTIONS.moves;
}

/** The first step 13 had buttons of their own for the shortest ones. They're part of the first number now. */
const NOW: Record<CrossType, Record<number, number>> = { Cross: { 3: 4 }, 'X-Cross': { 5: 6 }, 'XX-Cross': {} };

/** From saved data, so every value is checked. */
export function readOptions(value: unknown): CrossOptions {
  const saved = (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>;
  const oneOf = <T>(v: unknown, all: readonly T[], otherwise: T) => (all.includes(v as T) ? (v as T) : otherwise);
  const pairs = Array.isArray(saved.pairs) ? saved.pairs.filter((s, i, all): s is Slot => SLOTS.includes(s) && all.indexOf(s) === i) : USUAL_OPTIONS.pairs;
  const isNew = typeof saved.moves === 'object' && saved.moves !== null;
  const moves = isNew ? forEachType((type) => {
    const list = (saved.moves as Record<string, unknown>)[type];
    if (!Array.isArray(list)) return USUAL_OPTIONS.moves[type];
    const picked = list.map((number) => NOW[type][number] ?? number);
    return MOVES[type].map(({ number }) => number).filter((number) => picked.includes(number));
  }) : movesFrom21(saved);
  return changeOptions({ type: oneOf(saved.type, CROSS_TYPES, USUAL_OPTIONS.type), pairs, moves, see: oneOf(saved.see, SEEN, 'Any'), competition: saved.competition === true }, {});
}
