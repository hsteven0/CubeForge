import type { Move } from '../cube/notation.ts';
import { keptWorker } from '../platform/workers.ts';
import type { Wanted } from './makeScramble.ts';
import type { ScrambleReply, ScrambleRequest } from './worker.ts';

/** How long to look for a shorter scramble, in ms. Nobody notices, because the next one is made ahead of time. */
const LOOK_FOR = 100;

let worker: Worker | null = null;
let lastId = 0;
const waiting = new Map<number, { done: (moves: Move[]) => void; failed: (error: Error) => void }>();

/** Starts the background part. It needs about half a second to get ready, so do this early. */
export function startScrambler(): Worker {
  if (worker) return worker;
  worker = keptWorker('scramble') ?? new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }: MessageEvent<ScrambleReply>) => {
    const request = waiting.get(data.id);
    waiting.delete(data.id);
    if ('moves' in data) request?.done(data.moves);
    else request?.failed(new Error(data.problem));
  };
  worker.onerror = (event) => {
    for (const request of waiting.values()) request.failed(new Error(event.message || 'The scramble maker stopped.'));
    waiting.clear();
    worker = null;
  };
  return worker;
}

/** With `route` it doesn't start from a solved cube, and has to end exactly there. */
export function askForScramble(wanted: Wanted, route?: ScrambleRequest['route']): Promise<Move[]> {
  const target = startScrambler();
  return new Promise((done, failed) => {
    const id = ++lastId;
    waiting.set(id, { done, failed });
    const request: ScrambleRequest = { id, wanted, time: LOOK_FOR, route };
    target.postMessage(request);
  });
}
