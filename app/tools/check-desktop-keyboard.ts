// The keyboard in the real app, and whether its solves, keys and guide are still there after opening it again.
// Usage: node tools/check-desktop-keyboard.ts <empty folder> [exe]
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { EXE, setWindow, startApp } from './desktop.ts';
import { count, isOn, switchOn, useKeyboardEverywhere, useKeyboardSolves, useKeyGuide, useKeySettings } from './use-keyboard.ts';
import { openPage } from './use-own.ts';

const [folder, exe = EXE] = process.argv.slice(2);
let app = await startApp(folder, exe); app.page.setDefaultTimeout(6000);
for (const [name, use] of [['everywhere', useKeyboardEverywhere], ['solves', useKeyboardSolves], ['settings', useKeySettings], ['guide', useKeyGuide]] as const) console.log(`[${name}]\n${(await use(app.page).catch((e: Error) => [`FAIL  ${name} stopped: ${e.message.slice(0, 400)}`])).join('\n')}`);
await openPage(app.page, 'Solve'); await switchOn(app.page); const before = await count(app.page);
const box = (await app.page.locator('.key-guide').boundingBox())!; await app.page.mouse.move(box.x + 40, box.y + 18); await app.page.mouse.down(); await app.page.mouse.move(300, 300); await app.page.mouse.move(360, 330); await app.page.mouse.up(); const placed = (await app.page.locator('.key-guide').boundingBox())!;
await app.close();
app = await startApp(folder, exe); await openPage(app.page, 'Solve'); assert.ok(await isOn(app.page)); assert.equal(await count(app.page), before);
const again = (await app.page.locator('.key-guide').boundingBox())!; assert.ok(Math.abs(again.x - placed.x) < 1.5 && Math.abs(again.y - placed.y) < 1.5); await app.close();
const db = new DatabaseSync(join(folder, 'cubeforge.db'), { readOnly: true }); const sessions = db.prepare("SELECT id, value FROM records WHERE kind = 'session'").all().map((r: any) => ({ id: r.id, ...JSON.parse(r.value) })); const solves = db.prepare("SELECT value FROM records WHERE kind = 'solve'").all().map((r: any) => JSON.parse(r.value)); db.close();
const typed = solves.filter((s) => sessions.find((x) => x.id === s.session).input === 'keyboard').length; assert.ok(typed >= 20); console.log(`ok    ${typed} typed solves are in keyboard sessions on the disk, ${solves.length - typed} others in normal ones, and the guide is where it was`);
// Made for a bigger window, and put outside of this one by hand.
const settings = JSON.parse(readFileSync(join(folder, 'settings.json'), 'utf8')); writeFileSync(join(folder, 'settings.json'), JSON.stringify({ ...settings, guide: { shown: true, place: { left: 5000, top: -900 }, size: 2 } })); setWindow(folder, 1100, 700);
app = await startApp(folder, exe); const b = (await app.page.locator('.key-guide').boundingBox())!; const size = await app.page.evaluate(() => [innerWidth, innerHeight]); assert.ok(b.x >= 0 && b.y >= 30 && b.x + b.width <= size[0] && b.y + b.height <= size[1], JSON.stringify(b)); await app.close(); console.log('ok    a guide saved for a bigger screen opens inside the window');
process.exit(0);
