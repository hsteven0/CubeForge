// Checks what comes out of a backup file before any of it is saved. Such a file can come from anywhere, so nothing may get in that a page
// would trip over later. What the app reads carefully anyway, like settings and options, isn't checked again here.

import { CROSS_TYPES } from '../cross/options.ts';
import { CASES, type CaseSetId, SLOTS } from '../cases/cases.ts';
import { parseAlgorithm } from '../cube/notation.ts';
import { toPieces, toState } from '../cube/pieces.ts';
import { KIND, TIMER_PAGES } from '../state/history.ts';
import type { SavedRecord } from '../storage/DataStore.ts';

type Values = Record<string, unknown>;
const isObject = (value: unknown): value is Values => typeof value === 'object' && value !== null && !Array.isArray(value);
const isText = (value: unknown): value is string => typeof value === 'string';
/** No date is later than this. */
const LAST_DATE = 8.64e15;
const isNumber = (value: unknown, highest = 1e9): value is number => typeof value === 'number' && value >= 0 && value <= highest;
const isDate = (value: unknown) => isNumber(value, LAST_DATE);
const orNothing = (value: unknown, isFine: boolean) => value === undefined || isFine;
const works = (check: () => unknown) => {
  try {
    return check() !== false;
  } catch {
    return false;
  }
};
/** Like "f2l:4:BL". */
const isSpot = (spot: string) => {
  const [set, number, slot, ...more] = spot.split(':');
  return !more.length && Object.hasOwn(CASES, set) && CASES[set as CaseSetId].some((c) => String(c.number) === number) && (slot === undefined || SLOTS.some((s) => s === slot));
};
const isAlgorithm = (value: unknown) => isText(value) && works(() => parseAlgorithm(value).length > 0);

const CHECKS: Partial<Record<string, (value: unknown) => boolean>> = {
  [KIND.solve]: (v) => isObject(v) && isText(v.session) && isDate(v.at) && isNumber(v.time) && ['', '+2', 'dnf'].includes(v.penalty as string) && isText(v.scramble)
    && orNothing(v.note, isText(v.note)) && orNothing(v.spot, isText(v.spot) && isSpot(v.spot))
    && orNothing(v.type, CROSS_TYPES.some((t) => t === v.type)) && orNothing(v.pairs, Array.isArray(v.pairs) && v.pairs.every((p) => SLOTS.includes(p)))
    && orNothing(v.inspection, isNumber(v.inspection)) && orNothing(v.moves, isNumber(v.moves)),
  [KIND.session]: (v) => isObject(v) && TIMER_PAGES.some((p) => p === v.page) && isText(v.name) && isDate(v.at),
  'own-algorithms': (v) => Array.isArray(v) && v.every(isAlgorithm),
  'deleted-algorithm': (v) => isObject(v) && isText(v.spot) && isAlgorithm(v.algorithm) && isNumber(v.index) && isDate(v.at),
  // How the stickers of a real cube differ from what it reports.
  'smart-cube': (v) => isText(v) && works(() => toState(toPieces(v)) === v),
};

const LONGEST_ID = 300;

/** What is wrong with these records, or null. Kinds that this version doesn't know are fine, because nothing reads them. */
export function findBadRecord(records: readonly SavedRecord[]): string | null {
  const seen = new Set<string>();
  for (const { kind, id, value } of records) {
    if (!isText(kind) || !isText(id) || !kind || kind.length + id.length > LONGEST_ID || value === null || value === undefined) return 'A record has no name or no contents.';
    // Recordings have a place of their own in the file.
    if (kind === KIND.recording) return 'A recording is in the wrong place.';
    const key = `${kind}\n${id}`;
    if (seen.has(key)) return `${kind} ${id} is there twice.`;
    seen.add(key);
    if (CHECKS[kind]?.(value) === false) return `${kind} ${id} makes no sense.`;
  }
  return null;
}
