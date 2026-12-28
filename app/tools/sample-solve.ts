// The sample solve of the mockup, written as a recording, so the app and the mockup can show the same one.
import { applyMoves, SOLVED } from '../src/cube/cube.ts';
import { inverse, type Move, parseAlgorithm } from '../src/cube/notation.ts';
import { pack, type SavedRecording } from '../src/smart/recording.ts';

type Step = [moves: string, seconds: number, y: number];
const NORMAL: Step[] = [
  ["R' F D' R D' R'", 2.11, 0], ["U R U' R'", 2.08, 0], ["U R U' R'", 1.5, 1], ["U' R' U R", 1.82, 1], ["U' L' U L", 1.64, 0], ["R U2 R' U' R U' R'", 2.36, 0], ["R U R' U' R' F R2 U' R' U' R U R' F'", 3.31, 0],
];
export const SAMPLE_TIME = 14_820;
/** The other sample solves of the mockup, by the names they have there. */
const OTHERS = {
  x: [3.2, "R B' U' R' F R U2 D' R U' R' U R' U' R B F' L F B' U2 F' L F F' L' B L F L' B' L U2"],
  xxx: [2.76, "L' U F U' L F' L' U2 L' B L R U2 R2 U' R U R U2 R' U' F' L F R' F' L' F R"],
  ps: [5.92, "F D' R U' D R2 U R U' R' U L U' L' D U2 B' U' B U B' U2 B U' B U' B' U B U' B' U B U' B' U B U B U' B' B' D U2 B' U' B U D' B U"],
  ms: [3.69, "U' F R B' F L U' F' U F2 U F' L U' L' U U B U' B2 U B U' U U' L U L' R' U' R U' R' U2 R U2"],
} as const;
export type SampleName = 'normal' | keyof typeof OTHERS;
export const timeOf = (which: SampleName) => (which === 'normal' ? SAMPLE_TIME : Math.round(OTHERS[which][0] * 1000));
/** After y the right hand holds what the cube itself calls its back. */
const AFTER_Y: Record<string, string> = { R: 'B', B: 'L', L: 'F', F: 'R' };
const WEIGHTS = [1, 0.65, 1.35, 0.7, 1.1, 0.55, 1.2];

/** The mockup splits those by its own rule, which isn't on GitHub, and gives every step as much time as it has moves. */
async function stepsOf(which: SampleName): Promise<Step[]> {
  if (which === 'normal') return NORMAL;
  const [total, turns] = OTHERS[which];
  const rule = (await import(new URL('../../design/glow/goes-in.js', import.meta.url).href)) as { default: { stepsOf(turns: string[]): [name: string, moves: string][] } };
  const steps = rule.default.stepsOf(turns.split(' '));
  const long = steps.map(([, moves]) => parseAlgorithm(moves).length + 1.2), all = long.reduce((a, b) => a + b, 0);
  return steps.map(([, moves], i) => [moves, long[i] / all * total, 0]);
}

/** How far the mockup turns the cube at a time, in degrees. */
function turned(t: number, steps: Step[]): number {
  const start = (k: number) => steps.slice(0, k).reduce((sum, s) => sum + s[1], 0);
  const keys = steps === NORMAL ? [[0, 0], [start(2) + 0.05, 0], [start(2) + 0.45, 90], [start(4) + 0.05, 90], [start(4) + 0.5, 0], [99, 0]] : [[0, 0], [99, 0]];
  const i = Math.max(1, keys.findIndex((k) => k[0] > t)), [a, x] = keys[i - 1], [b, y] = keys[i], u = Math.min(1, Math.max(0, (t - a) / (b - a)));
  return x + (y - x) * u * u * (3 - 2 * u) + Math.sin(t * 2.3) * 2.5;
}

export async function sampleRecording(which: SampleName = 'normal'): Promise<SavedRecording> {
  const steps = await stepsOf(which);
  const moves: { move: Move; time: number; recovered: boolean }[] = [];
  let begin = 0;
  steps.forEach(([text, seconds, y], k) => {
    const all = parseAlgorithm(text);
    const weights = all.map((_, i) => (i ? WEIGHTS[(i + k) % 7] : k ? 0 : 0.01));
    const look = k ? seconds * 0.42 : 0, sum = weights.reduce((a, b) => a + b, 0);
    let at = begin + look;
    all.forEach((m, i) => {
      const before = at;
      at += weights[i] / sum * (seconds - look);
      const name = (y ? AFTER_Y[m[0]] ?? m[0] : m[0]) + m.slice(1);
      // The mockup knows half turns. A cube reports two quarters.
      if (name.endsWith('2')) moves.push({ move: name[0] as Move, time: Math.round(Math.max(before + 0.01, at - 0.08) * 1000), recovered: false });
      moves.push({ move: name.replace('2', '') as Move, time: Math.round(at * 1000), recovered: false });
    });
    begin += seconds;
  });
  const held = Array.from({ length: Math.ceil(timeOf(which) / 95) + 1 }, (_, i) => {
    const time = Math.min(i * 95, timeOf(which)), half = turned(time / 1000, steps) * Math.PI / 360;
    return { time, w: Math.cos(half), x: 0, y: -Math.sin(half), z: 0 };
  });
  return pack({ top: 'White', front: 'Green', start: applyMoves(SOLVED, inverse(moves.map((m) => m.move))), moves, held, asAsked: { w: 1, x: 0, y: 0, z: 0 }, incomplete: false });
}
