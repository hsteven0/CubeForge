// The cube names its sides by color, always with white on top and green in front. CubeForge names them by how the
// cube is held: U is whatever is on top. This goes from one to the other.

import type { Rotation } from '../cube3d/camera.ts';
import { applyMoves, type CubeState, holdStraight, ROTATIONS, SOLVED } from '../cube/cube.ts';
import { type Color, sideColors } from '../cube/colors.ts';
import { type Face, FACES, type Vec } from '../cube/geometry.ts';
import type { Move } from '../cube/notation.ts';

/** The color of each side as the cube names them. */
const OWN: Record<Face, Color> = { U: 'White', R: 'Red', F: 'Green', D: 'Yellow', L: 'Orange', B: 'Blue' };
const NORMALS: Record<Face, Vec> = { U: [0, 1, 0], D: [0, -1, 0], R: [1, 0, 0], L: [-1, 0, 0], F: [0, 0, 1], B: [0, 0, -1] };

export interface Hold {
  /** A position as the cube reports it, as you see it. */
  state: (own: CubeState) => CubeState;
  /** The other way around. */
  back: (held: CubeState) => CubeState;
  /** What one of the cube's own turns is called now. */
  move: (own: Move) => Move;
  /** From the axes of the cube's sensor (red, blue, white) to the screen (right, up, towards you). */
  axes: Rotation;
}

export const multiply = (a: Rotation, b: Rotation): Rotation => ({
  w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
  x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
  y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
  z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
});
export const opposite = ({ w, x, y, z }: Rotation): Rotation => ({ w, x: -x, y: -y, z: -z });

/** How far a rotation turns, in degrees. */
export const angleOf = ({ w }: Rotation): number => (2 * Math.acos(Math.min(1, Math.abs(w))) * 180) / Math.PI;

/** Part of the way from one rotation to another, along the shortest way. */
export function between(a: Rotation, b: Rotation, part: number): Rotation {
  // Both signs mean the same rotation, and one of them is closer.
  const sign = a.w * b.w + a.x * b.x + a.y * b.y + a.z * b.z < 0 ? -1 : 1;
  const mix = (p: number, q: number) => p + (sign * q - p) * part;
  const [w, x, y, z] = [mix(a.w, b.w), mix(a.x, b.x), mix(a.y, b.y), mix(a.z, b.z)];
  const size = Math.hypot(w, x, y, z) || 1;
  return { w: w / size, x: x / size, y: y / size, z: z / size };
}

/** A rotation that takes x, y and z to these directions. */
function rotationTo([a, b, c]: readonly [Vec, Vec, Vec]): Rotation {
  const options = [
    { w: 1 + a[0] + b[1] + c[2], x: b[2] - c[1], y: c[0] - a[2], z: a[1] - b[0] },
    { w: b[2] - c[1], x: 1 + a[0] - b[1] - c[2], y: b[0] + a[1], z: c[0] + a[2] },
    { w: c[0] - a[2], x: b[0] + a[1], y: 1 - a[0] + b[1] - c[2], z: c[1] + b[2] },
    { w: a[1] - b[0], x: c[0] + a[2], y: c[1] + b[2], z: 1 - a[0] - b[1] + c[2] },
  ];
  const sizes = options.map(({ w, x, y, z }) => Math.hypot(w, x, y, z));
  const best = sizes.indexOf(Math.max(...sizes));
  const { w, x, y, z } = options[best];
  return { w: w / sizes[best], x: x / sizes[best], y: y / sizes[best], z: z / sizes[best] };
}

const holds = new Map<string, Hold>();

export function holdFor(top: Color, front: Color): Hold {
  const key = `${top} ${front}`;
  const known = holds.get(key);
  if (known) return known;
  const colors = sideColors(top, front);
  const ownName = (held: Face) => [...FACES].find((f) => OWN[f as Face] === colors[held]) as Face;
  const heldName = (own: Face) => [...FACES].find((f) => ownName(f as Face) === own) as Face;
  const turns = ROTATIONS.find((r) => {
    const seen = applyMoves(SOLVED, r);
    return seen[4] === ownName('U') && seen[22] === ownName('F');
  })!;
  const undo = turns.toReversed().map((m) => (m.endsWith('2') ? m : m.endsWith("'") ? m[0] : `${m}'`));
  const hold: Hold = {
    state: (own) => holdStraight(applyMoves(own, turns)),
    back: (held) => holdStraight(applyMoves(held, undo)),
    move: (own) => heldName(own[0] as Face) + own.slice(1),
    // The sensor's x points at the red side, y at blue and z at white.
    axes: rotationTo([NORMALS[heldName('R')], NORMALS[heldName('B')], NORMALS[heldName('U')]]),
  };
  holds.set(key, hold);
  return hold;
}
