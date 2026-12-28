// Opening the real app twice, and closing it while it still has something to save. Usage: node tools/check-one-window.ts <empty folder> [exe]
import assert from 'node:assert/strict'; import { execFileSync, spawn } from 'node:child_process'; import { existsSync, readdirSync } from 'node:fs'; import { join } from 'node:path'; import { DatabaseSync } from 'node:sqlite';
import { EXE, startApp } from './desktop.ts'; import { openPage } from './use-own.ts'; import { waitFor } from './use-page.ts'; import { ready, solve } from './use-timer.ts';
const [root, exe = EXE] = process.argv.slice(2); const ok = (t: string) => console.log(`ok    ${t}`);
/** Starts it like a double-click, and says how it ended. */
const again = (folder: string) => new Promise<{ code: number | null; ms: number }>((done) => { const from = Date.now(); const p = spawn(exe, [], { env: { ...process.env, CUBEFORGE_DATA: folder } }); p.once('exit', (code) => done({ code, ms: Date.now() - from })); });
const windows = (pid: number) => execFileSync('powershell', ['-NoProfile', '-Command', `Add-Type 'using System; using System.Runtime.InteropServices; public static class Q { [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow(); [DllImport("user32.dll")] public static extern int GetWindowThreadProcessId(IntPtr h, out int p); [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h); [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr FindWindowEx(IntPtr p, IntPtr a, string c, string t); }'; $f = 0; [void][Q]::GetWindowThreadProcessId([Q]::GetForegroundWindow(), [ref]$f); $h = [IntPtr]::Zero; do { $h = [Q]::FindWindowEx([IntPtr]::Zero, $h, "Tauri Window", [NullString]::Value); $o = 0; [void][Q]::GetWindowThreadProcessId($h, [ref]$o) } until ($o -eq ${pid} -or $h -eq [IntPtr]::Zero); "$([Q]::IsIconic($h)) $($f -eq ${pid})"`], { encoding: 'utf8' }).trim();
const solves = (folder: string) => { const db = new DatabaseSync(join(folder, 'cubeforge.db'), { readOnly: true }); const n = (db.prepare("SELECT count(*) n FROM records WHERE kind = 'solve'").get() as { n: number }).n; db.close(); return n; };

const one = join(root, 'one'); let app = await startApp(one, exe);
await app.page.getByRole('button', { name: 'Minimize' }).click(); await new Promise((r) => setTimeout(r, 800)); assert.match(windows(app.process.pid!), /^True/);
const second = await again(one); assert.equal(second.code, 0); await new Promise((r) => setTimeout(r, 400)); const now = windows(app.process.pid!); assert.match(now, /^False/); ok(`opened a second time: that one ends after ${second.ms} ms, and the minimized window is back${/True$/.test(now) ? ', in front' : ' (Windows did not give it the focus, because a script started it)'}`);
const five = await Promise.all(Array.from({ length: 5 }, () => again(one))); assert.deepEqual(five.map((f) => f.code), [0, 0, 0, 0, 0]); ok('five more at the same moment all end');
assert.equal(await app.page.evaluate(() => document.querySelectorAll('.case-row').length > 0), true);

// The first solve of a day has to wait for the backup. The window closes in that very moment.
await openPage(app.page, 'Solve'); await ready(app.page); await solve(app.page); const pid = app.process; const gone = new Promise((r) => pid.once('exit', r)); const from = Date.now();
await app.page.getByRole('button', { name: 'Close', exact: true }).click().catch(() => {}); await gone; await app.browser.close().catch(() => {}); assert.equal(solves(one), 1); ok(`closed right after the first solve of the day: it's saved, and closing took ${Date.now() - from} ms`);

// Many times, with every solve still on its way when the window is told to close.
let kept = 1; for (let i = 0; i < 6; i++) {
  app = await startApp(one, exe); await openPage(app.page, 'Solve'); await ready(app.page); const end = new Promise((r) => app.process.once('exit', r));
  // The key that stops the timer and the closing go out together.
  await app.page.keyboard.down('Space'); await app.page.waitForTimeout(650); await app.page.keyboard.up('Space'); await app.page.waitForTimeout(80);
  await app.page.evaluate(() => { window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', key: ' ', bubbles: true, cancelable: true })); void (window as any).__TAURI_INTERNALS__.invoke('plugin:window|close'); }).catch(() => {});
  await end; await app.browser.close().catch(() => {}); assert.equal(solves(one), ++kept, `round ${i + 1}`);
} ok('6 times: stopping the timer and closing at the same moment never loses the solve');

// Reopening while the old one is just closing.
app = await startApp(one, exe); const ended = new Promise((r) => app.process.once('exit', r)); void app.page.evaluate(() => (window as any).__TAURI_INTERNALS__.invoke('plugin:window|close')).catch(() => {}); const next = spawn(exe, [], { env: { ...process.env, CUBEFORGE_DATA: one } }); await ended; await app.browser.close().catch(() => {}); await new Promise((r) => setTimeout(r, 2500)); assert.equal(next.exitCode, null); next.kill(); ok('opened again while it was closing: a new window opens');

// A page that doesn't answer can't keep the window open.
app = await startApp(one, exe); const stuck = new Promise((r) => app.process.once('exit', r)); const t = Date.now(); void app.page.evaluate(() => { void (window as any).__TAURI_INTERNALS__.invoke('plugin:window|close'); setTimeout(() => { for (;;); }, 0); }).catch(() => {}); await stuck; await app.browser.close().catch(() => {}); ok(`a page that hangs: the window still closes, after ${((Date.now() - t) / 1000).toFixed(1)} s`);
// Another data folder is another CubeForge. Tests need that.
app = await startApp(one, exe); const other = spawn(exe, [], { env: { ...process.env, CUBEFORGE_DATA: join(root, 'two') } }); await waitFor('the other one', async () => existsSync(join(root, 'two', 'web'))); assert.equal(other.exitCode, null); other.kill(); await app.close(); ok('with other data it is another one'); assert.equal(readdirSync(join(one, 'backups')).length > 0, true);
process.exit(0);
