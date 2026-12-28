// Backups, and going back to one.

import { useSyncExternalStore } from 'react';
import { stopCelebration } from '../celebrations/player.ts';
import { BACKUP_ENDING, type OpenedBackup, packBackup } from '../data/backupFile.ts';
import { openBackupFile, readRecordingsIn } from '../data/readFile.ts';
import type { SavedFile } from '../platform/platform.ts';
import type { Backup, BackupKind, RecordingText, SavedRecord, SavedSettings } from '../storage/DataStore.ts';
import { reopenApp, storage } from './appStore.ts';
import { VERSION } from './appVersion.ts';
import { files } from './files.ts';
import { chosenFontFile, keepFont } from './fonts.ts';
import { forgetRecordings } from './recordings.ts';
import { forgetScrambles } from './scrambleLines.ts';

export const listBackups = (): Promise<Backup[]> => storage().listBackups();
/** Fails with the reason when this one can't be restored. */
export const checkBackup = async (name: string): Promise<void> => void (await storage().readBackup(name));

/** What was on screen belongs to the data from before. */
function show(records: SavedRecord[], settings: SavedSettings): void {
  stopCelebration();
  forgetRecordings();
  reopenApp(records, settings);
  forgetScrambles();
}

/** Everything goes back to how it was, on every page. `safety` is the backup that undoes it. */
export async function restoreBackup(name: string): Promise<{ safety: string; missing: number }> {
  const { records, settings, safety, missing } = await storage().restore(name);
  show(records, settings);
  return { safety, missing };
}

/** How many recordings are read at once for a backup file. */
const AT_ONCE = 100;
async function* recordingsOf(records: readonly SavedRecord[]): AsyncGenerator<RecordingText[]> {
  const ids = records.filter((r) => r.kind === 'solve' && (r.value as { recording?: string }).recording).map((r) => r.id);
  for (let at = 0; at < ids.length; at += AT_ONCE) {
    const part = ids.slice(at, at + AT_ONCE);
    const found = await storage().readRecordings(part);
    yield found.flatMap((json, i): RecordingText[] => (json ? [[part[i], json]] : []));
  }
}

const two = (n: number) => String(n).padStart(2, '0');

/** Everything in one file, with the font. Null when saving was cancelled. `begun` is called once the place is chosen. */
export function saveBackupFile(begun: () => void): Promise<SavedFile | null> {
  const now = new Date();
  return files.save(`CubeForge backup ${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}${BACKUP_ENDING}`, async function* () {
    begun();
    const { records, settings } = await storage().readEverything();
    yield* packBackup({ records, settings, recordings: recordingsOf(records), font: await chosenFontFile() }, Date.now(), VERSION);
  });
}

/** What is in a backup file, after checking all of it. Fails with a BackupFileError. */
export const checkBackupFile = (file: File): Promise<OpenedBackup> => openBackupFile(file);

/** Everything is replaced by what is in the file, or nothing is. */
export async function restoreBackupFile(file: File, opened: OpenedBackup): Promise<{ safety: string }> {
  // A font more doesn't change anything, so it can come first.
  if (opened.font) await keepFont(opened.font);
  const { records, settings, safety } = await storage().restoreFile(opened, (save) => readRecordingsIn(file, opened, save));
  show(records, settings);
  return { safety };
}

/** What the Backups section shows. Kept while the app is open: looking at another page is the way to find out whether it was the right
 * backup, and a big one is still being saved meanwhile. */
export interface BackupNews {
  said: { what: 'saved'; file: SavedFile } | { what: 'restored' | 'undone'; missing: number } | { what: 'problem'; text: string } | null;
  /** The backup that undoes the last restore. */
  undo: string | null;
  isSaving: boolean;
}
let news: BackupNews = { said: null, undo: null, isSaving: false };
const listeners = new Set<() => void>();
export function tellBackups(change: Partial<BackupNews>): void {
  news = { ...news, ...change };
  listeners.forEach((l) => l());
}
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
export const useBackupNews = () => useSyncExternalStore(subscribe, () => news);

export const kindOf = (name: string) => (name.split(' ')[2] ?? 'daily') as BackupKind;

const DAY = 24 * 60 * 60 * 1000;
/** Like "Today, 9:12 AM", "Tuesday, 8:05 PM" or "Dec 3, 8:05 PM". */
export function backupDate({ name, at }: Backup, now = new Date()): string {
  const [year, month, date] = name.split(' ')[0].split('-').map(Number);
  const [hour = 0, minute = 0] = kindOf(name) === 'daily' ? [] : name.split(' ')[1].split('-').map(Number);
  const day = new Date(year, month - 1, date, hour, minute);
  const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const ago = Math.round((midnight(now) - midnight(day)) / DAY);
  const dayText = ago === 0 ? 'Today' : ago === 1 ? 'Yesterday' : ago > 1 && ago < 7 ? day.toLocaleDateString('en-US', { weekday: 'long' })
    : day.toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(year !== now.getFullYear() && { year: 'numeric' }) });
  // A daily one only has its day in the name. When its file was copied since, nobody knows the time.
  const made = kindOf(name) !== 'daily' ? day : at !== null && midnight(new Date(at)) === midnight(day) ? new Date(at) : null;
  return made ? `${dayText}, ${made.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}` : dayText;
}
