// What a film is made of. A film isn't a video: the cube on the page plays it. Each file in this folder describes one, and FilmPlayer.ts plays
// them. All times are in seconds from the beginning of their scene.

import type { Color } from '../../cube/colors.ts';
import type { Vec } from '../../cube/geometry.ts';
import type { Move } from '../../cube/notation.ts';
import { has, isSame, type Piece, SIDES, type Sticker } from '../pieces.ts';

/** Where the camera is at a time, in degrees, and how big the cube is. It moves softly from one to the next. */
export type Look = readonly [at: number, yaw: number, pitch: number, size: number];
/** Without its own time, in ms, a turn takes the usual one. */
export type FilmTurn = readonly [at: number, move: Move, time?: number];
export type Pieces = (piece: Piece) => boolean;
export type Stickers = (piece: Piece, sticker: Sticker) => boolean;

/** A piece glows, with others that show where it goes, and its place gets the striped block. Without a place it only glows. */
export interface Goes { from: number; to: number; piece: string; place: Vec | null; with: readonly string[] }
/** A thin line around stickers. After a moment it gets weaker, or with `stays` hardly. */
export interface Lines { from: number; to: number; pieces: Pieces; stickers?: Stickers; stays?: boolean }
/** A striped frame that is green from `fits` on, around places on one side or around a whole side. */
export interface FilmFrame {
  from: number; to: number; fits: number; side: Vec;
  places: readonly Vec[];
  /** The whole cube turns until the side with this center is there. */
  whole?: { center: Color; name: 'Left' | 'Back' };
}
/** One turn, large, or a picture of what turns the cube. */
export interface Big { from: number; show: Move | { picture: 'mouse' | 'key' | 'smart cube' }; words: string }

export interface Scene {
  /** How long it is. It never ends in the middle of a turn. */
  lasts: number;
  title: string;
  /** Between ** it's bold. */
  text: string;
  /** Which stickers have their color. The others are gray. */
  shows: Stickers;
  camera: readonly Look[];
  turns?: readonly FilmTurn[];
  goes?: readonly Goes[];
  /** These glow from then on, as far as they're in sight. */
  glows?: { from: number; pieces: Pieces };
  lines?: Lines;
  frame?: FilmFrame;
  /** Which of the pictures on the left it is from then on. */
  pictures?: readonly (readonly [from: number, picture: number])[];
  /** The turns to remember are on the right from then on. */
  listFrom?: number;
  big?: readonly Big[];
  /** The names of the sides. */
  hasNames?: boolean;
  /** Only the name of the front. */
  hasFront?: boolean;
  /** The arrow of glass before every turn, or a big round one on the side that turns. That one draws itself. */
  arrow?: 'glass' | { from: number; draws: number };
  /** A mouse pointer takes hold of the cube there and goes along with the first turn. */
  pointer?: { at: Vec; from: number; goes: number; to: number };
  /** The celebration plays, if it's on. */
  celebrates?: boolean;
}

export interface Picture { shape: string; name: string }
export interface Film {
  /** From the solved cube to the one the film starts with, with yellow on top and green in front. */
  setup: readonly Move[];
  /** The turns to remember, and what is said above them. */
  list?: { moves: readonly Move[]; label: string };
  pictures?: readonly Picture[];
  scenes: readonly Scene[];
}

// ---------------------------------------------------------------- for describing them

export const isYellow = (sticker: Sticker) => sticker.color === 'Yellow';
export const withYellow: Pieces = (piece) => has(piece, 'Yellow');
export const isCenter: Pieces = (piece) => piece.stickers.length === 1;
export const isEdge: Pieces = (piece) => piece.stickers.length === 2;
export const isCorner: Pieces = (piece) => piece.stickers.length === 3;
export const isWhiteEdge: Pieces = (piece) => isEdge(piece) && has(piece, 'White');
export const isUp = (sticker: Sticker) => isSame(sticker.side, SIDES.U);
/** Its yellow is on top. */
export const isYellowUp: Pieces = (piece) => piece.stickers.some((s) => isYellow(s) && isUp(s));

/** The camera at the end of a scene, for the beginning of the next one. */
export const endOf = (camera: readonly Look[]): Look => {
  const [, yaw, pitch, size] = camera.at(-1)!;
  return [0, yaw, pitch, size];
};
export const still = (lasts: number, yaw: number, pitch: number, size: number): Look[] => [[0, yaw, pitch, size], [lasts, yaw, pitch, size]];

/** From which side a place can be seen. */
export const yawOf = ([x, , z]: Vec) => (Math.atan2(x, z) * 180) / Math.PI;
/** Walks around the cube, always the short way. */
export class Walk {
  yaw: number;
  constructor(yaw: number) {
    this.yaw = yaw;
  }
  to(yaw: number): number {
    while (yaw - this.yaw > 180) yaw -= 360;
    while (yaw - this.yaw < -180) yaw += 360;
    return (this.yaw = yaw);
  }
}

/** Turns one after another, each taking this long with the pause after it, in ms. A double one takes longer. */
export function evenly(moves: readonly Move[], from: number, time: number, double = 1): FilmTurn[] {
  let at = from;
  return moves.map((move) => {
    const own = time * (move.includes('2') ? double : 1) - 40;
    const turn: FilmTurn = [at, move, own];
    at += (own + 40) / 1000;
    return turn;
  });
}
/** How long a turn takes, in ms. */
export const timeOf = ({ turns = [] }: Scene, [, move, time]: FilmTurn) => time ?? (move.includes('2') ? 900 : turns.length > 7 ? 480 : 750);

