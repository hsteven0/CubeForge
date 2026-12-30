// How fast turns are. A replay has a slider of its own, which starts at the real speed of the solve.

/** The steps of the speed slider. 0 is Instant, without any animation. */
export const SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3, 4, 6, 0] as const;
/** At 1×, in ms. */
const TURN = 600;
/** Beginners turn their own cube along, so there 1× is a whole second. */
const BEGINNER_TURN = 1000;

/**
 * What is saved is a number on the slider that CubeForge 1.0.0 had, from 60 to 640, so that it still opens the same settings. There 1× was 260,
 * and from 620 on it was Instant. Steps it didn't have are outside of that, and it takes the nearest one.
 */
const saved = (speed: number) => (speed ? Math.round(660 - 400 / speed) : 640);
const INSTANT = 620;

/** The step with the closest label. Instant stays Instant. */
export function speedFrom(position: number): number {
  if (position >= INSTANT) return 0;
  const label = 400 / (660 - position);
  return SPEEDS.filter(Boolean).reduce((best, s) => (Math.abs(s - label) < Math.abs(best - label) ? s : best), 1 as number);
}
export const nearestPosition = (position: number): number => saved(speedFrom(position));
/** Which step of the slider this is, and the other way around. */
export const stepOf = (position: number): number => SPEEDS.findIndex((s) => s === speedFrom(position));
export const positionOf = (step: number): number => saved(SPEEDS[step]);

/** How long one turn takes, in ms. */
const timeAt = (position: number, normal: number): number => {
  const speed = speedFrom(position);
  return speed ? normal / speed : 0;
};
export const turnTime = (position: number): number => timeAt(position, TURN);
/** The same in beginner mode. */
export const beginnerTurnTime = (position: number): number => timeAt(position, BEGINNER_TURN);
export const speedLabel = (step: number): string => (SPEEDS[step] ? `${SPEEDS[step]}×` : 'Instant');

/** The steps of a replay: slower than it really was, up to the real speed. */
export const REPLAY_SPEEDS = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1] as const;
export const ORIGINAL = REPLAY_SPEEDS.length - 1;
export const replayLabel = (step: number): string => (step === ORIGINAL ? 'Original' : `${REPLAY_SPEEDS[step]}×`);
/** How long one turn takes when someone steps through a replay or goes to a move, in ms: as long as in this solve, at the speed of its slider. */
export const replayTurn = (time: number, moves: number, speed: number, turns: number): number =>
  Math.max(30, Math.min(time / Math.max(1, moves) / speed, TURN, 1000 / turns));
