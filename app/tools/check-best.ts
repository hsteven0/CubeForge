// Fonts and the new best time in the finished website, in Chrome: choosing, files, a font that is gone, equal digits, no jump at the start, when a
// solve is a new best, and celebrations that never get in the way. Usage: node tools/check-best.ts <website folder> [only: fonts,best,kinds,hundred]
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chromium, type BrowserContext, type Page } from 'playwright-core';
import { pretend, pretendScript } from './pretend.ts';
import { serveSite } from './serve-site.ts';
import { steps } from './use-cross.ts';
import { openPage } from './use-own.ts';
import { waitFor } from './use-page.ts';
import { connect, turnGreen } from './use-smart.ts';
import { ready, scrambleText, trainer } from './use-timer.ts';
import { inverse, type Move } from '../src/cube/notation.ts';

const site = await serveSite(process.argv[2], 5500 + Math.floor(Math.random() * 90)); const browser = await chromium.launch({ channel: 'chrome' });
const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true });
const settings = async (p: Page) => { await openPage(p, 'Settings'); await p.getByRole('tab', { name: 'Appearance' }).click(); await p.locator('.font-example').waitFor(); };
const playing = (p: Page) => p.locator('.celebration').count().then((n) => n > 0);
/** Five solves of 5 seconds and the sixth of 4.5 on each page, made up. */
const solves = (page: string, input: string, times: number[]) => { const s = `made-up-${page}-${input}`; return [['session', s, { page, input, name: 'Session 1', at: 1 }], ['current-session', `${page} ${input}`, s], ...times.map((time, i) => ['solve', `${s}-${i}`, { session: s, time, penalty: '', note: '', scramble: 'R U R', at: 1e12 + i, ...(page === 'x-cross' && { inspection: 5000, type: 'X-Cross', pairs: ['BR'] }) }])] as [string, string, unknown][]; };
async function open(records: [string, string, unknown][] = [], saved: object = {}, options: Parameters<typeof browser.newContext>[0] = {}): Promise<Page> {
  const p = await (await browser.newContext({ viewport: { width: 1100, height: 700 }, ...options })).newPage(); p.setDefaultTimeout(6000); p.on('pageerror', (e) => { if (!/unregisterListener/.test(String(e))) console.log('PAGE', String(e).slice(0, 300)); });
  await p.addInitScript((d) => { if (!sessionStorage.getItem('pretend-desktop')) sessionStorage.setItem('pretend-desktop', JSON.stringify(d)); }, { records: Object.fromEntries(records.map(([k, id, value]) => [`${k} ${id}`, { kind: k, id, value }])), recordings: {}, settings: saved, backup: '2999-01-01' });
  await p.addInitScript({ content: await pretendScript() }); await p.goto(site.url); await p.locator('.case-row').first().waitFor(); return p;
}
async function website(context?: BrowserContext): Promise<Page> { const p = await (context ?? (await browser.newContext({ viewport: { width: 1100, height: 700 } }))).newPage(); p.setDefaultTimeout(6000); p.on('pageerror', (e) => console.log('PAGE', String(e).slice(0, 300))); await p.goto(site.url); await p.locator('.case-row').first().waitFor(); return p; }
const solve = async (p: Page, ms: number) => { await p.keyboard.down('Space'); await p.waitForTimeout(620); await p.keyboard.up('Space'); await p.waitForTimeout(ms); await p.keyboard.down('Space'); await p.keyboard.up('Space'); };
const text = (p: Page) => p.locator('.averages').innerText().then((t) => t.replace(/\s+/g, ' '));
const fontOf = (p: Page, where: string) => p.locator(where).first().evaluate((e) => getComputedStyle(e).fontFamily.split(',')[0].replaceAll('"', ''));

