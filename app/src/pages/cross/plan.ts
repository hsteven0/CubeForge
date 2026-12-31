import { useState } from 'react';
import type { Scramble } from '../../scramble/ScrambleLine.ts';
import { newPlan, type Plan } from './Planning.ts';

/** Kept while the app is open, also when another page is on screen. */
let kept: { tab: 'plan' | 'train'; plan: Plan } = { tab: 'plan', plan: newPlan(null) };

/** Scrambles that were solved, or whose solution was on screen. The Trainer doesn't start with these. */
const used = new WeakSet<Scramble>();
export const markUsed = (scramble: Scramble) => void used.add(scramble);
export const isUsed = (scramble: Scramble | null) => scramble !== null && used.has(scramble);

export const keptPlan = () => kept.plan;
/** The page draws nothing with it, so nothing is drawn again. */
export const keepPlan = (plan: Plan) => { kept = { ...kept, plan }; };

export function useCrossTab() {
  const [tab, setTab] = useState(kept.tab);
  return { tab, change: (next: typeof kept.tab) => { kept = { ...kept, tab: next }; setTab(next); } };
}

/** A solution to step through, for a scramble from the Trainer. */
export const withSolution = (scramble: Scramble): Plan => ({ ...newPlan(scramble), stage: 'solution', tab: 'solutions' });
