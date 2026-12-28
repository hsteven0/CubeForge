// Which color each side shows, from how the cube is held. This only affects drawing.

import type { Face } from './geometry.ts';

export const COLORS = ['White', 'Yellow', 'Red', 'Orange', 'Blue', 'Green'] as const;
export type Color = (typeof COLORS)[number];
export type SideColors = Record<Face, Color>;

const OPPOSITE: Record<Color, Color> = {
  White: 'Yellow', Yellow: 'White', Red: 'Orange', Orange: 'Red', Blue: 'Green', Green: 'Blue',
};
/** Going around the cube to the right, seen from above, with this color on top. */
const AROUND: Record<Color, Color[]> = {
  White: ['Green', 'Red', 'Blue', 'Orange'], Yellow: ['Green', 'Orange', 'Blue', 'Red'],
  Green: ['Yellow', 'Red', 'White', 'Orange'], Blue: ['White', 'Red', 'Yellow', 'Orange'],
  Red: ['Green', 'Yellow', 'Blue', 'White'], Orange: ['Green', 'White', 'Blue', 'Yellow'],
};

export const isSideOf = (top: Color, front: Color) => AROUND[top].includes(front);

export function sideColors(top: Color, front: Color): SideColors {
  const around = AROUND[top];
  const right = around[(around.indexOf(front) + 1) % 4];
  return { U: top, D: OPPOSITE[top], F: front, B: OPPOSITE[front], R: right, L: OPPOSITE[right] };
}

/** Keeps the front color when it still fits next to the new top. */
export const frontFor = (top: Color, front: Color): Color =>
  isSideOf(top, front) ? front : (['Green', 'Red', 'White'] as const).find((c) => isSideOf(top, c))!;
