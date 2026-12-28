// Solves any position in few moves, with Herbert Kociemba's two-phase method.
//
// Phase 1 brings the cube into the group of positions that U, D, R2, L2, F2 and B2 alone can solve:
// nothing twisted or flipped, and the four middle layer edges in the middle layer. Phase 2 finishes it.
// Both phases look up how far away they are at least, so they never waste time on hopeless paths.

import { FACE_TURNS, isOdd, type Pieces, TURN_PIECES } from '../cube/pieces.ts';

const TURNS = 18;
/** The turns phase 2 may use, as indexes into FACE_TURNS. */
const LATE_TURNS = [0, 1, 2, 9, 10, 11, 4, 7, 13, 16];
const LATE = LATE_TURNS.length;

const TWISTS = 3 ** 7;
const FLIPS = 2 ** 11;
const MIDDLES = 495; // ways to choose 4 of 12 places
const ORDERS = 40320; // ways to order 8 pieces
const MIDDLE_ORDERS = 24;

// ---- Numbering positions

const twistOf = (twists: readonly number[]) => twists.slice(0, 7).reduce((n, t) => n * 3 + t, 0);
const flipOf = (flips: readonly number[]) => flips.slice(0, 11).reduce((n, f) => n * 2 + f, 0);

const middleIndex = new Int16Array(4096).fill(-1);
const middlePlaces: number[] = [];
for (let mask = 0; mask < 4096; mask++) {
  let ones = 0;
  for (let bit = 0; bit < 12; bit++) ones += (mask >> bit) & 1;
  if (ones === 4) middleIndex[mask] = middlePlaces.push(mask) - 1;
}
const middleOf = (edges: readonly number[]) => middleIndex[edges.reduce((mask, e, at) => (e >= 8 ? mask | (1 << at) : mask), 0)];

/** The number of an order of pieces, 0 for sorted. */
function orderOf(pieces: ArrayLike<number>, from: number, count: number): number {
  let n = 0;
  for (let i = 0; i < count; i++) {
    let smaller = 0;
    for (let j = i + 1; j < count; j++) if (pieces[from + j] < pieces[from + i]) smaller++;
    n = n * (count - i) + smaller;
  }
  return n;
}
function orderFrom(n: number, count: number): number[] {
  const digits: number[] = [];
  for (let base = 1; base <= count; base++) {
    digits.unshift(n % base);
    n = Math.floor(n / base);
  }
  const left = Array.from({ length: count }, (_, i) => i);
  return digits.map((d) => left.splice(d, 1)[0]);
}

// ---- What every turn does to those numbers

interface Tables {
  twistTurn: Uint16Array; flipTurn: Uint16Array; middleTurn: Uint16Array;
  cornerTurn: Uint16Array; edgeTurn: Uint16Array; middleOrderTurn: Uint8Array;
  twistFar: Uint8Array; flipFar: Uint8Array; cornerFar: Uint8Array; edgeFar: Uint8Array;
}

/** Fills in how many turns every pair of numbers is away from solved. */
function distances(a: Uint16Array, sizeA: number, b: Uint16Array | Uint8Array, sizeB: number, startB: number, turns: number): Uint8Array {
  const far = new Uint8Array(sizeA * sizeB).fill(255);
  let layer = [startB];
  far[startB] = 0;
  for (let depth = 1; layer.length; depth++) {
    const next: number[] = [];
    for (const at of layer) {
      const x = Math.floor(at / sizeB) * turns;
      const y = (at % sizeB) * turns;
      for (let t = 0; t < turns; t++) {
        const to = a[x + t] * sizeB + b[y + t];
        if (far[to] === 255) {
          far[to] = depth;
          next.push(to);
        }
      }
    }
    layer = next;
  }
  return far;
}

let tables: Tables | null = null;

