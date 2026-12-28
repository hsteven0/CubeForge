import type { Page } from 'playwright-core';

/** One picture to take in both the app and the mockup. */
export interface Scene {
  name: string;
  /** The number the timer shows when the pictures are taken, in both. */
  shows?: string;
  app: (page: Page) => Promise<unknown>;
  /** It can look at the app, to show the same scramble. */
  mockup: (page: Page, app: Page) => Promise<unknown>;
  /** Puts the app back. The mockup starts fresh every time. */
  after?: (page: Page) => Promise<unknown>;
  /** The mouse stays where it is, because hovering is part of the picture. */
  keepMouse?: boolean;
  /** Take it right away, because it only lasts a moment. */
  quick?: boolean;
}

/** Runs one of the mockup's own actions. */
export const act = (page: Page, name: string, ...args: (string | number)[]) =>
  page.evaluate(([n, a]) => (window as any).__m.ACT[n](...a), [name, args] as const);
export const escape = (page: Page) => page.keyboard.press('Escape');
