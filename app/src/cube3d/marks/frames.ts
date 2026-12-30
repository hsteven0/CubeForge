// The flat frames of the last layer, the lines around stickers, and the arrows of the edges that just moved.

import { type CubeState, pieceAt } from '../../cube/cube.ts';
import { PLACES, type Vec } from '../../cube/geometry.ts';
import { nameOf } from '../painter.ts';
import type { FlatFrame, SideFrame } from './marks.ts';
import { drawName } from './labels.ts';
import { alongLayer, alongWhole, axisOf, mixed, lengthOf, type Place, type Point, type Space, stay, trace, vecFrom } from './space.ts';

/** How round the corners of a frame are. */
const ROUND = 0.13;

/** The lines around places that lie next to each other, in units of a piece. */
function outlineOf(places: readonly Vec[], side: Vec): Vec[][] {
  const axis = axisOf(side);
  const [b, c] = [(axis + 1) % 3, (axis + 2) % 3];
  const isIn = (p: Vec, x: number, y: number) => places.some((q) => q[b] === p[b] + x && q[c] === p[c] + y);
  const keyOf = (v: Vec) => v.map((n) => n.toFixed(1)).join();
  const next = new Map<string, readonly [Vec, Vec]>();
  for (const p of places) for (const [x, y] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
    if (isIn(p, x, y)) continue;
    const end = (z: number) => vecFrom(axis, side[axis], p[b] + x * 0.5 - y * 0.5 * z, p[c] + y * 0.5 + x * 0.5 * z);
    next.set(keyOf(end(-1)), [end(-1), end(1)]);
  }
  const lines: Vec[][] = [];
  while (next.size) {
    const line: Vec[] = [];
    let [key] = next.keys();
    for (let part = next.get(key); part; part = next.get(key)) {
      next.delete(key);
      line.push(part[0]);
      key = keyOf(part[1]);
    }
    lines.push(line);
  }
  return lines;
}

/** A line with round corners around these places, a little above the cube. */
function traceAround({ g, project, spacing, outside }: Space, places: readonly Vec[], side: Vec, place: Place, above: number): void {
  const axis = axisOf(side);
  g.beginPath();
  for (const line of outlineOf(places, side)) {
    const points = line.map((v) => vecFrom(axis, Math.sign(side[axis]) * (outside + above), v[(axis + 1) % 3] * spacing, v[(axis + 2) % 3] * spacing));
    points.forEach((corner, i) => {
      const before = points[(i + points.length - 1) % points.length];
      const after = points[(i + 1) % points.length];
      const [from, over, to] = [mixed(corner, before, Math.min(0.5, ROUND / lengthOf(corner, before))), corner, mixed(corner, after, Math.min(0.5, ROUND / lengthOf(corner, after)))].map((v) => project(place(v)));
      if (i) g.lineTo(...from);
      else g.moveTo(...from);
      g.quadraticCurveTo(...over, ...to);
    });
    g.closePath();
  }
}

/** The light around lines that fit. */
function shine({ g, colors, density }: Space, size: number): void {
  g.shadowColor = colors.accent;
  g.shadowBlur = size * density;
}

export function drawFlatFrame(space: Space, { side, places, fits }: FlatFrame): void {
  if (!space.sees(side)) return;
  const { g, colors, unit } = space;
  const axis = axisOf(side);
  g.save();
  g.lineJoin = 'round';
  // The middle of the cube may be named instead of the center on that side.
  traceAround(space, places.map((p) => vecFrom(axis, side[axis], p[(axis + 1) % 3], p[(axis + 2) % 3])), side, stay, 0.03);
  g.strokeStyle = colors.edge;
  g.lineWidth = unit * 0.135;
  g.stroke();
  if (fits) {
    shine(space, unit * 0.35);
    g.strokeStyle = colors.accent;
    g.lineWidth = unit * 0.09;
  } else {
    g.strokeStyle = colors.line;
    g.lineWidth = unit * 0.08;
    g.setLineDash([unit * 0.2, unit * 0.14]);
  }
  g.stroke();
  g.restore();
}

interface Line { color: string; isStriped: boolean; shines: boolean }

/** Edges you can really see are bright, the ones behind the cube are faint. */
function drawAroundSide(space: Space, side: Vec, place: Place, above: number, { color, isStriped, shines }: Line): void {
  const { g, colors, project, unit, spacing, outside, sees } = space;
  const axis = axisOf(side);
  const reach = 1.5 * spacing + 0.03;
  const corner = (x: number, y: number) => project(place(vecFrom(axis, side[axis] * (outside + above), x * reach, y * reach)));
  const isSeen = sees(place(side));
  const next = (b: number, c: number) => isSeen || sees(place(vecFrom(axis, 0, b, c)));
  const edges: { from: Point; to: Point; isNear: boolean }[] = [
    { from: corner(-1, -1), to: corner(1, -1), isNear: next(0, -1) }, { from: corner(1, -1), to: corner(1, 1), isNear: next(1, 0) },
    { from: corner(1, 1), to: corner(-1, 1), isNear: next(0, 1) }, { from: corner(-1, 1), to: corner(-1, -1), isNear: next(-1, 0) },
  ];
  const wide = unit * 0.085;
  g.save();
  for (const isNear of [false, true]) {
    const lines = edges.filter((e) => e.isNear === isNear);
    if (!lines.length) continue;
    const draw = () => {
      g.beginPath();
      for (const { from, to } of lines) {
        g.moveTo(...from);
        g.lineTo(...to);
      }
      g.stroke();
    };
    g.globalAlpha = isNear ? 1 : 0.3;
    g.setLineDash([]);
    if (shines && isNear) shine(space, unit * 0.32);
    g.strokeStyle = colors.edge;
    g.lineWidth = wide * 1.6;
    g.lineCap = 'round';
    draw();
    g.shadowColor = 'transparent';
    g.lineCap = isStriped ? 'butt' : 'round';
    g.strokeStyle = color;
    g.lineWidth = wide;
    if (isStriped) g.setLineDash([unit * 0.2, unit * 0.14]);
    draw();
  }
  g.restore();
}

