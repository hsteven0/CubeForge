import type { Color } from '../cube/colors.ts';
import type { Vec } from '../cube/geometry.ts';
import type { Move } from '../cube/notation.ts';
import { afterMoves, pieceNamed, type Pieces } from './pieces.ts';

export const STEPS = ['White cross', 'White corners', 'Middle layer', 'Yellow cross', 'Yellow face', 'Last corners', 'Last edges'] as const;

/** A frame around some places on one side, or around the whole side. */
export interface Frame { side: Vec; places: readonly Vec[] }

/** One thing to do: which pieces it is about, its turns, and what to say. Pieces have the names of nameOf. */
export interface Chunk {
  /** Its place in STEPS. */
  step: number;
  /** Which case of that step it is. */
  part: string;
  /** The pieces that glow. */
  pieces: readonly string[];
  moves: readonly Move[];
  /** So many of the moves only get the cube ready. */
  ready: number;
  title: string;
  why?: string;
  /** The title once it's done. */
  done?: string;
  /** The titles while getting ready, and from then on. */
  titles?: readonly [string | null, string | null];
  /** The centers that show where a piece goes. */
  centers?: readonly Color[];
  /** To line something up with. */
  frame?: Frame;
  /** A second one, on another side. */
  smallFrame?: Frame;
  /** Around what it has become. */
  frameAfter?: Frame;
  /** Where the top is yellow before the algorithm, 1 or 0 for each of its nine places. */
  pattern?: string;
  /** The side that is right already and has to be held in one place. */
  finished?: Color;
  /** That side is seen through the cube. */
  seenThrough?: 'Left' | 'Back';
  /** Stickers that have to match: the name of a piece and one of its colors. */
  marks?: readonly (readonly (readonly [string, Color])[])[];
  /** Where pieces go, for arrows. */
  arrows?: readonly (readonly [Vec, Vec])[];
  /** After `from` moves this corner and the edge stay together. */
  pair?: { from: number; corner: string };
  /** Where the piece ends up. Null when it isn't about one piece. */
  goesTo: Vec | null;
}

/** A solve in progress. */
export class Work {
  pieces: Pieces;
  readonly chunks: Chunk[] = [];

  constructor(pieces: Pieces) {
    this.pieces = pieces;
  }

  add(chunk: Omit<Chunk, 'goesTo'>): void {
    this.pieces = afterMoves(this.pieces, chunk.moves);
    const isOnePiece = chunk.step < 3 && chunk.part !== 'out';
    this.chunks.push({ ...chunk, goesTo: isOnePiece ? pieceNamed(this.pieces, chunk.pieces[0]).at : null });
    // Only for a cube that can't be solved at all.
    if (this.chunks.length > 90) throw new Error('This cube can’t be solved.');
  }
}

/** Turning one side by so many quarters. Nothing for none. */
export const amount = (side: string, quarters: number): Move[] => [[], [side], [`${side}2`], [`${side}'`]][((quarters % 4) + 4) % 4];
/** Quarter turns from the fewest moves to the most, so the first that works is the shortest. */
export const SHORTEST_FIRST = [0, 1, 3, 2] as const;
export const small = (color: Color) => color.toLowerCase();
/** The smallest cost wins, and the first of equals. */
export const cheapest = <T extends { cost: number }>(options: readonly T[]): T => options.reduce((best, o) => (o.cost < best.cost ? o : best));
