// Everything with a pretend smart cube in Chrome, against `npm run preview`. All windows at the same time.
// Usage: node tools/check-smart.ts [smart-page|solve|trainers|cross|keyboard]
import { chromium } from 'playwright-core';
import { addPretend } from './pretend.ts';
import { useSmartAndKeyboard } from './use-keyboard.ts';
import { useSmartCross, useSmartPage, useSmartSolve, useSmartTrainers } from './use-smart.ts';

const all = { 'smart-page': useSmartPage, solve: useSmartSolve, trainers: useSmartTrainers, cross: useSmartCross, keyboard: useSmartAndKeyboard };
const only = process.argv[2];
const browser = await chromium.launch({ channel: 'chrome' });
await Promise.all(Object.entries(all).filter(([name]) => !only || name === only).map(async ([name, work]) => {
  const context = await browser.newContext({ viewport: { width: 1300, height: 760 } });
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  const problems: string[] = [];
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) problems.push(m.text()); });
  page.on('pageerror', (e) => problems.push(String(e)));
  await addPretend(page);
  await page.goto('http://localhost:4173/');
  await page.locator('.case-row').first().waitFor();
  const did = await work(page).catch((e: Error) => [`FAIL  ${name} stopped: ${e.message.split('\n').slice(0, 5).join(' ')}`]);
  console.log([`[${name}]`, ...did, `page problems: ${problems.length ? problems.slice(0, 5).join('\n').slice(0, 900) : 'none'}`].join('\n'));
}));
await browser.close();