/** Takes a moment the first time, so call it early. */
export function prepareSolver(): Tables {
  if (tables) return tables;
  const twistTurn = new Uint16Array(TWISTS * TURNS);
  for (let n = 0; n < TWISTS; n++) {
    const twists = Array.from({ length: 7 }, (_, i) => Math.floor(n / 3 ** (6 - i)) % 3);
    twists.push((30 - twists.reduce((x, y) => x + y)) % 3);
    TURN_PIECES.forEach((turn, t) => { twistTurn[n * TURNS + t] = twistOf(turn.corners.map((from, i) => (twists[from] + turn.twists[i]) % 3)); });
  }
  const flipTurn = new Uint16Array(FLIPS * TURNS);
  for (let n = 0; n < FLIPS; n++) {
    const flips = Array.from({ length: 11 }, (_, i) => (n >> (10 - i)) & 1);
    flips.push(flips.reduce((x, y) => x ^ y));
    TURN_PIECES.forEach((turn, t) => { flipTurn[n * TURNS + t] = flipOf(turn.edges.map((from, i) => flips[from] ^ turn.flips[i])); });
  }
  const middleTurn = new Uint16Array(MIDDLES * TURNS);
  middlePlaces.forEach((mask, n) => {
    const edges = Array.from({ length: 12 }, (_, i) => ((mask >> i) & 1 ? 8 : 0));
    TURN_PIECES.forEach((turn, t) => { middleTurn[n * TURNS + t] = middleOf(turn.edges.map((from) => edges[from])); });
  });
  const cornerTurn = new Uint16Array(ORDERS * LATE);
  const edgeTurn = new Uint16Array(ORDERS * LATE);
  const turned = new Uint8Array(8);
  for (let n = 0; n < ORDERS; n++) {
    const order = orderFrom(n, 8);
    LATE_TURNS.forEach((t, i) => {
      for (let k = 0; k < 8; k++) turned[k] = order[TURN_PIECES[t].corners[k]];
      cornerTurn[n * LATE + i] = orderOf(turned, 0, 8);
      for (let k = 0; k < 8; k++) turned[k] = order[TURN_PIECES[t].edges[k]];
      edgeTurn[n * LATE + i] = orderOf(turned, 0, 8);
    });
  }
  const middleOrderTurn = new Uint8Array(MIDDLE_ORDERS * LATE);
  for (let n = 0; n < MIDDLE_ORDERS; n++) {
    const order = orderFrom(n, 4);
    LATE_TURNS.forEach((t, i) => { middleOrderTurn[n * LATE + i] = orderOf(TURN_PIECES[t].edges.slice(8).map((from) => order[from - 8]), 0, 4); });
  }
  const solvedMiddle = middleOf([0, 0, 0, 0, 0, 0, 0, 0, 8, 8, 8, 8]);
  tables = {
    twistTurn, flipTurn, middleTurn, cornerTurn, edgeTurn, middleOrderTurn,
    twistFar: distances(twistTurn, TWISTS, middleTurn, MIDDLES, solvedMiddle, TURNS),
    flipFar: distances(flipTurn, FLIPS, middleTurn, MIDDLES, solvedMiddle, TURNS),
    cornerFar: distances(cornerTurn, ORDERS, middleOrderTurn, MIDDLE_ORDERS, 0, LATE),
    edgeFar: distances(edgeTurn, ORDERS, middleOrderTurn, MIDDLE_ORDERS, 0, LATE),
  };
  return tables;
}

// ---- Searching

export interface SolveOptions {
  /** Called with every solution, each shorter than the last one it accepted. Return false to refuse one. */
  accept?: (turns: string[]) => boolean;
  /** Keep looking for shorter ones for this long, in ms. The first solution is always waited for. */
  time: number;
  /** Which sides to try first. Another order finds other solutions. */
  faceOrder: readonly number[];
}

/** Longer solutions are ignored. God's number is 20, so there is always a shorter one. */
const LONGEST = 24;
const CHECK_CLOCK_EVERY = 2047;

