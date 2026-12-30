// Moves the camera to whatever is worth seeing, and back to where someone looked from before.

import { type Angle, DEFAULT_ANGLE } from './camera.ts';
import type { CubeView } from './CubeView.ts';

/** How high to look from, in degrees. Usual is wherever someone put it themselves. */
const HEIGHTS = { above: 58, higher: 47, top: 80, below: -40 };
export type Height = 'usual' | keyof typeof HEIGHTS;
/** In ms. Going below the cube takes its time, so nobody loses track of it. */
const usualTime = 800;
const TIMES: Partial<Record<Height, number>> = { below: 2000, top: 1300 };
const TO_SIDE = 650;
const softly = (t: number) => t * t * t * (t * (6 * t - 15) + 10);
/** Once around the finished cube, slowly, so all its sides can be seen. It looks a little from below and from above on the way. */
const ROUND = { time: 7000, dip: 24 };

export class CameraMoves {
  private readonly view: CubeView;
  private height: Height = 'usual';
  private home = DEFAULT_ANGLE.pitch;

  constructor(view: CubeView) {
    this.view = view;
  }

  look(height: Height, atOnce = false): void {
    if (height === this.height) return;
    const { view } = this;
    const from = view.seenFrom.pitch;
    // Someone may have moved it, and that's where it goes back to.
    if (this.height === 'usual' && !view.isGliding) this.home = from;
    this.height = height;
    const to = height === 'usual' ? this.home : HEIGHTS[height];
    view.glide((part) => ({ pitch: from + (to - from) * softly(part) }), atOnce ? 0 : TIMES[height] ?? usualTime);
  }

  /** To another side, the short way around. */
  to(yaw: number, pitch: number, atOnce = false): void {
    const from = this.view.seenFrom;
    const way = (((yaw - from.yaw) % 360) + 540) % 360 - 180;
    if (Math.abs(way) + Math.abs(pitch - from.pitch) < 1) return;
    this.view.glide((part) => { const p = part * part * (3 - 2 * part); return { yaw: from.yaw + way * p, pitch: from.pitch + (pitch - from.pitch) * p }; }, atOnce ? 0 : TO_SIDE);
  }

  round(): void {
    const { yaw, pitch }: Angle = this.view.seenFrom;
    this.view.glide((part) => ({ yaw: part === 1 ? yaw : yaw + 360 * part * part * (3 - 2 * part), pitch: pitch - Math.sin(Math.PI * 2 * part) * ROUND.dip }), ROUND.time);
  }

  /** The usual angle again, and then right to the height that's wanted now. */
  reset(): void {
    const { height } = this;
    this.view.resetAngle();
    this.home = DEFAULT_ANGLE.pitch;
    this.height = 'usual';
    this.look(height, true);
  }
}
