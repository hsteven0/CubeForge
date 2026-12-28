// How well rotations are found, and how often a solve without a method gets split. Usage: node tools/check-breakdown.ts <seed> <solves per kind of hands>
import { applyMove, applyMoves, SOLVED } from '../src/cube/cube.ts';
import { FACES } from '../src/cube/geometry.ts';
import { inverse } from '../src/cube/notation.ts';
import { makeScramble } from '../src/scramble/makeScramble.ts';
import { breakDown } from '../src/smart/breakdown/breakdown.ts';
import { asHandsSaw, waysHeld } from '../src/smart/breakdown/rotations.ts';
import { pack, unpack } from '../src/smart/recording.ts';
import { seededRandom } from '../test/fake-cube.ts';
import { type Hands, madeUpSolve } from '../test/made-up-solves.ts';

const [seed, count] = process.argv.slice(2).map(Number);
const random = seededRandom(seed * 1000 + 7);
const KINDS: Record<string, Partial<Hands>> = {
  'calm hands': { wobble: 4, tilt: 15, drift: 0, peeks: false }, 'usual hands': {}, 'wobbly hands': { wobble: 12, tilt: 28 }, 'strong drift': { drift: 3 }, 'fast rotations during turns': { duringTurns: true, rotationTime: [90, 180] },
  'no sensor pose from the scramble': {},
};
/** The letters on top and in front, for a way to hold the cube. */
const lettersOf = (way: number) => { const at = (hand: string) => [...FACES].find((f) => asHandsSaw(f, way) === hand)!; return at('U') + at('F'); };
const results: Record<string, number[]> = {};
for (const [name, hands] of Object.entries(KINDS)) {
  const sum = [0, 0, 0, 0, 0, 0, 0]; // solves, rotations, found, missed, wrong, moves, moves with another name
  for (let n = 0; n < count;) {
    const solve = madeUpSolve(random, { hands });
    if (!solve) continue;
    n++;
    const recording = unpack(JSON.parse(JSON.stringify(pack(solve.recording))));
    if (name.startsWith('no sensor')) delete recording.asAsked;
    const seen = waysHeld(recording.held, recording.moves.map((m) => m.time!), recording.asAsked ?? null).map(lettersOf);
    const { held, isMoving, passed } = solve;
    sum[0]++; sum[5] += held.length;
    sum[6] += held.filter((h, i) => !isMoving[i] && h !== seen[i]).length;
    // Every change that is known: found when the new way is seen before the next change.
    const changes = (all: string[]) => all.flatMap((h, i) => (h !== (all[i - 1] ?? 'UF') ? [{ i, to: h }] : []));
    const known = changes(held), found = changes(seen);
    sum[1] += known.length;
    known.forEach((k, x) => { const until = known[x + 1]?.i ?? held.length; if (seen.slice(k.i, until + 1).includes(k.to)) sum[2]++; else sum[3]++; });
    // One that is seen but was never there, give or take two turns.
    sum[4] += found.filter((f) => !held.slice(Math.max(0, f.i - 2), f.i + 3).includes(f.to)
      && !passed.some((p) => p.held === f.to && Math.abs(p.time - recording.moves[f.i].time!) < 600)).length;
  }
  results[name] = sum;
}
let split = 0; const tries = Math.min(400, count * 2);
for (let n = 0; n < tries; n++) {
  const scramble = makeScramble('any', (k) => Math.floor(random() * k), 0);
  const moves = inverse(scramble).flatMap((m) => (m.endsWith('2') ? [m[0], m[0]] : [m]));
  const start = applyMoves(SOLVED, scramble); let s = start; for (const m of moves) s = applyMove(s, m);
  if (s !== SOLVED) throw new Error('not solved');
  const { why } = breakDown({ top: 'White', front: 'Green', start, incomplete: false, held: [], moves: moves.map((move, i) => ({ move, time: i * 150, recovered: false })) }, moves.length * 150, null);
  if (why === null) split++;
}
console.log(JSON.stringify({ results, split, tries }));
