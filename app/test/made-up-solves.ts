// Whole solves made from known steps, as a smart cube would report them, with a simulated pair of hands.
// The checks in here look at stickers only and share nothing with the code they are meant to test.
import { CASES, type Slot, SLOTS } from '../src/cases/cases.ts';
import { applyMove, applyMoves, type CubeState, ROTATIONS, SOLVED, startOf } from '../src/cube/cube.ts';
import { FACES, PLACES } from '../src/cube/geometry.ts';
import { type Move, parseAlgorithm } from '../src/cube/notation.ts';
import type { Rotation } from '../src/cube3d/camera.ts';
import { plainStep } from '../src/scramble/plainTurns.ts';
import { multiply } from '../src/smart/hold.ts';
import type { Recording } from '../src/smart/recording.ts';

export interface Options {
  /** Pairs that come with the cross, 0 to 2. */
  inCross?: number;
  /** The last two pairs are finished by the same turn. */
  together?: boolean;
  skipOll?: boolean;
  skipPll?: boolean;
  /** OLL and PLL each in two looks. */
  twoLooks?: boolean;
  lastTopTurn?: boolean;
  /** How the hands and the sensor behave. */
  hands?: Partial<Hands>;
}
export interface Hands { wobble: number; tilt: number; drift: number; peeks: boolean; rotationTime: [least: number, most: number]; duringTurns: boolean }
const USUAL_HANDS: Hands = { wobble: 7, tilt: 22, drift: 0.4, peeks: true, rotationTime: [150, 350], duringTurns: false };

export interface KnownStep { name: string; from: number; to: number; skipped: boolean }
export interface MadeUp {
  recording: Recording;
  total: number;
  steps: KnownStep[];
  /** The side of the cube the cross is on. */
  bottom: string;
  /** What the hands did, with rotations, slices and wide moves. */
  hands: Move[];
  /** For each quarter turn: how the cube was held, as the letters of the sides on top and in front. */
  held: string[];
  /** Every way it was held, also between two rotations without a turn, and until when. */
  passed: { held: string; time: number }[];
  /** Whether a rotation was going on around that turn, so that before or after are both right. */
  isMoving: boolean[];
}

type Random = () => number;
const among = <T>(random: Random, all: readonly T[]) => all[Math.floor(random() * all.length)];

/** Whether all stickers of these small cubes have the color of the center next to them. */
const allRight = (state: CubeState, which: (cubie: readonly number[]) => boolean) =>
  PLACES.every(({ cubie }, i) => !which(cubie) || state[i] === state[Math.floor(i / 9) * 9 + 4]);
const isEdge = (c: readonly number[]) => c.filter(Boolean).length === 2;
const handCross = (s: CubeState) => allRight(s, (c) => isEdge(c) && c[1] === -1);
const SIDE: Record<Slot, [number, number]> = { FR: [1, 1], FL: [-1, 1], BL: [-1, -1], BR: [1, -1] };
const handPair = (s: CubeState, slot: Slot) => allRight(s, (c) => c[0] === SIDE[slot][0] && c[2] === SIDE[slot][1] && c[1] < 1);
const pairsDone = (s: CubeState) => (handCross(s) ? SLOTS.filter((slot) => handPair(s, slot)).length : 0);
const topDone = (s: CubeState) => pairsDone(s) === 4 && [...s.slice(0, 9)].every((l) => l === s[4]);
const isSolved = (s: CubeState) => allRight(s, () => true);

const DEG = Math.PI / 180;
const about = (axis: number, degrees: number): Rotation => { const v = [0, 0, 0]; v[axis] = Math.sin((degrees * DEG) / 2); return { w: Math.cos((degrees * DEG) / 2), x: v[0], y: v[1], z: v[2] }; };
/** How much of a move turns the core of the cube with the sensor: axis and degrees. */
function coreTurn(move: Move): [axis: number, degrees: number] | null {
  const letter = move[0], amount = (move.includes('2') ? 2 : 1) * (move.endsWith("'") ? -1 : 1);
  const LIKE: Record<string, [number, number]> = { x: [0, -1], y: [1, -1], z: [2, -1], M: [0, 1], E: [1, 1], S: [2, -1], r: [0, -1], l: [0, 1], u: [1, -1], d: [1, 1], f: [2, -1], b: [2, 1] };
  return LIKE[letter] ? [LIKE[letter][0], LIKE[letter][1] * amount * 90] : null;
}

