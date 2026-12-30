// One smart cube: finding it, connecting, keeping the connection, and where its stickers are.

import type { Rotation } from '../cube3d/camera.ts';
import type { CubeState } from '../cube/cube.ts';
import { applyMove } from '../cube/cube.ts';
import type { Color } from '../cube/colors.ts';
import type { Move } from '../cube/notation.ts';
import { combine, inverseOf, type Pieces, toPieces, toState } from '../cube/pieces.ts';
import { CubeClock } from './clock.ts';
import { GAN_GEN4, moveName } from './gan/protocol.ts';
import { GanSession, type SessionEvent } from './gan/session.ts';
import { type Held, HOLDS } from './HoldFinder.ts';
import { angleOf, between, holdFor, multiply, opposite } from './hold.ts';
import { type CubeLink, LinkProblem } from './link.ts';

export interface FoundCube { address: string; name: string }

export interface CubeStatus {
  phase: 'off' | 'looking' | 'none' | 'bluetooth-off' | 'no-bluetooth' | 'connecting' | 'failed' | 'connected' | 'lost';
  found: readonly FoundCube[];
  /** The cube it is connected to, or was. */
  cube: FoundCube | null;
  battery: number | null;
  /** Why it couldn't connect, when there is something useful to say. */
  problem: string | null;
}

/** One quarter turn, named by how the cube is held. */
export interface CubeTurn {
  move: Move;
  /** The cube's own name for it, which doesn't depend on how it's held. */
  own: Move;
  state: CubeState;
  /** On the cube's own clock, in ms. Null for a turn that got lost on the way and was asked for again. */
  cubeTime: number | null;
  /** The same on this PC's clock. For a recovered turn it is the latest it can have been. */
  at: number;
  recovered: boolean;
}

/** The position changed without turns that explain it. */
export interface CubeJump {
  state: CubeState;
  reason: 'connected' | 'corrected' | 'reset' | 'held';
  /** Whether turns were made that CubeForge never got to know. */
  lostTurns: boolean;
}

interface Listeners { turn: (turn: CubeTurn) => void; jump: (jump: CubeJump) => void; sample: (rotation: Rotation, at: number) => void }

/** What stays known about a cube: how its own idea of its stickers differs from the real ones. */
export interface Memory { load(address: string): CubeState | null; save(address: string, correction: CubeState | null): void }

/** People hold a cube tilted. Further away than this, in degrees, nobody can say what the sensor means. */
const CLEAR = 35;

/** In ms. Tests use shorter ones. */
export const USUAL_WAITS = { nothingFound: 20_000, firstReport: 6_000, retry: 1_500, battery: 60_000 };

const OFF: CubeStatus = { phase: 'off', found: [], cube: null, battery: null, problem: null };

/** "GANi4_A26E" becomes "GAN i4". */
export const niceName = (name: string) => name.replace(/_.*$/, '').replace(/^GAN[- ]?(?=\S)/i, 'GAN ');

export class SmartCube {
  private readonly link: CubeLink | null;
  private readonly memory: Memory;
  private readonly waits: typeof USUAL_WAITS;
  readonly now: () => number;
  private readonly watchers = new Set<() => void>();
  private readonly listeners: { [K in keyof Listeners]: Set<Listeners[K]> } = { turn: new Set(), jump: new Set(), sample: new Set() };
  status: CubeStatus = OFF;

  /** Goes up whenever something else starts, so that answers to older questions are ignored. */
  private round = 0;
  private timers: ReturnType<typeof setTimeout>[] = [];
  private session: GanSession | null = null;
  private batteryTimer: ReturnType<typeof setInterval> | undefined;
  private clock = new CubeClock();

  /** The position as the cube reports it, and what to put in front to get the real one. */
  private own: Pieces | null = null;
  private serial = -1;
  private correction: Pieces | null = null;
  private held: CubeState | null = null;
  private hold = holdFor('White', 'Green');
  /** The colors on top and in front. */
  colors: { top: Color; front: Color } = { top: 'White', front: 'Green' };