/** Returns the name to draw on top of everything else, if there is one. */
export function drawSideFrame(space: Space, frame: SideFrame, state: CubeState): (() => void) | null {
  const { colors, project, unit, outside } = space;
  const nameAt = (at: Vec) => {
    const [x, y] = project(at);
    return () => drawName(space, frame.name, [x, y - unit * 0.24]);
  };
  if (frame.kind === 'place') {
    const { side, fits } = frame;
    drawAroundSide(space, side, stay, 0.03, { color: fits ? colors.accent : colors.line, isStriped: !fits, shines: fits });
    return nameAt([side[0] * outside, outside, side[2] * outside]);
  }
  const side = PLACES.find(({ cubie, normal }, i) => state[i] === frame.center && cubie.join() === normal.join())!.normal;
  const place = alongWhole(space);
  drawAroundSide(space, side, place, 0.012, { color: colors.accent, isStriped: false, shines: true });
  return space.sees(place(side)) ? null : nameAt(place([side[0] * outside, outside, side[2] * outside]));
}

/** A line around stickers next to each other. It goes along with their layer. */
export function drawOutline(space: Space, stickers: readonly (readonly [piece: string, sticker: string])[], state: CubeState): void {
  const { g, colors, unit } = space;
  const found = stickers.map(([piece, sticker]) => PLACES.find(({ cubie }, i) => state[i] === sticker && nameOf(pieceAt(state, cubie)) === piece)!);
  const { cubie, normal } = found[0];
  const place = alongLayer(space, cubie);
  if (!space.sees(place(normal))) return;
  g.save();
  g.lineJoin = 'round';
  traceAround(space, found.map((f) => f.cubie), normal, place, 0.012);
  shine(space, unit * 0.3);
  g.strokeStyle = colors.edge;
  g.lineWidth = unit * 0.13;
  g.stroke();
  g.strokeStyle = colors.accent;
  g.lineWidth = unit * 0.075;
  g.stroke();
  g.restore();
}

/** The way edges of the top just went. */
export function drawWent({ g, colors, project, unit, spacing, outside }: Space, went: readonly (readonly [Vec, Vec])[]): void {
  const at = (x: number, z: number) => project([x * spacing, outside + 0.03, z * spacing]);
  g.save();
  g.lineCap = g.lineJoin = 'round';
  for (const [color, wide] of [[colors.label, unit * 0.21], [colors.line, unit * 0.1]] as const) {
    g.strokeStyle = g.fillStyle = color;
    g.lineWidth = wide;
    for (const [from, to] of went) {
      const [dx, dz] = [to[0] - from[0], to[2] - from[2]];
      const length = Math.hypot(dx, dz);
      const [x, z] = [dx / length, dz / length];
      const on = (way: number, aside = 0) => at(from[0] + x * way - z * aside, from[2] + z * way + x * aside);
      const end = length * 0.93;
      trace(g, [on(length * 0.1), on(end - 0.2)]);
      g.stroke();
      trace(g, [on(end), on(end - 0.36, 0.23), on(end - 0.36, -0.23)], true);
      g.fill();
      g.stroke();
    }
  }
  g.restore();
}

/** How far out from its middle a line around one sticker is. */
const RING = 0.425;
/** Thin lines around single stickers, only on the sides in sight. */
export function drawRings(space: Space, rings: readonly { cubie: Vec; side: Vec }[], strength: number): void {
  const { g, colors, project, unit, spacing, outside } = space;
  g.save();
  g.lineJoin = 'round';
  g.globalAlpha = strength;
  g.strokeStyle = colors.accent;
  g.lineWidth = unit * 0.038;
  shine(space, unit * 0.16);
  for (const { cubie, side } of rings) {
    const place = alongLayer(space, cubie);
    if (!space.sees(place(side))) continue;
    const axis = axisOf(side);
    const [b, c] = [cubie[(axis + 1) % 3] * spacing, cubie[(axis + 2) % 3] * spacing];
    trace(g, [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([x, y]) => project(place(vecFrom(axis, side[axis] * (outside + 0.012), b + x * RING, c + y * RING)))), true);
    g.stroke();
  }
  g.restore();
}
