// Everything about one solve with a smart cube, so it can be looked at and replayed later. It is saved apart from the
// solve and only loaded when someone asks for it.

import type { Rotation } from '../cube3d/camera.ts';
import type { CubeState } from '../cube/cube.ts';
import { type Color, COLORS, isSideOf } from '../cube/colors.ts';
import type { Move } from '../cube/notation.ts';
import { toPieces, toState } from '../cube/pieces.ts';

export interface RecordedMove {
  move: Move;
  /** On the cube's own clock, in ms since the solve started. Null when nobody knows. */
  time: number | null;
  /** It got lost on the way and was asked for again. */
  recovered: boolean;
}

export interface Recording {
  /** The colors on top and in front. Every letter in here depends on them. */
  top: Color;
  front: Color;
  /** Where the stickers were when the solve started. */
  start: CubeState;
  moves: RecordedMove[];
  /** How far the cube was turned from being held as asked, about 10 times a second. `time` is in ms since the start. */
  held: (Rotation & { time: number })[];
  /** How it was held while following the scramble, so as asked. Null when nobody knows, like in older recordings. */
  asAsked?: Rotation | null;
  /** Turns are missing, because the connection dropped or a packet never came. */
  incomplete: boolean;
  /** How many moves came before the first missing turns. Unknown in older recordings. */
  gap?: number;
}

/** As it is saved. Small, because there can be thousands. */
export interface SavedRecording {
  version: 1;
  top: Color;
  front: Color;
  start: CubeState;
  /** Like "R 0 U' 132 F* ?". A * means recovered, and a ? that the time isn't known. */
  moves: string;
  /** For each sample 6 bytes, as base64: ms since the last one (2), then w, x, y and z times 127. */
  held: string;
  /** w, x, y and z. */
  asAsked?: readonly number[];
  incomplete: boolean;
  gap?: number;
}

const SAMPLE = 6;
const LONGEST_GAP = 0xffff;

export function pack({ moves, held, asAsked, ...rest }: Recording): SavedRecording {
  const bytes = new Uint8Array(held.length * SAMPLE);
  const view = new DataView(bytes.buffer);
  let last = 0;
  held.forEach(({ time, w, x, y, z }, i) => {
    const gap = Math.max(0, Math.min(LONGEST_GAP, Math.round(time - last)));
    view.setUint16(i * SAMPLE, gap);
    [w, x, y, z].forEach((v, k) => view.setInt8(i * SAMPLE + 2 + k, Math.round(v * 127)));
    last += gap;
  });
  return {
    version: 1, ...rest,
    moves: moves.map(({ move, time, recovered }) => `${move}${recovered ? '*' : ''} ${time === null ? '?' : Math.round(time)}`).join(' '),
    ...(asAsked && { asAsked: [asAsked.w, asAsked.x, asAsked.y, asAsked.z].map((v) => Math.round(v * 1000) / 1000) }),
    held: btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join('')),
  };
}

export function unpack({ version: _, moves, held, asAsked, ...rest }: SavedRecording): Recording {
  const bytes = Uint8Array.from(atob(held), (c) => c.charCodeAt(0));
  if (bytes.length % SAMPLE) throw new Error('A sample is cut off.');
  const view = new DataView(bytes.buffer);
  const words = moves ? moves.split(' ') : [];
  if (words.length % 2) throw new Error('A move has no time.');
  let time = 0;
  return {
    ...rest,
    ...(asAsked && { asAsked: { w: asAsked[0], x: asAsked[1], y: asAsked[2], z: asAsked[3] } }),
    moves: Array.from({ length: words.length / 2 }, (__, i) => ({
      move: words[i * 2].replace('*', ''), recovered: words[i * 2].endsWith('*'), time: words[i * 2 + 1] === '?' ? null : Number(words[i * 2 + 1]),
    })),
    held: Array.from({ length: bytes.length / SAMPLE }, (__, i) => {
      time += view.getUint16(i * SAMPLE);
      const [w, x, y, z] = [2, 3, 4, 5].map((k) => view.getInt8(i * SAMPLE + k) / 127);
      return { time, w, x, y, z };
    }),
  };
}

/** A recording as it comes from the disk, or null when it is damaged and nothing in it can be trusted. */
export function readRecording(value: unknown): Recording | null {
  try {
    const { version, incomplete, gap } = value as SavedRecording;
    const recording = unpack(value as SavedRecording);
    const { top, front, start, moves, held, asAsked } = recording;
    const isNumber = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
    let last = 0;
    const isFine = version === 1 && COLORS.includes(top) && isSideOf(top, front) && typeof incomplete === 'boolean'
      && toState(toPieces(start)) === start && moves.length > 0
      && moves.every(({ move, time }) => {
        if (!/^[URFDLB]'?$/.test(move) || (time !== null && !(isNumber(time) && time >= last))) return false;
        last = time ?? last;
        return true;
      })
      && [...held, ...(asAsked ? [asAsked] : [])].every(({ w, x, y, z }) => Math.abs(Math.hypot(w, x, y, z) - 1) < 0.1)
      && (gap === undefined || (isNumber(gap) && gap >= 0 && gap <= moves.length));
    return isFine ? recording : null;
  } catch {
    return null;
  }
}
