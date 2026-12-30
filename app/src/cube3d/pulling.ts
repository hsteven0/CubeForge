// Turning a layer by pulling on a sticker: which sticker is under the mouse, which layer a direction means, and how far it has come.

import type { Vec } from '../cube/geometry.ts';
import { turnOf } from '../cube/cube.ts';
import type { Move } from '../cube/notation.ts';
import { add, type Angle, camera, viewOf } from './camera.ts';

/** How far the stickers are from the middle of the cube, and how far one piece is from the next. */
const SURFACE = 1.37;
const PIECE = 0.909;
/** So many pixels show which direction someone means. */
export const DIRECTION_SHOWS = 7;
/** A sticker goes this far along its circle, in units of the cube, for a radius that feels right on every piece. */
const QUARTER = (1.35 * Math.PI) / 2;

type Point = readonly [x: number, y: number];
export interface Screen { angle: Angle; width: number; height: number }

/** A sticker someone took hold of. */
export interface Grip {
  cubie: Vec;
  /** Which way the sticker points, along this axis. */
  side: Vec;
  axis: number;
  /** Where exactly it was taken. */
  at: Vec;
}

const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const along = (axis: number, n: number): Vec => [axis === 0 ? n : 0, axis === 1 ? n : 0, axis === 2 ? n : 0];

/** The sticker at this point of the screen, or null next to the cube. */
export function gripAt({ angle, width, height }: Screen, [x, y]: Point): Grip | null {
  const { towards, right, up, distance, zoom } = viewOf(angle, width, height);
  const eye = add([0, 0, 0], towards, distance);
  const ray = add(add([-towards[0], -towards[1], -towards[2]], right, (x - width / 2) / zoom), up, -(y - height / 2) / zoom);
  let nearest: (Grip & { depth: number }) | null = null;
  for (let axis = 0; axis < 3; axis++) {
    if (Math.abs(ray[axis]) < 1e-6) continue;
    const sign = -Math.sign(ray[axis]);
    const depth = (sign * SURFACE - eye[axis]) / ray[axis];
    const at = add(eye, ray, depth);
    if (depth <= 0 || at.some((v, i) => i !== axis && Math.abs(v) > SURFACE) || (nearest && depth >= nearest.depth)) continue;
    const cubie = at.map((v, i) => (i === axis ? sign : Math.max(-1, Math.min(1, Math.round(v / PIECE))) || 0)) as unknown as Vec;
    nearest = { cubie, side: along(axis, sign), axis, at, depth };
  }
  return nearest;
}

export const isSameGrip = (a: Grip | null, b: Grip | null) => a === b || (a !== null && b !== null && a.axis === b.axis && a.cubie.join() === b.cubie.join());

/** What can be turned. In beginner mode that's only the six sides, and the whole cube while the top stays on top. */
export type Allowed = 'everything' | 'beginner';
const LETTERS = { everything: 'RLUDFBMESxyz', beginner: 'RLUDFBy' };

/** A layer, or the whole cube, that goes along when a sticker is pulled in one direction. */
export interface Layer {
  letter: string;
  axis: number;
  layers: readonly number[];
  /** Quarter turns in that direction, 1 or -1. */
  quarters: number;
}

/** A center takes the whole cube along. Null when nothing may turn that way. */
export function layerFor({ cubie, side, axis: own }: Grip, direction: Vec, allowed: Allowed): Layer | null {
  const around = cross(side, direction);
  const axis = around.findIndex((v) => Math.abs(v) > 0.5);
  const isCenter = cubie.every((v, i) => i === own || v === 0);
  const layers = isCenter ? [-1, 0, 1] : [cubie[axis]];
  const letter = [...LETTERS[allowed]].find((l) => {
    const turn = turnOf(l);
    return turn.axis === axis && turn.layers.join() === layers.join();
  });
  return letter ? { letter, axis, layers, quarters: Math.sign(around[axis]) } : null;
}

export const moveOf = ({ letter }: Layer, quarters: number): Move => (turnOf(letter).quarters === quarters ? letter : `${letter}'`);

/** The four ways along its side. */
export const directionsOf = ({ axis }: Grip): Vec[] => [0, 1, 2].filter((i) => i !== axis).flatMap((i) => [along(i, 1), along(i, -1)]);

/** Which way a sticker goes on screen, and how many pixels that is for one unit of the cube. */
interface Way { direction: Vec; x: number; y: number; pixels: number }

/** The direction that fits best to a movement of the mouse. */
export function wayFor({ angle, width, height }: Screen, grip: Grip, dx: number, dy: number): Way | null {
  const { project } = camera(angle, width, height);
  const STEP = 0.4;
  const [fromX, fromY] = project(grip.at);
  let best: (Way & { fits: number }) | null = null;
  for (const direction of directionsOf(grip)) {
    const [toX, toY] = project(add(grip.at, direction, STEP));
    const [x, y] = [toX - fromX, toY - fromY];
    const length = Math.hypot(x, y);
    // Seen almost from its edge, so nobody could mean it.
    if (length < 2) continue;
    const fits = (dx * x + dy * y) / length / Math.hypot(dx, dy);
    if (!best || fits > best.fits) best = { direction, x: x / length, y: y / length, pixels: length / STEP, fits };
  }
  return best;
}

/** How much of a quarter turn a movement is. Below 0 it's the other way round. */
export const partOf = ({ x, y, pixels }: Way, dx: number, dy: number) => Math.max(-1, Math.min(1, (dx * x + dy * y) / pixels / QUARTER));

/** Enough to finish the turn: far enough, or with a quick flick. `speed` is in quarter turns for each ms. */
export const isEnough = (part: number, speed: number) => part > 0.42 || (part > 0.08 && speed > 0.0022);

/** A turn starts and ends softly. This is when it's at this part of the way, from 0 to 1. */
export const timeOf = (part: number) => 0.5 - Math.sin(Math.asin(1 - 2 * Math.max(0, Math.min(1, part))) / 3);

/** Small arrows around a sticker, as lines on screen, for every way it can go. */
export function arrowsAround({ angle, width, height }: Screen, grip: Grip, allowed: Allowed): string[] {
  const { project } = camera(angle, width, height);
  const middle = grip.cubie.map((v, i) => (i === grip.axis ? v * (SURFACE + 0.03) : v * PIECE)) as unknown as Vec;
  return directionsOf(grip).filter((d) => layerFor(grip, d, allowed)).map((direction) => {
    const beside = cross(grip.side, direction);
    return ([[0.23, 0.13], [0.36, 0], [0.23, -0.13]] as const)
      .map(([ahead, aside]) => project(add(add(middle, direction, ahead), beside, aside)).map((n) => n.toFixed(1)).join()).join(' ');
  });
}
