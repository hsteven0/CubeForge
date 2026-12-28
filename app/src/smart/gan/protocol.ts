// GAN Gen4 protocol (GAN i4): packet encryption, parsing and commands.
//
// Adapted from gan-web-bluetooth, Copyright (c) 2022 Anton (Andy) Fedotov, and
// smartcube-web-bluetooth, Copyright (c) Pau Oliva and Andy Fedotov.
// Both MIT licensed. The full notices are in public/licenses/smart-cube.txt. They must stay with this code,
// and they come with the app.

import aesjs from 'aes-js';
import type { Rotation } from '../../cube3d/camera.ts';
import { FACES } from '../../cube/geometry.ts';
import { isOdd, type Pieces } from '../../cube/pieces.ts';

/** Where a GAN i4 listens and talks. */
export const GAN_GEN4 = {
  service: '00000010-0000-fff7-fff6-fff5fff4fff0',
  command: '0000fff5-0000-1000-8000-00805f9b34fb',
  state: '0000fff6-0000-1000-8000-00805f9b34fb',
} as const;

const BASE_KEY = [0x01, 0x02, 0x42, 0x28, 0x31, 0x91, 0x16, 0x07, 0x20, 0x05, 0x18, 0x54, 0x42, 0x11, 0x12, 0x53];
const BASE_IV = [0x11, 0x03, 0x32, 0x28, 0x21, 0x01, 0x76, 0x27, 0x20, 0x95, 0x78, 0x14, 0x32, 0x12, 0x02, 0x43];

/** AES-128-CBC on two overlapping 16-byte blocks, salted with the cube's Bluetooth address. */
export class GanCipher {
  private readonly key = Uint8Array.from(BASE_KEY);
  private readonly iv = Uint8Array.from(BASE_IV);

  constructor(address: string) {
    const parts = address.split(/[:-]/);
    if (parts.length !== 6 || !parts.every((p) => /^[0-9a-f]{2}$/i.test(p))) {
      throw new Error(`"${address}" is not a Bluetooth address.`);
    }
    parts.reverse().forEach((part, i) => {
      const salt = parseInt(part, 16);
      this.key[i] = (this.key[i] + salt) % 0xff;
      this.iv[i] = (this.iv[i] + salt) % 0xff;
    });
  }

  encrypt(packet: Uint8Array): Uint8Array {
    return this.transform(packet, 'encrypt');
  }

  decrypt(packet: Uint8Array): Uint8Array {
    return this.transform(packet, 'decrypt');
  }

  private transform(packet: Uint8Array, direction: 'encrypt' | 'decrypt'): Uint8Array {
    if (packet.length < 16) throw new Error(`GAN packets have at least 16 bytes, this one has ${packet.length}.`);
    const out = Uint8Array.from(packet);
    const offsets = packet.length > 16 ? [0, packet.length - 16] : [0];
    if (direction === 'decrypt') offsets.reverse();
    for (const offset of offsets) {
      const cbc = new aesjs.ModeOfOperation.cbc(this.key, this.iv);
      out.set(cbc[direction](out.subarray(offset, offset + 16)), offset);
    }
    return out;
  }
}

export interface GanMove {
  serial: number;
  /** Index into URFDLB, in the GAN's own layout. */
  face: number;
  /** 0 = clockwise, 1 = counterclockwise. */
  direction: number;
  /** The cube's own clock in ms. Null for moves recovered from history. */
  cubeTime: number | null;
}

export type GanPacket =
  | { type: 'moves'; moves: GanMove[] }
  | { type: 'history'; moves: GanMove[] }
  | { type: 'state'; serial: number; state: Pieces }
  | { type: 'gyro'; quaternion: Rotation }
  | { type: 'battery'; percent: number }
  | { type: 'other'; code: number };

/** Why a position is impossible, or null when it is fine. */
function whatIsWrong({ corners, twists, edges }: Pieces): string | null {
  const isComplete = (pieces: number[]) => pieces.every((_, piece) => pieces.includes(piece));
  if (!isComplete(corners) || !isComplete(edges)) return 'a piece is missing';
  if (twists.some((t) => t > 2)) return 'a corner is twisted too far';
  if (isOdd(corners) !== isOdd(edges)) return 'two pieces are swapped';
  return null;
}

