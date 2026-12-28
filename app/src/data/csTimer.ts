// Reading the file that csTimer saves with Export, then Export to file.
//
// The format is from csTimer's own source (github.com/cs0x7f/cstimer, src/js/stats/stats.js and src/js/export.js):
//   { session1: [solve, ...], session2: [...], properties: { sessionData: '{"1": {name, opt: {scrType}, rank}}' } }
//   solve = [[penalty, time, ...times of the phases], scramble, comment, start in seconds since 1970, extra]
//   A name that is a number, and not text, means that nobody gave it one. Other names are kept the way they are written in a web page.
//   penalty = 0, 2000 for +2, or -1 for a DNF. Times are in ms and don't include it.

import type { Penalty } from '../timer/averages.ts';

export interface ImportedSolve { time: number; penalty: Penalty; scramble: string; note: string; /** In ms since 1970, or 0 when it isn't known. */ at: number }
export interface ImportedSession {
  /** "csTimer 4" when nobody gave it one, with the number it has there. */
  name: string;
  solves: ImportedSolve[];
  /** Why it can't come along. */
  problem: string | null;
}

/** Scrambles for a whole 3x3. Every type csTimer has for that starts with 333, also one-handed and blindfolded. */
const WHOLE_SOLVE = /^333/;
/** Only a part of a solve, like a last layer. csTimer lists these under 3x3x3 too. */
const PART_OF_SOLVE = new Set('edges corners nocache_333bldspec nocache_333patspec pll pllx2 oll ollx2 lsll2 ll zbll zbllx2 coll cll ell 2gll zzll zbls eols wvls vls f2l eoline eocross easyc easyxc sbrx cmll lse lsemu mt3qb mteole mttdr mt6cp mtcdrll mtl5ep ttll'.split(' '));

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
/** Older versions keep some parts as text in the text. */
const unpack = (value: unknown): unknown => (typeof value === 'string' && value ? JSON.parse(value) : value);
/** csTimer keeps names as they are written in a web page. */
const fromPageText = (name: string) => name.replaceAll('&nbsp;', '\u00a0').replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&');
/** No date is later than this, in seconds. */
const LAST_DATE = 8.64e12;
const text = (value: unknown) => (typeof value === 'string' ? value : typeof value === 'number' ? String(value) : '');

function readSolve(value: unknown): ImportedSolve | null {
  if (!Array.isArray(value) || !Array.isArray(value[0])) return null;
  const [[extra, time], scramble, note, start] = value as [unknown[], unknown, unknown, unknown];
  if (typeof time !== 'number' || !Number.isFinite(time) || time < 0 || typeof extra !== 'number') return null;
  const dnf = extra < 0;
  if (!dnf && time === 0) return null;
  // More than 2 seconds only comes from other programs. The rest goes into the time, so the result stays the same.
  const more = !dnf && extra > 0 ? extra - 2000 : 0;
  return {
    time: Math.max(0, Math.round(time + more)), penalty: dnf ? 'dnf' : extra > 0 ? '+2' : '',
    scramble: text(scramble).trim(), note: text(note), at: typeof start === 'number' && start > 0 && start <= LAST_DATE ? Math.round(start * 1000) : 0,
  };
}

/** The sessions in the order csTimer shows them. Throws when it isn't a csTimer file, or when a part of it is damaged. */
export function readCsTimer(file: string): ImportedSession[] {
  const all = JSON.parse(file.replace(/^\uFEFF/, '')) as unknown;
  if (!isObject(all)) throw new Error('Not a csTimer file.');
  const numbers = Object.keys(all).flatMap((key) => /^session(\d+)$/.exec(key)?.[1] ?? []);
  if (!numbers.length) throw new Error('No sessions.');
  const about = isObject(all.properties) ? unpack(all.properties.sessionData) : {};
  const sessions = numbers.flatMap((number) => {
    const list = unpack(all[`session${number}`]) || [];
    if (!Array.isArray(list)) throw new Error(`Session ${number} is damaged.`);
    const found = isObject(about) ? about[number] : null;
    const info = isObject(found) ? found : {};
    const options = isObject(info.opt) ? info.opt : {};
    const type = text(options.scrType) || text(info.scr) || '333';
    const solves = list.map(readSolve);
    if (solves.some((s) => s === null)) throw new Error(`Session ${number} is damaged.`);
    // Empty ones are only csTimer's spare sessions.
    if (!solves.length) return [];
    const name = typeof info.name === 'string' ? fromPageText(info.name).trim() : text(info.name);
    return [{
      name: !name || name === number || typeof info.name === 'number' ? `csTimer ${name || number}` : name, solves: solves as ImportedSolve[],
      problem: WHOLE_SOLVE.test(type) ? null : PART_OF_SOLVE.has(type) ? 'Not whole solves' : 'Not a 3×3 session',
      rank: typeof info.rank === 'number' ? info.rank : Number(number),
    }];
  });
  if (!sessions.length) throw new Error('No solves.');
  return sessions.sort((a, b) => a.rank - b.rank).map(({ rank: _, ...session }) => session);
}

/** The name a session gets here. When it's taken, "csTimer 4" becomes "csTimer 1" with the next free number, and "Main" becomes "Main (csTimer)". */
export function freeName(name: string, taken: ReadonlySet<string>): string {
  if (!taken.has(name)) return name;
  const next = /^csTimer \d+$/.test(name) ? (n: number) => `csTimer ${n}` : (n: number) => `${name} (csTimer${n > 1 ? ` ${n}` : ''})`;
  let n = 1;
  while (taken.has(next(n))) n++;
  return next(n);
}

/** The names that these get here, in order. Ones that can't come along take no name away from the others. */
export function nameAll<T extends { name: string; problem?: string | null }>(sessions: readonly T[], here: Iterable<string>): T[] {
  const taken = new Set(here);
  return sessions.map((session) => {
    if (session.problem) return session;
    const name = freeName(session.name, taken);
    taken.add(name);
    return { ...session, name };
  });
}

const key = ({ at, time }: { at: number; time: number }) => `${Math.floor(at / 1000)} ${time}`;

/** Leaves out what is here already. When the file has the same solve twice, only as many as there are here. */
export function leaveOut(sessions: readonly ImportedSession[], here: Iterable<{ at: number; time: number }>): (ImportedSession & { known: number })[] {
  const counts = new Map<string, number>();
  for (const solve of here) counts.set(key(solve), (counts.get(key(solve)) ?? 0) + 1);
  return sessions.map((session) => {
    const solves = session.solves.filter((solve) => {
      const left = counts.get(key(solve)) ?? 0;
      if (left && !session.problem) counts.set(key(solve), left - 1);
      return !left || session.problem !== null;
    });
    return { ...session, solves, known: session.solves.length - solves.length, problem: session.problem ?? (solves.length ? null : 'Already imported') };
  });
}
