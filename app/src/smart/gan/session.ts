// Turns raw GAN packets into an ordered, gap-free list of moves and a cube state.
// Knows nothing about Tauri or browsers: bytes come in, bytes go out.
//
// The ordering and history recovery follow the Gen4 driver in gan-web-bluetooth
// and smartcube-web-bluetooth (MIT, see public/licenses/smart-cube.txt).

import type { Rotation } from '../../cube3d/camera.ts';
import { combine, type Pieces, toState, TURN_PIECES } from '../../cube/pieces.ts';
import {
  GanCipher, parsePacket, requestBattery, requestHistory, requestState,
  type GanMove,
} from './protocol.ts';

export type SessionEvent =
  /** The first state after connecting, or a correction. */
  | { type: 'state'; state: Pieces; serial: number; reason: 'connected' | 'corrected'; lostMoves: number }
  | { type: 'move'; move: GanMove; state: Pieces; recovered: boolean;
      /** When its packet came in. For a recovered move, when it was recovered. */
      arrived: number;
      /** For a recovered move: the cube's time of the next move that is known. It happened before that. */
      before: number | null }
  /** The cube reported its full state and it equals the tracked one. */
  | { type: 'confirmed'; serial: number }
  | { type: 'gyro'; quaternion: Rotation }
  | { type: 'battery'; percent: number }
  | { type: 'problem'; message: string };

interface PendingMove extends GanMove { recovered: boolean; arrived: number }

/** How long a gap may stay open before giving up and using the cube's own state. */
const GIVE_UP_MS = 3000;
/** A serial this close behind the last one is a late repeat, not a 240-move gap. */
const STALE_FROM = 240;

export class GanSession {
  private readonly cipher: GanCipher;
  private readonly send: (packet: Uint8Array) => Promise<void>;
  private readonly emit: (event: SessionEvent) => void;

  private state: Pieces | null = null;
  /** Serial of the last move given to the app. */
  private lastSerial = -1;
  /** Newest serial the cube has mentioned. */
  private newestSerial = -1;
  private lastMoveAt = -Infinity;
  private gapSince: number | null = null;
  private pending: PendingMove[] = [];

  constructor(
    address: string,
    send: (packet: Uint8Array) => Promise<void>,
    emit: (event: SessionEvent) => void,
  ) {
    this.cipher = new GanCipher(address);
    this.send = send;
    this.emit = emit;
  }

  async start(): Promise<void> {
    await this.send(this.cipher.encrypt(requestState()));
    await this.send(this.cipher.encrypt(requestBattery()));
  }

  askBattery(): Promise<void> {
    return this.send(this.cipher.encrypt(requestBattery()));
  }

  /** Feed packets in the order they arrived. `now` is any steady clock in ms. */
  receive(encrypted: Uint8Array, now: number): void {
    try {
      const packet = parsePacket(this.cipher.decrypt(encrypted));
      switch (packet.type) {
        case 'moves': return this.onMoves(packet.moves, now);
        case 'history': return this.onHistory(packet.moves, now);
        case 'state': return this.onState(packet.serial, packet.state, now);
        case 'gyro': return this.emit(packet);
        case 'battery': return this.emit(packet);
      }
    } catch (error) {
      this.emit({ type: 'problem', message: error instanceof Error ? error.message : String(error) });
    }
  }

  private onMoves(moves: GanMove[], now: number): void {
    // Without a starting state there is nothing to apply moves to.
    if (!this.state) return;
    for (const move of moves) {
      const ahead = this.ahead(move.serial);
      if (ahead === 0 || ahead >= STALE_FROM) continue;
      if (this.pending.some((p) => p.serial === move.serial)) continue;
      this.newestSerial = move.serial;
      this.lastMoveAt = now;
      this.pending.push({ ...move, recovered: false, arrived: now });
    }
    this.release(now);
    this.requestMissing();
  }

  private onHistory(moves: GanMove[], now: number): void {
    if (!this.state) return;
    let added = false;
    for (const move of moves) {
      const ahead = this.ahead(move.serial);
      if (ahead === 0) continue;
      const head = this.pending[0];
      // Newest first, so each usable move goes directly in front of the previous one.
      const fits = head
        ? ahead < this.ahead(head.serial) && move.serial === ((head.serial - 1) & 0xff)
        : ahead <= this.ahead(this.newestSerial);
      if (!fits) continue;
      this.pending.unshift({ ...move, recovered: true, arrived: now });
      added = true;
    }
    this.release(now);
    // A long gap, or one across 255 -> 0, needs more than one request.
    if (added) this.requestMissing();
  }

  private onState(serial: number, state: Pieces, now: number): void {
    if (!this.state) {
      this.lastSerial = this.newestSerial = serial;
      this.adopt(state, 'connected', 0);
      return;
    }

    const ahead = this.ahead(serial);
    if (ahead === 0) {
      if (toState(state) === toState(this.state)) this.emit({ type: 'confirmed', serial });
      else this.adopt(state, 'corrected', 0);
      return;
    }
    if (ahead >= STALE_FROM) return;

    // The cube is ahead of us, so moves are missing or still on their way.
    if (this.ahead(this.newestSerial) < ahead) this.newestSerial = serial;
    this.gapSince ??= now;
    if (now - this.gapSince > GIVE_UP_MS) {
      const received = this.pending.filter((p) => this.ahead(p.serial) <= ahead).length;
      const later = this.pending.filter((p) => this.ahead(p.serial) > ahead);
      this.lastSerial = serial;
      this.pending = later;
      this.gapSince = null;
      this.adopt(state, 'corrected', ahead - received);
      this.release(now);
      return;
    }
    // While moves are streaming in, the next one will reveal the gap anyway.
    // Serial 0 is skipped because of a firmware bug at the 255 -> 0 wrap.
    if (serial !== 0 && now - this.lastMoveAt > 500) this.requestMissing();
  }

  private adopt(state: Pieces, reason: 'connected' | 'corrected', lostMoves: number): void {
    this.state = state;
    this.emit({ type: 'state', state, serial: this.lastSerial, reason, lostMoves });
  }

  /** Hands over every pending move whose turn it is. */
  private release(now: number): void {
    while (this.state && this.pending.length && this.ahead(this.pending[0].serial) === 1) {
      const { recovered, arrived, ...move } = this.pending.shift()!;
      this.lastSerial = move.serial;
      this.state = combine(this.state, TURN_PIECES[move.face * 3 + (move.direction ? 2 : 0)]);
      const before = recovered ? this.pending.find((p) => p.cubeTime !== null)?.cubeTime ?? null : null;
      this.emit({ type: 'move', move, recovered, arrived, before, state: this.state });
    }
    if (this.lastSerial === this.newestSerial) this.gapSince = null;
    else this.gapSince ??= now;
  }

  private requestMissing(): void {
    if (this.lastSerial === this.newestSerial) return;
    const head = this.pending[0];
    const from = head ? head.serial : (this.newestSerial + 1) & 0xff;
    // A failed request is not fatal: the next move or state packet asks again.
    this.send(this.cipher.encrypt(requestHistory(from, this.ahead(from)))).catch(() => {});
  }

  /** How many moves after the last released one this serial is, 0 to 255. */
  private ahead(serial: number): number {
    return (serial - this.lastSerial) & 0xff;
  }
}
