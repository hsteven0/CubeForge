// Makes thousands of scrambles the way the app does, and checks each one on a separate cube model.
// Usage: node tools/check-scrambles.ts <how many of each kind> <ms to look for shorter ones>
import { allSpots, builtIn, CASE_SETS, spotState } from '../src/cases/cases.ts';
import { PLACES } from '../src/cube/geometry.ts';
import { parseAlgorithm } from '../src/cube/notation.ts';
import { fairPick, makeScramble } from '../src/scramble/makeScramble.ts';
import { givesAway, plainTurns } from '../src/scramble/plainTurns.ts';
import { prepareSolver } from '../src/scramble/solver.ts';
import { StickerCube } from '../test/sticker-cube.ts';

const [count, time] = process.argv.slice(2).map(Number);
prepareSolver();
const show = (name: string, lengths: number[], times: number[], different: number, wrong: number) => {
  const sorted = lengths.toSorted((a, b) => a - b);
  console.log(`${name}: ${lengths.length} made, ${wrong} wrong, ${different} different. Turns: ${(lengths.reduce((a, b) => a + b) / lengths.length).toFixed(1)} on average, ${sorted[0]} to ${sorted.at(-1)}. Longest wait ${Math.max(...times).toFixed(0)} ms`);
};
for (const kind of ['solve', ...CASE_SETS] as const) {
  const spots = allSpots().filter((s) => s.set === kind);
  const lengths: number[] = [], times: number[] = [], seen = new Set<string>();
  let wrong = 0;
  for (let i = 0; i < count; i++) {
    const spot = spots[i % spots.length];
    const start = performance.now();
    const moves = makeScramble(kind === 'solve' ? 'any' : { set: kind, slot: spot.slot, state: spotState(spot), algorithms: builtIn(spot) }, fairPick, time);
    times.push(performance.now() - start);
    lengths.push(moves.length);
    seen.add(moves.join(' '));
    if (kind === 'solve') continue;
    const cube = new StickerCube().apply(moves.join(' ')).facelets(), picture = spotState(spot);
    const right = PLACES.every(({ cubie }, k) => {
      if (kind === 'pll') return cube[k] === picture[k];
      if (kind === 'oll' && cubie[1] === 1) return (cube[k] === 'U') === (picture[k] === 'U');
      const top = (s: string) => PLACES.some((p, j) => String(p.cubie) === String(cubie) && s[j] === 'U');
      return kind === 'f2l' && top(picture) ? top(cube) : cube[k] === picture[k];
    });
    if (!right || givesAway(plainTurns(moves), builtIn(spot).map((a) => plainTurns(parseAlgorithm(a))))) wrong++;
  }
  show(kind, lengths, times, seen.size, wrong);
}
