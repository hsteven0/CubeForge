import { casePlan } from '../../beginner/plan.ts';
import { caseStart, EXAMPLES } from '../../beginner/cases.ts';
import { cubeForStep } from '../../beginner/stepCubes.ts';
import { STEP_IDS, type StepId } from '../pages.ts';
import type { Start } from './useGuide.ts';

export type Mode = 'learn' | 'cases' | 'practice';
/** What someone does on the page of one step. */
interface StepWork {
  mode: Mode;
  learn: Start | null;
  practice: Start | null;
  /** The case that is on screen, and how far each one is. */
  part: string;
  cases: Map<string, Start>;
  /** Someone practices it on their smart cube right now. */
  isRealStarted: boolean;
}

export const casesOf = (step: number) => EXAMPLES.filter((e) => e.step === step);
/** Kept while the app is open, also when another page is on screen. */
const all: StepWork[] = STEP_IDS.map((_, step) => ({ mode: 'learn', learn: null, practice: null, part: casesOf(step)[0].part, cases: new Map(), isRealStarted: false }));
export const workOf = (step: number): StepWork => all[step];
export const stepIndex = (page: StepId) => STEP_IDS.indexOf(page);

export const freshCube = (step: number): Start => ({ plan: cubeForStep(step), at: 0, step: 0 });
const cases = new Map<string, Start>();
/** The example of a case that is always the same. */
export function startOfCase(step: number, part: string): Start {
  const key = `${step} ${part}`;
  let start = cases.get(key);
  if (!start) {
    const { front, setup } = casesOf(step).find((e) => e.part === part)!;
    cases.set(key, start = { plan: casePlan(caseStart(front, setup), step), at: 0, step: 0 });
  }
  return start;
}

/** Someone came from the guide on Solve to practice this step, and can go back there. */
let fromSolve: StepId | null = null;
export function practiceFromSolve(page: StepId): void {
  const work = workOf(stepIndex(page));
  work.mode = 'practice';
  work.practice = null;
  fromSolve = page;
}
export const cameFromSolve = (page: StepId) => fromSolve === page;
export const forgetWhereFrom = () => { fromSolve = null; };
export function openIn(page: StepId, mode: Mode): void {
  workOf(stepIndex(page)).mode = mode;
}
