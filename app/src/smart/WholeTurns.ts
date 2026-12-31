// Sees when someone turns their whole cube, with the motion sensor. Sides are never named by it. It only says that a turn the guide is waiting
// for was made, and when it says nothing clear, the next turn of a side decides like it always did.

import type { Rotation } from '../cube3d/camera.ts';
import type { Color } from '../cube/colors.ts';
import type { CubeState } from '../cube/cube.ts';
import { angleOf, multiply, opposite } from './hold.ts';
import type { SmartCube } from './SmartCube.ts';

/** So close to a turn it counts, in degrees. A cube also wobbles by up to this much while its sides are turned. */
const CLOSE = 30;
/** Tilted further than this in the meantime, in degrees, it isn't clear any more how far it was turned. */
const MOST_TILT = 50;

/** In degrees around the side on top. */
const WHOLE = { y: -90, "y'": 90, y2: 180 } as const;
/** Where each side points for the sensor: x at red, y at blue and z at white. */
const POINTS: Record<Color, readonly [x: number, y: number, z: number]> = {
  Red: [1, 0, 0], Orange: [-1, 0, 0], Blue: [0, 1, 0], Green: [0, -1, 0], White: [0, 0, 1], Yellow: [0, 0, -1],
};
export type WholeTurn = keyof typeof WHOLE;

/** The sensor after this turn, when the cube isn't tilted in between. */
export function turnedBy(sensor: Rotation, turn: WholeTurn, part = 1, top: Color = 'Yellow'): Rotation {
  const half = (WHOLE[turn] * part * Math.PI) / 360;
  const [x, y, z] = POINTS[top].map((v) => v * Math.sin(half));
  return multiply(sensor, { w: Math.cos(half), x, y, z });
}

/** Which turn of the whole cube is between two moments, or null when it's none of them. How it was held doesn't matter. */
export function wholeTurnBetween(from: Rotation, to: Rotation, top: Color = 'Yellow'): WholeTurn | null {
  const { w, x, y, z } = multiply(opposite(from), to);
  const [a, b, c] = POINTS[top];
  const around = x * a + y * b + z * c;
  if (angleOf({ w: Math.hypot(w, around), x: 0, y: 0, z: 0 }) > MOST_TILT) return null;
  const angle = (Math.atan2(around, w) * 360) / Math.PI;
  const isNear = (turn: WholeTurn) => Math.abs(((((angle - WHOLE[turn] + 180) % 360) + 360) % 360) - 180) <= CLOSE;
  return (Object.keys(WHOLE) as WholeTurn[]).find(isNear) ?? null;
}

/** A guide, or whatever else can wait for a turn of the whole cube. */
export interface WaitsForTurn {
  readonly status: { readonly turning: unknown };
  readonly position: CubeState;
  /** The one it waits for now. */
  readonly wholeTurn: string | null;
  turn(move: WholeTurn): void;
}

/**
 * While the guide waits for a turn of the whole cube, it counts as soon as the sensor sees it. That's compared with how the cube was held at the
 * last turn of a side, so slow drift doesn't add up. `top` is the color on top. Returns how to stop.
 */
export function watchWholeTurns(cube: SmartCube, guide: () => WaitsForTurn | null, isIgnored: () => boolean = () => false, top: () => Color = () => 'Yellow'): () => void {
  /** What the sensor said then. Null until it says something. */
  let from = cube.position ? cube.sensor : null;
  /** The cube on screen at that time. Null while a turn that belongs to the real cube is still on its way there. */
  let shown: CubeState | null = null;
  const startFrom = (sensor: Rotation | null) => {
    from = sensor;
    shown = null;
  };
  const stops = [
    cube.on('turn', () => startFrom(cube.sensor)),
    // After connecting again the sensor may count from somewhere else, so only what it says from now on can be compared.
    cube.on('jump', ({ reason }) => { if (reason !== 'held') startFrom(null); }),
    cube.on('sample', () => {
      const now = guide();
      const { sensor } = cube;
      if (!now || !sensor || !cube.position) return;
      from ??= sensor;
      if (now.status.turning) return;
      shown ??= now.position;
      // The cube on screen was turned with a button or the mouse, or it's another one. The real one didn't do that.
      if (shown !== now.position || isIgnored()) return startFrom(sensor);
      const { wholeTurn } = now;
      if (!wholeTurn || wholeTurnBetween(from, sensor, top()) !== wholeTurn) return;
      // The hands may still be on their way, so it goes on from the end of this turn.
      startFrom(turnedBy(from, wholeTurn, 1, top()));
      now.turn(wholeTurn);
    }),
  ];
  return () => stops.forEach((stop) => stop());
}