  private from: Rotation | null = null;
  private to: Rotation | null = null;
  private sampleAt = 0;
  private gap = 100;
  /** What the sensor said when the cube was held as asked, and how that was. */
  private center: { sensor: Rotation; axes: Rotation } | null = null;
  /** Someone or a scramble said how it was held at that moment. Right after connecting that's only assumed. */
  private isCentered = false;

  constructor(link: CubeLink | null, memory: Memory, waits = USUAL_WAITS, now = () => performance.now()) {
    this.link = link;
    this.memory = memory;
    this.waits = waits;
    this.now = now;
  }

  readonly subscribe = (watcher: () => void): (() => void) => {
    this.watchers.add(watcher);
    return () => void this.watchers.delete(watcher);
  };

  on<K extends keyof Listeners>(kind: K, listener: Listeners[K]): () => void {
    this.listeners[kind].add(listener);
    return () => void this.listeners[kind].delete(listener);
  }

  /** Where the stickers are, as the cube is held. Null when no cube is connected. */
  get position(): CubeState | null {
    return this.status.phase === 'connected' ? this.held : null;
  }

  // ---------------------------------------------------------------- finding and connecting

  /** Starts looking for cubes. It gives up after a while when nothing shows up. */
  async look(): Promise<void> {
    if (!this.link || ['connected', 'connecting', 'lost'].includes(this.status.phase)) return;
    const round = this.start({ ...OFF, phase: 'looking' });
    try {
      await this.link.scan(({ address, name }) => {
        if (round !== this.round || !name || !/^GAN/i.test(name)) return;
        const found = [...this.status.found.filter((f) => f.address !== address), { address, name: niceName(name) }];
        if (!this.status.found.some((f) => f.address === address && f.name === niceName(name))) this.set({ found });
      });
      this.later(this.waits.nothingFound, () => {
        if (this.status.found.length) return;
        this.set({ phase: 'none' });
        this.link!.stopScan().catch(() => {});
      });
    } catch (error) {
      if (round !== this.round) return;
      const kind = error instanceof LinkProblem ? error.kind : 'other';
      this.set({ phase: kind === 'off' ? 'bluetooth-off' : kind === 'missing' ? 'no-bluetooth' : 'none' });
    }
  }

  /** The page with the list was left. A connection stays. */
  stopLooking(): void {
    if (['connected', 'connecting', 'lost', 'off'].includes(this.status.phase)) return;
    this.start(OFF);
    this.link?.stopScan().catch(() => {});
  }

  async connect(cube: FoundCube): Promise<void> {
    this.forgetSession();
    const round = this.start({ ...OFF, phase: 'connecting', cube });
    this.center = this.from = this.to = null;
    this.isCentered = false;
    try {
      await this.link!.stopScan().catch(() => {});
      await this.open(cube, round);
    } catch (error) {
      if (round !== this.round) return;
      this.forgetSession();
      this.link!.disconnect().catch(() => {});
      const kind = error instanceof LinkProblem ? error.kind : 'other';
      if (kind === 'off') this.start({ ...OFF, phase: 'bluetooth-off' });
      else this.start({ ...OFF, phase: 'failed', cube, problem: kind === 'unsupported' ? 'unsupported' : null });
    }
  }

  /** Disconnects, cancels connecting, or stops trying to reconnect. */
  disconnect(): void {
    this.start(OFF);
    this.forgetSession();
    this.held = null;
    this.link?.stopScan().catch(() => {});
    this.link?.disconnect().catch(() => {});
  }

  /** Looks for the lost cube again right now. */
  tryNow(): void {
    if (this.status.phase === 'lost') void this.reconnect();
  }

