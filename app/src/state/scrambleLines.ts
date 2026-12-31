// The scrambles of every page. They live here, so leaving a page and coming back changes nothing.

import { CASES, type CaseSetId, spotOf, spotState } from '../cases/cases.ts';
import { fairPick, type Wanted } from '../scramble/makeScramble.ts';
import { findCross } from '../cross/crossWork.ts';
import { type CrossOptions, lengthsFor, makesOthers, PAIRS_IN } from '../cross/options.ts';
import { ScrambleLine } from '../scramble/ScrambleLine.ts';
import { askForScramble } from '../scramble/scrambler.ts';
import { algorithmsAt, getApp } from './appStore.ts';
import type { Practice } from './history.ts';
import { setCrossOptions, setPractice } from './solves.ts';

const solveLine = new ScrambleLine(async () => ({ moves: await askForScramble('any'), spot: null, wanted: 'any' }));

/** Cubes to watch being solved in beginner mode. They have nothing to do with the ones on the Timer. */
export const exampleLine = new ScrambleLine(async () => ({ moves: await askForScramble('any'), spot: null, wanted: 'any' }));

const caseLine = (set: CaseSetId) => new ScrambleLine(async () => {
  const app = getApp();
  const { cases, slots } = app.history.practice.get(set)!;
  const number = cases[fairPick(cases.length)];
  const spot = spotOf(set, CASES[set].find((c) => c.number === number)!, slots[fairPick(slots.length)]);
  const wanted: Wanted = { set, slot: spot.slot, state: spotState(spot), algorithms: algorithmsAt(app, spot) };
  return { moves: await askForScramble(wanted), spot, wanted };
});

/** The Planner and the Trainer share these. */
const crossLine = new ScrambleLine(async () => {
  const options = getApp().history.cross;
  const { type, pairs, see } = options;
  const { position, slots, list } = await findCross({ pairs, count: PAIRS_IN[type], lengths: lengthsFor(options), see });
  // After clicking through options quickly, only the last one is worth the time. The line ignores this one.
  if (makesOthers(options, getApp().history.cross)) throw new Error('The options changed.');
  const wanted: Wanted = { set: 'cross', position, slots, shortest: list.shortest };
  return { moves: await askForScramble(wanted), spot: null, wanted, cross: { type, pairs: slots, list } };
});

/** Changes what to solve. The old scramble goes away when it no longer fits. */
export function setCross(next: CrossOptions): void {
  const before = getApp().history.cross;
  setCrossOptions(next);
  if (makesOthers(before, next)) crossLine.restart(crossLine.wanted);
}

const lines = { solve: solveLine, cross: crossLine, f2l: caseLine('f2l'), oll: caseLine('oll'), pll: caseLine('pll') };
export const scrambleLine = (page: keyof typeof lines): ScrambleLine => lines[page];

/** Other data is open now, with other choices and algorithms. */
export const forgetScrambles = () => Object.values(lines).forEach((line) => line.forget());

const same = (a: readonly unknown[], b: readonly unknown[]) => a.length === b.length && a.every((x) => b.includes(x));

/** Changes what to practice. New scrambles are only made when that is really something else. */
export function practice(set: CaseSetId, next: Practice): void {
  const before = getApp().history.practice.get(set)!;
  setPractice(set, next);
  if (!same(before.cases, next.cases)) lines[set].restart();
  else if (!same(before.slots, next.slots)) lines[set].replaceCurrent();
}
