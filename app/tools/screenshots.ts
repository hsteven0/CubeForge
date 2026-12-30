// Takes the same pictures of the app and the mockup and measures how much they differ. The mockup isn't on GitHub.
// The big cube looks different on purpose, so its place is left out of the number, and a second number is for the whole picture.
// Usage: node tools/screenshots.ts <empty data folder> <output folder> <step> [folder for pictures of the differences, or -] [dark | light]
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { chromium } from './chrome.ts'; import type { Page } from 'playwright-core';
import { setWindow, startApp } from './desktop.ts';
import { act, type Scene } from './scenes.ts';
import { knowLikeMockup } from './use-page.ts';

const [data, out, stepNumber, wanted = '-', theme = 'dark'] = process.argv.slice(2);
const differences = wanted === '-' ? '' : wanted;
const { scenes, records, recordings, files, prepare } = (await import(`./scenes-step-${stepNumber}.ts`)) as { scenes: Scene[]; records?: () => [string, string, unknown][]; recordings?: () => [string, unknown][]; files?: (folder: string) => void; prepare?: (page: Page) => Promise<void> };
mkdirSync(out, { recursive: true });
const SIZES = ([[1100, 700], [1440, 860], [1920, 1080]] as const).filter(([w]) => !process.env.SIZES || process.env.SIZES.split(',').includes(String(w)));
/** Another cube style for both, by its name in the app. */
const STYLE = process.env.STYLE;
const chrome = await chromium.launch({ channel: 'chrome', ignoreDefaultArgs: ['--hide-scrollbars'] });

const differ = await chrome.newPage();
type Box = [number, number, number, number];
async function difference(a: Buffer, b: Buffer, cube: Box | null): Promise<{ changed: number; all: number; image: string; where: string }> {
  return differ.evaluate(async ([x, y, leftOut]) => {
    const read = async (s: string) => { const i = new Image(); i.src = `data:image/png;base64,${s}`; await i.decode(); return i; };
    const [i, j] = [await read(x), await read(y)];
    const c = document.createElement('canvas'); c.width = i.width; c.height = i.height;
    const g = c.getContext('2d', { willReadFrequently: true })!;
    const get = (im: HTMLImageElement) => { g.clearRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0); return g.getImageData(0, 0, c.width, c.height); };
    const p = get(i), q = get(j); let n = 0, all = 0; const box = [1e9, 1e9, 0, 0];
    for (let k = 0; k < p.data.length; k += 4) {
      const d = Math.max(...[0, 1, 2].map((o) => Math.abs(p.data[k + o] - q.data[k + o])));
      const far = d > 40;
      if (far) all++;
      const px = (k / 4) % c.width, py = Math.floor(k / 4 / c.width); const inCube = leftOut && px >= leftOut[0] && px <= leftOut[2] && py >= leftOut[1] && py <= leftOut[3];
      if (far && !inCube) { n++; box[0] = Math.min(box[0], px); box[1] = Math.min(box[1], py); box[2] = Math.max(box[2], px); box[3] = Math.max(box[3], py); }
      for (const o of [0, 1, 2]) p.data[k + o] = far ? [255, 0, 80][o] : p.data[k + o] / 4;
    }
    g.putImageData(p, 0, 0);
    return { changed: n / (c.width * c.height), all: all / (c.width * c.height), image: c.toDataURL().split(',')[1], where: `${i.width}x${i.height} vs ${j.width}x${j.height}, area ${box}` };
  }, [a.toString('base64'), b.toString('base64'), cube] as const);
}

/** The square the cube itself fills, not the whole panel around it. */
const cubeBox = (page: Page) => page.evaluate((): Box | null => {
  const place = document.querySelector('.stage .cube'); if (!place) return null;
  const r = place.getBoundingClientRect(); const half = Math.min(r.width, r.height) * 0.36; const [x, y] = [r.x + r.width / 2, r.y + r.height / 2];
  return [x - half, y - half, x + half, y + half];
});

