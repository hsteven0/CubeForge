// Goes through nearly every state of the app in Chrome, always the same way: fixed dates, random numbers and scrambles. So two versions
// of the app can be compared pixel by pixel, and every text can be measured. It uses the scenes of the earlier steps, and adds the rest.
import { readdirSync, readFileSync } from 'node:fs'; import { chromium } from './chrome.ts'; import type { Browser, BrowserContextOptions, Page } from 'playwright-core';
import { pretendScript } from './pretend.ts'; import type { Scene } from './scenes.ts'; import { serveSite, type Site } from './serve-site.ts'; import { inspect } from './use-cross.ts'; import { openPage } from './use-own.ts'; import { knowLikeMockup, waitFor } from './use-page.ts'; import { seed } from './use-replay.ts'; import { ready, trainer } from './use-timer.ts'; import { switchOn } from './use-keyboard.ts';
export interface Look { theme?: string; accent?: string; width?: number; height?: number; /** Any other settings, like a cube style. */ settings?: object }
export type Seen = (name: string, page: Page) => Promise<void>;
/** Thursday morning. */
const NOW = new Date(2026, 11, 24, 10, 0, 0).getTime();
/** Random numbers that are the same every time, in the page and in the background code. */
const FIXED = `{ let s = 12345; const next = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s; }; Math.random = () => next() / 0x80000000; crypto.getRandomValues = (a) => { for (let i = 0; i < a.length; i++) a[i] = next() * 2 + (next() & 1); return a; }; }`;
const button = (p: Page, name: string | RegExp) => p.getByRole('button', { name, exact: typeof name === 'string' });
const escape = (p: Page) => p.keyboard.press('Escape');
const algorithms = async (p: Page) => { await openPage(p, 'OLL'); await p.getByRole('tab', { name: 'Algorithm' }).click(); };
type Extra = Pick<Scene, 'name' | 'app' | 'after'>;

/** A page of the pretend Windows app, or of the website. */
async function start(browser: Browser, site: Site, look: Look, kind: 'windows' | 'website', data: { records?: [string, string, unknown][]; recordings?: [string, unknown][]; settings?: object } = {}, options: BrowserContextOptions = {}): Promise<Page> {
  const context = await browser.newContext({ viewport: { width: look.width ?? 1100, height: look.height ?? 700 }, ...options }); const page = await context.newPage(); page.setDefaultTimeout(8000); page.on('pageerror', (e) => console.log('PAGE', String(e).slice(0, 200)));
  await page.route(/assets\/worker-.*\.js/, async (route) => { const reply = await route.fetch(); await route.fulfill({ response: reply, body: `${FIXED}\n${await reply.text()}` }); });
  await page.addInitScript({ content: `${FIXED}; { const D = Date; const from = performance.now(); const at = () => ${NOW} + Math.floor((performance.now() - from) / 1e9); D.now = at; const F = class extends D { constructor(...a) { if (a.length) super(...a); else super(at()); } }; globalThis.Date = F; }
    { const post = Worker.prototype.postMessage; Worker.prototype.postMessage = function (m, ...r) { if (m && typeof m === 'object' && 'time' in m) m = { ...m, time: 0 }; return post.call(this, m, ...r); }; }` });
  const settings = { ...(look.theme && { theme: look.theme }), ...(look.accent && { accent: look.accent }), ...look.settings, ...data.settings };
  if (kind === 'windows') {
    const records = Object.fromEntries((data.records ?? []).map(([k, id, value]) => [`${k} ${id}`, { kind: k, id, value }]));
    await page.addInitScript((d) => { if (!sessionStorage.getItem('pretend-desktop')) sessionStorage.setItem('pretend-desktop', JSON.stringify(d)); }, { records, recordings: Object.fromEntries(data.recordings ?? []), settings, backup: '2999-01-01' });
    await page.addInitScript({ content: await pretendScript() });
  }
  await page.goto(site.url); await page.locator('.case-row, .cannot-open, .start-cube').first().waitFor();
  if (kind === 'website' && Object.keys(settings).length) { await saveSettings(page, settings); await page.reload(); await page.locator('.case-row').first().waitFor(); }
  return page;
}
async function hasBeginner(browser: Browser, site: Site): Promise<boolean> { const page = await browser.newPage(); await page.goto(site.url); const has = (await page.locator('.sidebar .method').count()) > 0; await page.close(); return has; }
const saveSettings = (p: Page, settings: object) => p.evaluate((s) => new Promise<void>((done) => { const r = indexedDB.open('io.github.hsteven0.cubeforge'); r.onsuccess = () => { const t = r.result.transaction('settings', 'readwrite'); t.objectStore('settings').put(s, 'all'); t.oncomplete = () => { r.result.close(); done(); }; }; }), settings);

