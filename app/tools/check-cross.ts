// Makes many cross scrambles like the app does and checks them on the separate sticker cube, by color.
// Usage: node tools/check-cross.ts <Cross|X-Cross|XX-Cross> <how many per difficulty> <ms to look for shorter scrambles> [how many to prove shortest]
import { readFileSync } from 'node:fs';
import { type Slot, SLOTS } from '../src/cases/cases.ts';
import { findPosition } from '../src/cross/findPosition.ts';
import { goalCorners, goalEdges, isGoalDone } from '../src/cross/goal.ts';
import { changeOptions, type CrossType, lengthsFor, PAIRS_IN, USUAL_OPTIONS } from '../src/cross/options.ts';
import { CrossSolver } from '../src/cross/solver.ts';
import { COLORS, isSideOf, sideColors } from '../src/cube/colors.ts';
import type { Move } from '../src/cube/notation.ts';
import { combine, FACE_TURNS, type Pieces, TURN_PIECES } from '../src/cube/pieces.ts';
import { fairPick, makeScramble, SOLVED_PIECES } from '../src/scramble/makeScramble.ts';
import { prepareSolver } from '../src/scramble/solver.ts';
import { hasCross } from '../test/cross-check.ts';

const type = process.argv[2] as CrossType;
const [count, time, proofs = 0] = process.argv.slice(3).map(Number);
const load = (name: string) => new Uint8Array(readFileSync(new URL(`../tables/${name}.tbl`, import.meta.url)));
const solver = new CrossSolver({ cross: load('cross'), xcross: load('xcross') });
prepareSolver();
const ways = COLORS.flatMap((top) => COLORS.filter((f) => isSideOf(top, f)).map((f) => [top, f] as const));

// The proof uses no table: every goal position up to 5 turns from solved, and every way to turn from the other end.
const edgeTo = TURN_PIECES.map((t) => Array.from({ length: 24 }, (_, v) => { const at = t.edges.indexOf(v >> 1); return at * 2 + ((v & 1) ^ t.flips[at]); }));
const cornerTo = TURN_PIECES.map((t) => Array.from({ length: 24 }, (_, v) => { const at = t.corners.indexOf(Math.floor(v / 3)); return at * 3 + (((v % 3) + t.twists[at]) % 3); }));
const NEAR = 5;
const nearSets = new Map<string, Set<number>>();
const goalOf = (p: Pieces, slots: readonly Slot[]) => [
  ...goalEdges(slots).map((e) => { const at = p.edges.indexOf(e); return at * 2 + p.flips[at]; }),
  ...goalCorners(slots).map((c) => { const at = p.corners.indexOf(c); return at * 3 + p.twists[at]; })];
const keyOf = (g: readonly number[]) => g.reduce((k, v) => k * 24 + v, 0);
function nothingUpTo(moves: number, position: Pieces, slots: readonly Slot[]): boolean {
  const edges = 4 + slots.length;
  const turn = (g: readonly number[], t: number) => g.map((v, i) => (i < edges ? edgeTo : cornerTo)[t][v]);
  const near = nearSets.get(`${slots}`) ?? makeNear();
  function makeNear() {
    let layer = [goalOf(SOLVED_PIECES, slots)];
    const all = new Set(layer.map(keyOf));
    for (let n = 0; n < NEAR; n++) {
      const next: number[][] = [];
      for (const g of layer) for (let t = 0; t < 18; t++) { const to = turn(g, t); const k = keyOf(to); if (!all.has(k)) { all.add(k); next.push(to); } }
      layer = next;
    }
    nearSets.clear(); nearSets.set(`${slots}`, all);
    return all;
  }
  const reaches = (g: readonly number[], left: number, last: number): boolean => {
    if (near.has(keyOf(g))) return true;
    if (!left) return false;
    for (let t = 0; t < 18; t++) { const f = Math.floor(t / 3); if (f !== last && f + 3 !== last && reaches(turn(g, t), left - 1, f)) return true; }
    return false;
  };
  // With 5 or fewer moves in total the set itself is too big, so those are compared by their own search.
  if (moves < NEAR) {
    let layer = [position];
    for (let n = 0; n <= moves; n++) { if (layer.some((p) => isGoalDone(p, slots))) return false; if (n < moves) layer = layer.flatMap((p) => TURN_PIECES.map((q) => combine(p, q))); }
    return true;
  }
  return !reaches(goalOf(position, slots), moves - NEAR, -1);
}