async function fonts(): Promise<string[]> {
  const p = await website(); const { did, step } = steps(p); const list = () => p.locator('.font-list .choose-row'); const openList = async () => { if (!(await p.locator('.font-list').count())) await button(p, 'Choose a font').click(); await list().first().waitFor(); };
  await step('the list: only fonts that are here, no symbols, and the search', async () => {
    await settings(p); await button(p, 'Choose a font').click(); await list().first().waitFor(); const all = await list().locator('span').allTextContents(); assert.ok(all.includes('Arial') && all.includes('Verdana') && all.length > 20); assert.ok(!all.some((n) => /dings|symbol|Futura|Menlo/i.test(n)));
    await p.locator('.font-list .search').fill('courier'); await waitFor('it', async () => (await list().count()) === 1); await p.locator('.font-list .search').fill('zzz'); assert.match(await p.locator('.font-list').innerText(), /No font called “zzz”/); await p.locator('.font-list .search').fill('');
  });
  await step('choosing one: the whole app, or only the timer, and back', async () => {
    assert.equal(await p.getByRole('switch', { name: /Only for the timer/ }).count(), 0); await list().filter({ hasText: /^Verdana/ }).click(); assert.equal(await fontOf(p, 'h1'), 'Verdana'); assert.equal(await p.locator('.font-name').innerText(), 'Verdana'); assert.equal(await fontOf(p, '.font-name'), 'Archivo');
    await button(p, 'Close the list').click(); await p.getByRole('switch', { name: /Only for the timer/ }).click(); assert.equal(await fontOf(p, 'h1'), 'Archivo'); assert.equal(await fontOf(p, '.font-example b'), 'Verdana'); await openPage(p, 'Solve'); await ready(p); assert.equal(await fontOf(p, '.timer .time'), 'Verdana'); assert.equal(await fontOf(p, '.timer .say'), 'Archivo');
    await settings(p); await button(p, 'Back to the normal font').click(); assert.equal(await fontOf(p, '.font-example b'), 'Archivo'); assert.equal(await p.evaluate(() => document.documentElement.style.cssText + (document.documentElement.dataset.font ?? '')), ''); assert.equal(await p.locator('.digit').count(), 0);
  });
  await step('sizes are evened out: small letters are equally high in every font', async () => {
    await openList(); const high = () => p.evaluate(() => { const c = document.createElement('canvas'); c.width = 900; c.height = 300; const s = getComputedStyle(document.querySelector('h1')!); void s; const e = document.createElement('span'); e.textContent = 'x'; e.style.cssText = 'position: absolute; font-size: 200px; line-height: 1'; document.querySelector('.settings-list')!.append(e); const box = document.createElement('i'); box.style.cssText = 'display: inline-block; height: 1ex; width: 1px'; e.append(box); const h = box.getBoundingClientRect().height; e.remove(); return h; });
    const usual = await high(); for (const name of ['Arial', 'Courier New', 'Impact', 'Times New Roman', 'Comic Sans MS']) { await list().filter({ hasText: new RegExp(`^${name}12`) }).first().click(); await p.waitForTimeout(60); const h = await high(); assert.ok(Math.abs(h - usual) < 6, `${name}: ${h} and not ${usual}`); }
  });
  await step('digits have equal widths, so the running timer never shakes', async () => {
    for (const name of ['Georgia', 'Segoe Script', 'Comic Sans MS', 'Impact', 'Candara']) {
      await settings(p); await openList(); await list().filter({ hasText: new RegExp(`^${name}12`) }).first().click(); await openPage(p, 'Solve'); await ready(p);
      await p.keyboard.down('Space'); await p.waitForTimeout(620); await p.keyboard.up('Space'); const widths = await p.evaluate(async () => { const seen = new Set<string>(); for (let i = 0; i < 90; i++) { await new Promise(requestAnimationFrame); const all = [...document.querySelectorAll('.timer .time > *')]; seen.add(all.map((e) => e.getBoundingClientRect().left.toFixed(2)).join(' ')); } return [...seen]; }); assert.equal(widths.length, 1, `${name}: ${widths.slice(0, 3)}`); assert.ok(await p.locator('.timer .digit').first().evaluate((e) => e.scrollWidth <= e.clientWidth + 1)); await p.keyboard.press('Escape');
    }
  });
  const chosen = 'Verdana';
  await step('after a reload the font is there from the first picture, and the first one is never in Archivo', async () => {
    await settings(p); await openList(); await list().filter({ hasText: /^Verdana/ }).first().click(); await p.waitForTimeout(300);
    await p.addInitScript(() => { const w = window as any; w.seen = []; const look = () => { const e = document.querySelector('.header h1'); if (e) w.seen.push(getComputedStyle(e).fontFamily.split(',')[0]); requestAnimationFrame(look); }; requestAnimationFrame(look); });
    await p.reload(); await p.locator('.case-row').first().waitFor(); await p.waitForTimeout(300); const seen = await p.evaluate(() => [...new Set((window as any).seen)]); assert.deepEqual(seen, [chosen]);
  });
  await step('a font file: kept in the browser, with its own name, also after a reload', async () => {
    await settings(p); const real = readFileSync('src/theme/fonts/Archivo.woff2'); const input = p.locator('.settings-list input[accept*=ttf]'); await input.setInputFiles({ name: 'My own font.woff2', mimeType: 'font/woff2', buffer: real }); await waitFor('it', async () => (await p.locator('.font-name').innerText()) === 'My own font'); assert.match(await fontOf(p, 'h1'), /^file-[0-9a-f]{32}$/);
    await p.reload(); await p.locator('.case-row').first().waitFor(); assert.match(await fontOf(p, 'h1'), /^file-/); assert.equal(await p.evaluate((n) => document.fonts.check(`20px "${n}"`), await fontOf(p, 'h1')), true); await settings(p); assert.equal(await p.locator('.font-problem').count(), 0);
  });
  await step('damaged files, other files, fonts of symbols and huge ones: a plain message, and nothing changes', async () => {
    const input = p.locator('.settings-list input[accept*=ttf]'); const real = readFileSync('src/theme/fonts/Archivo.woff2'); const broken = Buffer.from(real); broken.fill(7, 200, 9000); const before = await fontOf(p, 'h1');
    for (const [name, buffer, expected] of [['broken.woff2', broken, /can’t read broken\.woff2/], ['photo.ttf', Buffer.from('this is no font at all'), /can’t read photo\.ttf/], ['empty.otf', Buffer.alloc(0), /can’t read empty\.otf/], ['huge.ttf', Buffer.alloc(31 * 1024 * 1024), /huge\.ttf is too big/]] as const) { await input.setInputFiles({ name, mimeType: 'font/ttf', buffer }); await waitFor(name, async () => expected.test(await p.locator('.font-problem').allInnerTexts().then((t) => t.join()))); assert.equal(await fontOf(p, 'h1'), before); assert.equal(await p.locator('.font-name').innerText(), 'My own font'); }
  });
  await step('when the file is gone, everything is in Archivo and the section says so, but the choice stays', async () => {
    await p.evaluate(async () => { for (const n of await caches.keys()) if (n.endsWith('.fonts')) await caches.delete(n); }); await p.reload(); await p.locator('.case-row').first().waitFor(); assert.equal(await fontOf(p, 'h1'), 'Archivo'); await settings(p); assert.match(await p.locator('.font-problem').innerText(), /can’t find the file of My own font any more, so everything is in Archivo for now/); assert.equal(await p.locator('.font-name').innerText(), 'My own font');
  });
  await step('with permission Chrome lists everything that is installed, without it the usual ones', async () => {
    const context = await browser.newContext({ viewport: { width: 1100, height: 700 } }); const r = await website(context); const names = async () => { await settings(r); await button(r, 'Choose a font').click(); await r.locator('.font-list .choose-row').first().waitFor(); const all = await r.locator('.font-list .choose-row span').allTextContents(); await button(r, 'Close the list').click(); return all; };
    const without = await names(); await context.grantPermissions(['local-fonts'], { origin: new URL(site.url).origin }); const all = await names(); assert.ok(all.length > without.length + 10, `${all.length} and ${without.length}`); assert.ok(!all.some((n) => /dings|MDL2|Emoji|Marlett/i.test(n))); did.push(`      ${without.length} without, ${all.length} with permission`); await context.close();
  });
  const q = await open([], { font: { name: 'A font nobody has' } }); const other = steps(q);
  await other.step('the same for an installed font that was removed', async () => { assert.equal(await fontOf(q, 'h1'), 'Archivo'); await settings(q); assert.match(await q.locator('.font-problem').innerText(), /^A font nobody has isn’t on this .* any more/); });
  return [...did, ...other.did];
}

