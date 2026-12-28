// Proof that a started app uses the test folder and not the real data. The real folder is only listed, never opened.
import { existsSync, readdirSync, statSync } from 'node:fs'; import { join } from 'node:path';
import { startApp, type Running } from './desktop.ts';
const REAL = join(process.env.APPDATA!, 'CubeForge');
/** Names, sizes and times of everything in the real folder. */
const listed = () => (existsSync(REAL) ? readdirSync(REAL, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => { const s = statSync(join(e.parentPath, e.name)); return `${e.name} ${s.size} ${s.mtimeMs}`; }).sort().join('\n') : '');
/** While SQLite has a database open there is a -shm file next to it. */
const isOpen = (folder: string) => existsSync(join(folder, 'cubeforge.db-shm'));
export async function safeStart(folder: string, exe: string): Promise<Running> {
  if (!folder || folder.toLowerCase().startsWith(REAL.toLowerCase())) throw new Error('Not a test folder');
  if (isOpen(REAL)) throw new Error('A CubeForge has the real data open. Nothing was started.');
  const isNew = !existsSync(join(folder, 'cubeforge.db')); const before = listed(); const app = await startApp(folder, exe);
  // Steps 1 and 2 had a database without a -shm file. There, a new one in the test folder is the proof.
  const isUsed = isOpen(folder) || (isNew && existsSync(join(folder, 'cubeforge.db')));
  if (!isUsed || isOpen(REAL) || listed() !== before) { app.process.kill(); throw new Error('STOP: this app does not use the test folder.'); }
  return app;
}
