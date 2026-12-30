// Reading and writing algorithms.
//
// A move is kept as short text: a letter, then 2 and ' when needed. Wide moves are always
// kept as r, never Rw, so two ways of typing the same move can't look different inside the app.

export type Move = string;
export type WideStyle = 'r' | 'Rw';

export interface ReadResult {
  moves: Move[];
  /** The first piece of text that isn't a move. Everything before it is in `moves`. */
  unreadable?: string;
}

const MOVE = /([UDRLFB])w|[UDRLFBMESudrlfbxyz]/y;
const AMOUNT = /2'|'2|3'|'3|2|3|'|/y;
const AMOUNTS: Record<string, string> = { "'2": "2'", 3: "'", "3'": '', "'3": '' };

/** Accepts r and Rw, brackets, missing spaces, curly quotes and amounts like R'2 or R3. */
export function readAlgorithm(text: string): ReadResult {
  const clean = text.replace(/[’‘`´ʼ′]/g, "'");
  const moves: Move[] = [];
  let at = 0;
  while (at < clean.length) {
    if (/[\s()[\],.]/.test(clean[at])) {
      at++;
      continue;
    }
    MOVE.lastIndex = at;
    const found = MOVE.exec(clean);
    if (!found) return { moves, unreadable: /^\S+/.exec(clean.slice(at))![0] };
    AMOUNT.lastIndex = MOVE.lastIndex;
    const amount = AMOUNT.exec(clean)![0];
    moves.push((found[1]?.toLowerCase() ?? found[0]) + (AMOUNTS[amount] ?? amount));
    at = AMOUNT.lastIndex;
  }
  return { moves };
}

/** For algorithms that ship with the app, where unreadable text is a mistake in our data. */
export function parseAlgorithm(text: string): Move[] {
  const { moves, unreadable } = readAlgorithm(text);
  if (unreadable) throw new Error(`Can't read "${unreadable}" in "${text}".`);
  return moves;
}

export function writeMove(move: Move, wide: WideStyle): string {
  return wide === 'Rw' && /^[udrlfb]/.test(move) ? `${move[0].toUpperCase()}w${move.slice(1)}` : move;
}

export const writeAlgorithm = (moves: readonly Move[], wide: WideStyle) =>
  moves.map((m) => writeMove(m, wide)).join(' ');

/** The moves that take an algorithm back. Half turns keep their direction. */
export function inverse(moves: readonly Move[]): Move[] {
  return moves.toReversed().map((m) => (m.includes('2') ? m : m.endsWith("'") ? m.slice(0, -1) : `${m}'`));
}

/** The turn back, exactly the way this one came. For a half turn that is the other direction. */
export const wayBack = (move: Move): Move => (move.endsWith("'") ? move.slice(0, -1) : `${move}'`);

const quarters = (move: Move) => (move.includes('2') ? 2 : 1) * (move.endsWith("'") ? -1 : 1);

/** Puts two pieces of an algorithm together. Turns of the same layer where they meet become one, or cancel. */
export function join(first: readonly Move[], second: readonly Move[]): Move[] {
  const last = first.at(-1);
  if (!last || !second.length || last[0] !== second[0][0]) return [...first, ...second];
  const total = (quarters(last) + quarters(second[0]) + 8) % 4;
  const merged = total ? [last[0] + ['', '', '2', "'"][total]] : [];
  return [...first.slice(0, -1), ...merged, ...second.slice(1)];
}

/** The same moves as text that can be compared. R2 and R2' only differ in direction, so they count as equal. */
export const comparable = (moves: readonly Move[]) => moves.join(' ').replaceAll("2'", '2');