  /** Connects and waits until the cube said where its stickers are. */
  private async open(cube: FoundCube, round: number): Promise<void> {
    // It may have been cancelled while the search was stopping. Then nothing may start any more.
    if (round !== this.round) throw new Error('Something else started.');
    let ready = () => {};
    let failed = (_: Error) => {};
    const reported = new Promise<void>((resolve, reject) => { ready = resolve; failed = reject; });
    reported.catch(() => {});
    this.clock = new CubeClock();
    const session = new GanSession(cube.address, (packet) => this.link!.send(packet), (event) => {
      if (session !== this.session) return;
      this.receive(event);
      if (event.type === 'state') ready();
    });
    this.session = session;
    const saved = this.memory.load(cube.address);
    this.correction = saved ? toPieces(saved) : null;
    await this.link!.connect(cube.address, GAN_GEN4, (packet) => {
      if (session === this.session) session.receive(packet, this.now());
    }, () => {
      if (session !== this.session) return;
      failed(new Error('It disconnected.'));
      if (this.status.phase === 'connected') this.lose();
    });
    if (round !== this.round) throw new Error('Something else started.');
    await session.start();
    const limit = setTimeout(() => failed(new Error('It said nothing.')), this.waits.firstReport);
    await reported.finally(() => clearTimeout(limit));
    this.askBattery(session);
  }

  private askBattery(session: GanSession): void {
    clearInterval(this.batteryTimer);
    if (session !== this.session) return;
    this.batteryTimer = setInterval(() => session.askBattery().catch(() => {}), this.waits.battery);
  }

  private forgetSession(): void {
    this.session = null;
    clearInterval(this.batteryTimer);
  }

  private lose(): void {
    this.forgetSession();
    this.set({ phase: 'lost' });
    this.link!.disconnect().catch(() => {});
    void this.reconnect();
  }

  /** Keeps trying until it works or someone stops it. A sleeping cube is only heard once it wakes up, so it listens. */
  private async reconnect(): Promise<void> {
    const { cube } = this.status;
    const round = this.start({ ...this.status, phase: 'lost' });
    while (round === this.round && cube) {
      try {
        await new Promise<void>((heard, failed) => {
          this.later(this.waits.retry * 10, () => failed(new Error('Nothing yet.')));
          this.link!.scan((device) => { if (device.address === cube.address) heard(); }).catch(failed);
        });
        if (round !== this.round) return;
        await this.link!.stopScan().catch(() => {});
        await this.open(cube, round);
        return;
      } catch {
        if (round !== this.round) return;
        this.forgetSession();
        await this.link!.stopScan().catch(() => {});
        await this.link!.disconnect().catch(() => {});
        await new Promise((r) => setTimeout(r, this.waits.retry));
      }
    }
  }

  // ---------------------------------------------------------------- stickers

  private receive(event: SessionEvent): void {
    switch (event.type) {
      case 'state': {
        const before = this.own;
        // After connecting again, turns were lost when the cube counted on or is somewhere else.
        const moved = before !== null && (event.serial !== this.serial || toState(before) !== toState(event.state));
        this.own = event.state;
        this.serial = event.serial;
        this.jump(event.reason, event.reason === 'corrected' || (this.status.phase === 'lost' && moved), true);
        break;
      }
      case 'move': {
        const { move, arrived, before, recovered } = event;
        if (move.cubeTime !== null) this.clock.add(move.cubeTime, arrived);
        this.own = event.state;
        this.serial = move.serial;
        const own = moveName(move);
        const name = this.hold.move(own);
        this.held = applyMove(this.held!, name);
        const known = move.cubeTime ?? before;
        const turn: CubeTurn = { move: name, own, state: this.held, cubeTime: move.cubeTime, at: (known !== null && this.clock.toLocal(known)) || arrived, recovered };
        for (const l of this.listeners.turn) l(turn);
        break;
      }
      case 'gyro': this.sample(event.quaternion); break;
      case 'battery': if (event.percent !== this.status.battery) this.set({ battery: event.percent }); break;
    }
  }

  private jump(reason: CubeJump['reason'], lostTurns: boolean, reported = false): void {
    const real = this.correction ? combine(this.correction, this.own!) : this.own!;
    this.held = this.hold.state(toState(real));
    // Only now it counts as connected, so nobody ever sees an older position.
    if (reported && this.status.phase !== 'connected') this.set({ phase: 'connected' });
    const jump: CubeJump = { state: this.held, reason, lostTurns };
    for (const l of this.listeners.jump) l(jump);
  }

