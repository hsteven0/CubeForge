// Adding and changing solves and sessions. Every change is saved right away.

import type { CaseSetId } from '../cases/cases.ts';
import type { CrossOptions } from '../cross/options.ts';
import type { SavedRecording } from '../smart/recording.ts';
import type { Change } from '../storage/DataStore.ts';
import { type ImportedSession, nameAll } from '../data/csTimer.ts';
import { addToHistory, changeHistory, getApp } from './appStore.ts';
import { CROSS_OPTIONS_ID, currentKey, type History, type Input, KIND, newId, type Practice, type Session, sessionWord, type Solve, type TimerPageId } from './history.ts';

const NONE: readonly Solve[] = [];

export const currentSession = ({ sessions, current }: History, page: TimerPageId, input: Input): Session => sessions.get(current.get(currentKey(page, input))!)!;
export const solvesIn = ({ solves }: History, session: Session): readonly Solve[] => solves.get(session.id) ?? NONE;
export const sessionsOn = ({ sessions }: History, page: TimerPageId, input: Input): Session[] =>
  [...sessions.values()].filter((s) => s.page === page && s.input === input).sort((a, b) => a.at - b.at);

const saved = <T extends { id: string }>(kind: string, { id, ...value }: T): Change => ({ kind, id, value });
const removed = (kind: string, id: string): Change => ({ kind, id, value: null });

const withSolves = (history: History, session: string, list: readonly Solve[]) => new Map(history.solves).set(session, list);

export type NewSolve = Pick<Solve, 'time' | 'scramble'> & Partial<Pick<Solve, 'spot' | 'type' | 'pairs' | 'inspection' | 'penalty' | 'isLate' | 'moves'>>;

/** A recording is saved together with its solve, but apart from it, so it doesn't have to be loaded with the rest. */
export function addSolve(page: TimerPageId, input: Input, details: NewSolve, recording: SavedRecording | null = null): void {
  const { history } = getApp();
  const session = currentSession(history, page, input);
  const at = Date.now();
  const solve: Solve = { penalty: '', note: '', ...details, ...(recording && { recording: recording.incomplete ? 'incomplete' as const : 'complete' as const }), id: newId(at), session: session.id, at };
  const before = solvesIn(history, session);
  changeHistory({ solves: withSolves(history, session.id, [...before, solve]), deleted: null }, [
    // A new session is saved together with its first solve.
    ...(before.length ? [] : [saved(KIND.session, session)]),
    saved(KIND.solve, solve),
    ...(recording ? [{ kind: KIND.recording, id: solve.id, value: recording }] : []),
  ]);
}

/** Puts whole sessions on the Solve page, each as a new one. All of it is saved or nothing. Returns the first one. */
export async function importSessions(imported: readonly ImportedSession[]): Promise<Session> {
  const { history } = getApp();
  const now = Date.now();
  let count = 0;
  const added = nameAll(imported, sessionsOn(history, 'solve', 'cube').map((s) => s.name)).map(({ name, solves }, i) => {
    const session: Session = { id: newId(now + i), page: 'solve', input: 'cube', name, at: now + i };
    return {
      session,
      // Solves are listed by date. The number keeps the order of those with the same one, or with none.
      solves: solves.map((s): Solve => ({ ...s, id: `${s.at.toString(36)}-${(count++).toString(36).padStart(6, '0')}-${session.id.slice(-8)}`, session: session.id })),
    };
  });
  const [{ session: first }] = added;
  const key = currentKey('solve', 'cube');
  await addToHistory([
    // The empty one that every page starts with was never saved, and stays in the list.
    saved(KIND.session, currentSession(history, 'solve', 'cube')),
    ...added.flatMap(({ session, solves }) => [saved(KIND.session, session), ...solves.map((s) => saved(KIND.solve, s))]),
    { kind: KIND.current, id: key, value: first.id },
  ], (before) => ({
    sessions: new Map([...before.sessions, ...added.map(({ session }) => [session.id, session] as const)]),
    solves: new Map([...before.solves, ...added.map(({ session, solves }) => [session.id, solves.toSorted((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1))] as const)]),
    current: new Map(before.current).set(key, first.id),
  }));
  return first;
}

