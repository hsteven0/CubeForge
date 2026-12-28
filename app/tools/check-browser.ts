// Runs the page in Chrome, against `npm run preview`.
import { chromium } from 'playwright-core';
import { useOllPage } from './use-page.ts';

const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({ viewport: { width: 1100, height: 700 } });
const problems: string[] = [];
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) problems.push(m.text()); });
page.on('pageerror', (e) => problems.push(String(e)));
await page.goto('http://localhost:4173/');
await page.locator('.case-row').first().waitFor();
console.log((await useOllPage(page)).join('\n'));
if (process.argv[2]) await page.screenshot({ path: process.argv[2] });
console.log('console problems:', problems.length ? problems : 'none');
await browser.close();
