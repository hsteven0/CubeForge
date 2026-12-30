// Import, export and backups on the website, in Chrome against `npm run preview`. All windows at the same time.
// Usage: node tools/check-data.ts [cstimer|exports|backups]
import { chromium } from './chrome.ts'; import type { Page } from 'playwright-core';
import { readFileSync } from 'node:fs';
import { type Download, readText, useBackups, useCsTimer, useExports } from './use-data.ts';

const only = process.argv[2];
const browser = await chromium.launch({ channel: 'chrome' });
const downloads = (page: Page): Download => async (press) => { const [file] = await Promise.all([page.waitForEvent('download'), press()]); const path = await file.path(); return { name: file.suggestedFilename(), text: readText(path), bytes: readFileSync(path) }; };
const work = {
  cstimer: useCsTimer,
  exports: (page: Page) => useExports(page, downloads(page), false),
  backups: (page: Page) => useBackups(page, downloads(page), false),
};
await Promise.all(Object.entries(work).filter(([name]) => !only || name === only).map(async ([name, use]) => {
  const context = await browser.newContext({ viewport: { width: 1100, height: 700 }, acceptDownloads: true });
  const page = await context.newPage();
  page.setDefaultTimeout(6000);
  const problems: string[] = [];
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) problems.push(m.text()); });
  page.on('pageerror', (e) => problems.push(String(e)));
  await page.goto('http://localhost:4173/');
  await page.locator('.case-row').first().waitFor();
  const did = await use(page).catch((e: Error) => [`FAIL  ${name} stopped: ${e.message.split('\n').slice(0, 5).join(' ')}`]);
  console.log([`[${name}]`, ...did, `page problems: ${problems.length ? problems.slice(0, 5).join('\n').slice(0, 900) : 'none'}`].join('\n'));
}));
await browser.close();
