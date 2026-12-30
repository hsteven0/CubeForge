import { applyMove, type CubeState, SOLVED, type Turn, turnOf } from '../cube/cube.ts';
import { type Move, wayBack } from '../cube/notation.ts';
import type { PausingTurner } from '../playback/Player.ts';
import { type Angle, DEFAULT_ANGLE, dragged, type Matrix, type Rotation, STRAIGHT, toMatrix, zoomed } from './camera.ts';
import { eased, type Painter, type Rgb, type Scene } from './painter.ts';
import { givePainterBack, takePainter } from './painters.ts';
import { type Allowed, arrowsAround, DIRECTION_SHOWS, type Grip, gripAt, isEnough, isSameGrip, type Layer as PulledLayer, layerFor, moveOf, partOf, type Screen, timeOf, wayFor } from './pulling.ts';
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
/** Up and down once, for a gentle pulse. */
const GENTLE = 1800;
/** About a twentieth of a degree. */
const UNSEEN = 0.001;

/** What a sheet over the cube gets to know. */
export interface Seen {
  angle: Angle;
  width: number;
  height: number;
  density: number;
  style: Scene['style'];
  /** Without the turn on screen. */
  state: CubeState;
  /** `isPulled` while the mouse holds the layer. */
  turn: (Turn & { done: number; isPulled: boolean }) | null;
  isGliding: boolean;
  now: number;
}
/** A sheet over the cube. It's drawn along with the cube, and as long as it says that something on it moves. */
export interface Layer {
  readonly canvas: HTMLCanvasElement;
  draw(seen: Seen): boolean;
}

/** The camera on its way to another angle, from 0 to 1. */
interface Glide { start: number; duration: number; angleAt: (part: number) => Partial<Angle> }

interface Running {
  move: Move; turn: Turn; start: number; duration: number; done: () => void;
  /** Stopped here in the middle, from 0 to 1. Null while it goes on. */
  held: number | null;
}

/** What the mouse may do on this cube besides moving the view. */
export interface Hands {
  allowed: Allowed;
  /** Whether anything can be turned right now. If not, dragging moves the view. */
  canTurn(): boolean;
  /** Someone took hold of a layer, so whatever turns by itself has to stop. */
  grab(): void;
  /** The layer was let go far enough. This has to call `turn` with the same move, which then goes on from where the layer is. */
  turn(move: Move, at: number): void;
}

/** A sticker someone holds with the mouse. */
interface Pull {
  id: number;
  grip: Grip;
  /** Where the way of the layer begins on screen, and where the mouse was last. */
  from: { x: number; y: number };
  last: { x: number; y: number };
  /** Null until the direction is clear. */
  layer: (PulledLayer & { way: NonNullable<ReturnType<typeof wayFor>> }) | null;
  /** How much of a quarter turn it has come, and how fast that grows, for each ms. */
  part: number;
  quarters: number;
  speed: number;
  at: number;
}
/** A turn that was let go early goes on as fast as one of 260 ms, or springs back in 160 ms. */
const LET_GO = { turn: 260, back: 160 };
/** Holding still for this long before letting go isn't a flick, in ms. */
const STOPPED = 90;

/** A cube on the page that can be turned, dragged and zoomed. It only redraws when something changed. */
export class CubeView implements PausingTurner {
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
  /** A gentle pulse goes up and down evenly, and the pieces never get much weaker. */
  private isGentle = false;
  private readonly layers: Layer[] = [];
  private gliding: Glide | null = null;
  private turnedAt = -Infinity;
  private readonly lessMotion = matchMedia('(prefers-reduced-motion: reduce)');
  private movedAt = -Infinity;
  private drag: { id: number; x: number; y: number } | null = null;
  /** Null while the mouse only moves the view. */
  private hands: Hands | null = null;
  private pull: Pull | null = null;
  /** The layer that follows the mouse, or springs back. `time` is where a turn would be then, from 0 to 1. */
  private pulled: { move: Move; turn: Turn; time: number; back: { from: number; since: number } | null } | null = null;
  /** Only while a turn that the mouse let go is handed over. */
  private letGo: { move: Move; time: number } | null = null;
  private hover: Grip | null = null;
  private readonly arrows = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  private shownArrows = '';
  private readonly watchers = new Set<(part: number) => void>();
  private readonly pullWatchers = new Set<(move: Move | null, part: number) => void>();
  private wasPulled = false;
  private readonly sizeWatcher: ResizeObserver;

