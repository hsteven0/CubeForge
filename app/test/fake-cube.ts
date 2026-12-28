// A pretend GAN i4, only for tests. It keeps a cube, writes real encrypted packets, and answers history requests,
// including the firmware's false D moves at 255 -> 0.
import type { Rotation } from '../src/cube3d/camera.ts';
import { SOLVED } from '../src/cube/cube.ts';
import { FACES } from '../src/cube/geometry.ts';
import { combine, type Pieces, toPieces, TURN_PIECES } from '../src/cube/pieces.ts';
import { GAN_GEN4, GanCipher } from '../src/smart/gan/protocol.ts';
import { type CubeLink, type LinkIds, LinkProblem, type NearbyDevice } from '../src/smart/link.ts';

const LIVE = [2, 32, 8, 1, 16, 4];
const HISTORY = [1, 5, 3, 0, 4, 2];

export class FakeCube {
  state: Pieces = toPieces(SOLVED);
  serial: number;
  readonly cipher: GanCipher;
  private readonly log = new Map<number, { face: number; direction: number }>();

  constructor(address: string, serial = 0) {
    this.cipher = new GanCipher(address);
    this.serial = serial;
  }

  /** Turns a side and returns the 9 bytes of that move. */
  turn(face: number, direction: number, time = 0): number[] {
    this.serial = (this.serial + 1) & 0xff;
    this.state = combine(this.state, TURN_PIECES[face * 3 + (direction ? 2 : 0)]);
    this.log.set(this.serial, { face, direction });
    return [1, 7, time & 255, (time >> 8) & 255, (time >> 16) & 255, (time >> 24) & 255, this.serial, 0, (direction << 6) | LIVE[face]];
  }

  packet(...bytes: number[]): Uint8Array {
    const out = new Uint8Array(20);
    out.set(bytes);
    return this.cipher.encrypt(out);
  }

  statePacket(): Uint8Array {
    let bits = '';
    const put = (value: number, length: number) => { bits += value.toString(2).padStart(length, '0'); };
    put(0xed, 8); put(16, 8); put(this.serial, 8); put(0, 8);
    this.state.corners.slice(0, 7).forEach((v) => put(v, 3));
    this.state.twists.slice(0, 7).forEach((v) => put(v, 2));
    put(0, 2);
    this.state.edges.slice(0, 11).forEach((v) => put(v, 4));
    this.state.flips.slice(0, 11).forEach((v) => put(v, 1));
    return this.packet(...(bits.padEnd(160, '0').match(/.{8}/g)!.map((b) => parseInt(b, 2))));
  }

  batteryPacket(percent: number): Uint8Array {
    return this.packet(0xef, 0x01, percent);
  }

  gyroPacket({ w, x, y, z }: Rotation): Uint8Array {
    const bytes = [w, x, y, z].flatMap((v) => { const raw = Math.round(Math.abs(v) * 0x7fff) | (v < 0 ? 0x8000 : 0); return [raw >> 8, raw & 255]; });
    return this.packet(0xec, 0x08, ...bytes);
  }

  /** The reply to a command, or null when there is none. */
  answer(encrypted: Uint8Array): Uint8Array | null {
    const request = this.cipher.decrypt(encrypted);
    if (request[0] === 0xdd) return request[3] === 0xed ? this.statePacket() : this.batteryPacket(82);
    if (request[0] !== 0xd1) return null;
    const [, , start, , count] = request;
    const nibbles = Array.from({ length: count }, (_, i) => {
      const move = start - i < 0 ? undefined : this.log.get(start - i);
      return move ? (HISTORY[move.face] << 1) | move.direction : 0;
    });
    const bytes = [0xd1, count / 2 + 1, start];
    for (let i = 0; i < count; i += 2) bytes.push((nibbles[i] << 4) | nibbles[i + 1]);
    return this.packet(...bytes);
  }
}