async function best(): Promise<string[]> {
  const p = await open([...solves('solve', 'cube', [5000, 5100, 5200, 5300])]); const { did, step } = steps(p); await openPage(p, 'Solve'); await ready(p);
  await step('with four solves before it nothing counts yet, from the sixth on it does', async () => { await solve(p, 300); await waitFor('it', async () => /vs last/.test(await text(p))); assert.equal(await playing(p), false); await solve(p, 80); await waitFor('the text', async () => /New best, 0\.\d\d faster/.test(await text(p))); assert.ok(!/vs last/.test(await text(p))); await waitFor('the celebration', () => playing(p)); });
  await step('+2 and DNF: the text is right at once, and undoing them never celebrates again', async () => {
    await waitFor('the end', async () => !(await playing(p)), 9000); const quick = (n: string) => p.locator('.quick').getByRole('button', { name: n }).click(); const before = await text(p);
    await quick('DNF'); assert.ok(!/New best/.test(await text(p))); await quick('DNF'); assert.equal(await text(p), before); await quick('+2'); assert.ok(!/New best/.test(await text(p))); await quick('+2'); assert.equal(await text(p), before); await quick('Delete'); assert.ok(!before.includes(await text(p))); await button(p, 'Undo').click(); assert.equal(await text(p), before); await p.waitForTimeout(300); assert.equal(await playing(p), false);
  });
  await step('it never blocks a click or a key, and the next solve ends it at once', async () => {
    await solve(p, 20); await waitFor('it', () => playing(p)); await button(p, 'View').click(); assert.equal(await p.locator('.view-menu').count(), 1); assert.ok(await playing(p)); await p.keyboard.press('Escape');
    await p.keyboard.down('Space'); await p.waitForTimeout(620); assert.ok(await playing(p), 'holding is not the start yet'); await p.evaluate(() => { addEventListener('keyup', () => requestAnimationFrame(() => { (window as any).atStart = [document.querySelector('.celebration') === null, document.querySelector('.timer.running') !== null]; }), { once: true }); }); await p.keyboard.up('Space'); await p.waitForTimeout(100); assert.deepEqual(await p.evaluate(() => (window as any).atStart), [true, true], 'gone in the same picture as the start'); await p.keyboard.press('Escape');
  });
  await step('with the switch off there is only the text', async () => { await settings(p); await p.getByRole('switch', { name: /Celebrate it/ }).click(); assert.equal(await p.locator('.celebrations').count(), 0); await openPage(p, 'Solve'); await ready(p); await solve(p, 0); await waitFor('the text', async () => /New best/.test(await text(p)) || /vs last/.test(await text(p))); await p.waitForTimeout(300); assert.equal(await playing(p), false); });
  await step('a new session starts from the beginning', async () => { await p.locator('.session-head .button').click(); await button(p, 'New session').click(); await solve(p, 30); assert.ok(!/New best/.test(await text(p))); });
  return did;
}

