// What to solve on the Cross page, and how hard it should be.

import { type Slot, SLOTS } from '../cases/cases.ts';

/** These are part of every saved solve, so never change them. */
export const CROSS_TYPES = ['Cross', 'X-Cross', 'XX-Cross'] as const;
export type CrossType = (typeof CROSS_TYPES)[number];
export const PAIRS_IN: Record<CrossType, number> = { Cross: 0, 'X-Cross': 1, 'XX-Cross': 2 };

export const DIFFICULTIES = ['Easy', 'Medium', 'Hard', 'Custom'] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

export interface CrossOptions {
  type: CrossType;
  /** The pairs that were picked. The rest are random. */
  pairs: readonly Slot[];
  difficulty: Difficulty;
  /** Most moves the shortest solution may take. */
  longest: number;
  scrambles: 'guaranteed' | 'random';
  /** +2 and DNF for a long inspection. */
  competition: boolean;
}

export const USUAL_OPTIONS: CrossOptions = {
  type: 'X-Cross', pairs: ['BR'], difficulty: 'Medium', longest: 8, scrambles: 'guaranteed', competition: false,
};

/**
 * Length of the shortest solution. Of 40,000 random positions, Easy covers 2 to 6%, Medium 75 to 78% and Hard
 * 19 to 22% for every type. No XX-Cross needed more than 12.
 */
const LENGTHS: Record<CrossType, Record<Exclude<Difficulty, 'Custom'>, readonly [shortest: number, longest: number]>> = {
  Cross: { Easy: [1, 4], Medium: [5, 6], Hard: [7, 8] },
  'X-Cross': { Easy: [1, 6], Medium: [7, 8], Hard: [9, 10] },
  'XX-Cross': { Easy: [1, 8], Medium: [9, 10], Hard: [11, 12] },
};
/** What "Longest solution" can be set to. More than this is never needed. */
export const LOWEST_LONGEST = 3;
export const highestLongest = (type: CrossType) => LENGTHS[type].Hard[1];

/** The lengths to look for, or null when any position will do. */
export function lengthsFor({ type, difficulty, longest, scrambles }: CrossOptions): readonly [shortest: number, longest: number] | null {
  if (scrambles === 'random') return null;
  return difficulty === 'Custom' ? [1, longest] : LENGTHS[type][difficulty];
}

/** Changes some options and keeps the others in line with them. */
export function changeOptions(options: CrossOptions, change: Partial<CrossOptions>): CrossOptions {
  const next = { ...options, ...change };
  // Cross itself has no pairs, but keeps them for later.
  if (PAIRS_IN[next.type]) next.pairs = next.pairs.slice(0, PAIRS_IN[next.type]);
  if ('longest' in change) next.difficulty = 'Custom';
  next.longest = next.difficulty === 'Custom'
    ? Math.max(LOWEST_LONGEST, Math.min(highestLongest(next.type), next.longest))
    : LENGTHS[next.type][next.difficulty][1];
  return next;
}

/** Whether these make other scrambles than those. */
export const makesOthers = (a: CrossOptions, b: CrossOptions) =>
  JSON.stringify([a.type, a.pairs, lengthsFor(a)]) !== JSON.stringify([b.type, b.pairs, lengthsFor(b)]);

/** From saved data, so every value is checked. */
export function readOptions(value: unknown): CrossOptions {
  const saved = (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>;
  const oneOf = <T>(v: unknown, all: readonly T[], otherwise: T) => (all.includes(v as T) ? (v as T) : otherwise);
  const pairs = Array.isArray(saved.pairs) ? saved.pairs.filter((s, i, all): s is Slot => SLOTS.includes(s) && all.indexOf(s) === i) : USUAL_OPTIONS.pairs;
  const options: CrossOptions = {
    type: oneOf(saved.type, CROSS_TYPES, USUAL_OPTIONS.type), pairs,
    difficulty: oneOf(saved.difficulty, DIFFICULTIES, USUAL_OPTIONS.difficulty),
    longest: Number.isInteger(saved.longest) ? (saved.longest as number) : USUAL_OPTIONS.longest,
    scrambles: oneOf(saved.scrambles, ['guaranteed', 'random'] as const, 'guaranteed'), competition: saved.competition === true,
  };
  return changeOptions(options, {});
}
