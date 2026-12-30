// The code that runs in the background. Usually the browser gets it when it's needed for the first time. On the website it's all
// fetched at the start, because by then a newer version could be online, without the files of this one.

export type WorkerName = 'cross' | 'scramble' | 'read' | 'entry';

const kept = new Map<WorkerName, string>();
export const keepWorker = (name: WorkerName, address: string): void => void kept.set(name, address);
/** The one that was fetched at the start, or null to get it the usual way. */
export const keptWorker = (name: WorkerName): Worker | null => {
  const address = kept.get(name);
  return address ? new Worker(address, { type: 'module' }) : null;
};
