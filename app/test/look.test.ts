import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { rotate, type Vec } from '../src/cube/geometry.ts';
import { CELEBRATION_IDS } from '../src/celebrations/names.ts';
import { deepened } from '../src/celebrations/player.ts';
import { readFont } from '../src/state/fontChoice.ts';
import { tooAlike } from '../src/cube/alike.ts';
import { type Color, COLORS } from '../src/cube/colors.ts';
import { sixDigits } from '../src/cube3d/look.ts';
import { STYLE_IDS, STYLES } from '../src/cube3d/styles.ts';
import { ACCENT_IDS, ACCENTS, type OwnColors, readOwnColors, readUsedStyles, THEMES, usedNow } from '../src/state/look.ts';
import { readSettings } from '../src/state/appStore.ts';
import { camera, DEFAULT_ANGLE, dragged, times, timesBack, toMatrix, zoomed } from '../src/cube3d/camera.ts';

const near = (a: readonly number[], b: readonly number[]) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-9, `${a} is not ${b}`));

test('colors and fonts are only written down in tokens.css', () => {
  const files = readdirSync('src', { recursive: true, encoding: 'utf8' }).filter((f) => /\.(css|tsx?)$/.test(f) && !f.endsWith('tokens.css'));
  assert.ok(files.length > 20);
  for (const f of files) {
    const found = readFileSync(join('src', f), 'utf8').match(/#[0-9a-f]{3,8}\b|\brgba?\(\s*\d|font-family:(?!\s*var\()|font-size:\s*\d/gi);
    assert.equal(found, null, `${f} has ${found}`);
  }
});

test('every name used from tokens.css exists there, and none is left over', () => {
  const all = readdirSync('src', { recursive: true, encoding: 'utf8' }).filter((f) => /\.(css|tsx?)$/.test(f)).map((f) => [f, readFileSync(join('src', f), 'utf8')]);
  const tokens = readFileSync('src/theme/tokens.css', 'utf8');
  const defined = new Set([...tokens.matchAll(/^\s+(--[\w-]+):/gm)].map((m) => m[1]));
  const own = new Set(all.flatMap(([f, text]) => (f.endsWith('tokens.css') ? [] : [...text.matchAll(/^\s+(--[\w-]+):/gm)].map((m) => m[1]))));
  const used = new Set(all.flatMap(([, text]) => [...text.matchAll(/var\((--[\w-]+)\)|'(--[\w-]+)'/g)].map((m) => m[1] ?? m[2])));
  // These only exist while another font is chosen. Wherever they're used there is something to fall back on.
  const forFonts = /^--(font-adjust|font-tight|timer-font|timer-adjust|digit|digit-replay)$/;
  for (const name of used) assert.ok(defined.has(name) || own.has(name) || forFonts.test(name), `${name} is not in tokens.css`);
  for (const name of defined) assert.ok(used.has(name) || /^--(cube|plastic)-|^--archivo-/.test(name), `${name} is never used`);
});

test('a full rotation turns the cube the same way as a turn does', () => {
  // This is what a smart cube will drive: 90 and 37 degrees around each axis, as a quaternion.
  for (const degrees of [90, 37, -120]) for (const axis of [0, 1, 2]) {
    const angle = (degrees * Math.PI) / 180;
    const part = [0, 0, 0];
    part[axis] = Math.sin(angle / 2);
    const m = toMatrix({ w: Math.cos(angle / 2), x: part[0], y: part[1], z: part[2] });
    for (const v of [[1, 0, 0], [0, 1, 0], [0.3, -0.7, 0.2]] as Vec[]) {
      near(times(m, v), rotate(v, axis, angle));
      near(timesBack(m, times(m, v)), v);
    }
  }
  near(times(toMatrix({ w: 0, x: 0, y: 0, z: 0 }), [1, 2, 3]), [1, 2, 3]);
});

test('the view: front and right sides in sight, and limits on dragging and zooming', () => {
  const { eye, project } = camera(DEFAULT_ANGLE, 600, 400);
  assert.ok(eye.every((v) => v > 0));
  near(project([0, 0, 0]), [300, 200]);
  assert.ok(project([0, 0, 1])[0] < 300 && project([1, 0, 0])[0] > 300 && project([0, 1, 0])[1] < 200);
  assert.equal(dragged(DEFAULT_ANGLE, 0, 9999).pitch, 85);
  assert.equal(zoomed(DEFAULT_ANGLE, 99).distance, 30);
  assert.equal(zoomed(DEFAULT_ANGLE, -99).distance, 6);
});

const TOKENS = readFileSync('src/theme/tokens.css', 'utf8');
/** Everything a rule of tokens.css gives a value, by name. */
const valuesOf = (selector: string) => {
  const at = TOKENS.indexOf(`\n${selector} {`);
  return new Map([...TOKENS.slice(at, TOKENS.indexOf('\n}', at)).matchAll(/^\s+(--[\w-]+):\s*([^;]+);/gm)].map((m) => [m[1], m[2]] as const));
};

test('every color has a value for light too', () => {
  const [dark, light] = [valuesOf(':root'), valuesOf(":root[data-theme='light']")];
  // The cube keeps its colors, and an accent is the same color in both. What depends on another name changes along with it.
  const same = /^--(cube|plastic)-|^--accent(-[a-z-]+)?$|^--on-accent$|^--switch-knob-on$|^--(popper|firework)-?/;
  const missing = [...dark].filter(([name, value]) => /#[0-9a-f]{3,8}/i.test(value) && !light.has(name) && !same.test(name)).map(([name]) => name);
  assert.deepEqual(missing, []);
  assert.deepEqual([...light.keys()].filter((name) => !dark.has(name)), []);
});

/** From design/mockup.html: the accent made dark enough for text on the grayest surface it sits on. Pale colors get richer first. */
function readable(hex: string): string {
  const light = (c: number[]) => c.map((v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  const all = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const lowest = Math.min(...all);
  const rich = all.map((v) => (lowest > 150 ? v - (lowest * 0.45 * (255 - v)) / (255 - lowest) : v));
  let k = 1;
  while ((light([205, 210, 217]) + 0.05) / (light(rich.map((v) => v * k)) + 0.05) < 4.6) k -= 0.01;
  return `#${rich.map((v) => Math.round(v * k).toString(16).padStart(2, '0')).join('')}`;
}

test('the twelve accents: each has a readable version, and can be chosen', () => {
  const all = valuesOf(':root');
  assert.equal(ACCENT_IDS.length, 12);
  for (const id of ACCENT_IDS) {
    assert.equal(all.get(`--accent-${id}-on-light`), readable(all.get(`--accent-${id}`)!), id);
    assert.deepEqual([...valuesOf(`:root[data-accent='${id}']`)], [['--accent', `var(--accent-${id})`], ['--accent-on-light', `var(--accent-${id}-on-light)`]]);
  }
});

test('no text names the accent color', () => {
  const files = readdirSync('src', { recursive: true, encoding: 'utf8' }).filter((f) => /\.tsx?$/.test(f));
  for (const f of files) assert.doesNotMatch(readFileSync(join('src', f), 'utf8'), /green (move|tile|one|turn)|the green\b|\bneon\b(?!-green| green)/i, f);
});

test('theme and accent: unknown and damaged values fall back', () => {
  for (const wrong of [undefined, null, 5, '', 'Light', 'blue-ish', {}, ['light']]) {
    const { theme, accent } = readSettings({ theme: wrong, accent: wrong });
    assert.deepEqual([theme, accent], ['dark', 'neon-green']);
  }
  for (const theme of THEMES) assert.equal(readSettings({ theme }).theme, theme);
  for (const accent of ACCENT_IDS) assert.equal(readSettings({ accent }).accent, accent);
  assert.equal(new Set(Object.values(ACCENTS)).size, 12);
});

test('the first moment: the page has the right theme before anything is drawn', () => {
  const script = readFileSync('public/first-look.js', 'utf8');
  const key = 'io.github.hsteven0.cubeforge.look';
  const run = ({ local, session, windows, isLight = false, blocked = false }: { local?: string; session?: string; windows?: string; isLight?: boolean; blocked?: boolean }) => {
    const dataset: Record<string, string> = {};
    const store = (value?: string) => ({ getItem: (name: string) => { if (blocked) throw new Error('blocked'); return name === key ? value ?? null : null; } });
    runInNewContext(script, { window: { __cubeforgeLook: windows }, document: { documentElement: { dataset } }, localStorage: store(local), sessionStorage: store(session), matchMedia: () => ({ matches: isLight }) });
    return [dataset.theme, dataset.accent];
  };
  assert.deepEqual(run({}), ['dark', undefined]);
  assert.deepEqual(run({ local: 'light sky' }), ['light', 'sky']);
  assert.deepEqual(run({ local: 'system pink', isLight: true }), ['light', 'pink']);
  assert.deepEqual(run({ local: 'system pink' }), ['dark', 'pink']);
  assert.deepEqual(run({ local: 'nonsense "><script>' }), ['dark', undefined]);
  assert.deepEqual(run({ blocked: true }), ['dark', undefined]);
  // The Windows app says it itself, and after a change in this window that counts.
  assert.deepEqual(run({ windows: 'light teal', local: 'dark lime' }), ['light', 'teal']);
  assert.deepEqual(run({ windows: 'light teal', session: 'dark lime' }), ['dark', 'lime']);
});

test('the window behind the page has the colors of the page', () => {
  const rust = readFileSync('src-tauri/src/window.rs', 'utf8');
  for (const [name, selector] of [['DARK', ':root'], ['LIGHT', ":root[data-theme='light']"]]) {
    const parts = new RegExp(`const ${name}: Color = Color\\(0x(..), 0x(..), 0x(..), 0xff\\)`).exec(rust)!.slice(1);
    assert.equal(`#${parts.join('')}`, valuesOf(selector).get('--window'));
  }
});

const stickers = (kind: string) => Object.fromEntries(COLORS.map((c) => [c, valuesOf(':root').get(`--cube-${kind}-${c.toLowerCase()}`)!])) as Record<Color, string>;

test('colors are read right, also when the build wrote them shorter', () => {
  assert.equal(sixDigits(' #fff'), '#ffffff');
  assert.equal(sixDigits('#1A5'), '#11aa55');
  assert.equal(sixDigits('#0ea450'), '#0ea450');
});

test('16 styles, each with a picture and colors of its own', () => {
  assert.equal(STYLE_IDS.length, 16);
  const pictures = new Set(readdirSync('public/cube-styles'));
  for (const id of STYLE_IDS) {
    if (id === 'underglow') for (const accent of ACCENT_IDS) assert.ok(pictures.delete(`underglow-${accent}.webp`), accent);
    else assert.ok(pictures.delete(`${id}.webp`), id);
    if (id === 'classic' || id === 'glossy') continue;
    for (const kind of ['inside', 'hidden']) assert.match(valuesOf(':root').get(`--plastic-${kind}-${id}`) ?? '', /^#[0-9a-f]{6}$/, `${kind} of ${id}`);
    assert.ok(STYLES[id].radius < STYLES[id].half);
  }
  assert.equal(pictures.size, 0, `${[...pictures]} is not used`);
});

test('style and sticker colors: unknown and damaged values fall back', () => {
  for (const wrong of [undefined, null, 5, '', 'Glossy', 'plush', {}, ['matte']]) {
    const { cubeStyle, stickers: chosen, ownColors, usedStyles } = readSettings({ cubeStyle: wrong, stickers: wrong, ownColors: wrong, usedStyles: wrong === 5 ? wrong : ['plush', 7, null] });
    assert.deepEqual([cubeStyle, chosen, ownColors], ['glossy', 'standard', null]);
    assert.deepEqual(usedStyles, ['glossy', 'matte', 'black', 'metal', 'underglow']);
  }
  const own = stickers('standard') as OwnColors;
  assert.equal(readSettings({ stickers: 'own', ownColors: own }).stickers, 'own');
  for (const bad of [{ ...own, Red: undefined }, { ...own, Red: '#fff' }, { ...own, Red: 'red;} body{' }, { ...own, Red: 5 }]) {
    assert.equal(readOwnColors(bad), null);
    assert.equal(readSettings({ stickers: 'own', ownColors: bad }).stickers, 'standard', 'without colors of your own there is nothing to show');
  }
  for (const id of STYLE_IDS) assert.equal(readSettings({ cubeStyle: id }).cubeStyle, id);
});

test('the styles used last come first, and there are always enough for the row', () => {
  assert.deepEqual(readUsedStyles(['wood', 'wood', 'glossy']), ['wood', 'glossy', 'matte', 'black', 'metal', 'underglow']);
  const before = readUsedStyles([]);
  assert.equal(usedNow('glossy', before), before, 'nothing to save');
  assert.deepEqual(usedNow('gold', before), ['gold', ...before]);
  assert.deepEqual(usedNow('metal', before), ['metal', 'glossy', 'matte', 'black', 'underglow']);
});

test('the warning for colors that look almost the same', () => {
  assert.equal(tooAlike(stickers('standard')), null);
  assert.equal(tooAlike(stickers('contrast')), null);
  const own = { ...stickers('standard'), Orange: '#e8301e' };
  assert.deepEqual(tooAlike(own), ['Red', 'Orange']);
  assert.deepEqual(tooAlike({ ...own, White: '#ffd60b' }), ['White', 'Yellow'], 'only the first pair');
});

test('font and celebration: unknown and damaged values fall back', () => {
  const id = '0123456789abcdef0123456789abcdef';
  assert.deepEqual(readFont({ name: 'Verdana' }), { name: 'Verdana' });
  assert.deepEqual(readFont({ name: 'My font', id, more: 1 }), { name: 'My font', id });
  for (const wrong of [undefined, null, 5, 'Verdana', {}, { name: '' }, { name: '  ' }, { name: 7 }, { name: 'x'.repeat(300) }, { name: 'x', id: '../settings.json' }, { name: 'x', id: 5 }, { name: 'x', id: null }]) assert.equal(readFont(wrong), null);
  for (const wrong of [undefined, null, 5, 'Show', {}, 'fireworks']) {
    const { font, fontOnlyTimer, celebrate, celebration } = readSettings({ font: wrong, fontOnlyTimer: wrong, celebrate: wrong, celebration: wrong });
    assert.deepEqual([font, fontOnlyTimer, celebrate, celebration], [null, false, true, 'tiles']);
  }
  assert.equal(readSettings({ celebrate: false }).celebrate, false);
  assert.equal(CELEBRATION_IDS.length, 12);
  for (const one of CELEBRATION_IDS) assert.equal(readSettings({ celebration: one }).celebration, one);
});

test('fireworks on light: deeper colors, silver for white and gold for yellow', () => {
  const light = { silver: '#7e8ba0', gold: '#e59a00' };
  assert.equal(deepened('white', light), light.silver);
  assert.equal(deepened('rgb(246,246,246)', light), light.silver);
  assert.equal(deepened('rgb(255,223,64)', light), light.gold);
  assert.equal(deepened('rgb(232,79,84)', light), 'rgb(232,3,10)');
  // Sparklers' own way of writing colors, all around the rainbow and with negative numbers too.
  const rainbow = [0, 60, 120, 200, 280, -40].map((hue) => deepened(`hsl(${hue} 100% 65%)`, light));
  assert.deepEqual(rainbow, [deepened('rgb(255,77,77)', light), light.gold, deepened('rgb(77,255,77)', light), deepened('rgb(77,195,255)', light), deepened('rgb(196,77,255)', light), deepened('rgb(255,77,195)', light)]);
  assert.match(deepened('#ff5cf4', light), /^rgb\(\d+,\d+,\d+\)$/);
});