/** The sample solves of the scenes, all at fixed times. */
const fixed = <T extends [string, string, unknown]>(all: T[]): T[] => all.map(([k, id, v], i) => [k, id, v && typeof v === 'object' && 'at' in v && (v as { at: number }).at > 1e6 ? { ...v, at: NOW - 864e5 - (all.length - i) * 47e3 } : v] as T);

const windowsExtras: Extra[] = [
  { name: 'shortcuts', app: async (p) => { await algorithms(p); await button(p, 'Shortcuts').click(); }, after: escape },
  { name: 'search-finds-nothing', app: (p) => p.fill('.search', 'zzz'), after: (p) => p.fill('.search', '') },
  { name: 'filter-known', app: (p) => button(p, /^Known \d/).click(), after: (p) => button(p, /^All/).click() },
  { name: 'moves-hidden', app: (p) => button(p, 'Hide moves').click(), after: (p) => button(p, 'Show moves').click() },
  { name: 'jump-to-a-move', app: async (p) => { await p.locator('.speed input').fill('11'); await p.locator('.tiles .tile').nth(7).click(); await p.waitForTimeout(150); }, after: async (p) => { await button(p, 'Back to start').click(); await p.locator('.speed input').fill('3'); } },
  { name: 'add-one-good', app: async (p) => { await button(p, /^Algorithm 1/).click(); await p.getByRole('button', { name: 'Add your own algorithm', exact: true }).click(); await p.locator('.popup .text-box').fill("y2 R U2 R' U' R U R' y2"); await p.waitForTimeout(500); }, after: async (p) => { await escape(p); await escape(p); } },
  { name: 'add-many-all-kinds', app: async (p) => { await button(p, 'Add your own algorithms').click(); await p.locator('.popup .text-box').fill("R U R' U R U2 R'\nR U R' U R U2 R'\nR2 D R' U2 R D' R' U2 R'\nhello\nR U\nF R U R' U' F'"); await p.locator('.line').nth(5).waitFor(); await p.waitForTimeout(200); }, after: escape },
  { name: 'picker-pll', app: async (p) => { await trainer(p, 'PLL'); await p.locator('.practicing').click(); }, after: escape },
  { name: 'picker-f2l', app: async (p) => { await trainer(p, 'F2L'); await p.locator('.practicing').click(); }, after: escape },
  { name: 'hint-f2l', app: async (p) => { await p.keyboard.press('ArrowDown'); }, after: async () => {} },
  { name: 'hint-oll', app: async (p) => { await trainer(p, 'OLL'); await p.keyboard.press('ArrowDown'); } },
  { name: 'session-delete-question', app: async (p) => { await openPage(p, 'Solve'); await ready(p); await p.locator('.session-head .button').click(); await button(p, 'New session').click(); await p.locator('.session-head .button').click(); await p.locator('.session-menu > button', { hasText: 'Delete' }).click(); }, after: (p) => button(p, 'Delete session').click() },
  { name: 'session-rename', app: async (p) => { await p.locator('.session-head .button').click(); await p.locator('.session-menu > button', { hasText: 'Rename' }).click(); }, after: async (p) => { await escape(p); await escape(p); } },
  { name: 'solve-with-plus-2', app: async (p) => { await p.locator('.quick').getByRole('button', { name: '+2' }).click(); }, after: (p) => p.locator('.quick').getByRole('button', { name: '+2' }).click() },
  { name: 'solve-dnf', app: async (p) => { await p.locator('.quick').getByRole('button', { name: 'DNF' }).click(); }, after: (p) => p.locator('.quick').getByRole('button', { name: 'DNF' }).click() },
  { name: 'keyboard-cube-turned', app: (p) => switchOn(p), after: (p) => switchOn(p, false) },
  { name: 'appearance', app: async (p) => { await openPage(p, 'Settings'); await p.getByRole('tab', { name: 'Appearance' }).click(); } },
  { name: 'appearance-own-colors', app: async (p) => { await p.getByRole('button', { name: /^Your own/ }).click(); await p.locator('h2', { hasText: 'Cube style' }).evaluate((e) => e.scrollIntoView()); }, after: (p) => p.getByRole('button', { name: /^Standard/ }).click() },
  { name: 'appearance-font-and-best', app: async (p) => { await p.locator('h2', { hasText: /^Font$/ }).evaluate((e) => e.scrollIntoView()); } },
  { name: 'appearance-font-list', app: async (p) => { await button(p, 'Choose a font').click(); await p.locator('.font-list .choose-row').first().waitFor(); }, after: (p) => button(p, 'Close the list').click() },
  { name: 'all-cube-styles', app: async (p) => { await button(p, 'See all 16 styles').click(); await p.locator('.style-card').nth(15).waitFor(); }, after: async (p) => { await button(p, 'Done').click(); await p.getByRole('tab', { name: 'General' }).click(); } },
  { name: 'info-tip', app: async (p) => { await p.evaluate(() => { (window as any).__pretend.link.nearby = true; }); await openPage(p, 'Connect'); await p.locator('.found .button').click(); await button(p, 'Mine looks like this').click(); await p.locator('.info').first().focus(); await p.waitForTimeout(150); }, after: async (p) => { await button(p, 'Disconnect').click(); } },
  { name: 'could-not-save', app: async (p) => { await algorithms(p); await p.evaluate(() => { const t = (window as any).__TAURI_INTERNALS__; const real = t.invoke; t.invoke = async (c: string, a: unknown) => { if (c === 'write_records') throw 'The disk is full'; return real(c, a); }; t.real = real; }); await p.locator('.case-row .known').nth(3).click(); await p.locator('.save-problem').waitFor(); }, after: async (p) => { await p.evaluate(() => { const t = (window as any).__TAURI_INTERNALS__; t.invoke = t.real; }); await p.locator('.case-row .known').nth(3).click(); await p.waitForTimeout(200); } },
];
const crossExtras: Extra[] = [
  { name: 'inspecting-13-seconds', app: async (p) => { await openPage(p, 'Cross'); await p.getByRole('tab', { name: 'Trainer' }).click(); await ready(p); await p.getByRole('switch').click(); await p.evaluate(() => { const real = performance.now.bind(performance); let more = 0; performance.now = () => real() + more; (window as any).later = (ms: number) => { more += ms; }; }); await inspect(p, 0); await p.evaluate(() => (window as any).later(13_200)); await p.waitForTimeout(250); }, after: escape },
];
const LONG = 'A very long name for a session without any reason 日本語 '.repeat(3).trim();
const exportExtras: Extra[] = [
  { name: 'export-one-left-out', app: async (p) => { await openPage(p, 'Settings'); await p.getByRole('tab', { name: 'Your data' }).click(); await button(p, 'Export solves').click(); await p.locator('.export .choose-row').nth(1).click(); } },
  { name: 'export-none', app: async (p) => { await button(p, 'Select all').click(); await button(p, 'Select none').click(); }, after: (p) => button(p, 'Select all').click() },
  { name: 'export-not-saved', app: async (p) => { await p.evaluate(() => { const t = (window as any).__TAURI_INTERNALS__; t.real = t.invoke; t.invoke = async (c: string, ...a: unknown[]) => { if (c === 'write_file') throw 'The file is open in another program, or CubeForge isn\'t allowed to save there.'; return t.real(c, ...a); }; }); await p.locator('.export .primary').click(); await p.locator('.export .message').waitFor(); await button(p, 'Save a backup').click(); await p.locator('.backups .message').waitFor(); await p.locator('.settings .scroll').evaluate((e) => { e.scrollTop = 9999; }); } },
  { name: 'export-session-not-saved', app: async (p) => { await openPage(p, 'Solve'); await ready(p); await p.locator('.session-head .button').click(); await button(p, 'Export session').click(); await p.locator('.big-choice').first().click(); await button(p, 'Close').last().waitFor(); }, after: async (p) => { await escape(p); await p.evaluate(() => { const t = (window as any).__TAURI_INTERNALS__; t.invoke = t.real; }); } },
  { name: 'export-session-long-name', app: async (p) => { await p.locator('.session-head .button').click(); await button(p, 'Rename').click(); await p.locator('.session-menu input').evaluate((e, name) => { (e as HTMLInputElement).maxLength = 999; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(e, name); e.dispatchEvent(new Event('input', { bubbles: true })); }, LONG); await button(p, 'Save').click(); await p.locator('.session-head .button').click(); await button(p, 'Export session').click(); await p.locator('.big-choice').first().click(); await button(p, 'Done').waitFor(); }, after: escape },
  { name: 'export-long-name', app: async (p) => { await openPage(p, 'Settings'); await p.getByRole('tab', { name: 'Your data' }).click(); await button(p, 'Export solves').click(); await p.waitForTimeout(100); } },
  { name: 'backup-long-file-name', app: async (p) => { await p.locator('.backups input').setInputFiles({ name: `${LONG.replaceAll(' ', '_')}.cubeforge`, mimeType: 'text/plain', buffer: Buffer.from('CubeForge backup 9\n') }); await button(p, 'Choose another file').waitFor(); await p.locator('.settings .scroll').evaluate((e) => { e.scrollTop = 9999; }); }, after: (p) => p.locator('.backups').getByRole('button', { name: 'Cancel' }).click() },
];
const websiteExtras: Extra[] = [
  { name: 'website-export-done', app: async (p) => { await openPage(p, 'Solve'); await ready(p); await p.keyboard.down('Space'); await p.locator('.timer.ready').waitFor(); await p.keyboard.up('Space'); await p.keyboard.press('Space'); await p.locator('button.solve-row').first().waitFor(); await openPage(p, 'Settings'); await p.getByRole('tab', { name: 'Your data' }).click(); await button(p, 'Export solves').click(); await p.locator('.export .segments button').nth(1).click(); await p.locator('.export .primary').click(); await button(p, 'Done').waitFor(); }, after: async (p) => { await button(p, 'Done').click(); await p.locator('.settings .scroll').evaluate((e) => { e.scrollTop = 0; }); } },
  { name: 'website-your-data', app: async (p) => { await openPage(p, 'Settings'); await p.getByRole('tab', { name: 'Your data' }).click(); await p.waitForTimeout(200); } },
  { name: 'website-backed-up', app: async (p) => { await button(p, 'Save a backup').click(); await waitFor('it', async () => /Backup saved/.test(await p.locator('.settings-list').innerText())); await p.locator('.settings .scroll').evaluate((e) => { e.scrollTop = 9999; }); } },
  { name: 'website-backup-list', app: async (p) => { await button(p, 'Restore a backup').click(); await p.locator('.choose-row').first().waitFor(); await p.locator('.settings .scroll').evaluate((e) => { e.scrollTop = 9999; }); } },
  { name: 'website-backup-question', app: async (p) => { await p.locator('.choose-row').first().click(); await button(p, 'Restore').waitFor(); await p.locator('.settings .scroll').evaluate((e) => { e.scrollTop = 9999; }); }, after: (p) => button(p, 'Cancel').click() },
  { name: 'website-about', app: async (p) => { await p.getByRole('tab', { name: 'General' }).click(); await p.locator('.settings .scroll').evaluate((e) => { e.scrollTop = 9999; }); } },
  { name: 'website-no-smart-cubes', app: (p) => openPage(p, 'Connect') },
];