  /** `host` is where it goes. The cube fills it. */
  constructor(host: HTMLElement, look: Look, take = takePainter) {
    this.host = host;
    this.take = take;
    this.look = look;
    this.painter = take(this.changePainter, look.style);
    this.arrows.setAttribute('class', 'turn-arrows');
    this.arrows.setAttribute('aria-hidden', 'true');
    host.replaceChildren(this.painter.canvas);
    this.sizeWatcher = new ResizeObserver(() => this.redraw());
    this.sizeWatcher.observe(host);
    host.addEventListener('pointerdown', this.onDown);
    host.addEventListener('pointermove', this.onMove);
    host.addEventListener('pointerup', this.onUp);
    host.addEventListener('pointercancel', this.onUp);
    host.addEventListener('wheel', this.onWheel, { passive: false });
    host.addEventListener('pointerleave', this.onLeave);
    host.addEventListener('contextmenu', this.onContextMenu);
  }

  dispose(): void {
    this.setHands(null);
    cancelAnimationFrame(this.frame);
    sharpness.rest();
    this.running = null;
    this.sizeWatcher.disconnect();
    givePainterBack(this.changePainter);
    this.painter.canvas.remove();
    this.arrows.remove();
    this.layers.forEach((l) => l.canvas.remove());
    this.host.removeEventListener('pointerdown', this.onDown);
    this.host.removeEventListener('pointermove', this.onMove);
    this.host.removeEventListener('pointerup', this.onUp);
    this.host.removeEventListener('pointercancel', this.onUp);
    this.host.removeEventListener('wheel', this.onWheel);
    this.host.removeEventListener('pointerleave', this.onLeave);
    this.host.removeEventListener('contextmenu', this.onContextMenu);
  }

  /** Another style, or the graphics card stopped or came back. Everything about the cube is in here, so the other drawing goes on right away. */
  private readonly changePainter = (): void => {
    this.painter = this.take(this.changePainter, this.look.style);
    if (this.painter.canvas.parentNode !== this.host) this.host.replaceChildren(this.painter.canvas, ...this.layers.map((l) => l.canvas), ...(this.hands ? [this.arrows] : []));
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
    this.pulled = null;
    this.state = state;
    this.redraw();
  }

