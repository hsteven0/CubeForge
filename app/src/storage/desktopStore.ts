import { invoke } from '@tauri-apps/api/core';
import type { Change, DataStore } from './DataStore.ts';

/** How many changes to hand over at once. More would keep the window waiting. */
const PIECE = 1000;

const bytes = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));

/** They are saved together with the last piece, unless `save` says that something else comes first. */
async function writeInPieces(changes: readonly Change[], save = true): Promise<void> {
  for (let at = 0; at < changes.length; at += PIECE) {
    const headers = { first: at ? 'no' : 'yes', last: save && at + PIECE >= changes.length ? 'yes' : 'no' };
    await invoke('write_many', bytes(changes.slice(at, at + PIECE)), { headers });
  }
}

/** SQLite and a settings file in AppData. The other half is in src-tauri/src/data.rs. */
export const desktopStore: DataStore = {
  readAll: () => invoke('read_all'),
  writeRecords: (changes) => (changes.length <= PIECE ? invoke('write_records', { changes }) : writeInPieces(changes)),
  readRecording: (id) => invoke('read_recording', { id }),
  // One line for each.
  readRecordings: async (ids) => new TextDecoder().decode(await invoke<ArrayBuffer>('read_recordings', { ids })).split('\n').slice(0, ids.length),
  addRecordings: (list) => invoke('add_recordings', bytes(list)),
  removeRecordings: (ids) => invoke('remove_recordings', { ids }),
  tidyRecordings: () => invoke('tidy_recordings'),
  writeSettings: (settings) => invoke('write_settings', { settings }),
  lastBackup: () => invoke('last_backup'),
  backUp: (name, wait = false) => invoke('back_up', { name, wait }),
  listBackups: () => invoke('list_backups'),
  readBackup: (name) => invoke('read_backup', { name }),
  restore: (name, safety, latest) => invoke('restore_backup', { name, safety, latest }),
  async restoreFile(records, settings, safety) {
    await writeInPieces(records, false);
    await invoke('restore_from_file', { settings, safety });
  },
};
