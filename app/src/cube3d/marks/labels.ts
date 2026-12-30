import type { Vec } from '../../cube/geometry.ts';
import { dot } from '../camera.ts';
import type { Point, Space } from './space.ts';

/** A small dark pill with a word or a number in it. */
export function drawPill({ g, colors }: Space, text: string, [x, y]: Point, high: number, wide: number, size: number): void {
  g.beginPath();
  g.roundRect(x - wide, y - high, 2 * wide, 2 * high, high);
  g.fillStyle = colors.label;
  g.fill();
  g.fillStyle = colors.labelText;
  g.font = `750 ${size}px ${colors.font}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, x, y + high * 0.07);
}

/** The name of a side. */
export function drawName(space: Space, text: string, at: Point): void {
  const { g, colors, unit } = space;
  const high = Math.max(9, unit * 0.17);
  g.save();
  g.font = `750 ${high * 1.12}px ${colors.font}`;
  drawPill(space, text, at, high, g.measureText(text).width / 2 + high * 0.65, high * 1.12);
  g.restore();
}

const SIDE_NAMES: readonly (readonly [name: string, side: Vec])[] = [['Right', [1, 0, 0]], ['Left', [-1, 0, 0]], ['Up', [0, 1, 0]], ['Down', [0, -1, 0]], ['Front', [0, 0, 1]], ['Back', [0, 0, -1]]];
/** Seen from the side, a name would only be in the way. */
const FACING = 0.24;
/** How to draw the names of all sides in sight. */
export const sideNames = (space: Space) => SIDE_NAMES.filter(([, side]) => dot(side, space.towards) > FACING)
  .map(([name, side]) => () => drawName(space, name, space.project([side[0] * space.outside, side[1] * space.outside, side[2] * space.outside])));
