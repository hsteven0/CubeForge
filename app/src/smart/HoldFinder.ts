// Works out how someone holds their smart cube, from the turns they make while they follow a scramble. The cube only says which of its own
// sides turned, and that side has another name for every way to hold it.
//
// At the start of every scramble all 24 ways are possible. Each turn leaves only the ways in which everything turned so far fits the scramble,
// and a turn is only wrong when it fits none of them. How the cube was held before and what the motion sensor says never make a turn wrong and
// never rule out a way. They only pick the one on screen while several are left.

import { type Color, COLORS, isSideOf } from '../cube/colors.ts';
import type { Move } from '../cube/notation.ts';
import { addStep, type Step } from '../scramble/plainTurns.ts';
import { angleOf, holdFor, multiply, opposite } from './hold.ts';
import { ScrambleGuide, stepOf, writeSteps } from './ScrambleGuide.ts';

export interface Held { top: Color; front: Color }
export const HOLDS: readonly Held[] = COLORS.flatMap((top) => COLORS.filter((front) => isSideOf(top, front)).map((front) => ({ top, front })));
export const isSame = (a: Held, b: Held) => a.top === b.top && a.front === b.front;
/** How far the cube has to be turned from one way to the other, in degrees. */
const apart = (a: Held, b: Held) => angleOf(multiply(opposite(holdFor(a.top, a.front).axes), holdFor(b.top, b.front).axes));

/** new: nothing was turned yet. finding: several ways are left. found: only one is. */
export type HoldStage = 'new' | 'finding' | 'found';

export class HoldFinder {
  private readonly moves: readonly Move[];
  private readonly before: Held;
  /** How the sensor sees it held now, or null when it can't tell. */
  private readonly sensor: () => Held | null;
  /** The one on screen, and the scramble by its names. */
  held: Held;
  guide: ScrambleGuide;
  /** What was turned since the start, by the cube's own names, without what was undone. */
  private readonly turned: Step[] = [];
  /** The same turns one by one, in their real order. */
  private readonly order: Move[] = [];
  /** Every right position on the way here, the ways that were left there, and after how many turns it was. The first one is the start. */
  private readonly path: { at: string; left: readonly Held[]; turns: number }[] = [{ at: '', left: HOLDS, turns: 0 }];

  constructor(moves: readonly Move[], before: Held, sensor: () => Held | null = () => null) {
    this.moves = moves;
    this.before = this.held = before;
    this.sensor = sensor;
    this.guide = new ScrambleGuide(moves);
  }

  /** The ways that are left. */
  get left(): readonly Held[] {
    return this.path.at(-1)!.left;
  }

  get stage(): HoldStage {
    return this.left.length === 1 ? 'found' : this.turned.length ? 'finding' : 'new';
  }

  /** One quarter turn, by the cube's own name for it. Returns whether another way is on screen now. */
  turn(own: Move): boolean {
    addStep(this.turned, stepOf(own));
    this.order.push(own);
    const at = writeSteps(this.turned).join(' ');
    const known = this.path.findIndex((p) => p.at === at);
    // Back where it was before, so what was ruled out after that is possible again.
    if (known >= 0) {
      this.path.length = known + 1;
      this.order.length = this.path[known].turns;
    } else {
      const left = this.left.filter((held) => !this.follow(held).status.back.length);
      // When it fits none of them, it was a wrong turn. Then they all stay.
      if (left.length) this.path.push({ at, left, turns: this.order.length });
    }
    const next = this.pick();
    const isOther = !isSame(next, this.held);
    this.held = next;
    this.guide = this.follow(next);
    this.guide.setOrder(this.order.map(holdFor(next.top, next.front).move));
    return isOther;
  }

  /** The scramble with everything that was turned, in the names of one way to hold the cube. */
  private follow({ top, front }: Held): ScrambleGuide {
    const guide = new ScrambleGuide(this.moves);
    const { move } = holdFor(top, front);
    for (const own of writeSteps(this.turned)) guide.turn(move(own));
    return guide;
  }

  private pick(): Held {
    const { left, before } = this;
    const seen = left.length > 1 ? this.sensor() : null;
    return left.find((held) => seen && isSame(held, seen)) ?? left.reduce((a, b) => (apart(b, before) < apart(a, before) - 1 ? b : a));
  }
}
