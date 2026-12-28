// Solves for other programs.

import { toCsv } from '../data/csv.ts';
import { fileName } from '../data/fileName.ts';
import { toCsTimer } from '../data/toCsTimer.ts';
import type { SavedFile } from '../platform/platform.ts';
import { files } from './files.ts';
import type { History, Session } from './history.ts';
import { solvesIn } from './solves.ts';

export type ExportFormat = 'csv' | 'csTimer';

/** Null when it was cancelled. */
export const exportSessions = (name: string, format: ExportFormat, history: History, sessions: readonly Session[]): Promise<SavedFile | null> =>
  files.save(`${fileName(name)}${format === 'csv' ? '.csv' : '.txt'}`, () =>
    (format === 'csv' ? toCsv(history, new Set(sessions.map((s) => s.id))) : toCsTimer(sessions.map((session) => ({ session, solves: solvesIn(history, session) })))));
