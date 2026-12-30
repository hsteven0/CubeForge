// What has to be true about a cube of which only some stickers are known. Every place gets the pieces and ways round that fit the known
// stickers. Then all complete cubes are looked at together, by going through the places one by one and only remembering which pieces are used,
// how far the pieces are twisted in total, and whether they are swapped an even or odd number of times. So impossible cubes don't count: every
// piece is there once, the twists add up, and corners and edges are swapped the same way.

import type { Color } from '../cube/colors.ts';
import type { Vec } from '../cube/geometry.ts';
import { solvedPieces } from './pieces.ts';

/** By sticker: the numbers of its place, then which way it points, like "1,1,1/0,1,0". */
export type StickerKey = string;
export const stickerKey = (at: Vec, side: Vec): StickerKey => [at, side].map((v) => v.map((n) => n || 0).join()).join('/');

interface Kind {
  /** Each place with its stickers in a fixed order around it, and the colors of the piece that belongs there. */
  places: { keys: StickerKey[]; colors: Color[] }[];
  /** 3 for corners and 2 for edges. */
  stickers: number;
}
/** A piece in a place, and how far it's twisted there. */
type Fit = readonly [piece: number, twist: number];

const axisOf = (side: Vec) => side.findIndex((n) => n !== 0);
function isClockwise(a: Vec, b: Vec, c: Vec): boolean {
  const cross = [b[1] * c[2] - b[2] * c[1], b[2] * c[0] - b[0] * c[2], b[0] * c[1] - b[1] * c[0]];
  return cross[0] * a[0] + cross[1] * a[1] + cross[2] * a[2] >= 0;
}
function kindOf(stickers: 2 | 3): Kind {
  const places = solvedPieces().filter((p) => p.stickers.length === stickers).map((piece) => {
    // Up or down comes first. For an edge without those it's the front or the back.
    const rank = (side: Vec) => [2, 0, 1][axisOf(side)];
    let sorted = piece.stickers.toSorted((a, b) => (stickers === 3 ? Number(axisOf(a.side) !== 1) - Number(axisOf(b.side) !== 1) : rank(a.side) - rank(b.side)));
    if (stickers === 3 && !isClockwise(sorted[0].side, sorted[1].side, sorted[2].side)) sorted = [sorted[0], sorted[2], sorted[1]];
    return { keys: sorted.map((s) => stickerKey(piece.at, s.side)), colors: sorted.map((s) => s.color) };
  });
  return { places, stickers };
}
const CORNERS = kindOf(3);
const EDGES = kindOf(2);

const countBits = (n: number) => {
  let count = 0;
  for (; n; n &= n - 1) count++;
  return count;
};
/** An odd number of the pieces used so far come after this one, so placing it is an odd number of swaps. */
const swapsAfter = (used: number, piece: number) => countBits(used >> (piece + 1)) & 1;

/** What the pieces that are in place can add up to: one bit for each total twist and even or odd swaps. */
type Sums = number;
const bitFor = (twist: number, odd: number) => 1 << (twist * 2 + odd);
function eachSum(stickers: number, visit: (twist: number, odd: number) => void): void {
  for (let twist = 0; twist < stickers; twist++) for (let odd = 0; odd < 2; odd++) visit(twist, odd);
}

class Sweep {
  readonly kind: Kind;
  readonly fits: Fit[][];
  /** After so many places, by which pieces are used: everything they can add up to. */
  private readonly reached: Uint8Array[] = [];
  private readonly setsOf: number[][];
  private readonly all: number;

  constructor(kind: Kind, known: Readonly<Record<StickerKey, Color | undefined>>) {
    const { places, stickers } = kind;
    this.kind = kind;
    this.fits = places.map(({ keys }) => places.flatMap(({ colors }, piece) =>
      Array.from({ length: stickers }, (_, twist) => [piece, twist] as const)
        .filter(([, twist]) => keys.every((key, i) => !known[key] || known[key] === colors[(i + twist) % stickers]))));
    const count = 1 << places.length;
    this.all = count - 1;
    this.setsOf = Array.from({ length: places.length + 1 }, () => []);
    for (let used = 0; used < count; used++) this.setsOf[countBits(used)].push(used);

    const added = Array.from({ length: 1 << (stickers * 2) }, (_, sums) => Array.from({ length: stickers * 2 }, (_, i) => this.add(sums, i >> 1, i & 1)));
    this.reached.push(new Uint8Array(count));
    this.reached[0][0] = 1;
    places.forEach((_, place) => {
      const next = new Uint8Array(count);
      for (const used of this.setsOf[place]) {
        const sums = this.reached[place][used];
        if (sums) for (const [piece, twist] of this.fits[place]) if (!((used >> piece) & 1)) next[used | (1 << piece)] |= added[sums][twist * 2 + swapsAfter(used, piece)];
      }
      this.reached.push(next);
    });
  }

  private add(sums: Sums, by: number, swapped: number): Sums {
    let result = 0;
    eachSum(this.kind.stickers, (twist, odd) => { if (sums & bitFor(twist, odd)) result |= bitFor((twist + by) % this.kind.stickers, odd ^ swapped); });
    return result;
  }

  /** How a complete cube can end without a twist left: swapped evenly, oddly, or both. */
  get ends(): Sums {
    return this.reached[this.kind.places.length][this.all] & 3;
  }

  /** Which pieces and twists are really possible in each place, when the cube has to end like this. */
  possible(ends: Sums): Fit[][] {
    const { places, stickers } = this.kind;
    const result: Fit[][] = [];
    let good = new Uint8Array(this.all + 1);
    good[this.all] = ends;
    for (let place = places.length - 1; place >= 0; place--) {
      const before = new Uint8Array(this.all + 1);
      const found = new Set<Fit>();
      for (const used of this.setsOf[place]) {
        const sums = this.reached[place][used];
        if (!sums) continue;
        for (const fit of this.fits[place]) {
          const [piece, by] = fit;
          if ((used >> piece) & 1) continue;
          const after = good[used | (1 << piece)];
          if (!after) continue;
          const swapped = swapsAfter(used, piece);
          let leads = 0;
          eachSum(stickers, (twist, odd) => { if (after & bitFor((twist + by) % stickers, odd ^ swapped)) leads |= bitFor(twist, odd); });
          leads &= sums;
          if (!leads) continue;
          before[used] |= leads;
          found.add(fit);
        }
      }
      result[place] = [...found];
      good = before;
    }
    return result;
  }
}

/** The colors every sticker can still have. One color means it's certain. Null when no real cube looks like this. */
export function possibleColors(known: Readonly<Record<StickerKey, Color | undefined>>): Record<StickerKey, Color[]> | null {
  const sweeps = [CORNERS, EDGES].map((kind) => new Sweep(kind, known));
  const ends = sweeps[0].ends & sweeps[1].ends;
  if (!ends) return null;
  const result: Record<StickerKey, Color[]> = {};
  for (const sweep of sweeps) {
    const { places, stickers } = sweep.kind;
    const possible = sweep.possible(ends);
    places.forEach(({ keys }, place) => keys.forEach((key, i) => {
      result[key] = [...new Set(possible[place].map(([piece, twist]) => places[piece].colors[(i + twist) % stickers]))];
    }));
  }
  return result;
}