/** `seen` gets every state, with its name. Several pages go on at the same time. */
export async function visitPages(folder: string, port: number, look: Look, seen: Seen, only?: RegExp): Promise<{ failed: string[]; count: number }> {
  const site = await serveSite(folder, port); const browser = await chromium.launch({ channel: 'chrome' }); const failed: string[] = []; let count = 0;
  const go = async (page: Page, scenes: Extra[], step: string) => {
    for (const s of scenes) { const name = `${step} ${s.name}`; try { if (!('keepMouse' in s)) await page.mouse.move(400, 20); await s.app(page); if (!('keepMouse' in s) && !('quick' in s)) { await page.mouse.move(400, 20); await page.waitForTimeout(250); } if (!only || only.test(name)) { await seen(name, page); count++; } await s.after?.(page); } catch (e) { failed.push(`${name}: ${String(e).slice(0, 700)}`); await escape(page).catch(() => {}); } }
    await page.context().close();
  };
  const windows = async (step: string, extras: Extra[] = []) => {
    const { scenes, records, recordings } = (await import(`./scenes-step-${step}.ts`)) as { scenes: Scene[]; records?: () => [string, string, unknown][]; recordings?: () => [string, unknown][] };
    const page = await start(browser, site, look, 'windows', { records: fixed(records?.() ?? []), recordings: recordings?.() }); await knowLikeMockup(page); await openPage(page, 'OLL');
    // The backups of the Windows app only exist in the real one. The website's are looked at instead.
    await go(page, [...scenes.filter((s) => step === '8d' || !/^(backup-|cstimer-)/.test(s.name)), ...extras], step);
  };
  const lanes: (() => Promise<void>)[] = [
    async () => { await windows('1'); await windows('2'); },
    async () => windows('3', windowsExtras),
    async () => windows('8d', exportExtras),
    async () => { await windows('8e'); await windows('8f'); },
    async () => { await windows('4', crossExtras); await windows('5b-empty'); },
    async () => windows('5a'),
    async () => { // The last solve is a new best.
      const all = fixed((await import('./scenes-step-3.ts')).records()); (all.filter(([k, , v]) => k === 'solve' && (v as { session: string }).session === 'solve-sample').at(-1)![2] as { time: number }).time = 13430;
      const page = await start(browser, site, look, 'windows', { records: all }); await go(page, [{ name: 'new-best', app: async (p) => { await openPage(p, 'Solve'); await ready(p); } }], '8c'); },
    async () => { await windows('5b'); await windows('6'); },
    async () => { // Recordings that aren't perfect.
      const { records, recordings } = seed(); const page = await start(browser, site, look, 'windows', { records: fixed(Object.values(records).map((r) => [r.kind, r.id, r.value])), recordings: Object.entries(recordings) });
      const open = async (p: Page, n: number) => { await p.locator('button.solve-row', { has: p.locator(`span:text-is("${n}")`) }).first().click(); await button(p, 'Breakdown and replay').click(); await p.waitForTimeout(300); };
      await go(page, [{ name: 'older-recording', app: async (p) => { await openPage(p, 'Solve'); await ready(p); await button(p, 'Last solve').click(); await p.waitForTimeout(300); }, after: (p) => button(p, 'Session').click() }, ...[302, 303, 304, 305, 306].map((n) => ({ name: `recording-${n}`, app: (p: Page) => open(p, n), after: async (p: Page) => { await p.getByRole('button', { name: /^Back/ }).first().click(); } }))], 'saved');
    },
    async () => { const page = await start(browser, site, look, 'website', { settings: {} }); await go(page, websiteExtras, 'web'); },
    async () => { // Messages of the website and of things that go wrong.
      const site = await serveSite(folder, port + 500); // Its own, because it breaks a download on purpose.
      const context = await browser.newContext({ viewport: { width: look.width ?? 1100, height: look.height ?? 700 } }); const one = await context.newPage(); await one.goto(site.url); await one.locator('.case-row').first().waitFor(); await saveSettings(one, { theme: look.theme, accent: look.accent }); if (look.theme || look.accent) { await one.evaluate(([t, a]) => localStorage.setItem('io.github.hsteven0.cubeforge.look', `${t ?? 'dark'} ${a ?? 'neon-green'}`), [look.theme, look.accent]); await one.reload(); await one.locator('.case-row').first().waitFor(); }
      await one.evaluate(() => { document.querySelector('script')!.setAttribute('src', './assets/other-X.js'); }); const two = await context.newPage(); await two.goto(site.url); await two.locator('.cannot-open').waitFor();
      const say = async (name: string, p: Page) => { await p.waitForTimeout(250); if (!only || only.test(name)) { await seen(name, p); count++; } };
      try { await say('web open-in-another-tab', two); await two.close();
        const other = await start(browser, site, look, 'website'); site.trouble = (p) => (p.endsWith('xcross.tbl') ? '404' : null); await openPage(other, 'Cross'); await other.locator('.notice').waitFor(); await say('web download-failed', other); await other.context().close();
        const index = readFileSync(`${folder}/index.html`, 'utf8'); const next = await start(browser, site, look, 'website'); await next.route(site.url, (r) => r.fulfill({ body: index.replaceAll('/index-', '/indexN-'), contentType: 'text/html' })); await next.evaluate(() => window.dispatchEvent(new Event('cubeforge-look'))); await next.locator('.notice').waitFor(); await say('web new-version', next); await next.context().close();
        const bad = await browser.newContext({ viewport: { width: look.width ?? 1100, height: look.height ?? 700 } }); const cannot = await bad.newPage(); await cannot.addInitScript({ content: await pretendScript() }); await cannot.addInitScript(([t, a]) => { (window as any).__cubeforgeLook = `${t ?? 'dark'} ${a ?? 'neon-green'}`; const i = (window as any).__TAURI_INTERNALS__; const real = i.invoke; i.invoke = async (c: string, x: unknown) => { if (c === 'read_all') throw 'The file is damaged (B:\\Data\\cubeforge.db)'; return real(c, x); }; }, [look.theme, look.accent]); await cannot.goto(site.url); await cannot.locator('.cannot-open').waitFor(); await say('windows cannot-open', cannot); await bad.close();
        const wrong = await start(browser, site, look, 'windows'); await wrong.evaluate(() => { (window as any).ResizeObserver = function () { throw new Error('Something is not a function'); }; }); await openPage(wrong, 'Solve').catch(() => {}); await wrong.locator('.cannot-open').waitFor(); await say('windows something-went-wrong', wrong); await wrong.context().close();
      } catch (e) { failed.push(`messages: ${String(e).split('\n')[0].slice(0, 300)}`); } finally { await context.close().catch(() => {}); site.close(); }
    },
  ];
  // Only versions that have it.
  if (await hasBeginner(browser, site)) {
    const b = await import('./scenes-beginner.ts'); const settings = { method: 'beginner', beginner: { speed: b.FAST, grayOnSolve: false, grayInLearn: true } }; const lane = (scenes: Extra[], records = b.records) => async () => { const page = await start(browser, site, look, 'windows', { records, settings }); await go(page, scenes, 'beginner'); };
    lanes.push(lane(b.guide), lane([...b.entering, ...b.turns]), lane(b.steps), lane(b.films), lane(b.smart), lane(b.known, b.knownRecords));
  }
  if (only?.source.startsWith('beginner')) lanes.splice(0, lanes.length - 6);
  else if (readdirSync(`${folder}/assets`).some((f) => f.endsWith('.css') && readFileSync(`${folder}/assets/${f}`, 'utf8').includes('.hint-row'))) lanes.push(async () => windows('13'));
  if (only?.source.startsWith('13')) lanes.splice(0, lanes.length - 1);
  // Four at a time.
  const queue = [...lanes]; await Promise.all(Array.from({ length: 4 }, async () => { for (let l = queue.shift(); l; l = queue.shift()) await l().catch((e) => failed.push(`a whole lane: ${String(e).slice(0, 300)}`)); }));
  await browser.close(); site.close(); return { failed, count };
}
