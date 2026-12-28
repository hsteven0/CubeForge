// Works out how someone turned the whole cube in their hands, from the sensor's samples.
//
// People hold a cube tilted, wobble, peek at a side, and the sensor slowly drifts. None of that is a rotation. So it looks
// for the most likely way through all 24 ways to hold a cube, and only believes a change that was held clearly.

import type { Rotation } from '../../cube3d/camera.ts';
import { type Face, FACES, type Vec } from '../../cube/geometry.ts';
import { ROTATIONS, turnOf } from '../../cube/cube.ts';
import type { Move } from '../../cube/notation.ts';
import { between, multiply, opposite } from '../hold.ts';

export type Sample = Rotation & { time: number };

const DEGREES = 180 / Math.PI;
const STRAIGHT: Rotation = { w: 1, x: 0, y: 0, z: 0 };

/** The rotation of one move like y or x2. */
function rotationOf(move: Move): Rotation {
  const { axis, quarters } = turnOf(move);
  const half = (quarters * Math.PI) / 4;
  const v = [0, 0, 0];
  v[axis] = Math.sin(half);
  return { w: Math.cos(half), x: v[0], y: v[1], z: v[2] };
}
/** All 24 ways to hold a cube. The first one is as asked. */
const WAYS = ROTATIONS.map((moves) => ({ moves, turned: moves.reduce((all, m) => multiply(rotationOf(m), all), STRAIGHT) }));

/** How far two rotations are apart, in degrees. */
const apart = (a: Rotation, b: Rotation) =>
  2 * Math.acos(Math.min(1, Math.abs(a.w * b.w + a.x * b.x + a.y * b.y + a.z * b.z))) * DEGREES;
const nearest = (r: Rotation) => WAYS.reduce((best, way, i) => (apart(way.turned, r) < apart(WAYS[best].turned, r) ? i : best), 0);

/** STEP[a][b] is the way after holding it like a and then rotating like b. */
const after = (a: number, b: number) => nearest(multiply(WAYS[b].turned, WAYS[a].turned));
/** The rotations that lead from one way to another. */
const BETWEEN: Move[][][] = WAYS.map((_, a) => WAYS.map((__, b) => [...WAYS[WAYS.findIndex((___, r) => after(a, r) === b)].moves]));
export const rotationsBetween = (from: number, to: number): readonly Move[] => BETWEEN[from][to];

const NORMALS: Record<Face, Vec> = { U: [0, 1, 0], D: [0, -1, 0], R: [1, 0, 0], L: [-1, 0, 0], F: [0, 0, 1], B: [0, 0, -1] };
/** NAMES[way][side] is what the hands call a side of the cube, when it is held that way. */
const NAMES: Record<string, Face>[] = WAYS.map(({ turned }) => Object.fromEntries([...FACES].map((face) => {
  const [x, y, z] = NORMALS[face as Face];
  const p = multiply(multiply(turned, { w: 0, x, y, z }), opposite(turned));
  return [face, [...FACES].find((f) => { const n = NORMALS[f as Face]; return n[0] * p.x + n[1] * p.y + n[2] * p.z > 0.9; }) as Face];
})));
export const asHandsSaw = (move: Move, way: number): Move => NAMES[way][move[0]] + move.slice(1);

/** Someone who holds it like this, give or take this many degrees, isn't rotating it. */
const CLEAR = 32;
/** While following drift, anything further off is not used. */
const USABLE = 35;
/** How much of what is left over counts as drift with each sample. Together that follows within about 4 seconds. */
const DRIFT = 0.025;
/** Costs of the most likely way: how much a wobble costs, and how much every change does. */
const WOBBLE = 18;
const CHANGE = 12;
/** A change has to be held for this many samples. */
const HELD = 2;
/** Less than this many degrees between two samples means the cube was still, and not just passing by. */
const STILL = 20;

