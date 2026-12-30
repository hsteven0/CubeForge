import type { CubeState, Turn } from '../cube/cube.ts';
import type { Face } from '../cube/geometry.ts';
import type { Angle, Matrix } from './camera.ts';
import type { StyleId } from './styles.ts';

export type Rgb = readonly [number, number, number];

export interface Scene {
  style: StyleId;
  state: CubeState;
  /** A turn in progress: `done` goes from 0 to 1. */
  turn: (Turn & { done: number }) | null;
  /** How the whole cube is turned. */
  rotation: Matrix;
  /** The colors of the flat stickers. */
  colors: Record<Face, Rgb>;
  /** The colors in the styles with light, before it falls on them. `inside` is the color of the pieces themselves. */
  plastic: Record<Face, Rgb> & { hidden: Rgb; inside: Rgb };
  /** What shines out of the gaps of Underglow. */
  glow: Rgb;
  /** Stickers this returns false for are drawn gray. `piece` holds all letters on the same piece. */
  shows: (sticker: Face, piece: string) => boolean;
  hidden: Rgb;
  body: string;
  /** The pieces that are being solved right now glow, by their names in alphabetical order, from 0 to 1. Centers glow weaker. */
  lit: ReadonlyMap<string, number>;
  /** The color of that glow. */
  highlight: Rgb;
  /** A glow that pulses goes from 1 to 0 and back. A steady one stays at 1. */
  pulse: number;
  /** Then the pieces themselves stay as strong as they are, and only the light around them pulses. */
  isGentle?: boolean;
}

const inOrder = new Map<string, string>();
/** The letters of a piece in alphabetical order, so it has the same name wherever it is. */
export function nameOf(letters: string): string {
  let name = inOrder.get(letters);
  if (name === undefined) inOrder.set(letters, name = [...letters].sort().join(''));
  return name;
}
/** Centers only show where the pieces go, so they are less bright. */
const CENTER = 0.75;
/** What is left of the strength when a pulse is at its weakest. */
const WEAKEST = 0.45;
/** How strongly the piece with these letters glows. */
export const litBy = ({ lit, pulse, isGentle }: Pick<Scene, 'lit' | 'pulse' | 'isGentle'>, letters: string): number =>
  (lit.size && letters ? (lit.get(nameOf(letters)) ?? 0) * (letters.length === 1 ? CENTER : 1) * (isGentle ? 1 : WEAKEST + (1 - WEAKEST) * pulse) : 0);

/** A turn starts and ends gently. From 0 to 1, how much of its way is done after this much of its time. */
export const eased = (time: number) => time * time * (3 - 2 * time);
/** How far a layer has turned, in radians. */
export const turnedBy = ({ quarters, done }: Turn & { done: number }) => eased(done) * quarters * (Math.PI / 2);

/** Draws a cube on a canvas of its own. It remembers nothing about the cube, so another one can take over at any moment. */
export interface Painter {
  readonly canvas: HTMLCanvasElement;
  /**
   * Sizes are in pixels of the page, and `density` is how many pixels of the screen each one has. A `sharpness` of 0.5 draws half as many
   * in each direction.
   */
  paint(scene: Scene, angle: Angle, width: number, height: number, density: number, sharpness?: number): void;
}