interface Part { name: string; moves: Move[]; skipped?: boolean; /** Someone looks again after this many moves. */ lookAt?: number }

function handMoves(random: Random, o: Options): Part[] {
  const pick = <T>(all: readonly T[]) => among(random, all);
  const top = () => pick(['', 'U', "U'", 'U2']);
  const parse = (text: string) => parseAlgorithm(text);
  const parts: Part[] = [];
  const all: Move[] = [];
  const add = (name: string, moves: Move[], skipped = false, lookAt?: number) => { parts.push({ name, moves, skipped, lookAt }); all.push(...moves); };
  const inTwo = (name: string, first: string, second: string) => add(name, parse(`${first} ${second}`), false, parse(first).length);
  const inCross = o.inCross ?? 0;
  const cross = Array.from({ length: 5 + Math.floor(random() * 4) }, () => pick([...FACES]) + pick(['', "'", '2'])).filter((m, i, l) => m[0] !== l[i - 1]?.[0]);
  add(['Cross', 'X-Cross', 'XX-Cross'][inCross], [...pick(ROTATIONS), ...cross]);
  // The four pairs by the colors next to them, so they stay the same however the cube is held.
  const colorsAt = (slot: Slot) => { const s = applyMoves(SOLVED, all.filter((m) => coreTurn(m))); return [slot[0] === 'F' ? s[22] : s[49], slot[1] === 'R' ? s[13] : s[40]].sort().join(''); };
  const left = SLOTS.map((s) => colorsAt(s)).sort(() => random() - 0.5);
  left.splice(0, inCross);
  const NAMES = ['First pair', 'Second pair', 'Third pair', 'Fourth pair'];
  let n = inCross;
  while (left.length) {
    const turn = pick([[], [], [], ['y'], ["y'"], ['y2']]) as Move[];
    if (o.together && left.length === 2) {
      // The last turn of these brings back both pairs on the right. Found by a search.
      const wanted = [...left].sort().join();
      const spin = [[], ['y'], ["y'"], ['y2']].find((y) => { all.push(...y); const right = [colorsAt('FR'), colorsAt('BR')].sort().join(); all.splice(all.length - y.length, y.length); return right === wanted; });
      if (!spin) return [];
      add(`${NAMES[n].split(' ')[0]} and ${NAMES[n + 1].split(' ')[0].toLowerCase()} pairs`, [...spin, ...parse(`${top()} ${pick(["R F R' F' R'", "R' U' R2 U' R'", "R' U R2 U' R'", "R' U2 R2 U R'", "R' U R2 U R'"])}`)]);
      break;
    }
    const color = left.shift()!;
    all.push(...turn);
    const slot = SLOTS.find((s) => colorsAt(s) === color)!;
    all.splice(all.length - turn.length, turn.length);
    const c = pick(CASES.f2l).algorithms as Record<Slot, string[]>;
    add(NAMES[n++], [...turn, ...parse(`${top()} ${pick(c[slot])}`)]);
  }
  const spin = () => (random() < 0.3 ? pick(["y", "y'", "y2"]) : '');
  const algorithms = (set: 'oll' | 'pll') => pick(pick(CASES[set]).algorithms as string[]);
  if (o.skipOll) add('OLL', [], true);
  else if (o.twoLooks) inTwo('OLL', pick(["F R U R' U' F'", "f R U R' U' f'"]), `${top()} ${pick(["R U R' U R U2 R'", "R U2 R' U' R U' R'"])}`);
  else add('OLL', parse(`${spin()} ${top()} ${algorithms('oll')}`));
  if (o.skipPll) add('PLL', parse(o.lastTopTurn ? pick(['U', "U'", 'U2']) : ''), true);
  else if (o.twoLooks) inTwo('PLL', `${spin()} ${top()} R U R' U' R' F R2 U' R' U' R U R' F'`, `${top()} R U' R U R U R U' R' U' R2`);
  else add('PLL', parse(`${spin()} ${top()} ${algorithms('pll')} ${o.lastTopTurn ? pick(['U', "U'", 'U2']) : ''}`));
  return parts;
}

