// Runs the own-algorithm steps, or with `timer` the timer steps, in Chrome against `npm run preview`.
import { chromium } from 'playwright-core';
import { useOwnAlgorithms } from './use-own.ts';
import { useTimers } from './use-timer.ts';

const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({ viewport: { width: 1100, height: 700 } });
page.setDefaultTimeout(5000);
const problems: string[] = [];
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) problems.push(m.text()); });
page.on('pageerror', (e) => problems.push(String(e)));
await page.goto('http://localhost:4173/');
await page.locator('.case-row').first().waitFor();
console.log((await (process.argv[2] === 'timer' ? useTimers : useOwnAlgorithms)(page)).join('\n'));
console.log('page problems:', problems.length ? problems : 'none');
await browser.close();
