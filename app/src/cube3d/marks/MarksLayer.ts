// Draws marks on a sheet over the cube. It only draws when the cube does, or while an arrow draws itself.

import { sixDigits } from '../look.ts';
import type { Layer, Seen } from '../CubeView.ts';
import { drawBlock } from './block.ts';
import { drawFlatFrame, drawOutline, drawRings, drawSideFrame, drawWent } from './frames.ts';
import { drawGlassArrow } from './glassArrow.ts';
import { drawName, sideNames } from './labels.ts';
import { drawPointer } from './pointer.ts';
import { drawRoundArrow } from './roundArrow.ts';
import { type Marks, NO_MARKS } from './marks.ts';
import { type MarkColors, spaceOf } from './space.ts';

/** An arrow draws itself, rests, fades out, and after a short break it starts again. In ms. */
const ARROW = { draws: 900, rests: 800, fades: 400, break: 400 };
/** After this long without anything new it stays, so a forgotten cube isn't drawn all the time. */
const RESTS_AFTER = 30_000;
const softly = (t: number) => 0.5 - 0.5 * Math.cos(Math.PI * t);

const digits = (hex: string) => [1, 3, 5].map((i) => parseInt(sixDigits(hex).slice(i, i + 2), 16));
function markColors(place: Element): MarkColors {
  const values = getComputedStyle(document.documentElement);
  const read = (name: string) => values.getPropertyValue(name).trim();
  return {
    accent: read('--accent'), line: read('--mark-line'), edge: read('--mark-edge'), label: read('--mark-label'), labelText: read('--mark-line'),
    glassLow: digits(read('--glass-low')), glassHigh: digits(read('--mark-line')), shadow: digits(read('--mark-edge')), font: getComputedStyle(place).fontFamily,
  };
}

export class MarksLayer implements Layer {
  readonly canvas = document.createElement('canvas');
  private readonly g = this.canvas.getContext('2d')!;
  private marks: Marks = NO_MARKS;
  private colors: MarkColors | null = null;
  private since = 0;
  /** How much of the arrow was there last. A turn that begins goes on with it. */
  private last = { drawn: 1, strength: 1 };
  private readonly lessMotion = matchMedia('(prefers-reduced-motion: reduce)');

  constructor() {
    this.canvas.className = 'marks';
    this.canvas.setAttribute('aria-hidden', 'true');
  }

  show(marks: Marks): void {
    const before = this.marks.arrow;
    // After a turn the arrow of the next one draws itself from its beginning, and not from when the turn began.
    if (marks.id !== this.marks.id || (marks.arrow && !marks.arrow.isGoing && (!before || before.isGoing))) this.since = performance.now();
    this.marks = marks;
  }
  /** The theme, the accent or the font changed. */
  forgetColors(): void {
    this.colors = null;
  }

  draw(seen: Seen): boolean {
    const { canvas, g } = this;
    const { width, height, density, state, now } = seen;
    const [wide, high] = [Math.round(width * density), Math.round(height * density)];
    if (canvas.width !== wide || canvas.height !== high) Object.assign(canvas, { width: wide, height: high });
    g.setTransform(density, 0, 0, density, 0, 0);
    g.clearRect(0, 0, width, height);
    const { block, blockStrength, frames, sides, outlines, went, isFrontNamed, names: hasNames, rings, ringStrength = 1, round, pointer, arrow } = this.marks;
    this.colors ??= markColors(canvas);
    const space = spaceOf(seen, g, this.colors);
    const names: (() => void)[] = [];
    if (block) drawBlock(space, block, blockStrength);
    if (rings) drawRings(space, rings, ringStrength);
    for (const side of sides) if (side.kind === 'finished') names.push(...[drawSideFrame(space, side, state) ?? []].flat());
    if (went.length) drawWent(space, went);
    for (const stickers of outlines) drawOutline(space, stickers, state);
    for (const side of sides) if (side.kind === 'place') names.push(...[drawSideFrame(space, side, state) ?? []].flat());
    for (const frame of frames) drawFlatFrame(space, frame);
    if (hasNames) names.push(...sideNames(space));
    else if (isFrontNamed && space.sees([0, 0, 1])) names.push(() => drawName(space, 'Front', space.project([0, 0, space.outside])));
    let isMoving = false;
    if (round) drawRoundArrow(space, round);
    if (arrow && (!seen.isGliding || arrow.duringGlide)) {
      if (arrow.drawn !== undefined) this.last = { drawn: arrow.drawn, strength: 1 };
      else if (!arrow.isGoing) isMoving = this.updateArrow(now, arrow.once);
      drawGlassArrow(space, arrow.move, arrow.badge, { ...this.last, isGoing: arrow.isGoing });
    }
    // Last, so no arrow covers them.
    for (const draw of names) draw();
    if (pointer) drawPointer(space, pointer);
    return isMoving;
  }

  /** Whether it still moves. */
  private updateArrow(now: number, once: number | null): boolean {
    const passed = now - this.since;
    if (this.lessMotion.matches || (once === null && passed > RESTS_AFTER)) {
      this.last = { drawn: 1, strength: 1 };
      return false;
    }
    const draws = once ?? ARROW.draws;
    const lap = draws + ARROW.rests + ARROW.fades + ARROW.break;
    const time = once === null ? passed % lap : passed;
    this.last = {
      drawn: softly(Math.min(1, Math.max(0, time / draws))),
      strength: once === null ? 1 - Math.max(0, Math.min(1, (time - draws - ARROW.rests) / ARROW.fades)) : 1,
    };
    return once === null || time < draws;
  }
}
