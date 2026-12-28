// The app in a few fonts, on one picture. The last solve is a new best, so its text is there too.
// Usage: node tools/font-pictures.ts <website folder> <picture file> [fonts, with commas] [dark | light]
import { writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { pretendScript } from './pretend.ts';
import { records as solveRecords } from './scenes-step-3.ts';
import { serveSite } from './serve-site.ts';
import { openPage } from './use-own.ts';
import { ready } from './use-timer.ts';
const [folder, file, some = 'Archivo,Verdana,Comic Sans MS,Courier New,Segoe Script,Impact,Times New Roman', theme = 'dark'] = process.argv.slice(2);
const site = await serveSite(folder, 5450 + Math.floor(Math.random() * 40)); const browser = await chromium.launch({ channel: 'chrome' }); const all: string[][] = [];
await Promise.all(some.split(',').map(async (font, i) => {
  const p = await (await browser.newContext({ viewport: { width: 1100, height: 700 } })).newPage(); const list = solveRecords(); (list.filter(([k, , v]) => k === 'solve' && (v as any).session === 'solve-sample').at(-1)![2] as any).time = 13430;
  await p.addInitScript((d) => { sessionStorage.setItem('pretend-desktop', JSON.stringify(d)); }, { records: Object.fromEntries(list.map(([k, id, value]) => [`${k} ${id}`, { kind: k, id, value }])), recordings: {}, settings: { theme, ...(font !== 'Archivo' && { font: { name: font } }) }, backup: '2999-01-01' });
  await p.addInitScript({ content: await pretendScript() }); await p.goto(site.url); await p.locator('.case-row').first().waitFor(); const shots: string[] = []; const take = async () => { await p.mouse.move(400, 3); await p.waitForTimeout(350); shots.push((await p.screenshot()).toString('base64')); };
  await openPage(p, 'Solve'); await ready(p); await take(); await openPage(p, 'OLL'); await take(); await openPage(p, 'Settings'); await p.getByRole('tab', { name: 'Keyboard' }).click(); await take(); all[i] = [font, ...shots]; await p.context().close();
}));
const page = await browser.newPage();
writeFileSync(file, Buffer.from(await page.evaluate(async ([rows, light]) => {
  const [w, h, side] = [660, 420, 26]; const c = document.createElement('canvas'); c.width = 3 * (w + 8) + 8; c.height = rows.length * (h + side + 6); const g = c.getContext('2d')!; g.fillStyle = light ? '#e8e8e8' : '#262626'; g.fillRect(0, 0, c.width, c.height); g.textBaseline = 'middle';
  for (const [r, [font, ...shots]] of rows.entries()) { const y = r * (h + side + 6); g.fillStyle = light ? '#000' : '#fff'; g.font = '600 15px Segoe UI'; g.fillText(font, 8, y + side / 2 + 2); for (const [k, s] of shots.entries()) { const i = new Image(); i.src = `data:image/png;base64,${s}`; await i.decode(); g.drawImage(i, 8 + k * (w + 8), y + side, w, h); } }
  return c.toDataURL().split(',')[1];
}, [all, theme === 'light'] as const), 'base64')); await browser.close(); site.close(); process.exit();
