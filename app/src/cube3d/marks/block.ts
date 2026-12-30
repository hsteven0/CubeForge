// The place a piece goes to: the outline of the whole block in black and white. It shows through the cube, so it can be seen from every
// side. The edges at its back are fainter, so it reads as a block.

import { rotate, type Vec } from '../../cube/geometry.ts';
import { add, dot } from '../camera.ts';
import { type Place, type Space, stay, trace, vecFrom, walker } from './space.ts';

const STRIPES = 4;

/** `at` is where the block is once the turn on screen is done. */
export function drawBlock(space: Space, at: Vec, given = 1): void {
  const { g, colors, project, unit, spacing, towards, distance, turn, turned, piece: { half, round } } = space;
  let place: Place = stay;
  let strength = given;
  if (turn?.layers.length === 3) {
    // It goes along with the whole cube, and is gone in the middle, where it would only confuse.
    const from = turn.isPulled ? 0 : turn.quarters * (Math.PI / 2);
    place = (v) => rotate(v, turn.axis, turned - from);
    strength *= Math.max(0, 1 - turn.done / 0.18, (turn.done - 0.75) / 0.25);
  }
  if (strength <= 0) return;
  // It lies right on the piece, on its rounded edges: how far out an edge is, a corner, and where the edge starts to bend.
  const edge = half - round * 0.293;
  const corner = half - round * 0.423;
  const bend = half - round;
  const middle: Vec = [at[0] * spacing, at[1] * spacing, at[2] * spacing];
  const eye: Vec = [towards[0] * distance, towards[1] * distance, towards[2] * distance];
  const onBlock = (v: Vec) => place(add(middle, v));
  const faces = (axis: number, sign: number) => {
    const out = vecFrom(axis, sign * half, 0, 0);
    return dot(place(out), add(eye, onBlock(out), -1)) > 0;
  };
  const lines: { points: Vec[]; isNear: boolean }[] = [];
  for (let axis = 0; axis < 3; axis++) for (const x of [-1, 1]) for (const y of [-1, 1]) {
    const point = (along: number, out: number) => onBlock(vecFrom(axis, along, x * out, y * out));
    const between = [bend + (corner - bend) * 0.5, (edge + corner) / 2 + 0.004] as const;
    lines.push({
      points: round
        ? [point(-corner, corner), point(-between[0], between[1]), point(-bend, edge), point(bend, edge), point(...between), point(corner, corner)]
        : [point(-corner, corner), point(corner, corner)],
      isNear: faces((axis + 1) % 3, x) || faces((axis + 2) % 3, y),
    });
  }
  g.save();
  g.lineCap = 'round';
  for (const isNear of [false, true]) {
    g.globalAlpha = strength * (isNear ? 1 : 0.42);
    // The sides facing you are a little darker, so the outline stands out on every color.
    if (isNear) for (let axis = 0; axis < 3; axis++) for (const sign of [-1, 1]) if (faces(axis, sign)) {
      trace(g, [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([x, y]) => project(onBlock(vecFrom(axis, sign * corner, x * corner, y * corner)))), true);
      g.save();
      g.globalAlpha *= 0.2;
      g.fillStyle = colors.edge;
      g.fill();
      g.restore();
    }
    const drawn = lines.filter((l) => l.isNear === isNear);
    g.strokeStyle = colors.edge;
    g.lineWidth = unit * (isNear ? 0.085 : 0.06);
    for (const { points } of drawn) {
      trace(g, points.map(project));
      g.stroke();
    }
    g.strokeStyle = colors.line;
    g.lineWidth = unit * (isNear ? 0.05 : 0.036);
    for (const { points } of drawn) {
      const { length, at: pointAt, ways } = walker(points);
      for (let i = 0; i < STRIPES; i++) {
        const [from, to] = [(2 * i) / (2 * STRIPES - 1) + 0.018, (2 * i + 1) / (2 * STRIPES - 1) - 0.018];
        trace(g, [pointAt(from * length), ...points.filter((_, k) => ways[k] / length > from && ways[k] / length < to), pointAt(to * length)].map(project));
        g.stroke();
      }
    }
  }
  g.restore();
}