/** Makes one solve, or null when by chance something was finished earlier than planned. */
export function madeUpSolve(random: Random, o: Options = {}): MadeUp | null {
  const parts = handMoves(random, o);
  const hands = parts.flatMap((p) => p.moves);
  const start = startOf(hands);
  if (!parts.length) return null;

  // Where each step really ends, looking only at stickers, and whether that is where it was planned.
  let state = applyMoves(start, []);
  const seen: CubeState[] = [state];
  for (const m of hands) seen.push(state = applyMove(state, m));
  if (!isSolved(state)) throw new Error(`Not solved: ${hands.join(' ')}`);
  // Looked at with the cross at the bottom, however the hands hold it at that moment. The top is turned back as well.
  const color = state[31];
  seen.forEach((s_, i) => { seen[i] = ROTATIONS.map((r) => applyMoves(s_, r)).find((x) => x[31] === color)!; });
  const inCross = o.inCross ?? 0;
  const reach = (what: (s: CubeState) => boolean) => seen.findIndex(what);
  const ends: number[] = [];
  parts.reduce((at, p) => { ends.push(at + p.moves.length); return at + p.moves.length; }, 0);
  const crossBy = ends[0];
  if (seen.slice(0, crossBy).some(handCross) || pairsDone(seen[crossBy]) !== inCross) return null;
  const pairParts = parts.filter((p) => p.name.includes('pair'));
  let pairs = inCross;
  for (const [k, p] of pairParts.entries()) {
    pairs += p.name.includes(' and ') ? 2 : 1;
    if (seen.slice(crossBy, ends[k + 1]).some((s) => pairsDone(s) >= pairs)) return null;
    if (pairsDone(seen[ends[k + 1]]) < pairs) return null;
  }
  const f2lBy = ends[pairParts.length];
  const isTop = reach((s) => topDone(s));
  if (o.skipOll ? isTop !== f2lBy : isTop !== ends[pairParts.length + 1]) return null;
  if (!o.skipPll && isSolvedButTop(seen[ends[pairParts.length + 1]])) return null;

  // Every move as the cube reports it: quarter turns of single sides, named by its own centers.
  const usual: Hands = { ...USUAL_HANDS, ...o.hands };
  const between = (a: number, b: number) => a + random() * (b - a);
  const turns: { move: Move; time: number; held: string; isMoving: boolean }[] = [];
  const spins: { from: number; to: number; axis: number; degrees: number }[] = [];
  const steps: KnownStep[] = [];
  const passed: MadeUp['passed'] = [];
  let centers = SOLVED;
  let now = 0;
  let at = 0;
  parts.forEach((part, p) => {
    const from = turns.length;
    if (p) now += between(250, 1300);
    for (const [k, move] of part.moves.entries()) {
      if (k === part.lookAt) now += between(700, 1200);
      const step = plainStep(centers, move);
      const quarters = step.amounts.flatMap((n, i) => { const f = FACES[step.axis + i * 3]; const way = n === 3 || (n === 2 && random() < 0.5) ? `${f}'` : f; return Array.from({ length: n === 2 ? 2 : n ? 1 : 0 }, () => way); });
      // A slice is both sides mixed together.
      if (quarters.length > 1 && step.amounts.every(Boolean)) quarters.sort(() => random() - 0.5);
      const spin = coreTurn(move);
      if (spin) {
        const time = between(...usual.rotationTime) * (Math.abs(spin[1]) > 90 ? 1.4 : 1);
        const begin = quarters.length || !usual.duringTurns ? now : now - between(0, 120);
        spins.push({ from: begin, to: begin + time, axis: spin[0], degrees: spin[1] });
        if (!quarters.length) now = Math.max(now, begin + time * (usual.duringTurns ? 0.6 : 1)) + between(20, 150);
        else now += time * 0.3;
      }
      for (const q of quarters) {
        now += turns.length ? between(55, 210) : 0;
        turns.push({ move: q, time: Math.round(now), held: '', isMoving: false });
      }
      centers = applyMove(centers, move);
      if (spin) passed.push({ held: centers[4] + centers[22], time: now });
      for (let i = turns.length - quarters.length; i < turns.length; i++) turns[i].held = centers[4] + centers[22];
      at++;
    }
    now = Math.max(now, turns.at(-1)?.time ?? 0);
    steps.push({ name: part.name, from, to: turns.length, skipped: part.skipped ?? false });
  });
  if (!turns.length || !at) return null;
  // The first turn starts the timer.
  const zero = turns[0].time;
  turns.forEach((t) => { t.time -= zero; });
  spins.forEach((s) => { s.from -= zero; s.to -= zero; });
  passed.forEach((p) => { p.time -= zero; });
  turns.forEach((t) => { t.isMoving = spins.some((s) => t.time > s.from - 130 && t.time < s.to + 130); });

  const total = turns.at(-1)!.time;
  return {
    total, steps, hands, passed, bottom: centers[31],
    held: turns.map((t) => t.held), isMoving: turns.map((t) => t.isMoving),
    recording: { top: 'White', front: 'Green', start, moves: turns.map(({ move, time }) => ({ move, time, recovered: false })), incomplete: false, ...sense(random, usual, spins, total) },
  };
}
const isSolvedButTop = (s: CubeState) => ['', 'U', 'U2', "U'"].some((u) => isSolved(u ? applyMove(s, u) : s));

