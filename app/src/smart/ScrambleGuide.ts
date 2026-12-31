// Follows someone who turns a scramble on a smart cube, one quarter turn at a time.
//
// A half turn may go either way, and turns of two opposite sides may be done in either order.

import { FACES } from '../cube/geometry.ts';
import { join, type Move } from '../cube/notation.ts';
import { addStep, mod4, onTheWay, type Step } from '../scramble/plainTurns.ts';

const NAMES = ['', '', '2', "'"];
const nameOf = (axis: number, side: number, amount: number): Move => FACES[axis + side * 3] + NAMES[amount];
export const stepOf = (move: Move): Step => {
  const face = FACES.indexOf(move[0]);
  const amount = NAMES.indexOf(move.slice(1), 1);
  return { axis: face % 3, amounts: face < 3 ? [amount, 0] : [0, amount] };
};
const quarters = (n: number) => (n === 3 ? 1 : n);

export interface GuideStatus {
  /** For each move of the scramble. Two opposite sides can both be next. */
  /** The one to turn now, or half when one of its two turns is done. */
  tiles: readonly ('done' | 'now' | 'half' | '')[];
  /** Which move was done last, or -1 before the first one. Two opposite sides can be done in either order. */
  last: number;
  /** The turns that lead back, when something went wrong. */
  back: readonly Move[];
  finished: boolean;
}

export class ScrambleGuide {
  private readonly moves: readonly Move[];
  /** The scramble as steps, and the first move of each. */
  private readonly steps: Step[] = [];
  private readonly firstOf: number[] = [];
  /** How many steps are done. */
  private at = 0;
  /** What was turned since the last finished step. */
  private loose: Step[] = [];
  private last = -1;

  /** With `done` the scramble is on the cube already, and only a turn too many matters. */
  constructor(moves: readonly Move[], done = false) {
    this.moves = moves;
    moves.forEach((move, i) => {
      const step = stepOf(move);
      const last = this.steps.at(-1);
      // Opposite sides next to each other are one step.
      if (last?.axis === step.axis) this.steps[this.steps.length - 1] = { axis: step.axis, amounts: [last.amounts[0] + step.amounts[0], last.amounts[1] + step.amounts[1]] };
      else {
        this.steps.push(step);
        this.firstOf.push(i);
      }
    });
    if (done) this.at = this.steps.length;
  }

  turn(move: Move): void {
    const before = this.tiles;
    this.add(move);
    const { tiles } = this;
    const finished = tiles.findIndex((t, i) => t === 'done' && before[i] !== 'done');
    if (finished >= 0) this.last = finished;
    // It was taken back, so the one before it counts again.
    else if (tiles[this.last] !== 'done') this.last = tiles.lastIndexOf('done');
  }

  /** The same turns in the order they were really made, when they were given in another one. That only matters for which one was the last. */
  setOrder(moves: readonly Move[]): void {
    const real = new ScrambleGuide(this.moves);
    for (const move of moves) real.turn(move);
    if (this.tiles[real.last] === 'done') this.last = real.last;
  }

  private add(move: Move): void {
    addStep(this.loose, stepOf(move));
    const wanted: Step | undefined = this.steps[this.at];
    const [first, ...rest] = this.loose;
    if (first && wanted && !rest.length && first.axis === wanted.axis && first.amounts.every((n, i) => n === wanted.amounts[i])) {
      this.at++;
      this.loose = [];
    }
  }

  get status(): GuideStatus {
    const wanted: Step | undefined = this.steps[this.at];
    const [first, ...rest] = this.loose;
    return { tiles: this.tiles, last: this.last, back: this.wayBack(wanted, first, rest), finished: !wanted && !first };
  }

  private get tiles(): GuideStatus['tiles'] {
    const wanted: Step | undefined = this.steps[this.at];
    const [first] = this.loose;
    const onAxis = wanted && first?.axis === wanted.axis ? first : null;
    const turned = onAxis?.amounts ?? [0, 0];
    const tiles = this.moves.map((move, i) => {
      if (!wanted || i < this.firstOf[this.at]) return 'done';
      if (i >= (this.firstOf[this.at + 1] ?? this.moves.length)) return '';
      const side = FACES.indexOf(move[0]) < 3 ? 0 : 1;
      if (turned[side] === wanted.amounts[side]) return 'done';
      return wanted.amounts[side] === 2 && turned[side] % 2 ? 'half' : 'now';
    });
    // With two opposite sides left, only the first one lights up.
    const now = tiles.findIndex((t) => t === 'now' || t === 'half');
    return tiles.map((t, i) => (t === 'now' && i !== now ? '' : t));
  }

  private wayBack(wanted: Step | undefined, first: Step | undefined, rest: Step[]): Move[] {
    if (!first) return [];
    const back = rest.toReversed().flatMap(({ axis, amounts }) => amounts.flatMap((n, side) => (n ? [nameOf(axis, side, mod4(-n))] : [])));
    first.amounts.forEach((n, side) => {
      const fine = first.axis === wanted?.axis ? onTheWay(wanted.amounts[side]) : [0];
      if (fine.includes(n)) return;
      // The nearest amount that is on the way.
      const change = fine.map((goal) => mod4(goal - n)).toSorted((a, b) => quarters(a) - quarters(b))[0];
      back.push(nameOf(first.axis, side, change));
    });
    return back;
  }
}

/** Steps as moves, with half turns. */
export const writeSteps = (steps: readonly Step[]): Move[] => steps.flatMap(({ axis, amounts }) => amounts.flatMap((n, side) => (n ? [nameOf(axis, side, n)] : [])));

/** The number of moves someone made, counted like a scramble: a half turn is one, and turns that cancel are none. */
export const countMoves = (moves: readonly Move[]): number =>
  moves.reduce<Move[]>((all, move) => join(all, [move]), []).length;
