import { useState } from 'react';
import type { Scramble } from '../../scramble/ScrambleLine.ts';

/** How far someone is with a scramble in the Planner. */
export interface Plan { for: Scramble | null; hints: number; shown: boolean; step: number }

/** Kept while the app is open, also when another page is on screen. */
let kept: { tab: 'plan' | 'train'; plan: Plan } = { tab: 'plan', plan: { for: null, hints: 0, shown: false, step: 0 } };

/** Scrambles that were solved, or whose solution was on screen. The Trainer doesn't start with these. */
const used = new WeakSet<Scramble>();
export const markUsed = (scramble: Scramble) => void used.add(scramble);
export const isUsed = (scramble: Scramble | null) => scramble !== null && used.has(scramble);

export function useCrossPage() {
  const [state, setState] = useState(kept);
  const change = (next: Partial<typeof kept>) => setState(kept = { ...kept, ...next });
  return { ...state, change };
}

/** A new scramble starts without hints and without its solution. */
export const planFor = (plan: Plan, scramble: Scramble | null): Plan =>
  (plan.for === scramble ? plan : { for: scramble, hints: 0, shown: false, step: 0 });
