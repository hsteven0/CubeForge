import { keptWorker } from '../../platform/workers.ts';
import { certain, check, type Colors, type Verdict } from './checking.ts';
import type { Thinking } from './ColorEntry.ts';
import type { EntryRequest } from './worker.ts';

let worker: Worker | null = null;
let lastId = 0;
const waiting = new Map<number, { answer: (value: never) => void; failed: () => void }>();

function start(): Worker {
  if (worker) return worker;
  worker = keptWorker('entry') ?? new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }: MessageEvent<{ id: number; answer: unknown }>) => {
    waiting.get(data.id)?.answer(data.answer as never);
    waiting.delete(data.id);
  };
  worker.onerror = () => {
    for (const { failed } of waiting.values()) failed();
    waiting.clear();
    worker = null;
  };
  return worker;
}
const ask = <T>(what: EntryRequest['what'], colors: Colors, here: (colors: Colors) => T): Promise<T> =>
  new Promise<T>((answer, failed) => {
    const id = ++lastId;
    waiting.set(id, { answer: answer as (value: never) => void, failed });
    start().postMessage({ id, what, colors } satisfies EntryRequest);
    // Without the worker it still works, only not as smoothly.
  }).catch(() => here(colors));

export const inBackground: Thinking = {
  certain: (colors) => ask<Colors | null>('certain', colors, certain),
  check: (colors) => ask<Verdict>('check', colors, check),
};
