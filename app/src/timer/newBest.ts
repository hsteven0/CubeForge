import { summarize, type Timed } from './averages.ts';

/** A session needs this many solves before a new best counts. */
const ENOUGH = 5;
/** Times are shown with hundredths, so only those count. */
const shown = (ms: number) => Math.floor((ms + 0.001) / 10) * 10;

/**
 * How much faster the last solve is than the best one before it, in ms, or null when it isn't a new best. It only goes by the solves as they
 * are now, so it's right again as soon as one of them changes.
 */
export function newBest(solves: readonly Timed[]): number | null {
  const { results } = summarize(solves);
  const last = results.length - 1;
  if (last < ENOUGH || results[last] === Infinity) return null;
  let best = Infinity;
  for (let i = 0; i < last; i++) if (results[i] < best) best = results[i];
  if (best === Infinity) return null;
  const faster = shown(best) - shown(results[last]);
  return faster > 0 ? faster : null;
}
