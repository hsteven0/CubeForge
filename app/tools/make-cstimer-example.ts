// A made-up export for csTimer, to try it there. Usage: node tools/make-cstimer-example.ts <file>
import { writeFileSync } from 'node:fs';
import { toCsTimer } from '../src/data/toCsTimer.ts';
import type { Solve } from '../src/state/history.ts';
import { seededRandom } from '../test/fake-cube.ts';

const random = seededRandom(20);
const FACES = ['UD', 'RL', 'FB'];
/** Never the same face or the opposite one twice in a row, which is stricter than it has to be. */
const scramble = () => { let axis = -1; return Array.from({ length: 20 }, () => { let next = Math.floor(random() * 3); while (next === axis) next = Math.floor(random() * 3); axis = next; return FACES[axis][Math.floor(random() * 2)] + ['', "'", '2'][Math.floor(random() * 3)]; }).join(' '); };
let at = Date.UTC(2026, 10, 2, 18, 5);
const session = (name: string, count: number, seconds: number, notes: Record<number, string>) => ({
  session: { name }, solves: Array.from({ length: count }, (_, i): Solve => {
    at += 41_000 + Math.floor(random() * 30_000);
    return { id: String(i), session: name, at, time: Math.round((seconds + (random() - 0.4) * seconds * 0.45 - (i / count) * 2) * 100) * 10, penalty: i % 17 === 9 ? 'dnf' : i % 11 === 6 ? '+2' : '', scramble: scramble(), note: notes[i] ?? '' };
  }),
});
writeFileSync(process.argv[2], toCsTimer([
  session('Main', 60, 15, { 4: 'PLL skip', 12: 'New best?', 30: 'a comma, "quotes" and <b>this</b> & that', 31: '=1+1' }),
  session('One-handed & slow', 25, 28, { 3: 'dropped it' }),
  session('Übung 日本語 🧊', 12, 21, { 0: 'names in other alphabets' }),
]));
