// Chrome and Edge for the tools. A website that was never opened asks which method someone wants. This answers CFOP and goes to OLL, where everything
// used to begin, so the older tools don't have to know about it. With ASK=1 the question stays.
import './exit-code.ts';
import { type Browser, type BrowserContext, chromium as real, type Page } from 'playwright-core';

export async function answerCfop(page: Page): Promise<void> {
  if (process.env.ASK || !page.url().startsWith('http://localhost')) return;
  await page.locator('.sidebar, .cannot-open').first().waitFor({ timeout: 15_000 }).catch(() => {});
  const cfop = page.locator('.methods button', { hasText: 'CFOP' });
  if (!(await cfop.count())) return;
  await cfop.click();
  await page.locator('.sidebar button', { hasText: 'OLL' }).click();
}
function watched(page: Page): Page {
  const goto = page.goto.bind(page);
  page.goto = async (...a) => {
    const reply = await goto(...a);
    await answerCfop(page);
    return reply;
  };
  return page;
}
function opensWatched<T extends Browser | BrowserContext>(opener: T): T {
  const newPage = opener.newPage.bind(opener);
  opener.newPage = async (...a: []) => watched(await newPage(...a));
  return opener;
}
export const chromium = {
  async launch(...a: Parameters<typeof real.launch>): Promise<Browser> {
    const browser = opensWatched(await real.launch(...a));
    const newContext = browser.newContext.bind(browser);
    browser.newContext = async (...b) => opensWatched(await newContext(...b));
    return browser;
  },
};
/** Opens the page again. CubeForge comes back on the page that was open last, and the tools go on from OLL. */
export async function reopen(page: Page): Promise<void> {
  await page.reload();
  await page.locator('.sidebar').waitFor();
  await page.locator('.sidebar button', { hasText: 'OLL' }).click();
  await page.locator('.case-row').first().waitFor();
}