  turn(move: Move, duration: number, done: () => void): void {
    this.finish();
    this.pulled = null;
    this.turnedAt = performance.now();
    // It goes on from where the mouse let it go, without a jump.
    const from = this.letGo?.move === move ? this.letGo.time : 0;
    if (from) duration = LET_GO.turn;
    if (this.isPulsing) this.pulseFrom ??= this.turnedAt;
    if (duration <= 0) {
      this.state = applyMove(this.state, move);
      this.redraw();
      done();
      return;
    }
    this.running = { move, turn: turnOf(move), start: performance.now() - from * duration, duration, done, held: null };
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

  /** Stops the turn in progress where it is. False when there is none. */
  hold(): boolean {
    if (!this.running) return false;
    this.running.held ??= this.timeIn(this.running, performance.now());
    this.redraw();
    return true;
  }

  /** Goes on with it from there. */
  resume(): void {
    const { running } = this;
    if (!running || running.held === null) return;
    running.start = performance.now() - running.held * running.duration;
    running.held = null;
    this.redraw();
  }

  /** Takes it back from exactly there. */
  reverse(done: () => void): void {
    const { running } = this;
    if (!running) return;
    const now = performance.now();
    const time = 1 - this.timeIn(running, now);
    const move = wayBack(running.move);
    this.state = applyMove(this.state, running.move);
    this.running = { move, turn: turnOf(move), start: now - time * running.duration, duration: running.duration, done, held: null };
    this.redraw();
  }

  /** From 0 to 1. */
  private timeIn({ start, duration, held }: Running, now: number): number {
    return held ?? Math.max(0, Math.min(1, (now - start) / duration));
  }

  /**
   * Calls back while the mouse holds a layer: which turn that would be, and how much of it, from 0 to 1. Null once it's let go and back in its
   * place, or turns by itself. Returns how to stop.
   */
  watchPull(watcher: (move: Move | null, part: number) => void): () => void {
    this.pullWatchers.add(watcher);
    return () => void this.pullWatchers.delete(watcher);
  }

  /** Calls back with every picture of a turn: how much of the way it has come, from 0 to 1. Returns how to stop. */
  watchTurn(watcher: (part: number) => void): () => void {
    this.watchers.add(watcher);
    if (this.running) watcher(eased(this.timeIn(this.running, performance.now())));
    return () => void this.watchers.delete(watcher);
  }

  /** What the mouse may turn, or null to only move the view. */
  setHands(hands: Hands | null): void {
    this.hands = hands;
    // Only then, because the browser smooths text differently when anything lies over the cube, even if it's empty.
    if (hands) this.host.append(this.arrows);
    else this.arrows.remove();
    if (!hands) {
      this.pull = null;
      if (this.pulled) this.springBack();
      this.hover = null;
    }
    this.updateHover();
  }

  addLayer(layer: Layer): void {
    this.layers.push(layer);
    this.host.append(layer.canvas);
    if (this.hands) this.host.append(this.arrows);
    this.redraw();
  }
  /** Something on a sheet changed. The cube itself stays as it is. */
  redrawLayers(): void {
    this.frame ||= requestAnimationFrame(this.onFrame);
  }

  /** Moves the camera, unless someone wants less motion. Then it's there at once. Whoever drags the cube stops it. */
  glide(angleAt: (part: number) => Partial<Angle>, duration: number): void {
    if (this.lessMotion.matches || duration <= 0) {
      this.gliding = null;
      this.angle = { ...this.angle, ...angleAt(1) };
      this.redraw();
      return;
    }
    this.gliding = { start: performance.now(), duration, angleAt };
    this.moved();
  }
  get isGliding(): boolean {
    return this.gliding !== null;
  }
  private updateGlide(now: number): void {
    const { gliding } = this;
    if (!gliding) return;
    const part = Math.min(1, (now - gliding.start) / gliding.duration);
    this.angle = { ...this.angle, ...gliding.angleAt(part) };
    if (part === 1) this.gliding = null;
    this.movedAt = now;
    this.isOld = true;
  }

  setAngle(angle: Angle): void {
    this.gliding = null;
    this.angle = angle;
    this.redraw();
  }

  /** Someone else moves the camera, picture by picture. It's drawn again every time, whatever changed. */
  follow(angle: Angle): void {
    this.gliding = null;
    this.angle = angle;
    this.moved();
  }

  get seenFrom(): Angle {
    return this.angle;
  }

  resetAngle(): void {
    this.gliding = null;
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
   * moment while something moves, and with `isPlaying` between two turns too. Otherwise it's at once. With `isPulsing` they all pulse, and with
   * `isGentle` evenly.
   */
  setGlow(glow: Glow, isPlaying = false, isPulsing = false, isGentle = false): void {
    this.glow = glow;
    this.isPlaying = isPlaying;
    this.isGentle = isGentle;
    if (isPulsing !== this.isPulsing) {
      this.isPulsing = isPulsing;
      this.pulseFrom = isPulsing ? performance.now() : null;
      if (isPulsing) this.turnedAt = performance.now();
    }
    this.redraw();
  }

  /** Starts the pulse again at its brightest, because it's about something else now. */
  wake(): void {
    this.turnedAt = performance.now();
    if (this.isPulsing) this.pulseFrom = this.turnedAt;
    this.redraw();
  }

  /** How bright the pulse is now. It counts as a movement, so a slow graphics card draws it less sharp too. */
  private updatePulse(now: number): void {
    // While the glow fades out, it goes on from as bright as it was.
    if (!this.isPulsing && this.fadesSince !== null && !this.wanted.size) return;
    let pulse = 1;
    if (this.pulseFrom !== null && !this.lessMotion.matches) {
      const lap = this.isGentle ? GENTLE : PULSE.bright + PULSE.dip;
      const passed = (now - this.pulseFrom) % lap;
      const dip = this.isGentle ? (passed / GENTLE) * PULSE.dip : passed - PULSE.bright;
      if (dip >= 0) pulse = 0.5 + 0.5 * Math.cos((dip / PULSE.dip) * 2 * Math.PI);
      // It only rests from its brightest, so it never jumps.
      if ((this.isGentle ? passed < 50 : dip < 0) && now - this.turnedAt >= PULSE.rest) this.pulseFrom = null;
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
    if (this.running?.held === null && now - this.running.start >= this.running.duration) this.finish();
    this.updateBack(now);
    this.updateGlide(now);
    this.updateGlow(now);
    this.fade(now);
    this.updatePulse(now);
    const { running, host } = this;
    const isTurning = running !== null && running.held === null;
    if (isTurning || this.pulled?.back) this.movedAt = now;
    const time = running ? this.timeIn(running, now) : this.pulled?.time;
    if (running) for (const watcher of this.watchers) watcher(eased(time!));
    if (this.pulled || this.wasPulled) for (const watcher of this.pullWatchers) watcher(this.pulled?.move ?? null, this.pulled ? eased(this.pulled.time) : 0);
    this.wasPulled = this.pulled !== null;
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
        isGentle: this.isGentle,
        turn: time === undefined ? null : { ...(running ?? this.pulled!).turn, done: time },
      }, this.angle, width, height, Math.min(3, window.devicePixelRatio || 1), sharp);
    }
    if (width && height && this.layers.length) {
      const seen: Seen = {
        angle: this.angle, width, height, density: Math.min(3, window.devicePixelRatio || 1), style: this.look.style, state: this.state, isGliding: this.isGliding, now,
        turn: time === undefined ? null : { ...(running ?? this.pulled!).turn, done: time, isPulled: !running },
      };
      // Every sheet gets drawn, also when an earlier one moves.
      if (this.layers.filter((layer) => layer.draw(seen)).length) this.redrawLayers();
    }
    this.updateArrows();
    this.isOld = false;
    if (isTurning || this.pulled?.back || this.gliding || this.fadesSince !== null) this.redraw();
    // It goes on until the cube stands still, also without anything to draw, to see whether the pictures keep coming in time.
    if (isMoving) {
      sharpness.refreshed(now);
      this.frame ||= requestAnimationFrame(this.onFrame);
    } else sharpness.rest();
  };

