import { applyMove, type CubeState, SOLVED, type Turn, turnOf } from '../cube/cube.ts';
import type { Move } from '../cube/notation.ts';
import type { Turner } from '../playback/Player.ts';
import { type Angle, DEFAULT_ANGLE, dragged, type Matrix, type Rotation, STRAIGHT, toMatrix, zoomed } from './camera.ts';
import type { Painter, Rgb, Scene } from './painter.ts';
import { givePainterBack, takePainter } from './painters.ts';
import { sharpness } from './sharpness.ts';

export interface Look {
  style: Scene['style'];
  colors: Scene['colors'];
  plastic: Scene['plastic'];
  glow: Rgb;
  highlight: Rgb;
  hidden: Rgb;
  body: string;
  shows: Scene['shows'];
}

/** How long a turn of a smart cube takes on screen, in ms. The next one ends it at once. */
export const LIVE_TURN = 100;

/** This long after its last movement a cube stands still, in ms. A smart cube that reports slowly still counts as moving. */
const STANDS_STILL = 150;
/** The names of pieces, or how to tell them from the position. */
export type Glow = Iterable<string> | ((state: CubeState) => Iterable<string>);

/** A piece starts to glow quickly and stops a little slower, in ms. */
const FADE = { in: 120, out: 260 };
/**
 * A pulse means "look here", and a steady glow means "these pieces go in". Each time it's at its brightest for a moment, and then gets weak and
 * comes back. After `rest` without a turn it stays at its brightest until the next one, so a forgotten cube isn't drawn all the time. In ms.
 */
const PULSE = { bright: 700, dip: 1500, rest: 30_000 };
/** About a twentieth of a degree. */
const UNSEEN = 0.001;

interface Running { move: Move; turn: Turn; start: number; duration: number; done: () => void }

/** A cube on the page that can be turned, dragged and zoomed. It only redraws when something changed. */
export class CubeView implements Turner {
  private readonly host: HTMLElement;
  private readonly take: typeof takePainter;
  private painter: Painter;
  private state: CubeState = SOLVED;
  private look: Look;
  private angle: Angle = DEFAULT_ANGLE;
  private rotation: Matrix = STRAIGHT;
  private running: Running | null = null;
  private frame = 0;
  /** There is something new to draw. */
  private isOld = true;
  private isSharp = true;
  /** Which pieces should glow, and how strongly they do now. */
  private glow: Glow = [];
  private isPlaying = false;
  private wanted: ReadonlySet<string> = new Set();
  private lit = new Map<string, number>();
  private fadesSince: number | null = null;
  /** Since when it pulses, or null when it's steady or rests, and how bright it is. */
  private isPulsing = false;
  private pulseFrom: number | null = null;
  private pulse = 1;
  private turnedAt = -Infinity;
  private readonly lessMotion = matchMedia('(prefers-reduced-motion: reduce)');
  private movedAt = -Infinity;
  private drag: { id: number; x: number; y: number } | null = null;
  private readonly sizeWatcher: ResizeObserver;

  /** `host` is where it goes. The cube fills it. */
  constructor(host: HTMLElement, look: Look, take = takePainter) {
    this.host = host;
    this.take = take;
    this.look = look;
    this.painter = take(this.changePainter, look.style);
    host.replaceChildren(this.painter.canvas);
    this.sizeWatcher = new ResizeObserver(() => this.redraw());
    this.sizeWatcher.observe(host);
    host.addEventListener('pointerdown', this.onDown);
    host.addEventListener('pointermove', this.onMove);
    host.addEventListener('pointerup', this.onUp);
    host.addEventListener('pointercancel', this.onUp);
    host.addEventListener('wheel', this.onWheel, { passive: false });
  }

  dispose(): void {
    cancelAnimationFrame(this.frame);
    sharpness.rest();
    this.running = null;
    this.sizeWatcher.disconnect();
    givePainterBack(this.changePainter);
    this.painter.canvas.remove();
    this.host.removeEventListener('pointerdown', this.onDown);
    this.host.removeEventListener('pointermove', this.onMove);
    this.host.removeEventListener('pointerup', this.onUp);
    this.host.removeEventListener('pointercancel', this.onUp);
    this.host.removeEventListener('wheel', this.onWheel);
  }

  /** Another style, or the graphics card stopped or came back. Everything about the cube is in here, so the other drawing goes on right away. */
  private readonly changePainter = (): void => {
    this.painter = this.take(this.changePainter, this.look.style);
    if (this.painter.canvas.parentNode !== this.host) this.host.replaceChildren(this.painter.canvas);
    this.redraw();
  };

  setLook(look: Look): void {
    const isOtherStyle = look.style !== this.look.style;
    this.look = look;
    if (isOtherStyle) {
      sharpness.startOver();
      this.changePainter();
    } else this.redraw();
  }

  /** Shows a position at once. Any turn in progress is dropped without finishing. */
  setState(state: CubeState): void {
    this.running = null;
    this.state = state;
    this.redraw();
  }

  turn(move: Move, duration: number, done: () => void): void {
    this.finish();
    this.turnedAt = performance.now();
    if (this.isPulsing) this.pulseFrom ??= this.turnedAt;
    if (duration <= 0) {
      this.state = applyMove(this.state, move);
      this.redraw();
      done();
      return;
    }
    this.running = { move, turn: turnOf(move), start: performance.now(), duration, done };
    this.redraw();
  }

  /** Jumps to the end of the turn in progress. */
  finish(): void {
    const { running } = this;
    if (!running) return;
    this.running = null;
    this.state = applyMove(this.state, running.move);
    this.redraw();
    running.done();
  }

  setAngle(angle: Angle): void {
    this.angle = angle;
    this.redraw();
  }

  get seenFrom(): Angle {
    return this.angle;
  }

