// The one way the app saves anything. Pages never know whether it goes to SQLite or to the browser.

/** One saved thing, like a known case. `kind` says what it is and `id` which one. */
export interface SavedRecord { kind: string; id: string; value: unknown }
/** Saves a record, or removes it when `value` is null. */
export interface Change { kind: string; id: string; value: unknown }
export type SavedSettings = Record<string, unknown>;

/** The id of a solve, and its recording as JSON text. */
export type RecordingText = [id: string, json: string];

/** Records of this kind are big and many, so they are kept apart and only read one at a time. */
export const RECORDING = 'recording';

export interface DataStore {
  /** Everything except the recordings. */
  readAll(): Promise<{ records: SavedRecord[]; settings: SavedSettings }>;
  /** Saves all of the changes or none of them. */
  writeRecords(changes: Change[]): Promise<void>;
  /** The recording of a solve, or null. */
  readRecording(id: string): Promise<unknown>;
  /** The recordings of these solves as JSON text, in the same order. Empty for one that isn't there. */
  readRecordings(ids: readonly string[]): Promise<string[]>;
  /** Adds recordings from a backup file, before the solves they belong to. Ones that are here already stay. Returns which ones were new. */
  addRecordings(list: readonly RecordingText[]): Promise<string[]>;
  removeRecordings(ids: readonly string[]): Promise<void>;
  /** Removes the recordings of solves that no longer exist. */
  tidyRecordings(): Promise<void>;
  writeSettings(settings: SavedSettings): Promise<void>;
  /** The day of the newest daily backup, like 2026-12-24. */
  lastBackup(): Promise<string | null>;
  /**
   * Copies everything. A backup is never replaced, and each kind keeps its own newest ten. With `wait` it is only done once
   * the recordings are copied too.
   */
  backUp(name: string, wait?: boolean): Promise<void>;
  /** Newest first. */
  listBackups(): Promise<Backup[]>;
  /** Everything in it except the recordings. Fails when any of it is damaged. */
  readBackup(name: string): Promise<{ records: SavedRecord[]; settings: SavedSettings }>;
  /**
   * Goes back to a backup, after copying what there is now to `safety`. All of it changes or nothing does, also when it is
   * interrupted. `latest` is the newest format this version can read. Returns how many recordings are gone for good.
   */
  restore(name: string, safety: string, latest: number): Promise<{ missing: number }>;
  /** The same with what was in a backup file. Its recordings have to be here already. */
  restoreFile(records: readonly SavedRecord[], settings: SavedSettings, safety: string): Promise<void>;
}

/** The daily one is named after its day. Others look like "2026-12-24 21-05-33-120 by-hand". */
export type BackupKind = 'daily' | 'by-hand' | 'before-restore' | 'before-update';
export interface Backup {
  name: string;
  /** When it was made, in ms since 1970. */
  at: number | null;
  /** How many solves it has. Null when it can't be read. */
  solves: number | null;
}