  private readonly onDown = (e: PointerEvent): void => {
    this.gliding = null;
    if (this.hands) {
      if (this.drag || this.pull) return;
      // Where someone presses decides, and it never changes in the middle of a drag. Any other button always moves the view.
      const grip = e.button === 0 && this.hands.canTurn() ? gripAt(this.screen, this.pointOf(e)) : null;
      if (grip) {
        const here = { x: e.clientX, y: e.clientY };
        this.pull = { id: e.pointerId, grip, from: here, last: here, layer: null, part: 0, quarters: 0, speed: 0, at: e.timeStamp };
        this.host.setPointerCapture(e.pointerId);
        this.updateHover();
        return;
      }
      this.hover = null;
      this.updateHover();
    } else if (e.button !== 0) return;
    this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    this.host.setPointerCapture(e.pointerId);
  };

  private readonly onMove = (e: PointerEvent): void => {
    if (this.pull) {
      if (this.pull.id === e.pointerId) this.pullTo(this.pull, e);
      return;
    }
    if (this.drag?.id !== e.pointerId) {
      if (this.hands && !this.drag) this.hoverAt(e);
      return;
    }
    this.angle = dragged(this.angle, e.clientX - this.drag.x, e.clientY - this.drag.y);
    this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    this.moved();
  };

  private readonly onUp = (e: PointerEvent): void => {
    const { pull } = this;
    if (pull?.id === e.pointerId) {
      // A quick drag can end before the browser told about all of its way.
      const isCancelled = e.type === 'pointercancel';
      if (!isCancelled && (e.clientX !== pull.last.x || e.clientY !== pull.last.y)) this.pullTo(pull, e);
      this.pull = null;
      this.drop(pull, e.timeStamp, isCancelled);
      if (this.hands) this.hoverAt(e);
      return;
    }
    if (this.drag?.id !== e.pointerId) return;
    this.drag = null;
    if (this.hands) this.hoverAt(e);
  };

