// A smart cube the way beginner mode holds every cube: yellow on top and green in front, whatever is chosen in the settings.

import type { Rotation } from '../cube3d/camera.ts';
import type { Guide } from '../beginner/Guide.ts';
import { letterOf, type Plan, planFor, planWithHold } from '../beginner/plan.ts';
import { applyMoves, type CubeState, ROTATIONS } from '../cube/cube.ts';
import type { Move } from '../cube/notation.ts';
import { angleOf, holdFor, multiply, opposite } from './hold.ts';
import { type Held, HOLDS } from './HoldFinder.ts';
import type { SmartCube } from './SmartCube.ts';

const HOLD = holdFor('Yellow', 'Green');
/** What one of the cube's own turns is called then. */
export const colorTurn = (own: Move): Move => HOLD.move(own);
/** Where its stickers are, or null while none is connected. */
export function realState({ position, colors }: Pick<SmartCube, 'position' | 'colors'>): CubeState | null {
  return position && HOLD.state(holdFor(colors.top, colors.front).back(position));
}

/** From being held like in beginner mode to being held as chosen in the settings. */
const toChosen = ({ colors }: SmartCube): Rotation => multiply(holdFor(colors.top, colors.front).axes, opposite(HOLD.axes));
/** How far it has turned from yellow on top and green in front. Null when the sensor hasn't said anything. */
export function realRotation(cube: SmartCube, now?: number): Rotation | null {
  const rotation = cube.rotation(now);
  return rotation && multiply(rotation, toChosen(cube));
}
/** It's held with yellow on top and green in front right now, whatever is chosen in the settings. Only before the first step, which needs yellow on top. */
export function recenterHeld(cube: SmartCube): void {
  // Where the sensor really is, and not where the cube on screen still glides.
  const rotation = cube.rotation(Infinity);
  if (rotation) cube.recenter(multiply(rotation, toChosen(cube)));
}

/** Another color would be on top in nearly the same way: less than this apart, in degrees, it isn't clear which one is. */
const SURE = 15;
/** How far it's tilted from being held like this. */
const fromHold = (rotation: Rotation, { top, front }: Held): Rotation => multiply(rotation, multiply(HOLD.axes, opposite(holdFor(top, front).axes)));
/** The nearest of the 24 ways to hold it, or null when the sensor says nothing or nothing clear about what's on top. */
export function heldNow(cube: SmartCube): Held | null {
  const rotation = cube.knowsHold ? realRotation(cube, Infinity) : null;
  if (!rotation) return null;
  const [best, ...others] = HOLDS.map((held) => ({ held, angle: angleOf(fromHold(rotation, held)) })).toSorted((a, b) => a.angle - b.angle);
  const next = others.find(({ held }) => held.top !== best.held.top)!;
  // Not a number when the sensor says something impossible.
  return next.angle - best.angle >= SURE ? best.held : null;
}
/** A position held like this instead of with yellow on top and green in front. */
export const heldAs = (state: CubeState, { top, front }: Held): CubeState =>
  ROTATIONS.map((way) => applyMoves(state, way)).find((s) => s[4] === letterOf(top) && s[22] === letterOf(front))!;
/** How far the cube on screen is from being held like this, so that it can glide there. */
export function awayFrom(cube: SmartCube, held: Held): Rotation | null {
  const rotation = realRotation(cube);
  return rotation && fromHold(rotation, held);
}
/** The steps for a real cube, the way it's held right now. When the sensor can't tell, it's shown how to hold it. `away` is where it glides from. */
export function startWith(cube: SmartCube, state: CubeState): { plan: Plan; away: Rotation | null } {
  const held = heldNow(cube);
  if (!held) return { plan: planWithHold(state), away: realRotation(cube) };
  const start = heldAs(state, held);
  return { plan: held.top === 'Yellow' ? planFor(start) : planWithHold(start), away: awayFrom(cube, held) };
}
/** Before the first step, the steps begin as soon as the sensor sees yellow on top, with whatever is in front then. Returns how to stop. */
export const watchHold = (cube: SmartCube, guide: () => Guide | null): () => void => cube.on('sample', () => {
  const now = guide();
  if (!now?.isHolding || now.status.turning || !cube.position) return;
  const held = heldNow(cube);
  if (held?.top === 'Yellow') now.begin(held.front);
});
