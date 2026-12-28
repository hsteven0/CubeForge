// Two tables with the shortest way to go. Each position stores its exact distance to solved, modulo 3, in 2 bits.
// One turn changes a distance by at most 1, so from a known distance the remainder is enough to know the
// exact distance of every neighbor. Nothing is estimated or cut off.

import {
  arrangementFlip, arrangementTurn, cornerTurn, crossIndex, CROSS_POSITIONS, edgeTurn, freeRank, HOME, TURN_COUNT, xcrossIndex, XCROSS_POSITIONS,
} from './coordinates.ts';
import { FINGERPRINTS, type TableName } from './tableInfo.ts';

export async function isIntact(name: TableName, table: BufferSource): Promise<boolean> {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', table));
  return Array.from(hash, (b) => b.toString(16).padStart(2, '0')).join('') === FINGERPRINTS[name];
}

const UNSEEN = 255;

function pack(distances: Uint8Array): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(distances.length / 4);
  for (let i = 0; i < distances.length; i++) out[i >> 2] |= (distances[i] % 3) << ((i & 3) * 2);
  return out;
}

export const readTable = (table: Uint8Array, i: number) => (table[i >> 2] >> ((i & 3) << 1)) & 3;

export function buildCross(): Uint8Array<ArrayBuffer> {
  const distance = new Uint8Array(CROSS_POSITIONS).fill(UNSEEN);
  distance[crossIndex(HOME.arrangement, HOME.flips)] = 0;
  for (let depth = 0, found = true; found; depth++) {
    found = false;
    for (let i = 0; i < CROSS_POSITIONS; i++) {
      if (distance[i] !== depth) continue;
      for (let t = 0; t < TURN_COUNT; t++) {
        const at = (i >> 4) * TURN_COUNT + t;
        const next = crossIndex(arrangementTurn[at], (i & 15) ^ arrangementFlip[at]);
        if (distance[next] === UNSEEN) {
          distance[next] = depth + 1;
          found = true;
        }
      }
    }
  }
  return pack(distance);
}

/** Takes many seconds. `progress` gets a number from 0 to 1. */
export function buildXCross(progress: (part: number) => void): Uint8Array<ArrayBuffer> {
  // All flips and corners for one placement of the five edges.
  const BLOCK = 32 * 24;
  const blocks = XCROSS_POSITIONS / BLOCK;
  /** Where the slot's edge is in each block. */
  const placeAt = new Uint8Array(blocks);
  for (let i = 0; i < freeRank.length; i++) {
    if (freeRank[i] !== UNSEEN) placeAt[Math.floor(i / 12) * 8 + freeRank[i]] = i % 12;
  }
  const distance = new Uint8Array(XCROSS_POSITIONS).fill(UNSEEN);
  distance[xcrossIndex(HOME.arrangement, HOME.flips, HOME.edge, HOME.corner)] = 0;
  const hits = new Uint16Array(BLOCK);
  let done = 0;
  for (let depth = 0; ; depth++) {
    let total = 0;
    for (let block = 0; block < blocks; block++) {
      const base = block * BLOCK;
      let count = 0;
      for (let i = 0; i < BLOCK; i++) if (distance[base + i] === depth) hits[count++] = i;
      if (count) {
        total += count;
        const arrangement = block >> 3;
        const place = placeAt[block];
        for (let t = 0; t < TURN_COUNT; t++) {
          const at = arrangement * TURN_COUNT + t;
          const edge = edgeTurn[place * 2 * TURN_COUNT + t];
          const nextBase = xcrossIndex(arrangementTurn[at], 0, edge & ~1, 0);
          const flip = (arrangementFlip[at] << 1) | (edge & 1);
          for (let h = 0; h < count; h++) {
            const bits = (hits[h] / 24) | 0;
            const next = nextBase + (bits ^ flip) * 24 + cornerTurn[(hits[h] - bits * 24) * TURN_COUNT + t];
            if (distance[next] === UNSEEN) distance[next] = depth + 1;
          }
        }
      }
      if (block % 5000 === 0) progress((done + total) / XCROSS_POSITIONS);
    }
    if (!total) return pack(distance);
    done += total;
  }
}