async function kinds(): Promise<string[]> {
  const p = await open([...solves('solve', 'keyboard', [60000, 61000, 62000, 63000, 64000]), ...solves('solve', 'cube', [60000, 61000, 62000, 63000, 64000]), ...solves('x-cross', 'cube', [60000, 61000, 62000, 63000, 64000]), ...solves('oll', 'cube', [60000, 61000, 62000, 63000, 64000])]); const { did, step } = steps(p);
  await step('the keyboard timer', async () => { await openPage(p, 'Solve'); await ready(p); await p.keyboard.press('Backquote'); const scramble = (await p.locator('.scramble .tiles').getAttribute('aria-label'))!.replace('Scramble: ', '').split(' ') as Move[]; const { keys } = await import('../src/keys/keys.ts').then((m) => ({ keys: m.DEFAULT_KEYS as Record<string, string> })); for (const m of inverse(scramble)) for (const one of m.endsWith('2') ? [m[0], m[0]] : [m]) await p.keyboard.press(keys[one]); await waitFor('the text', async () => /New best/.test(await text(p))); await waitFor('it', () => playing(p)); await p.waitForTimeout(100); await p.keyboard.press('Backquote'); });
  await step('the smart cube, also while it goes on turning: the sharpness stays', async () => {
    await pretend(p, (x) => { x.link.nearby = true; }); await connect(p); await openPage(p, 'Solve'); await ready(p); const scramble = (await scrambleText(p)).split(' ') as Move[]; await turnGreen(p); await waitFor('scrambled', async () => /^Scrambled/.test(await p.locator('.timer .say').innerText())); await p.evaluate((m) => (window as any).__pretend.turn(m), inverse(scramble).join(' ')); await waitFor('the text', async () => /New best/.test(await text(p))); await waitFor('it', () => playing(p)); await p.evaluate(() => { (window as any).__pretend.tumble(); }); await waitFor('the end', async () => !(await playing(p)), 9000); const [w, c] = await p.locator('.stage .cube canvas').evaluate((e: HTMLCanvasElement) => [e.width, e.clientWidth]); assert.equal(w / c, 2);
  });
  const q = await open(solves('x-cross', 'cube', [60000, 61000, 62000, 63000, 64000])); const cross = steps(q);
  await cross.step('the cross trainer: it plays after the solve, and the next inspection ends it', async () => {
    await openPage(q, 'Cross'); await q.getByRole('tab', { name: 'Trainer' }).click(); await ready(q); const hold = async () => { await q.keyboard.down('Space'); await q.waitForTimeout(620); await q.keyboard.up('Space'); }; await hold(); await q.locator('.timer.inspecting').waitFor(); await hold(); await q.locator('.timer.running').waitFor(); await q.waitForTimeout(200); await q.keyboard.press('Space'); const t = await text(q); if (!/New best/.test(t)) await waitFor(`the text, now ${t}`, async () => /New best/.test(await text(q))); await waitFor('it', () => playing(q));
    await q.keyboard.press('Space'); await waitFor('a new scramble', async () => (await q.locator('.timer.idle').count()) === 1); assert.ok(await playing(q)); await ready(q); await hold(); await q.locator('.timer.inspecting').waitFor(); assert.equal(await playing(q), false);
  });
  const r = await open(solves('oll', 'cube', [60000, 61000, 62000, 63000, 64000]), {}, { reducedMotion: 'reduce' }); const less = steps(r);
  await less.step('with fewer animations only the text shows, also in a trainer, and Settings says why', async () => { await trainer(r, 'OLL'); await solve(r, 60); await waitFor('the text', async () => /New best/.test(await text(r))); await r.waitForTimeout(200); assert.equal(await playing(r), false); await settings(r); assert.match(await r.locator('.settings-list').innerText(), /set to show fewer animations, so only the text shows/); await button(r, 'Rockets').click(); assert.equal(await playing(r), false); });
  return [...did, ...cross.did, ...less.did];
}