/** Small repeatable random generator (mulberry32). */
export function seededRandom(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** What can go wrong on the way. Each gets a packet and says how late it is in ms, or null when it is lost. */
export type Weather = (kind: 'move' | 'history' | 'other') => number | null;

/** Bluetooth with one pretend cube nearby. The cube's own clock runs differently from the PC's. */
export class FakeLink implements CubeLink {
  static readonly ADDRESS = 'AA:BB:CC:DD:EE:01';
  readonly cube = new FakeCube(FakeLink.ADDRESS, 250);
  problem: LinkProblem | null = null;
  nearby = true;
  /** Refuses to connect. */
  refuses: LinkProblem | null = null;
  weather: Weather = () => 0;
  scanning = false;
  connected = false;
  /** Connecting takes a few steps, each this long in ms. The real one takes about a second in all. */
  step = 0;
  private newest = 0;
  /** Says nothing after connecting, like something that isn't a cube. */
  silent = false;
  settingsOpened = 0;
  private onPacket: ((packet: Uint8Array) => void) | null = null;
  private onDropped: (() => void) | null = null;
  private onDevice: ((device: NearbyDevice) => void) | null = null;
  clock: () => number;

  constructor(clock: () => number = () => performance.now() + 5_000_000) {
    this.clock = clock;
  }

  async scan(onDevice: (device: NearbyDevice) => void): Promise<void> {
    if (this.problem) throw this.problem;
    this.scanning = true;
    this.onDevice = onDevice;
    setTimeout(() => this.advertise());
  }

  advertise(): void {
    // A cube that is connected to something can't be found.
    if (!this.scanning || !this.nearby || this.connected) return;
    this.onDevice?.({ address: '11:22:33:44:55:66', name: null });
    this.onDevice?.({ address: '11:22:33:44:55:67', name: 'Headphones' });
    this.onDevice?.({ address: FakeLink.ADDRESS, name: 'GANi4_EE01' });
  }

  async stopScan(): Promise<void> {
    if (this.step) await new Promise((r) => setTimeout(r, this.step));
    this.scanning = false;
  }

  async connect(_: string, ids: LinkIds, onPacket: (packet: Uint8Array) => void, onDropped: () => void): Promise<void> {
    if (this.problem) throw this.problem;
    // Like the real one in slot.rs: only the newest request counts, and a cancelled one hangs up.
    const number = ++this.newest;
    const pause = async () => {
      await new Promise((r) => setTimeout(r, this.step));
      if (number !== this.newest) throw new LinkProblem('other', 'It was cancelled.');
    };
    await pause();
    if (this.refuses) throw this.refuses;
    if (!this.nearby || ids.service !== GAN_GEN4.service) throw new LinkProblem('other', 'It is out of reach.');
    this.connected = true;
    if (this.step) for (let i = 0; i < 3; i++) await pause();
    this.onPacket = onPacket;
    this.onDropped = onDropped;
  }

  async send(packet: Uint8Array): Promise<void> {
    if (!this.connected) throw new LinkProblem('other', 'No cube is connected.');
    if (this.silent) return;
    const reply = this.cube.answer(packet);
    if (reply) this.deliver(reply, this.cube.cipher.decrypt(packet)[0] === 0xd1 ? 'history' : 'other');
  }

  async disconnect(): Promise<void> {
    this.newest++;
    this.connected = false;
    this.onPacket = this.onDropped = null;
  }

  async openSettings(): Promise<void> {
    this.settingsOpened++;
  }

  deliver(packet: Uint8Array, kind: Parameters<Weather>[0]): void {
    const { onPacket } = this;
    const late = this.weather(kind);
    if (!onPacket || late === null) return;
    if (late) setTimeout(() => onPacket(packet), late);
    else onPacket(packet);
  }

  /** Turns like "R" or "U'" by the cube's own colors: U is white and F is green. A half turn is two quarters. */
  turn(text: string, time = this.clock()): void {
    for (const move of text.split(' ').filter(Boolean)) {
      for (let n = move.includes('2') ? 2 : 1; n--;) this.deliver(this.cube.packet(...this.cube.turn(FACES.indexOf(move[0]), move.endsWith("'") ? 1 : 0, Math.round(time))), 'move');
    }
  }

  /** What it says about once a second by itself. */
  report(): void {
    this.deliver(this.cube.statePacket(), 'other');
  }

  hold(rotation: Rotation): void {
    this.deliver(this.cube.gyroPacket(rotation), 'other');
  }

  /** The connection drops, like when the cube goes out of reach. */
  drop(): void {
    const { onDropped } = this;
    this.connected = false;
    this.onPacket = this.onDropped = null;
    onDropped?.();
  }
}
