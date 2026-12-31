// The Copy button of the Planner in the real Windows app, with the real clipboard. Text that was on it is put back. When something else is on it, like a picture,
// nothing is done. Usage: node tools/check-desktop-cross-copy.ts <empty data folder> [exe]
import assert from 'node:assert/strict'; import { execFileSync } from 'node:child_process';
import { sideColors } from '../src/cube/colors.ts'; import { applyMoves, SOLVED, turnBack } from '../src/cube/cube.ts'; import { parseAlgorithm } from '../src/cube/notation.ts'; import { crossGoal } from '../src/smart/goals.ts'; import { hasCross } from '../test/cross-check.ts';
import { EXE, startApp } from './desktop.ts'; import { openCrossTab, usual } from './use-cross.ts'; import { waitFor } from './use-page.ts'; import { ready } from './use-timer.ts';
const shell = (command: string, input?: string) => execFileSync('powershell', ['-NoProfile', '-STA', '-Command', `[Console]::OutputEncoding = [Console]::InputEncoding = [Text.UTF8Encoding]::new($false); Add-Type -AssemblyName System.Windows.Forms; ${command}`], { encoding: 'utf8', input });
const kind = shell('$c = [Windows.Forms.Clipboard]; $f = @($c::GetDataObject() | ForEach-Object { if ($_) { $_.GetFormats() } }); if ($f -contains "HTML Format" -or $f -contains "Rich Text Format") { "other" } elseif ($c::ContainsText()) { "text" } elseif ($f.Count) { "other" } else { "empty" }').trim();
if (kind === 'other') { console.log('SKIPPED: something else than text is on the clipboard, and it stays there'); process.exit(3); }
const read = () => shell('[Console]::Out.Write([Windows.Forms.Clipboard]::GetText())').replace(/\r/g, ''); const before = kind === 'text' ? read() : null; let ok = false;
const app = await startApp(process.argv[2], process.argv[3] ?? EXE); const { page } = app; const button = (name: string) => page.getByRole('button', { name, exact: true });
try {
  await openCrossTab(page, 'Planner'); await waitFor('the solver', async () => (await page.locator('.plan p').innerText()).startsWith('Get a scramble'), 60_000); await button('New scramble').click(); await ready(page);
  const line = (text: string, name: string) => new RegExp(`^${name}: ([^(\n]*?)(?: \\((.*)\\))?$`, 'm').exec(text)!; const moves = (text: string, name: string) => parseAlgorithm(line(text, name)[1]);
  await button('Show solution').click(); await page.locator('.solution-card').last().click(); await page.waitForTimeout(400); await page.locator('.copy').click(); await waitFor('Copied', async () => (await page.locator('.copy').innerText()) === 'Copied');
  const text = read(); console.log(`${text}\n`); assert.ok(hasCross([...moves(text, 'Scramble'), ...usual(moves(text, 'Solution'))], ['BR'], sideColors('White', 'Green'))); console.log('ok    the solution, on the real clipboard');
  await button('Try it again').click(); await page.locator('.hint-row').waitFor(); await button('Controls').click(); await page.locator('.keyboard-menu [role=switch]').last().click(); await page.keyboard.press('Escape');
  for (const key of ['KeyJ', 'KeyI', 'KeyF', 'Semicolon']) { await page.keyboard.press(key); await page.waitForTimeout(150); } await page.locator('.ways-out').click(); await button('Solve from here').click(); await page.locator('.from-here').waitFor(); await page.locator('.copy').click(); await waitFor('Copied', async () => (await page.locator('.copy').innerText()) === 'Copied');
  const here = read(); console.log(`${here}\n`); assert.ok(crossGoal(['BR'])(turnBack(applyMoves(SOLVED, [...moves(here, 'Scramble'), ...moves(here, 'Then I turned'), ...moves(here, 'Solution')])))); console.log('ok    after "Solve from here", with a turn of the whole cube before it'); ok = true;
} finally {
  await app.close(); if (before !== null) { shell('$t = [Console]::In.ReadToEnd(); [Windows.Forms.Clipboard]::SetText($t)', before); console.log(read() === before ? 'the clipboard is as before' : 'FAIL the clipboard changed'); } else shell('[Windows.Forms.Clipboard]::Clear()');
}
process.exit(ok ? 0 : 1);
