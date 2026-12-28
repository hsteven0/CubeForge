// Puts the pretend smart cube of the tests into a page, from outside. Nothing of it is in the app.
import type { Page } from 'playwright-core';
import { build } from 'vite';

let script: string | null = null;
export async function pretendScript(): Promise<string> {
  if (script) return script;
  const made = await build({
    configFile: false, logLevel: 'error',
    build: { write: false, minify: false, target: 'es2022', lib: { entry: 'test/fake-desktop.ts', formats: ['iife'], name: 'pretend_' } },
  });
  return script = (Array.isArray(made) ? made[0] : made as any).output[0].code as string;
}
/** Before the page opens. */
export const addPretend = async (page: Page) => page.addInitScript(await pretendScript());
/** In a page that is open already. Works in the real app, until it is loaded again. */
export const injectPretend = async (page: Page) => {
  await page.evaluate(await pretendScript());
  if (!(await page.evaluate(() => (window as any).__pretendReady))) throw new Error('The pretend cube could not get in between.');
};
export const pretend = <T>(page: Page, work: (p: any) => T) => page.evaluate(`(${work})(window.__pretend)`) as Promise<Awaited<T>>;
export const turn = (page: Page, moves: string) => page.evaluate((m) => (window as any).__pretend.turn(m), moves);