/** The average of rotations that are close together, or null when they aren't. */
export function average(all: readonly Rotation[], furthest = 35): Rotation | null {
  if (!all.length) return null;
  const sum = { w: 0, x: 0, y: 0, z: 0 };
  for (const r of all) {
    const sign = r.w * all[0].w + r.x * all[0].x + r.y * all[0].y + r.z * all[0].z < 0 ? -1 : 1;
    sum.w += sign * r.w; sum.x += sign * r.x; sum.y += sign * r.y; sum.z += sign * r.z;
  }
  const size = Math.hypot(sum.w, sum.x, sum.y, sum.z);
  if (!size) return null;
  const mean = { w: sum.w / size, x: sum.x / size, y: sum.y / size, z: sum.z / size };
  return all.every((r) => apart(r, mean) <= furthest) ? mean : null;
}

/**
 * How the cube was held at each of these times, as a number for the functions above. `asAsked` is how it was held while
 * following the scramble. Without it, rotations are only looked for when it still was held like that at the start.
 */
export function waysHeld(samples: readonly Sample[], times: readonly number[], asAsked: Rotation | null): number[] {
  if (!samples.length) return times.map(() => 0);
  // Without that, a rotation at the start could just as well be drift. Then nothing after it is certain either.
  const start = asAsked ?? (apart(samples[0], STRAIGHT) < CLEAR ? STRAIGHT : null);
  if (!start) return times.map(() => 0);

  // First roughly along the samples, to learn how the cube is tilted and how the sensor drifts.
  const offsets: Rotation[] = [];
  let offset = start;
  let way = 0;
  let next = { way: 0, count: 0 };
  const seen = (sample: Rotation, by = offset) => multiply(opposite(by), sample);
  for (const sample of samples) {
    const now = seen(sample);
    const best = nearest(now);
    next = best !== way && apart(WAYS[best].turned, now) < 32 ? { way: best, count: next.way === best ? next.count + 1 : 1 } : { way, count: 0 };
    if (next.count > HELD) way = next.way;
    if (apart(WAYS[way].turned, now) < USABLE) offset = between(offset, multiply(sample, opposite(WAYS[way].turned)), DRIFT);
    offsets.push(offset);
  }

  // Then the most likely way through all of them.
  const off = samples.map((sample, i) => WAYS.map((w) => apart(w.turned, seen(sample, offsets[i]))));
  let costs = WAYS.map((_, w) => (w ? CHANGE : 0) + cost(off[0][w]));
  const cameFrom: number[][] = [];
  for (let i = 1; i < samples.length; i++) {
    const cheapest = costs.indexOf(Math.min(...costs));
    const from = costs.map((c, w) => (c <= costs[cheapest] + CHANGE ? w : cheapest));
    cameFrom.push(from);
    costs = costs.map((c, w) => Math.min(c, costs[cheapest] + CHANGE) + cost(off[i][w]));
  }
  const path = [costs.indexOf(Math.min(...costs))];
  for (let i = cameFrom.length - 1; i >= 0; i--) path.unshift(cameFrom[i][path[0]]);

  // And only what was held clearly.
  for (let from = 0; from < path.length;) {
    let to = from;
    while (to < path.length && path[to] === path[from]) to++;
    const angles = off.slice(from, to).map((o) => o[path[from]]).toSorted((a, b) => a - b);
    const before = from ? path[from - 1] : 0;
    const wasStill = samples.slice(from + 1, to).some((s, i) => apart(s, samples[from + i]) < STILL);
    if (path[from] !== before && (!wasStill || angles[angles.length >> 1] > CLEAR)) path.fill(before, from, to);
    from = to;
  }
  return times.map((time) => {
    let i = samples.findIndex((s) => s.time > time);
    if (i < 0) i = samples.length;
    // Halfway between two samples it changes over.
    const [a, b] = [Math.max(0, i - 1), Math.min(samples.length - 1, i)];
    return path[time - samples[a].time <= samples[b].time - time ? a : b];
  });
}

const cost = (degrees: number) => Math.min(90, degrees) ** 2 / (2 * WOBBLE ** 2);
