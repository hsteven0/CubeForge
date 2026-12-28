// Gets the two tables from wherever they are, and builds one again when no copy of it is right.

import type { TableFiles } from '../platform/platform.ts';
import { TABLE_NAMES, type TableName } from './tableInfo.ts';

export interface TablesStatus {
  phase: 'waiting' | 'loading' | 'downloading' | 'building' | 'ready' | 'failed';
  /** While downloading or building, from 0 to 1. */
  part: number;
  /** While building: whether there was a file, but a wrong one. */
  damaged: boolean;
  /** What went wrong. The tables can still work, when they only couldn't be saved. */
  problem: string | null;
  /** It failed because of the download, so trying again can help. */
  noDownload?: boolean;
}
export const NOT_STARTED: TablesStatus = { phase: 'waiting', part: 0, damaged: false, problem: null };

export interface TableWork {
  /** Checks a table and starts using it when it is right. */
  use: (name: TableName, table: ArrayBuffer) => Promise<boolean>;
  build: (name: TableName, progress: (part: number) => void) => Promise<ArrayBuffer>;
}

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

export async function loadTables(files: TableFiles, work: TableWork, report: (status: TablesStatus) => void): Promise<void> {
  let problem: string | null = null;
  const save = async (name: TableName, table: ArrayBuffer) => {
    try {
      await files.save(name, table);
    } catch (error) {
      problem = messageOf(error);
    }
  };
  report({ ...NOT_STARTED, phase: 'loading' });
  try {
    for (const name of TABLE_NAMES) {
      let damaged = false;
      let found = false;
      for (const { read, keep } of files.places) {
        const phase = keep ? 'downloading' : 'loading';
        report({ ...NOT_STARTED, phase, problem });
        let table: ArrayBuffer | null;
        try {
          table = await read(name, (part) => report({ ...NOT_STARTED, phase, part, problem }));
        } catch {
          // A place that can't be read is the same as one without the file. A download can work the next time.
          if (keep) return report({ ...NOT_STARTED, phase: 'failed', problem: 'The download failed.', noDownload: true });
          table = null;
        }
        if (!table) continue;
        const copy = keep ? table.slice(0) : null;
        found = await work.use(name, table);
        if (found) {
          if (copy) await save(name, copy);
          break;
        }
        damaged = true;
      }
      if (found) continue;
      report({ phase: 'building', part: 0, damaged, problem });
      await save(name, await work.build(name, (part) => report({ phase: 'building', part, damaged, problem })));
      report({ phase: 'loading', part: 0, damaged: false, problem });
    }
    report({ phase: 'ready', part: 0, damaged: false, problem });
  } catch (error) {
    report({ phase: 'failed', part: 0, damaged: false, problem: messageOf(error) });
  }
}