  private readonly onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    this.angle = zoomed(this.angle, Math.sign(e.deltaY));
    this.moved();
  };

  private readonly onLeave = (): void => {
    if (this.pull || !this.hover) return;
    this.hover = null;
    this.updateHover();
  };

  private readonly onContextMenu = (e: Event): void => {
    // The right button moves the view.
    if (this.hands) e.preventDefault();
  };

  // ---------------------------------------------------------------- turning with the mouse

  private get screen(): Screen {
    return { angle: this.angle, width: this.host.clientWidth, height: this.host.clientHeight };
  }
  private pointOf(e: PointerEvent): [number, number] {
    const at = this.host.getBoundingClientRect();
    return [e.clientX - at.left, e.clientY - at.top];
  }

  /** The layer follows the mouse, as soon as it's clear which one. */
  private pullTo(pull: Pull, e: PointerEvent): void {
    pull.last = { x: e.clientX, y: e.clientY };
    if (!pull.layer) {
      const [dx, dy] = [e.clientX - pull.from.x, e.clientY - pull.from.y];
      const way = Math.hypot(dx, dy) < DIRECTION_SHOWS ? null : wayFor(this.screen, pull.grip, dx, dy);
      const layer = way && layerFor(pull.grip, way.direction, this.hands!.allowed);
      if (!layer) return;
      this.hands!.grab();
      this.finish();
      pull.layer = { ...layer, way };
      // It counts from where the direction was clear, so nothing of a quick drag gets lost.
      const shown = DIRECTION_SHOWS / Math.hypot(dx, dy);
      pull.from = { x: pull.from.x + dx * shown, y: pull.from.y + dy * shown };
      pull.at = e.timeStamp - 16;
    } else if (!this.pulled) return; // Something else turned the cube meanwhile.
    const { layer } = pull;
    const part = partOf(layer.way, e.clientX - pull.from.x, e.clientY - pull.from.y);
    pull.speed = 0.6 * pull.speed + (0.4 * (Math.abs(part) - pull.part)) / Math.max(1, e.timeStamp - pull.at);
    pull.at = e.timeStamp;
    pull.part = Math.abs(part);
    // Back over the start, it turns the other way.
    pull.quarters = part < 0 ? -layer.quarters : layer.quarters;
    this.pulled = { move: moveOf(layer, pull.quarters), turn: { axis: layer.axis, layers: layer.layers, quarters: pull.quarters }, time: timeOf(pull.part), back: null };
    this.moved();
  }

  private drop(pull: Pull, at: number, isCancelled: boolean): void {
    const { pulled } = this;
    if (!pull.layer || !pulled) return;
    const speed = at - pull.at > STOPPED ? 0 : pull.speed;
    if (!isCancelled && isEnough(pull.part, speed)) {
      const move = moveOf(pull.layer, pull.quarters);
      this.letGo = { move, time: pulled.time };
      try {
        this.hands?.turn(move, at);
      } finally {
        this.letGo = null;
      }
    }
    // Not far enough, or nobody wanted the turn.
    if (this.pulled === pulled) this.springBack();
  }

  private springBack(): void {
    this.pulled!.back = { from: eased(this.pulled!.time), since: performance.now() };
    this.redraw();
  }
  private updateBack(now: number): void {
    const back = this.pulled?.back;
    if (!back) return;
    const left = 1 - Math.min(1, (now - back.since) / LET_GO.back);
    this.isOld = true;
    if (left) this.pulled!.time = timeOf(back.from * left * left);
    else this.pulled = null;
  }

  private hoverAt(e: PointerEvent): void {
    const grip = this.hands?.canTurn() ? gripAt(this.screen, this.pointOf(e)) : null;
    const isSame = isSameGrip(grip, this.hover);
    this.hover = grip;
    if (!isSame || !this.host.dataset.mouse) this.updateHover();
  }
  private updateHover(): void {
    const { host, hands, pull, hover } = this;
    if (hands) host.dataset.mouse = pull ? 'holds' : hover ? 'layer' : 'view';
    else delete host.dataset.mouse;
    this.updateArrows();
  }
  /** Small arrows show the ways the sticker under the mouse can go, while nothing turns. */
  private updateArrows(): void {
    const { hands, hover } = this;
    const isShown = hands && hover && !this.pull && !this.drag && !this.running && !this.pulled && hands.canTurn();
    const lines = isShown ? arrowsAround(this.screen, hover, hands.allowed) : [];
    const text = lines.join(' | ');
    if (text === this.shownArrows) return;
    this.shownArrows = text;
    this.arrows.replaceChildren(...lines.flatMap((points) => ['under', 'over'].map((name) => {
      const line = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
      line.setAttribute('points', points);
      line.setAttribute('class', name);
      return line;
    })));
  }
}