  resetAngle(): void {
    this.angle = DEFAULT_ANGLE;
    this.redraw();
  }

  /** Turns the whole cube, on top of the viewing angle. A smart cube's sensor drives this. */
  setRotation(rotation: Rotation | null): void {
    const next = rotation ? toMatrix(rotation) : STRAIGHT;
    // A cube that lies still keeps saying so. Nobody would see a difference this small.
    if (next.every((row, i) => row.every((v, k) => Math.abs(v - this.rotation[i][k]) < UNSEEN))) return;
    this.rotation = next;
    this.moved();
  }

  /**
   * Which pieces glow, by the letters of their sides in alphabetical order, or how to tell from the position. They fade in and out within a
   * moment while something moves, and with `isPlaying` between two turns too. Otherwise it's at once. With `isPulsing` they all pulse.
   */
  setGlow(glow: Glow, isPlaying = false, isPulsing = false): void {
    this.glow = glow;
    this.isPlaying = isPlaying;
    if (isPulsing !== this.isPulsing) {
      this.isPulsing = isPulsing;
      this.pulseFrom = isPulsing ? performance.now() : null;
      if (isPulsing) this.turnedAt = performance.now();
    }
    this.redraw();
  }

  /** How bright the pulse is now. It counts as a movement, so a slow graphics card draws it less sharp too. */
  private updatePulse(now: number): void {
    // While the glow fades out, it goes on from as bright as it was.
    if (!this.isPulsing && this.fadesSince !== null && !this.wanted.size) return;
    let pulse = 1;
    if (this.pulseFrom !== null && !this.lessMotion.matches) {
      const dip = (now - this.pulseFrom) % (PULSE.bright + PULSE.dip) - PULSE.bright;
      if (dip >= 0) pulse = 0.5 + 0.5 * Math.cos((dip / PULSE.dip) * 2 * Math.PI);
      // It only rests from its brightest, so it never jumps.
      if (dip < 0 && now - this.turnedAt >= PULSE.rest) this.pulseFrom = null;
      else this.movedAt = now;
    }
    if (pulse !== this.pulse) this.isOld = true;
    this.pulse = pulse;
  }

  /** Works out what should glow now. */
  private updateGlow(now: number): void {
    const wanted = new Set(typeof this.glow === 'function' ? this.glow(this.state) : this.glow);
    const isThere = wanted.size === this.lit.size && [...wanted].every((p) => this.lit.get(p) === 1);
    this.wanted = wanted;
    if (isThere) this.fadesSince = null;
    else if (this.running || this.isPlaying) this.fadesSince ??= now;
    else {
      this.fadesSince = null;
      this.lit = new Map([...wanted].map((p) => [p, 1]));
      this.isOld = true;
    }
  }

  /** The next step of the fading, from the time that passed. */
  private fade(now: number): void {
    if (this.fadesSince === null) return;
    // After a pause it goes on from where it was.
    const passed = Math.min(100, now - this.fadesSince);
    const next = new Map<string, number>();
    for (const piece of new Set([...this.lit.keys(), ...this.wanted])) {
      const strength = this.lit.get(piece) ?? 0;
      const to = this.wanted.has(piece) ? Math.min(1, strength + passed / FADE.in) : Math.max(0, strength - passed / FADE.out);
      if (to) next.set(piece, to);
    }
    this.lit = next;
    const isThere = next.size === this.wanted.size && [...this.wanted].every((p) => next.get(p) === 1);
    this.fadesSince = isThere ? null : now;
    this.isOld = true;
    this.movedAt = now;
  }

  private redraw(): void {
    this.isOld = true;
    this.frame ||= requestAnimationFrame(this.onFrame);
  }

  /** Redraws as a movement, which may be less sharp. */
  private moved(): void {
    this.movedAt = performance.now();
    this.redraw();
  }

  private readonly onFrame = (): void => {
    this.frame = 0;
    const now = performance.now();
    if (this.running && now - this.running.start >= this.running.duration) this.finish();
    this.updateGlow(now);
    this.fade(now);
    this.updatePulse(now);
    const { running, host } = this;
    if (running) this.movedAt = now;
    const isMoving = now - this.movedAt < STANDS_STILL;
    const width = host.clientWidth;
    const height = host.clientHeight;
    if (width && height && (this.isOld || !(isMoving || this.isSharp))) {
      const sharp = isMoving ? sharpness.now : 1;
      this.isSharp = sharp === 1;
      this.painter.paint({
        ...this.look,
        state: this.state,
        rotation: this.rotation,
        lit: this.lit,
        pulse: this.pulse,
        turn: running && { ...running.turn, done: Math.max(0, (now - running.start) / running.duration) },
      }, this.angle, width, height, Math.min(3, window.devicePixelRatio || 1), sharp);
    }
    this.isOld = false;
    if (running || this.fadesSince !== null) this.redraw();
    // It goes on until the cube stands still, also without anything to draw, to see whether the pictures keep coming in time.
    if (isMoving) {
      sharpness.refreshed(now);
      this.frame ||= requestAnimationFrame(this.onFrame);
    } else sharpness.rest();
  };

  private readonly onDown = (e: PointerEvent): void => {
    if (e.button !== 0) return;
    this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    this.host.setPointerCapture(e.pointerId);
  };

  private readonly onMove = (e: PointerEvent): void => {
    if (this.drag?.id !== e.pointerId) return;
    this.angle = dragged(this.angle, e.clientX - this.drag.x, e.clientY - this.drag.y);
    this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    this.moved();
  };

  private readonly onUp = (e: PointerEvent): void => {
    if (this.drag?.id === e.pointerId) this.drag = null;
  };

  private readonly onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    this.angle = zoomed(this.angle, Math.sign(e.deltaY));
    this.moved();
  };
}
