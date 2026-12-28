import { useSyncExternalStore } from 'react';
import { tablesStatus, watchTables } from '../../cross/crossWork.ts';
import type { TablesStatus } from '../../cross/loadTables.ts';

export const useTables = () => useSyncExternalStore(watchTables, tablesStatus);

/** What is happening with the tables, or null when they are ready. */
export function tablesText({ phase, part, damaged }: TablesStatus): string | null {
  switch (phase) {
    case 'waiting':
    case 'loading': return 'Getting the cross solver ready…';
    case 'downloading': return `Downloading the cross solver, about 18 MB. This only happens once: ${Math.floor(part * 100)}%`;
    case 'building': return `The cross solver’s tables are ${damaged ? 'damaged' : 'missing'}. Building them again: ${Math.floor(part * 100)}%`;
    default: return null;
  }
}