const LIVE_FACE_CODES = [2, 32, 8, 1, 16, 4];
const HISTORY_FACE_CODES = [1, 5, 3, 0, 4, 2];
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

export function parsePacket(packet: Uint8Array): GanPacket {
  const view = new DataView(packet.buffer, packet.byteOffset, packet.byteLength);
  const bits = (start: number, length: number) => {
    let value = 0;
    for (let i = start; i < start + length; i++) value = (value << 1) | ((packet[i >> 3] >> (7 - (i & 7))) & 1);
    return value;
  };
  const code = packet[0];
  const length = packet[1];

  switch (code) {
    case 0x01: {
      // One notification can hold several 9-byte moves.
      const moves: GanMove[] = [];
      for (let at = 0; at + 9 <= packet.length && packet[at] === 0x01; at += 9) {
        const face = LIVE_FACE_CODES.indexOf(packet[at + 8] & 0x3f);
        const direction = packet[at + 8] >> 6;
        if (face < 0 || direction > 1) throw new Error('Move packet has an unknown face or direction.');
        moves.push({ serial: packet[at + 6], face, direction, cubeTime: view.getUint32(at + 2, true) });
      }
      return { type: 'moves', moves };
    }

    case 0xd1: {
      // Newest first, 4 bits per move.
      const moves: GanMove[] = [];
      const count = Math.min((length - 1) * 2, (packet.length - 3) * 2);
      for (let i = 0; i < count; i++) {
        const face = HISTORY_FACE_CODES.indexOf(bits(24 + 4 * i, 3));
        if (face >= 0) {
          moves.push({ serial: (packet[2] - i) & 0xff, face, direction: bits(27 + 4 * i, 1), cubeTime: null });
        }
      }
      return { type: 'history', moves };
    }

    case 0xed: {
      const cp: number[] = [], co: number[] = [], ep: number[] = [], eo: number[] = [];
      for (let i = 0; i < 7; i++) {
        cp.push(bits(32 + i * 3, 3));
        co.push(bits(53 + i * 2, 2));
      }
      cp.push(28 - sum(cp));
      co.push((3 - (sum(co) % 3)) % 3);
      for (let i = 0; i < 11; i++) {
        ep.push(bits(69 + i * 4, 4));
        eo.push(bits(113 + i, 1));
      }
      ep.push(66 - sum(ep));
      eo.push(sum(eo) % 2);
      const state = { corners: cp, twists: co, edges: ep, flips: eo };
      const problem = whatIsWrong(state);
      if (problem) throw new Error(`Cube state packet is invalid: ${problem}.`);
      return { type: 'state', serial: packet[2], state };
    }

    case 0xec: {
      const component = (at: number) => {
        const raw = view.getUint16(at, false);
        return ((raw & 0x8000 ? -1 : 1) * (raw & 0x7fff)) / 0x7fff;
      };
      return { type: 'gyro', quaternion: { w: component(2), x: component(4), y: component(6), z: component(8) } };
    }

    case 0xef: {
      const percent = packet[1 + length];
      if (percent === undefined) throw new Error('Battery packet is too short.');
      return { type: 'battery', percent: Math.min(percent, 100) };
    }

    default:
      return { type: 'other', code };
  }
}

export function moveName(move: GanMove): string {
  return FACES[move.face] + (move.direction ? "'" : '');
}

const command = (...bytes: number[]) => {
  const packet = new Uint8Array(20);
  packet.set(bytes);
  return packet;
};

export const requestState = () => command(0xdd, 0x04, 0x00, 0xed);
export const requestBattery = () => command(0xdd, 0x04, 0x00, 0xef);

/** Asks for `count` moves ending at `serial`. */
export function requestHistory(serial: number, count: number): Uint8Array {
  // The cube answers in pairs ending at an odd serial.
  if (serial % 2 === 0) serial = (serial - 1) & 0xff;
  count = Math.min(Math.max(count, 2), 32);
  if (count % 2) count++;
  // Firmware bug: history that crosses 255 -> 0 comes back as false D moves.
  count = Math.min(count, serial + 1);
  return command(0xd1, 0x04, serial, 0x00, count, 0x00);
}