  /** The real cube is solved right now, whatever it thinks itself. From here on its reports are read that way. */
  resetToSolved(): void {
    if (!this.own || !this.status.cube) return;
    this.correction = inverseOf(this.own);
    this.memory.save(this.status.cube.address, toState(this.correction));
    this.jump('reset', false);
  }

  /** The colors on top and in front, which decide what every side is called. */
  setHold(top: Color, front: Color): void {
    const next = holdFor(top, front);
    if (next === this.hold) return;
    this.colors = { top, front };
    this.hold = next;
    if (this.own && this.held) this.jump('held', false);
    this.watchers.forEach((w) => w());
  }

  // ---------------------------------------------------------------- how it is held

  private sample(sensor: Rotation): void {
    const now = this.now();
    this.from = this.sensorAt(now) ?? sensor;
    this.gap = Math.max(40, Math.min(200, now - this.sampleAt));
    this.to = sensor;
    this.sampleAt = now;
    this.center ??= { sensor, axes: this.hold.axes };
    const rotation = this.asHeld(sensor);
    for (const l of this.listeners.sample) l(rotation, now);
  }

  /** The sensor only speaks about 10 times a second, so in between the cube glides to where it was last. */
  private sensorAt(now: number): Rotation | null {
    return this.from && this.to && between(this.from, this.to, Math.min(1, (now - this.sampleAt) / this.gap));
  }

  private asHeld(sensor: Rotation, axes = this.hold.axes): Rotation {
    const { center } = this;
    return multiply(multiply(center!.axes, multiply(opposite(center!.sensor), sensor)), opposite(axes));
  }

  /** The last thing the sensor said, as it says it. Only two of these can be compared, and recenter() doesn't change them. */
  get sensor(): Rotation | null {
    return this.to;
  }

  /** Someone said how it was held, so what the sensor says about that can be trusted. */
  get knowsHold(): boolean {
    return this.to !== null && this.isCentered;
  }

  /** How the sensor sees it held now, or null when it isn't clear or can't be trusted. */
  get seenHold(): Held | null {
    if (!this.to || !this.isCentered) return null;
    const [best] = HOLDS.map((held) => ({ held, angle: angleOf(this.asHeld(this.to!, holdFor(held.top, held.front).axes)) })).toSorted((a, b) => a.angle - b.angle);
    return best.angle < CLEAR ? best.held : null;
  }

  /** The turns say that it's held as asked. When the sensor sees that very differently, the sensor is wrong. Returns whether it was. */
  trustTurns(): boolean {
    if (!this.to || !this.center || angleOf(this.asHeld(this.to)) <= CLEAR) return false;
    this.recenter();
    return true;
  }

  /** How far it has turned from being held as asked. Null when the sensor hasn't said anything. */
  rotation(now = this.now()): Rotation | null {
    const sensor = this.sensorAt(now);
    return sensor && this.center && this.asHeld(sensor);
  }

  /** Whether the cube on screen is still on its way to the last thing the sensor said. */
  isGliding(now = this.now()): boolean {
    return now - this.sampleAt < this.gap;
  }

  /** The cube is held as asked right now, or was when it had turned this far. */
  recenter(from: Rotation | null = null): void {
    if (!this.to || !this.center) return;
    const { sensor, axes } = this.center;
    this.center = { sensor: from ? multiply(sensor, multiply(opposite(axes), multiply(from, this.hold.axes))) : this.to, axes: this.hold.axes };
    this.isCentered = true;
    for (const l of this.listeners.sample) l(this.asHeld(this.to), this.now());
  }

  // ----------------------------------------------------------------

  private start(status: CubeStatus): number {
    this.timers.forEach(clearTimeout);
    this.timers = [];
    this.status = status;
    this.watchers.forEach((w) => w());
    return ++this.round;
  }

  private later(ms: number, work: () => void): void {
    const { round } = this;
    this.timers.push(setTimeout(() => { if (round === this.round) work(); }, ms));
  }

  private set(change: Partial<CubeStatus>): void {
    this.status = { ...this.status, ...change };
    this.watchers.forEach((w) => w());
  }
}
