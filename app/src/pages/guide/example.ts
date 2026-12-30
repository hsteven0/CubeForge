import { isHold, planFor } from '../../beginner/plan.ts';
import { ColorEntry } from '../../beginner/entry/ColorEntry.ts';
import { inBackground } from '../../beginner/entry/thinking.ts';
import type { CubeState } from '../../cube/cube.ts';
import type { Start } from './useGuide.ts';

/** How far someone is with an example. */
export type Example = Start;

/** Kept while the app is open, also when another page is on screen. */
export const kept: { example: Example | null; source: Source; screen: 'start' | 'enter' | 'mix' | 'guide'; isWhyOpen: boolean } = { example: null, source: 'example', screen: 'start', isWhyOpen: false };
/** Whose cube is being solved: one just to watch, one whose colors were entered, or a smart cube. */
export type Source = 'example' | 'own' | 'cube';

/** What was entered so far. It stays, also when someone leaves the page. */
let entry: ColorEntry | null = null;
export const theEntry = (): ColorEntry => entry ??= new ColorEntry(inBackground, (ms, work) => {
  const wait = setTimeout(work, ms);
  return () => clearTimeout(wait);
});

export const newExample = (state: CubeState): Example => ({ plan: planFor(state), at: 0, step: 0 });
/** There is something to go on with. */
export const isInTheMiddle = (example: Example | null): example is Example =>
  example !== null && example.at < example.plan.chunks.length && example.at + example.step > 0 && !isHold(example.plan.chunks[example.at]);