/** What the sensor says about 10 times a second. */
function sense(random: Random, hands: Hands, spins: { from: number; to: number; axis: number; degrees: number }[], total: number): Pick<Recording, 'held' | 'asAsked'> {
  const around = () => (random() + random() + random() - 1.5) / 0.5;
  // The sensor was centered long ago, and has drifted since then.
  let yaw = (random() - 0.5) * 160 * Math.min(1, hands.drift);
  const pitch = hands.tilt * (0.6 + random() * 0.8);
  let [a, b, c] = [0, 0, 0];
  const pose = () => {
    // A wobble that wanders and always comes back.
    a += -a * 0.25 + around() * hands.wobble * 0.65; b += -b * 0.25 + around() * hands.wobble * 0.65; c += -c * 0.25 + around() * hands.wobble * 0.65;
    return multiply(about(1, yaw + b), multiply(about(0, pitch + a), about(2, c)));
  };
  const asked = Array.from({ length: 8 }, pose);
  const sum = asked.reduce((s, r) => { const k = s.w * r.w + s.x * r.x + s.y * r.y + s.z * r.z < 0 ? -1 : 1; return { w: s.w + k * r.w, x: s.x + k * r.x, y: s.y + k * r.y, z: s.z + k * r.z }; });
  const size = Math.hypot(sum.w, sum.x, sum.y, sum.z);
  const peeks = hands.peeks ? Array.from({ length: 1 + Math.floor(random() * 3) }, () => { const from = random() * total; return { from, to: from + 250 + random() * 600, axis: Math.floor(random() * 2), degrees: (random() < 0.5 ? -1 : 1) * (35 + random() * 25) }; }) : [];
  const held: Recording['held'] = [];
  for (let t = 0; t < total + 60; t += 80 + random() * 30) {
    yaw += (hands.drift * (0.5 + random()) * 95) / 1000;
    let turned: Rotation = { w: 1, x: 0, y: 0, z: 0 };
    for (const s of spins) if (t > s.from) { const part = Math.min(1, (t - s.from) / (s.to - s.from)); turned = multiply(about(s.axis, s.degrees * part * part * (3 - 2 * part)), turned); }
    let peek: Rotation = { w: 1, x: 0, y: 0, z: 0 };
    for (const p of peeks) if (t > p.from && t < p.to) peek = about(p.axis, p.degrees * Math.sin((Math.PI * (t - p.from)) / (p.to - p.from)));
    held.push({ ...multiply(multiply(pose(), peek), turned), time: Math.round(t) });
  }
  return { held, asAsked: { w: sum.w / size, x: sum.x / size, y: sum.y / size, z: sum.z / size } };
}
