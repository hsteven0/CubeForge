// The version of the saved format. When it changes, add a step here that turns the old
// records into the new ones. Steps run in order, so data from any older version still opens.

import type { Change, SavedRecord } from './DataStore.ts';

/** Steps[0] goes from version 1 to 2, and so on. */
export type UpgradeStep = (records: readonly SavedRecord[]) => Change[];
export const UPGRADES: readonly UpgradeStep[] = [];

/** The newest format this version can read. */
export const LATEST = UPGRADES.length + 1;

const KIND = 'format';
const ID = 'version';

export class NewerDataError extends Error {
  constructor() {
    super('Your data was saved by a newer version of CubeForge. Update CubeForge to open it.');
  }
}

export const versionOf = (records: readonly SavedRecord[]): number | null => {
  const value = records.find((r) => r.kind === KIND && r.id === ID)?.value;
  return typeof value === 'number' ? value : null;
};

export const applied = (records: readonly SavedRecord[], changes: readonly Change[]): SavedRecord[] => {
  const byKey = new Map(records.map((r) => [`${r.kind}\n${r.id}`, r]));
  for (const c of changes) {
    if (c.value === null) byKey.delete(`${c.kind}\n${c.id}`);
    else byKey.set(`${c.kind}\n${c.id}`, c);
  }
  return [...byKey.values()];
};

/** The records in today's format, and what to save to get there. */
export function upgrade(records: SavedRecord[], steps = UPGRADES): { records: SavedRecord[]; changes: Change[] } {
  const latest = steps.length + 1;
  const from = versionOf(records);
  if (from === latest) return { records, changes: [] };
  if (from !== null && from > latest) throw new NewerDataError();
  const changes: Change[] = [];
  for (const step of from === null ? [] : steps.slice(from - 1)) {
    const next = step(records);
    changes.push(...next);
    records = applied(records, next);
  }
  const version = { kind: KIND, id: ID, value: latest };
  return { records: applied(records, [version]), changes: [...changes, version] };
}
