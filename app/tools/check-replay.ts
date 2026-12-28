// The breakdown and replay in Chrome, against `npm run preview`. Two windows at the same time.
import { chromium } from 'playwright-core';
import { addPretend } from './pretend.ts';
import { seed, useLiveBreakdown, useSavedBreakdowns } from './use-replay.ts';

const only = process.argv[2];
const browser = await chromium.launch({ channel: 'chrome' });
await Promise.all(([['live', useLiveBreakdown], ['saved', useSavedBreakdowns]] as const).filter(([name]) => !only || name === only).map(async ([name, work]) => {
  const context = await browser.newContext({ viewport: { width: 1100, height: 700 } });
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  const problems: string[] = [];
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) problems.push(m.text()); });
  page.on('pageerror', (e) => problems.push(String(e)));
  if (name === 'saved') await page.addInitScript((data) => { if (!sessionStorage.getItem('pretend-desktop')) sessionStorage.setItem('pretend-desktop', JSON.stringify({ ...data, settings: {}, backup: '2999-01-01' })); }, seed());
  await addPretend(page);
  await page.goto('http://localhost:4173/');
  await page.locator('.case-row').first().waitFor();
  const did = await work(page).catch((e: Error) => [`FAIL  ${name} stopped: ${e.message.split('\n').slice(0, 5).join(' ')}`]);
  console.log([`[${name}]`, ...did, `page problems: ${problems.length ? problems.slice(0, 5).join('\n').slice(0, 900) : 'none'}`].join('\n'));
}));
await browser.close();
