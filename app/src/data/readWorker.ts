// Reads files that can be huge away from the window, so that they can't freeze it.

import { BackupFileError, type OpenedBackup, readBackupFile, type Trouble } from './backupFile.ts';
import type { RecordingText } from '../storage/DataStore.ts';
import { type ImportedSession, readCsTimer } from './csTimer.ts';

/** `recordings` reads a backup once more, and hands over its recordings piece by piece. */
export type ReadRequest = { read: 'csTimer' | 'backup' | 'recordings'; file: File };
export type ReadReply = { sessions: ImportedSession[] } | { backup: OpenedBackup } | { recordings: RecordingText[] } | { problem: string; trouble?: Trouble };

/** The next piece only comes when the last one is saved. */
let goOn: (() => void) | null = null;
const reply = (message: ReadReply, transfer: Transferable[] = []) => postMessage(message, { transfer });

addEventListener('message', async ({ data }: MessageEvent<ReadRequest | 'next'>) => {
  if (data === 'next') return goOn?.();
  const { read, file } = data;
  try {
    if (read === 'csTimer') return reply({ sessions: readCsTimer(await file.text()) });
    const backup = await readBackupFile(file, read === 'recordings' ? (recordings) => new Promise<void>((resolve) => {
      goOn = resolve;
      reply({ recordings });
    }) : undefined);
    reply({ backup }, backup.font ? [backup.font.bytes.buffer] : []);
  } catch (error) {
    reply({ problem: error instanceof Error ? error.message : String(error), ...(error instanceof BackupFileError && { trouble: error.trouble }) });
  }
});
