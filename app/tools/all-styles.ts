// One picture of every cube style in the app next to the mockup, for dark and for light, at the same place and size. The mockup isn't on GitHub.
// Usage: node tools/all-styles.ts <website folder> <output folder> [hidden: only show the stickers that matter, without the mockup]
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from './chrome.ts'; import type { Page } from 'playwright-core';
import { STYLE_IDS, STYLE_NAMES } from '../src/cube3d/styles.ts';
import { serveSite } from './serve-site.ts';
import { openPage } from './use-own.ts';

const [folder, out, what] = process.argv.slice(2); mkdirSync(out, { recursive: true });
const site = await serveSite(folder, 4420 + Math.floor(Math.random() * 80)); const browser = await chromium.launch({ channel: 'chrome' });
const TITLE_BAR = 30;
const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true });

async function sheet(theme: 'dark' | 'light'): Promise<void> {
  const app = await browser.newPage({ viewport: { width: 1440, height: 860 - TITLE_BAR } }); await app.goto(site.url); await app.locator('.case-row').first().waitFor();
  const appearance = async () => { await openPage(app, 'Settings'); await app.getByRole('tab', { name: 'Appearance' }).click(); };
  await appearance(); await button(app, theme === 'dark' ? 'Dark' : 'Light').click();
  const mock = await browser.newPage({ viewport: { width: 1480, height: 900 } }); const pairs: [string, Buffer, Buffer][] = [];
  if (what) {
    await openPage(app, 'OLL'); await button(app, 'View').click(); await app.getByRole('switch', { name: /Only show/ }).click(); await app.keyboard.press('Escape');
    for (const id of STYLE_IDS) { await appearance(); await button(app, 'See all 16 styles').click(); await button(app, STYLE_NAMES[id]).click(); await button(app, 'Done').click(); const both: Buffer[] = []; for (const page of ['OLL', 'F2L']) { await openPage(app, page); await app.waitForTimeout(250); both.push(await app.locator('.stage .cube').screenshot()); } pairs.push([STYLE_NAMES[id], both[0], both[1]]); }
  } else {
    await mock.goto(new URL('../../design/mockup.html', import.meta.url).href); await mock.addStyleTag({ content: '#bar, #note { display: none !important } #stage { padding: 0 !important }' });
    await mock.evaluate((t) => { const { ACT } = (window as any).__m; ACT.size('1440x860'); ACT.theme(t); ACT.stab('look'); ACT.go('settings'); ACT.ast(); }, theme === 'dark' ? 'Dark' : 'Light');
    await button(app, 'See all 16 styles').click();
    for (const id of STYLE_IDS) {
      await button(app, STYLE_NAMES[id]).click(); await mock.evaluate((k) => (window as any).__m.ACT.sty(k), id === 'underglow' ? 'under' : id); await app.mouse.move(2, 2); await app.waitForTimeout(250);
      pairs.push([STYLE_NAMES[id], await app.locator('.stage').screenshot(), await mock.locator('#view').screenshot()]);
    }
    await app.screenshot({ path: `${out}/page ${theme} (app).png` }); await mock.locator('#app').screenshot({ path: `${out}/page ${theme} (mockup).png` });
    await button(app, 'Done').click(); await app.waitForTimeout(250); await mock.evaluate(() => (window as any).__m.ACT.astX()); await mock.waitForTimeout(250);
    await app.screenshot({ path: `${out}/tab ${theme} (app).png` }); await mock.locator('#app').screenshot({ path: `${out}/tab ${theme} (mockup).png` });
  }
  const picture = await mock.evaluate(async ([all, dark, names]) => {
    const load = async (s: string) => { const i = new Image(); i.src = `data:image/png;base64,${s}`; await i.decode(); return i; };
    const [w, h, gap, head] = [300, 300, 4, 26]; const c = document.createElement('canvas'); c.width = 4 * (2 * w + gap + 14) + 14; c.height = Math.ceil(all.length / 4) * (h + head + 10) + 10; const g = c.getContext('2d')!;
    g.fillStyle = dark ? '#000' : '#c6cbd3'; g.fillRect(0, 0, c.width, c.height); g.font = '600 15px Segoe UI'; g.textBaseline = 'middle';
    for (const [i, [name, a, b]] of all.entries()) {
      const x = 14 + (i % 4) * (2 * w + gap + 14); const y = 10 + Math.floor(i / 4) * (h + head + 10); g.fillStyle = dark ? '#fff' : '#000'; g.fillText(name, x, y + head / 2); g.globalAlpha = 0.6; g.fillText(names[0], x + w - 60, y + head / 2); g.fillText(names[1], x + 2 * w + gap - 60, y + head / 2); g.globalAlpha = 1;
      for (const [k, data] of [a, b].entries()) { const p = await load(data); const s = Math.min(p.width, p.height * 0.8); g.drawImage(p, (p.width - s) / 2, (p.height - s) / 2, s, s, x + k * (w + gap), y + head, w, h); }
    }
    return c.toDataURL().split(',')[1];
  }, [pairs.map(([n, a, b]) => [n, a.toString('base64'), b.toString('base64')] as const), theme === 'dark', what ? ['OLL', 'F2L'] : ['App', 'Mockup']] as const);
  writeFileSync(`${out}/${what ? 'only the stickers that matter' : 'all styles'}, ${theme}.png`, Buffer.from(picture, 'base64')); await app.close(); await mock.close();
}
await Promise.all([sheet('dark'), sheet('light')]); await browser.close(); site.close(); process.exit();
