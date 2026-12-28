// The keyboard and its settings in Chrome, against `npm run preview`. All windows at the same time.
// Usage: node tools/check-keyboard.ts [everywhere|solves|settings|guide]
import { chromium } from 'playwright-core';
import { useKeyboardEverywhere, useKeyboardSolves, useKeyGuide, useKeySettings } from './use-keyboard.ts';

const only = process.argv[2];
const browser = await chromium.launch({ channel: 'chrome' });
await Promise.all(Object.entries({ everywhere: useKeyboardEverywhere, solves: useKeyboardSolves, settings: useKeySettings, guide: useKeyGuide }).filter(([name]) => !only || name === only).map(async ([name, work]) => {
  const context = await browser.newContext({ viewport: { width: 1100, height: 700 } });
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  const problems: string[] = [];
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) problems.push(m.text()); });
  page.on('pageerror', (e) => problems.push(String(e)));
  await page.goto('http://localhost:4173/');
  await page.locator('.case-row').first().waitFor();
  const did = await work(page).catch((e: Error) => [`FAIL  ${name} stopped: ${e.message.split('\n').slice(0, 5).join(' ')}`]);
  console.log([`[${name}]`, ...did, `page problems: ${problems.length ? problems.slice(0, 5).join('\n').slice(0, 900) : 'none'}`].join('\n'));
}));
await browser.close();
