// From places on the cube to places on screen, the same way the cube itself is drawn.

import { rotate, type Vec } from '../../cube/geometry.ts';
import { camera, dot, viewOf } from '../camera.ts';
import { SPACING } from '../gloss/shape.ts';
import { eased } from '../painter.ts';
import { GLOSSY, STYLES } from '../styles.ts';
import type { Seen } from '../CubeView.ts';

export type Point = readonly [x: number, y: number];
export type Place = (v: Vec) => Vec;
export const stay: Place = (v) => v;

/** The colors of everything drawn over the cube. */
export interface MarkColors { accent: string; line: string; edge: string; label: string; labelText: string; glassLow: readonly number[]; glassHigh: readonly number[]; shadow: readonly number[]; font: string }

export interface Space {
  g: CanvasRenderingContext2D;
  colors: MarkColors;
  /** Pixels of the screen for each one of the page. */
  density: number;
  width: number;
  height: number;
  project: (v: Vec) => Point;
  /** From the cube to whoever looks at it. */
  towards: Vec;
  distance: number;
  /** One unit of the cube in the middle of the picture, in pixels. */
  unit: number;
  /** From one piece to the next, and how far out things are drawn so that they lie on the cube. */
  spacing: number;
  outside: number;
  /** Half the width of a piece and how round it is, which is different for every style. */
  piece: { half: number; round: number };
  turn: Seen['turn'];
  /** How far the turn on screen has come, in radians. */
  turned: number;
  /** Someone looking from here sees this side. */
  sees: (side: Vec) => boolean;
}

const CLASSIC = { spacing: 0.88, half: 0.455 };

export function spaceOf({ angle, width, height, density, turn, style }: Seen, g: CanvasRenderingContext2D, colors: MarkColors): Space {
  const { towards, distance, zoom } = viewOf(angle, width, height);
  const { project } = camera(angle, width, height);
  const isClassic = style === 'classic';
  const { half, radius } = style === 'classic' ? { half: CLASSIC.half, radius: 0 } : STYLES[style] ?? GLOSSY;
  const spacing = isClassic ? CLASSIC.spacing : SPACING;
  const outside = spacing + 0.462;
  return {
    g, colors, density, width, height, project, towards, distance, unit: zoom / distance, spacing, outside, piece: { half, round: radius }, turn,
    turned: turn ? turn.quarters * (Math.PI / 2) * eased(turn.done) : 0,
    sees: (side) => dot(side, towards) * distance > outside * 1.02,
  };
}

/** Along with a turn of the whole cube, or of the layer this place is in. */
export const alongWhole = ({ turn, turned }: Space): Place => (turn?.layers.length === 3 ? (v) => rotate(v, turn.axis, turned) : stay);
export const alongLayer = ({ turn, turned }: Space, cubie: Vec): Place => (turn?.layers.includes(cubie[turn.axis]) ? (v) => rotate(v, turn.axis, turned) : stay);

export const axisOf = (side: Vec) => side.findIndex((v) => Math.abs(v) > 0.5);
/** A point from its numbers along three axes, the given one first. */
export function vecFrom(axis: number, a: number, b: number, c: number): Vec {
  const v = [0, 0, 0];
  v[axis] = a;
  v[(axis + 1) % 3] = b;
  v[(axis + 2) % 3] = c;
  return v as unknown as Vec;
}
export const mixed = (a: Vec, b: Vec, part: number): Vec => [a[0] + (b[0] - a[0]) * part, a[1] + (b[1] - a[1]) * part, a[2] + (b[2] - a[2]) * part];
export const lengthOf = (a: Vec, b: Vec) => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
export const crossed = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

export function trace(g: CanvasRenderingContext2D, points: readonly Point[], isClosed = false): void {
  g.beginPath();
  points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  if (isClosed) g.closePath();
}

/** Any point on a line through several ones, from its beginning. */
export function walker(path: readonly Vec[]): { length: number; at: (way: number) => Vec; ways: readonly number[] } {
  const ways = [0];
  for (let i = 1; i < path.length; i++) ways.push(ways[i - 1] + lengthOf(path[i - 1], path[i]));
  const length = ways.at(-1)!;
  return {
    length, ways,
    at(way) {
      const x = Math.max(0, Math.min(length, way));
      let i = 1;
      while (i < ways.length - 1 && ways[i] < x) i++;
      return mixed(path[i - 1], path[i], (x - ways[i - 1]) / (ways[i] - ways[i - 1]));
    },
  };
}
export const withAlpha = (rgb: readonly number[], alpha: number) => `rgb(${rgb.join(' ')} / ${alpha})`;
