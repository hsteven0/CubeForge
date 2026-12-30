import cross from '../../cross/worker.ts?worker&url';
import entry from '../../beginner/entry/worker.ts?worker&url';
import read from '../../data/readWorker.ts?worker&url';
import scramble from '../../scramble/worker.ts?worker&url';
import { keepWorker, type WorkerName } from '../workers.ts';

/** Fetches the background code into memory. When that fails, it's simply fetched later. */
export const keepWorkers = () => Promise.all(Object.entries({ cross, entry, read, scramble } satisfies Record<WorkerName, string>).map(async ([name, address]) => {
  const reply = await fetch(address).catch(() => null);
  if (reply?.ok) keepWorker(name as WorkerName, URL.createObjectURL(new Blob([await reply.text()], { type: 'text/javascript' })));
}));