export function changeSolve(solve: Solve, change: Partial<Pick<Solve, 'penalty' | 'note'>>): void {
  const { history } = getApp();
  const next = { ...solve, ...change };
  const list = history.solves.get(solve.session) ?? NONE;
  changeHistory({ solves: withSolves(history, solve.session, list.map((s) => (s.id === solve.id ? next : s))) }, [saved(KIND.solve, next)]);
}

export function deleteSolve(solve: Solve): void {
  const { history } = getApp();
  const list = history.solves.get(solve.session) ?? NONE;
  const index = list.findIndex((s) => s.id === solve.id);
  if (index < 0) return;
  changeHistory({ solves: withSolves(history, solve.session, list.toSpliced(index, 1)), deleted: { solve: list[index], index } }, [removed(KIND.solve, solve.id)]);
}

export function undoDeleteSolve(): void {
  const { history } = getApp();
  if (!history.deleted) return;
  const { solve, index } = history.deleted;
  const list = history.solves.get(solve.session) ?? NONE;
  changeHistory({ solves: withSolves(history, solve.session, list.toSpliced(index, 0, solve)), deleted: null }, [saved(KIND.solve, solve)]);
}

export function switchSession(session: Session): void {
  const { history } = getApp();
  const key = currentKey(session.page, session.input);
  changeHistory({ current: new Map(history.current).set(key, session.id) }, [
    saved(KIND.session, session), { kind: KIND.current, id: key, value: session.id },
  ]);
}

export function newSession(page: TimerPageId, input: Input): void {
  const { history } = getApp();
  const names = new Set(sessionsOn(history, page, input).map((s) => s.name));
  const word = sessionWord(input);
  let n = 1;
  while (names.has(`${word} ${n}`)) n++;
  const at = Date.now();
  const session: Session = { id: newId(at), page, input, name: `${word} ${n}`, at };
  const old = currentSession(history, page, input);
  const key = currentKey(page, input);
  changeHistory({ sessions: new Map(history.sessions).set(session.id, session), current: new Map(history.current).set(key, session.id) }, [
    // The first one may never have been saved, and it is worth keeping now that there are two.
    saved(KIND.session, old), saved(KIND.session, session), { kind: KIND.current, id: key, value: session.id },
  ]);
}

export function renameSession(session: Session, name: string): void {
  const clean = name.trim();
  if (!clean || clean === session.name) return;
  const next = { ...session, name: clean };
  changeHistory({ sessions: new Map(getApp().history.sessions).set(session.id, next) }, [saved(KIND.session, next)]);
}

/** Deletes the session with all of its solves. The last one on a page stays. */
export function deleteSession(session: Session): void {
  const { history } = getApp();
  const others = sessionsOn(history, session.page, session.input).filter((s) => s.id !== session.id);
  if (!others.length) return;
  const key = currentKey(session.page, session.input);
  const sessions = new Map(history.sessions);
  const solves = new Map(history.solves);
  sessions.delete(session.id);
  solves.delete(session.id);
  const deleted = history.deleted?.solve.session === session.id ? null : history.deleted;
  changeHistory({ sessions, solves, deleted, current: new Map(history.current).set(key, others[0].id) }, [
    removed(KIND.session, session.id), ...solvesIn(history, session).map((s) => removed(KIND.solve, s.id)),
    { kind: KIND.current, id: key, value: others[0].id },
  ]);
}

export function setPractice(set: CaseSetId, practice: Practice): void {
  changeHistory({ practice: new Map(getApp().history.practice).set(set, practice) }, [{ kind: KIND.practice, id: set, value: practice }]);
}

export const setCrossOptions = (cross: CrossOptions) => changeHistory({ cross }, [{ kind: KIND.cross, id: CROSS_OPTIONS_ID, value: cross }]);
