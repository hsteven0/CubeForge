// Starts the real desktop app with its own data folder and connects to its window.
import './exit-code.ts';
import { type ChildProcess, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { type Browser, chromium, type Page } from 'playwright-core';

export const EXE = join(import.meta.dirname, '../src-tauri/target/release/CubeForge.exe');
// Another one for every copy that runs at the same time.
const PORT = Number(process.env.APP_PORT ?? 9444);

export interface Running { page: Page; browser: Browser; process: ChildProcess; close: () => Promise<void> }

export function setWindow(folder: string, width: number, height: number): void {
  mkdirSync(folder, { recursive: true });
  const path = join(folder, 'settings.json');
  const settings = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : {};
  writeFileSync(path, JSON.stringify({ ...settings, window: { x: 0, y: 0, width, height, maximized: false } }));
}

export async function startApp(folder: string, exe = EXE): Promise<Running> {
  // Files go here without a question, because nobody can click in the window of Windows. Without the folder it's like Cancel.
  const saveTo = process.env.CUBEFORGE_SAVE_TO ?? join(folder, 'Downloads'); mkdirSync(saveTo, { recursive: true });
  // Otherwise a new folder starts with the question which method someone wants. With ASK=1 it does.
  if (!process.env.ASK && !existsSync(join(folder, 'cubeforge.db'))) {
    const path = join(folder, 'settings.json');
    // A damaged file stays as it is, because then that's what the test is about.
    let saved: object | null = {}; try { if (existsSync(path)) saved = JSON.parse(readFileSync(path, 'utf8')); } catch { saved = null; }
    if (saved) writeFileSync(path, JSON.stringify({ method: 'cfop', ...saved }));
  }
  const process_ = spawn(exe, [], {
    // Otherwise Windows ends it together with the script.
    ...(process.env.KEEP_OPEN ? { detached: true, stdio: 'ignore' as const } : {}),
    env: { ...process.env, CUBEFORGE_DATA: folder, CUBEFORGE_SAVE_TO: saveTo, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${PORT}` },
  });
  let browser: Browser | null = null;
  for (let i = 0; !browser; i++) {
    await new Promise((r) => setTimeout(r, 250));
    browser = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`).catch(() => null);
    if (!browser && i > 60) throw new Error('The window did not open.');
  }
  const page = browser.contexts()[0].pages()[0] ?? (await browser.contexts()[0].waitForEvent('page'));
  await page.locator('.main, .cannot-open').first().waitFor();
  return {
    page, browser, process: process_,
    /** The way a person closes it, so it can save the window's place. */
    async close() {
      const gone = new Promise((r) => process_.once('exit', r));
      await page.getByRole('button', { name: 'Close', exact: true }).click({ timeout: 5000 }).catch(() => {});
      await Promise.race([gone, new Promise((_, no) => setTimeout(() => no(new Error('The app did not close.')), 8000))]);
      await browser.close().catch(() => {});
    },
  };
}
