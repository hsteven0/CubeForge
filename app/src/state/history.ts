// Solves, sessions and the choice of cases, as they are saved and as they are in memory.

import { CASE_SETS, type CaseSetId, CASES, type Slot, SLOTS } from '../cases/cases.ts';
import { CROSS_TYPES, type CrossOptions, type CrossType, readOptions, USUAL_OPTIONS } from '../cross/options.ts';
import type { SavedRecord } from '../storage/DataStore.ts';
import type { Penalty } from '../timer/averages.ts';

/** Every page with a timer. These are part of what is saved, so never change them. */
export const TIMER_PAGES = ['solve', 'cross', 'x-cross', 'xx-cross', ...CASE_SETS] as const;
export type TimerPageId = (typeof TIMER_PAGES)[number];

/** Each type of cross keeps its own times, as if it were a page of its own. */
export const CROSS_PAGES = { Cross: 'cross', 'X-Cross': 'x-cross', 'XX-Cross': 'xx-cross' } as const satisfies Record<CrossType, TimerPageId>;
/** What solves were done with. Keyboard solves have their own sessions. This is part of what is saved. */
export const INPUTS = ['cube', 'keyboard'] as const;
export type Input = (typeof INPUTS)[number];
export const sessionWord = (input: Input) => (input === 'keyboard' ? 'Keyboard' : 'Session');
const firstName = (page: TimerPageId, input: Input) => CROSS_TYPES.find((type) => CROSS_PAGES[type] === page) ?? `${sessionWord(input)} 1`;
/** Under which name the session in use is kept. Real solves came first, so theirs is only the page. */
export const currentKey = (page: TimerPageId, input: Input) => (input === 'cube' ? page : `${page}:${input}`);

export interface Session {
  id: string;
  page: TimerPageId;
  input: Input;
  name: string;
  /** When it was made, in ms since 1970. Sessions are listed in this order. */
  at: number;
}

export interface Solve {
  id: string;
  /** The id of its session, which stays the same when the session gets another name. */
  session: string;
  at: number;
  /** In ms, without any penalty. */
  time: number;
  penalty: Penalty;
  scramble: string;
  note: string;
  /** The case and slot, like "f2l:4:BL". Only on Trainer pages. */
  spot?: string;
  /** Cross, X-Cross or XX-Cross. */
  type?: CrossType;
  /** The pairs that had to be solved too. */
  pairs?: readonly Slot[];
  /** How long the inspection took, in ms. */
  inspection?: number;
  /** There is a recording of a smart cube, which is saved apart. `incomplete` when turns are missing. */
  recording?: 'complete' | 'incomplete';
  /** How many moves it took, on the Cross page. */
  moves?: number;
  /** The cube's last turn got lost on the way, so the time may be a little too long. */
  isLate?: boolean;
}

/** Which cases and slots to practice. */
export interface Practice {
  cases: readonly number[];
  /** The button that was clicked last. It stays lit even when another one means the same cases. */
  filter: PracticeFilter | null;
  /** The last choice that was made by hand. */
  mine: readonly number[];
  slots: readonly Slot[];
}
export const PRACTICE_FILTERS = ['all', 'learning', 'known', 'none', 'mine'] as const;
export type PracticeFilter = (typeof PRACTICE_FILTERS)[number];

export interface History {
  sessions: ReadonlyMap<string, Session>;
  /** By session, oldest first. */
  solves: ReadonlyMap<string, readonly Solve[]>;
  /** The session in use on each page, by `currentKey`. */
  current: ReadonlyMap<string, string>;
  practice: ReadonlyMap<CaseSetId, Practice>;
  cross: CrossOptions;
  /** The last solve that was deleted, and where it was. */
  deleted: { solve: Solve; index: number } | null;
}

export const KIND = { solve: 'solve', session: 'session', current: 'current-session', practice: 'practice', cross: 'cross-options', recording: 'recording' } as const;
/** There is only one set of options for the cross. */
export const CROSS_OPTIONS_ID = 'options';

/** Unique, and in the order they were made. */
export const newId = (at = Date.now()) => `${at.toString(36)}-${crypto.randomUUID().slice(0, 8)}`;

export const everyCase = (set: CaseSetId): Practice => ({ cases: CASES[set].map((c) => c.number), filter: 'all', mine: [], slots: SLOTS });

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

function readPractice(set: CaseSetId, value: unknown): Practice {
  const usual = everyCase(set);
  if (!isObject(value)) return usual;
  const numbers = (list: unknown) => usual.cases.filter((n) => Array.isArray(list) && list.includes(n));
  const cases = numbers(value.cases);
  const slots = SLOTS.filter((s) => Array.isArray(value.slots) && value.slots.includes(s));
  if (!cases.length) return usual;
  return {
    cases, mine: numbers(value.mine), slots: slots.length ? slots : SLOTS,
    filter: PRACTICE_FILTERS.find((f) => f === value.filter) ?? null,
  };
}

export function readHistory(records: readonly SavedRecord[]): History {
  const sessions = new Map<string, Session>();
  const solves = new Map<string, Solve[]>();
  const wanted = new Map<string, unknown>();
  const practice = new Map(CASE_SETS.map((set) => [set, everyCase(set)] as const));
  let cross = USUAL_OPTIONS;
  for (const { kind, id, value } of records) {
    if (kind === KIND.session && isObject(value)) sessions.set(id, { ...(value as Omit<Session, 'id'>), id });
    else if (kind === KIND.current) wanted.set(id, value);
    else if (kind === KIND.cross) cross = readOptions(value);
    else if (kind === KIND.practice) {
      const set = CASE_SETS.find((s) => s === id);
      if (set) practice.set(set, readPractice(set, value));
    } else if (kind === KIND.solve && isObject(value)) {
      const solve = { ...(value as Omit<Solve, 'id'>), id };
      const list = solves.get(solve.session);
      if (list) list.push(solve);
      else solves.set(solve.session, [solve]);
    }
  }
  for (const list of solves.values()) list.sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));

  // Every page starts with one session. It is only saved once there is something in it.
  const current = new Map<string, string>();
  for (const input of INPUTS) for (const page of TIMER_PAGES) {
    const key = currentKey(page, input);
    const here = [...sessions.values()].filter((s) => s.page === page && s.input === input).sort((a, b) => a.at - b.at);
    if (!here.length) {
      const first: Session = { id: newId(), page, input, name: firstName(page, input), at: Date.now() };
      sessions.set(first.id, first);
      here.push(first);
    }
    current.set(key, (here.find((s) => s.id === wanted.get(key)) ?? here[0]).id);
  }
  return { sessions, solves, current, practice, cross, deleted: null };
}
