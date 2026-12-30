// A big round arrow on the side that turns. Seen straight on, it says what clockwise means.

import { turnOf } from '../../cube/cube.ts';
import type { Vec } from '../../cube/geometry.ts';
import { dot } from '../camera.ts';
import type { RoundArrow } from './marks.ts';
import { crossed, type Point, type Space, trace, vecFrom } from './space.ts';

/** Three quarters of a circle, in radians, with its tip. The body goes from one radius to the other. */
const ARROW = { long: Math.PI * 1.5, tip: 0.46, inner: 0.74, outer: 1.06, wing: 0.19 };
const STEPS = 40;
/** Someone has to look at the side, not along it. */
const FACING = 0.2;

export function drawRoundArrow(space: Space, { move, drawn, strength, isDone }: RoundArrow): void {
  const { g, colors, project, unit, outside, towards, turn, turned } = space;
  const { axis, layers, quarters } = turnOf(move);
  const side = vecFrom(axis, layers[0], 0, 0);
  if (dot(side, towards) < FACING || strength <= 0) return;
  const long = ARROW.long * drawn;
  if (long <= 0.14) return;
  const up: Vec = axis === 1 ? [0, 0, -1] : [0, 1, 0];
  const right = crossed(up, side);
  // Clockwise, for someone who looks straight at the side.
  const way = quarters * layers[0] < 0 ? 1 : -1;
  const along = way * (turn ? Math.abs(turned) : isDone ? Math.PI / 2 : 0);
  const at = (angle: number, radius: number): Point => {
    const [c, s] = [radius * Math.cos(way * angle + along), radius * Math.sin(way * angle + along)];
    return project([0, 1, 2].map((i) => up[i] * c + right[i] * s + side[i] * (outside + 0.02)) as unknown as Vec);
  };
  const body = Math.max(0, long - ARROW.tip);
  const { inner, outer, wing } = ARROW;
  const steps = Array.from({ length: STEPS + 1 }, (_, i) => (body * i) / STEPS);
  g.save();
  g.globalAlpha = strength;
  g.lineJoin = g.lineCap = 'round';
  trace(g, [...steps.map((a) => at(a, outer)), at(body, outer + wing), at(long + 0.05, (inner + outer) / 2), at(body, inner - wing), ...steps.toReversed().map((a) => at(a, inner))], true);
  g.fillStyle = colors.accent;
  g.fill();
  g.strokeStyle = colors.edge;
  g.lineWidth = unit * 0.03;
  g.stroke();
  g.restore();
}
