import { keptWorker } from '../platform/workers.ts';
import type { RecordingText } from '../storage/DataStore.ts';
import { BackupFileError, type OpenedBackup } from './backupFile.ts';
import type { ImportedSession } from './csTimer.ts';
import type { ReadReply, ReadRequest } from './readWorker.ts';

/** Bigger than any csTimer file, and small enough to have in memory. */
const BIGGEST = 300_000_000;

/** The last reply. Recordings before it go to `save`, one piece at a time. */
function inBackground(request: ReadRequest, save?: (list: RecordingText[]) => Promise<void>): Promise<Exclude<ReadReply, { problem: string } | { recordings: RecordingText[] }>> {
  const worker = keptWorker('read') ?? new Worker(new URL('./readWorker.ts', import.meta.url), { type: 'module' });
  return new Promise<Awaited<ReturnType<typeof inBackground>>>((resolve, reject) => {
    worker.onmessage = ({ data }: MessageEvent<ReadReply>) => {
      if ('problem' in data) reject(data.trouble ? new BackupFileError(data.trouble, data.problem) : new Error(data.problem));
      else if ('recordings' in data) save!(data.recordings).then(() => worker.postMessage('next'), reject);
      else resolve(data);
    };
    worker.onerror = () => reject(new Error('It could not be read.'));
    worker.postMessage(request);
  }).finally(() => worker.terminate());
}

export async function readCsTimerFile(file: File): Promise<ImportedSession[]> {
  if (file.size > BIGGEST) throw new Error('It is too big.');
  const reply = await inBackground({ read: 'csTimer', file });
  return 'sessions' in reply ? reply.sessions : [];
}

async function readBackup(read: 'backup' | 'recordings', file: File, save?: (list: RecordingText[]) => Promise<void>): Promise<OpenedBackup> {
  const reply = await inBackground({ read, file }, save);
  if (!('backup' in reply)) throw new Error('It could not be read.');
  return reply.backup;
}

/** Everything in a backup file except the recordings, after checking all of it. Fails with a BackupFileError. */
export const openBackupFile = (file: File): Promise<OpenedBackup> => readBackup('backup', file);

/** Reads the file again, for its recordings. It has to be the same one as before. */
export async function readRecordingsIn(file: File, before: OpenedBackup, save: (list: RecordingText[]) => Promise<void>): Promise<void> {
  if (!before.recordings) return;
  const now = await readBackup('recordings', file, save);
  if (now.made !== before.made || now.recordings !== before.recordings || now.records.length !== before.records.length) throw new BackupFileError('gone');
}
