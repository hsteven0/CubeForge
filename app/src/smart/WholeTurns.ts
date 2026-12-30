// Sees when someone turns their whole cube, with the motion sensor. Sides are never named by it. It only says that a turn the guide is waiting
// for was made, and when it says nothing clear, the next turn of a side decides like it always did.

import type { Guide } from '../beginner/Guide.ts';
import type { Rotation } from '../cube3d/camera.ts';
import type { CubeState } from '../cube/cube.ts';
import { angleOf, multiply, opposite } from './hold.ts';
import type { SmartCube } from './SmartCube.ts';

/** So close to a turn it counts, in degrees. A cube also wobbles by up to this much while its sides are turned. */
const CLOSE = 30;
/** Tilted further than this in the meantime, in degrees, it isn't clear any more how far it was turned. */
const MOST_TILT = 50;

/** In degrees around the yellow side. The sensor's z points at white, the other way, so a turn to the left with yellow on top is positive there. */
const WHOLE = { y: 90, "y'": -90, y2: 180 } as const;
export type WholeTurn = keyof typeof WHOLE;

/** The sensor after this turn, when the cube isn't tilted in between. */
export function turnedBy(sensor: Rotation, turn: WholeTurn, part = 1): Rotation {
  const half = (WHOLE[turn] * part * Math.PI) / 360;
  return multiply(sensor, { w: Math.cos(half), x: 0, y: 0, z: Math.sin(half) });
}

/** Which turn of the whole cube is between two moments, or null when it's none of them. How it was held doesn't matter. */
export function wholeTurnBetween(from: Rotation, to: Rotation): WholeTurn | null {
  const { w, x, y, z } = multiply(opposite(from), to);
  if (angleOf({ w: Math.hypot(w, z), x, y, z: 0 }) > MOST_TILT) return null;
  const angle = (Math.atan2(z, w) * 360) / Math.PI;
  const isNear = (turn: WholeTurn) => Math.abs(((((angle - WHOLE[turn] + 180) % 360) + 360) % 360) - 180) <= CLOSE;
  return (Object.keys(WHOLE) as WholeTurn[]).find(isNear) ?? null;
}

/**
 * While the guide waits for a turn of the whole cube, it counts as soon as the sensor sees it. That's compared with how the cube was held at the
 * last turn of a side, so slow drift doesn't add up. Returns how to stop.
 */
export function watchWholeTurns(cube: SmartCube, guide: () => Guide | null, isIgnored: () => boolean = () => false): () => void {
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
      if (!wholeTurn || wholeTurnBetween(from, sensor) !== wholeTurn) return;
      // The hands may still be on their way, so it goes on from the end of this turn.
      startFrom(turnedBy(from, wholeTurn));
      now.turn(wholeTurn);
    }),
  ];
  return () => stops.forEach((stop) => stop());
}
