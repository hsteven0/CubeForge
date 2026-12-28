// The Cross page in Chrome, against `npm run preview`. Three windows at the same time, each with its own storage.
import { chromium } from 'playwright-core';
import { useCross, useInspection, useSlowScrambles } from './use-cross.ts';

const browser = await chromium.launch({ channel: 'chrome' });
await Promise.all([useCross, useInspection, useSlowScrambles].map(async (work) => {
  const context = await browser.newContext({ viewport: { width: 1100, height: 700 } });
  const page = await context.newPage();
  page.setDefaultTimeout(6000);
  const problems: string[] = [];
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) problems.push(m.text()); });
  page.on('pageerror', (e) => problems.push(String(e)));
  await page.addInitScript(() => {
    const send = Worker.prototype.postMessage as (...all: unknown[]) => void;
    Worker.prototype.postMessage = function (this: Worker, ...all: unknown[]) { const ms = (window as any).__slow ?? 0; if (ms) setTimeout(() => send.apply(this, all), ms); else send.apply(this, all); };
  });
  await page.goto('http://localhost:4173/');
  await page.locator('.case-row').first().waitFor();
  const did = await work(page);
  console.log([...did, `page problems: ${problems.length ? problems.join('\n') : 'none'}`].join('\n'));
}));
await browser.close();