async function hundred(): Promise<string[]> {
  const p = await website(); const { did, step } = steps(p); const cdp = await p.context().newCDPSession(p); const measure = async () => { await cdp.send('HeapProfiler.collectGarbage'); return { mb: (await cdp.send('Runtime.getHeapUsage')).usedSize / 1e6, nodes: (await cdp.send('Memory.getDOMCounters')).nodes }; };
  await step('100 celebrations: nothing is left, nothing goes on drawing, and no more memory', async () => {
    await settings(p); const names = await p.locator('.celebrations button').allInnerTexts(); assert.equal(names.length, 12); const round = (n: number) => p.evaluate(async (times) => { const all = [...document.querySelectorAll<HTMLButtonElement>('.celebrations button')]; for (let i = 0; i < times; i++) { all[i % all.length].click(); await new Promise((r) => setTimeout(r, 60)); if (document.querySelectorAll('.celebration').length !== 1) throw new Error('not one at a time'); } }, n);
    await round(24); const a = await measure(); await round(100); await button(p, 'Cube tiles').click(); await waitFor('the last one to end', async () => !(await playing(p)), 9000); const b = await measure();
    const frames = await p.evaluate(async () => { let n = 0; const real = window.requestAnimationFrame; window.requestAnimationFrame = (f) => { n++; return real(f); }; await new Promise((r) => setTimeout(r, 800)); window.requestAnimationFrame = real; return n; }); assert.equal(frames, 0); assert.ok(b.mb < a.mb + 1 && b.nodes < a.nodes + 60, `${a.mb.toFixed(1)} to ${b.mb.toFixed(1)} MB, ${a.nodes} to ${b.nodes} parts`); did.push(`      ${a.mb.toFixed(1)} MB after 24, ${b.mb.toFixed(1)} MB after 124`);
  });
  return did;
}
const parts = { fonts, best, kinds, hundred }; const wanted = process.argv[3]?.split(',') ?? Object.keys(parts);
/** So that something that never comes doesn't stop everything. */
const LIMIT = 90_000;
await Promise.all(wanted.map(async (name) => { const lines = await Promise.race([parts[name as keyof typeof parts](), new Promise<string[]>((_, no) => setTimeout(() => no(new Error('it took too long')), LIMIT))]).catch((e: Error) => [`FAIL  ${name} stopped: ${e.message.slice(0, 500)}`]); console.log(`[${name}]\n${lines.join('\n')}`); }));
await browser.close(); site.close(); process.exit();