if (records) {
  // The first start makes the database. Then the sample records go in.
  await (await startApp(data)).close();
  const db = new DatabaseSync(join(data, 'cubeforge.db'));
  for (const [kind, id, value] of records()) db.prepare('INSERT INTO records (kind, id, value) VALUES (?, ?, ?)').run(kind, id, JSON.stringify(value));
  for (const [id, value] of recordings?.() ?? []) db.prepare('INSERT INTO recordings (id, value) VALUES (?, ?)').run(id, JSON.stringify(value));
  db.close();
  files?.(data);
}
for (const [w, h] of SIZES) {
  setWindow(data, w, h);
  const file = join(data, 'settings.json');
  writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')), theme, accent: 'neon-green', ...(STYLE && { cubeStyle: STYLE }) }));
  const running = await startApp(data);
  const mock = await chrome.newPage({ viewport: { width: w + 40, height: h + 40 } });
  try {
    await knowLikeMockup(running.page);
    await prepare?.(running.page);
    for (const scene of scenes) {
      const { name } = scene;
      await mock.goto(new URL('../../design/mockup.html', import.meta.url).href);
      // Without the light bar the mockup sits on whole pixels, like the app.
      await mock.addStyleTag({ content: '#bar, #note { display: none !important } #stage { padding: 0 !important } html { scrollbar-gutter: auto !important }' });
      await mock.evaluate(async (s) => { await document.fonts.ready; (window as any).__m.fit?.(); (window as any).__m.ACT.size(s); }, `${w}x${h}`);
      if (theme === 'light') await act(mock, 'theme', 'Light');
      // It only knows the darker accent, for white and silver cubes, once an accent was chosen.
      if (STYLE) await act(mock, 'acc', 'Neon green');
      if (STYLE) await mock.evaluate((id) => { (window as any).__m.S.sty = id; }, STYLE === 'underglow' ? 'under' : STYLE);
      await running.page.evaluate(() => { const list = document.querySelector('.case-browser .scroll'); if (list) list.scrollTop = 0; });
      await running.page.mouse.move(400, 20);
      if (scene.quick) await Promise.all([scene.app(running.page), scene.mockup(mock, running.page)]);
      else {
        await scene.app(running.page);
        await scene.mockup(mock, running.page);
      }
      if (!scene.keepMouse && !scene.quick) { await running.page.mouse.move(400, 20); await mock.mouse.move(5, 5); }
      if (!scene.quick) await new Promise((r) => setTimeout(r, 250));
      const shot = async (page: Page, face: string, take: () => Promise<Buffer>) => {
        if (scene.shows) await page.waitForFunction(([f, t]) => document.querySelector(f)?.textContent === t, [face, scene.shows] as const, { polling: 'raf', timeout: 5000 });
        return take();
      };
      const [a, b] = await Promise.all([shot(running.page, '.timer .time', () => running.page.screenshot()), shot(mock, '#tv', () => mock.locator('#app').screenshot())]);
      await mock.keyboard.up('Space'); // Or the next scene would think it is still held.
      writeFileSync(`${out}/${w}x${h} ${name} (app).png`, a);
      writeFileSync(`${out}/${w}x${h} ${name} (mockup).png`, b);
      const d = await difference(a, b, await cubeBox(running.page));
      if (differences) writeFileSync(`${differences}/${w}-${name}.png`, Buffer.from(d.image, 'base64'));
      console.log(`${w}x${h} ${name}: ${(d.changed * 100).toFixed(2)}% differs around the cube, ${(d.all * 100).toFixed(2)}% with it (${d.where})`);
      await scene.after?.(running.page);
    }
  } catch (error) {
    // Closing can fail after this too, and would hide it.
    console.log(`FAIL at ${w}x${h}: ${String(error).slice(0, 400)}`);
    throw error;
  } finally {
    await mock.close();
    await running.close();
  }
}
await chrome.close();
