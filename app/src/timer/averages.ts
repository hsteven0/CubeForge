// Singles and averages, by the official rules. Times are in ms, and a DNF is Infinity.

export type Penalty = '' | '+2' | 'dnf';
export interface Timed { time: number; penalty: Penalty }

export const resultOf = ({ time, penalty }: Timed): number => (penalty === 'dnf' ? Infinity : penalty === '+2' ? time + 2000 : time);

/** For averages and lengths. A single time is cut off instead, like in competitions and in csTimer. */
export const toHundredths = (ms: number) => Math.round(ms / 10) * 10;

/**
 * The average of the `n` results that end at `end`, or null when there are too few.
 * From 5 on, the best and the worst don't count. A DNF is the worst, so a second one makes it all a DNF.
 */
export function averageAt(results: readonly number[], end: number, n: number): number | null {
  if (end + 1 < n) return null;
  let sum = 0;
  let best = Infinity;
  let worst = -Infinity;
  let dnfs = 0;
  for (let i = end + 1 - n; i <= end; i++) {
    const r = results[i];
    if (r === Infinity) dnfs++;
    else sum += r;
    best = Math.min(best, r);
    worst = Math.max(worst, r);
  }
  if (n < 5) return dnfs ? Infinity : toHundredths(sum / n);
  if (dnfs > 1) return Infinity;
  return toHundredths((sum - best - (dnfs ? 0 : worst)) / (n - 2));
}

export interface Summary {
  results: readonly number[];
  mo3: readonly (number | null)[];
  ao5: readonly (number | null)[];
  ao12: readonly (number | null)[];
  best: { single: number | null; mo3: number | null; ao5: number | null; ao12: number | null };
  /** Of every solve that isn't a DNF. */
  mean: number | null;
}

const lowest = (all: readonly (number | null)[]): number | null => {
  let best = Infinity;
  for (const v of all) if (v !== null && v < best) best = v;
  return best === Infinity ? null : best;
};

const summaries = new WeakMap<readonly Timed[], Summary>();

/** Everything about a session at once. The same list is only worked out one time. */
export function summarize(solves: readonly Timed[]): Summary {
  const known = summaries.get(solves);
  if (known) return known;
  const results = solves.map(resultOf);
  const rolling = (n: number) => results.map((_, i) => averageAt(results, i, n));
  const [mo3, ao5, ao12] = [rolling(3), rolling(5), rolling(12)];
  const finished = results.filter((r) => r < Infinity);
  const summary: Summary = {
    results, mo3, ao5, ao12,
    best: { single: lowest(results), mo3: lowest(mo3), ao5: lowest(ao5), ao12: lowest(ao12) },
    mean: finished.length ? toHundredths(finished.reduce((a, b) => a + b, 0) / finished.length) : null,
  };
  summaries.set(solves, summary);
  return summary;
}

/** Like 9.87, 1:05.20 or DNF, and a dash when there is nothing. Thousandths are cut off. */
export function formatTime(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return '–';
  if (ms === Infinity) return 'DNF';
  const hundredths = Math.floor((ms + 0.001) / 10);
  const minutes = Math.floor(hundredths / 6000);
  const seconds = ((hundredths % 6000) / 100).toFixed(2);
  return minutes ? `${minutes}:${seconds.padStart(5, '0')}` : seconds;
}

/** A result with a + when it holds a penalty. */
export const formatResult = (solve: Timed) => formatTime(resultOf(solve)) + (solve.penalty === '+2' ? '+' : '');