/** The shortest accepted solution that was found, as turns of single sides. Undefined when all were refused. */
export function solve(start: Pieces, { accept = () => true, time, faceOrder }: SolveOptions): string[] | undefined {
  const t = prepareSolver();
  if (isOdd(start.corners) !== isOdd(start.edges)) throw new Error('This position is impossible on a real cube.');
  const order = faceOrder.flatMap((f) => [f * 3, f * 3 + 1, f * 3 + 2]);
  const lateOrder = order.flatMap((turn) => (LATE_TURNS.includes(turn) ? [LATE_TURNS.indexOf(turn)] : []));
  const startMiddle = middleOf(start.edges);
  const path: number[] = [];
  let best: number[] | null = null;
  let bestLength = LONGEST + 1;
  let nodes = 0;
  let done = false;
  const end = performance.now() + time;
  const checkTime = () => {
    if ((++nodes & CHECK_CLOCK_EVERY) === 0 && best && performance.now() > end) done = true;
  };
  /** Turning the same side twice is never useful, and for opposite sides one order is enough. */
  const isWasteful = (face: number, last: number) => face === last || face + 3 === last;

  const late = (corner: number, edge: number, middle: number, left: number, last: number): boolean => {
    if (left === 0) return corner === 0 && edge === 0 && middle === 0;
    checkTime();
    if (done) return false;
    for (const i of lateOrder) {
      const face = Math.floor(LATE_TURNS[i] / 3);
      if (isWasteful(face, last)) continue;
      const c = t.cornerTurn[corner * LATE + i];
      const m = t.middleOrderTurn[middle * LATE + i];
      if (t.cornerFar[c * MIDDLE_ORDERS + m] >= left) continue;
      const e = t.edgeTurn[edge * LATE + i];
      if (t.edgeFar[e * MIDDLE_ORDERS + m] >= left) continue;
      path.push(LATE_TURNS[i]);
      if (late(c, e, m, left - 1, face)) return true;
      path.pop();
    }
    return false;
  };

  const corners = new Uint8Array(8);
  const edges = new Uint8Array(12);
  const spare = new Uint8Array(12);
  const startLate = () => {
    corners.set(start.corners);
    edges.set(start.edges);
    for (const turn of path) {
      const piece = TURN_PIECES[turn];
      for (let k = 0; k < 8; k++) spare[k] = corners[piece.corners[k]];
      corners.set(spare.subarray(0, 8));
      for (let k = 0; k < 12; k++) spare[k] = edges[piece.edges[k]];
      edges.set(spare);
    }
    const corner = orderOf(corners, 0, 8);
    const edge = orderOf(edges, 0, 8);
    const middle = orderOf(edges, 8, 4);
    const early = path.length;
    const last = early ? Math.floor(path[early - 1] / 3) : -1;
    const least = Math.max(t.cornerFar[corner * MIDDLE_ORDERS + middle], t.edgeFar[edge * MIDDLE_ORDERS + middle]);
    // Long endings take very long to search, and trying another beginning is faster.
    for (let length = least; early + length < bestLength && (length <= 11 || !best) && !done; length++) {
      if (!late(corner, edge, middle, length, last)) continue;
      const accepted = accept(path.map((turn) => FACE_TURNS[turn]));
      if (accepted) {
        best = [...path];
        bestLength = best.length;
        if (performance.now() > end) done = true;
      }
      path.length = early;
      if (accepted) return;
    }
  };

  const early = (twist: number, flip: number, middle: number, left: number, last: number): void => {
    if (left === 0) {
      startLate();
      return;
    }
    checkTime();
    for (const turn of order) {
      if (done) return;
      const face = Math.floor(turn / 3);
      if (isWasteful(face, last)) continue;
      const m = t.middleTurn[middle * TURNS + turn];
      const w = t.twistTurn[twist * TURNS + turn];
      if (t.twistFar[w * MIDDLES + m] >= left) continue;
      const f = t.flipTurn[flip * TURNS + turn];
      if (t.flipFar[f * MIDDLES + m] >= left) continue;
      // A last turn that phase 2 could also do would only repeat a shorter beginning.
      if (left === 1 && LATE_TURNS.includes(turn)) continue;
      path.push(turn);
      early(w, f, m, left - 1, face);
      path.pop();
    }
  };

  const twist = twistOf(start.twists);
  const flip = flipOf(start.flips);
  const least = Math.max(t.twistFar[twist * MIDDLES + startMiddle], t.flipFar[flip * MIDDLES + startMiddle]);
  for (let length = least; length < bestLength && !done; length++) early(twist, flip, startMiddle, length, -1);
  return (best as number[] | null)?.map((turn) => FACE_TURNS[turn]);
}
