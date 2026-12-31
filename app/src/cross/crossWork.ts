// The window's side of the Cross worker. Nothing starts before the Cross page is opened for the first time.

import { loadPlatform } from '../platform/platform.ts';
import { keptWorker } from '../platform/workers.ts';
import type { Slot } from '../cases/cases.ts';
import type { Pieces } from '../cube/pieces.ts';
import type { FoundList, WantedList } from './find.ts';
import type { Solution } from './list.ts';
import { loadTables, NOT_STARTED, type TablesStatus } from './loadTables.ts';
import type { CrossReply, CrossRequest } from './worker.ts';

type Body = CrossRequest extends infer R ? (R extends CrossRequest ? Omit<R, 'id'> : never) : never;
interface Waiting { done: (value: never) => void; failed: (error: Error) => void; progress?: (part: number) => void }

let worker: Worker | null = null;
let lastId = 0;
const waiting = new Map<number, Waiting>();
let status = NOT_STARTED;
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();

export const tablesStatus = () => status;
export const watchTables = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
function report(next: TablesStatus): void {
  status = next;
  listeners.forEach((l) => l());
}

function stop(problem: string): void {
  worker?.terminate();
  worker = null;
  loading = null;
  report({ ...NOT_STARTED, phase: 'failed', problem });
  for (const { failed } of waiting.values()) failed(new Error(problem));
  waiting.clear();
}

function ask<T>(body: Body, move: Transferable[] = [], progress?: (part: number) => void): Promise<T> {
  if (!worker) {
    worker = keptWorker('cross') ?? new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }: MessageEvent<CrossReply>) => {
      const request = waiting.get(data.id);
      if (data.type === 'progress') return request?.progress?.(data.part);
      waiting.delete(data.id);
      if (data.type === 'done') request?.done(data.value as never);
      else request?.failed(new Error(data.problem));
    };
    worker.onerror = (event) => stop(event.message || 'The cross solver stopped.');
  }
  const target = worker;
  return new Promise<T>((done, failed) => {
    const id = ++lastId;
    waiting.set(id, { done, failed, progress });
    target.postMessage({ ...body, id }, move);
  });
}

/** Gets the tables ready. Calling it again does nothing, unless it failed before. With `withoutDownload` it makes them here instead. */
export function openCross(withoutDownload = false): Promise<void> {
  if (status.phase === 'failed') {
    loading = null;
    // At once, or whoever asks next would start all over a second time.
    report({ ...NOT_STARTED, phase: 'loading' });
  }
  loading ??= loadPlatform().then(({ tables }) => loadTables(withoutDownload ? { ...tables, places: tables.places.filter((p) => !p.keep) } : tables, {
    use: (name, table) => ask<boolean>({ type: 'use', name, table }, [table]),
    build: (name, progress) => ask<ArrayBuffer>({ type: 'build', name }, [], progress),
  }, report));
  return loading;
}

async function ready(): Promise<void> {
  await openCross();
  if (status.phase !== 'ready') throw new Error(status.problem ?? 'The tables are not ready.');
}

/** The search that is running. A newer one ends it, because the options have changed since. */
let finding: number | null = null;

export async function findCross(wanted: WantedList): Promise<FoundList> {
  await ready();
  if (finding !== null) worker!.postMessage({ type: 'drop', id: ++lastId, which: finding } satisfies CrossRequest);
  const found = ask<FoundList>({ type: 'find', wanted });
  const mine = finding = lastId;
  return found.finally(() => { if (finding === mine) finding = null; });
}

/** The nicest way to go on from here, or null when it's solved. `names` is in find.ts. */
export async function solveHere(position: Pieces, slots: readonly Slot[], names: string): Promise<Solution | null> {
  await ready();
  return ask<Solution | null>({ type: 'here', position, slots, names });
}