let failed = 0;
const problem = (what: string) => { if (failed++ < 5) console.log(`WRONG ${what}`); };
const kinds = ['Easy', 'Medium', 'Hard', 'Random', 'Custom 3', 'Custom 4', 'Custom 5', 'Custom 6'] as const;
let proven = 0;
for (const kind of kinds) {
  if (process.env.ONLY && !kind.startsWith(process.env.ONLY)) continue;
  const total = kind.startsWith('Custom') ? Math.ceil(count / 10) : count;
  const [finds, all]: [number[], number[]] = [[], []];
  const lengths: Record<number, number> = {};
  const pairsSeen = new Set<string>();
  let turns = 0;
  for (let i = 0; i < total; i++) {
    const picked = SLOTS.filter((_, k) => (i >> k) & 1).slice(0, PAIRS_IN[type]);
    const base = { ...USUAL_OPTIONS, type, pairs: picked };
    const options = kind === 'Random' ? { ...base, scrambles: 'random' as const } : changeOptions(base, kind.startsWith('Custom') ? { longest: Number(kind.at(-1)) } : { difficulty: kind as 'Easy' });
    const range = lengthsFor(options);
    const start = performance.now();
    const { position, slots, solution } = findPosition(solver, { pairs: picked, count: PAIRS_IN[type], lengths: range }, fairPick);
    finds.push(performance.now() - start);
    const scramble = makeScramble({ set: 'cross', position, slots, shortest: solution.length }, fairPick, time);
    all.push(performance.now() - start);
    const text = `${kind} ${slots}: ${scramble.join(' ')} / ${solution.join(' ')}`;
    const [top, front] = ways[i % 24];
    const colors = sideColors(top, front);
    if (!hasCross([...scramble, ...solution], slots, colors)) problem(`does not solve it, ${top} ${front}: ${text}`);
    if (hasCross(scramble, slots, colors)) problem(`already solved: ${text}`);
    if (range && (solution.length < range[0] || solution.length > range[1])) problem(`length: ${text}`);
    if (!picked.every((s) => slots.includes(s)) || new Set(slots).size !== PAIRS_IN[type]) problem(`pairs: ${text}`);
    // Taking back as many turns as the solution has must never solve it, in whatever way.
    for (let back = 1; back <= solution.length; back++) if (hasCross(scramble.slice(0, -back), slots, colors)) problem(`gives the answer away: ${text}`);
    if (scramble.some((m: Move, k) => !FACE_TURNS.includes(m) || m[0] === scramble[k + 1]?.[0])) problem(`turns: ${text}`);
    if (proven < proofs * (kinds.indexOf(kind) + 1) / 4 && kinds.indexOf(kind) < 4) { proven++; if (!nothingUpTo(solution.length - 1, position, slots)) problem(`not the shortest: ${text}`); }
    lengths[solution.length] = (lengths[solution.length] ?? 0) + 1; pairsSeen.add([...slots].sort().join()); turns += scramble.length;
  }
  const sorted = (l: number[]) => l.toSorted((a, b) => a - b);
  const [f, a] = [sorted(finds), sorted(all)];
  console.log(`${type} ${kind}: ${total} made. Solutions ${JSON.stringify(lengths)}. Scrambles ${(turns / total).toFixed(1)} turns. ${pairsSeen.size} choices of pairs. Finding: usually ${f[f.length >> 1].toFixed(1)} ms, slowest ${f.at(-1)!.toFixed(0)}. In total: usually ${a[a.length >> 1].toFixed(0)}, slowest ${a.at(-1)!.toFixed(0)} ms`);
}
console.log(`${type}: ${failed} wrong, ${proven} proven to be the shortest without tables`);
