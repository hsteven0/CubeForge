// Measures the contrast of all text on nearly every state of the app, in both themes with all twelve accents.
// Usage: node tools/check-contrast.ts <website folder> [only states with this in their name]
// It lists what is below 4.5 to 1. Things that are switched off, done or dimmed during a solve are counted apart.
import { ACCENT_IDS } from '../src/state/look.ts';
import { visitPages } from './visit-pages.ts';

const [folder, only] = process.argv.slice(2);
interface Low { theme: string; accent: string; what: string; text: string; ratio: number; apart: string; colors: string }

/** Runs in the page. */
function measure(accents: string[]): { count: number; low: Low[]; images: string[] } {
  type Color = [number, number, number, number];
  const read = (text: string): Color => {
    const n = (text.match(/-?[\d.]+(e-?\d+)?/g) ?? []).map(Number);
    return text.startsWith('color(srgb') ? [n[0] * 255, n[1] * 255, n[2] * 255, n[3] ?? 1] : [n[0], n[1], n[2], n[3] ?? 1];
  };
  const mix = (over: number[], under: number[], a: number) => [0, 1, 2].map((i) => over[i] * a + under[i] * (1 - a));
  const light = (c: number[]) => c.map((v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  const root = document.documentElement;
  const before = { theme: root.dataset.theme, accent: root.dataset.accent };
  const still = document.createElement('style');
  still.textContent = '*, *::before, *::after, *::placeholder { transition: none !important; animation: none !important }';
  document.head.append(still);

  // Every element with a text of its own, and fields with what is in them.
  const all: { e: Element; text: string; part?: string }[] = [];
  for (const e of document.body.querySelectorAll('*')) {
    if (!e.checkVisibility({ visibilityProperty: true, opacityProperty: true }) || e.matches('script, style, option')) continue;
    const box = e.getBoundingClientRect(); if (box.width < 2 || box.height < 2) continue;
    const own = [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent!.trim()).join(' ').trim();
    if (own) all.push({ e, text: own });
    if (e instanceof HTMLInputElement && !['text', 'search', 'number'].includes(e.type)) continue;
    if (e instanceof HTMLInputElement || e instanceof HTMLTextAreaElement) { if (e.value) all.push({ e, text: e.value }); else if (e.placeholder) all.push({ e, text: e.placeholder, part: '::placeholder' }); }
  }
  const name = (e: Element) => `${e.tagName.toLowerCase()}${[...e.classList].map((c) => `.${c}`).join('')}`;
  const what = (e: Element) => [e.parentElement?.parentElement, e.parentElement, e].filter((x) => x && x !== document.body && x.id !== 'root').map((x) => name(x!)).join(' > ');
  const apart = (e: Element) =>
    e.closest(':disabled, [aria-disabled="true"]') || e.closest('label')?.querySelector(':disabled') ? 'switched off' : e.closest('.tile.done') ? 'done' : '';

  const low: Low[] = []; const images = new Set<string>(); let count = 0;
  for (const theme of ['dark', 'light']) for (const accent of accents) {
    root.dataset.theme = theme; root.dataset.accent = accent;
    const styles = new Map<Element, { back: Color; opacity: number }>();
    const styleOf = (e: Element) => {
      let s = styles.get(e);
      if (!s) { const c = getComputedStyle(e); if (c.backgroundImage !== 'none') images.add(name(e)); s = { back: read(c.backgroundColor), opacity: Number(c.opacity) }; styles.set(e, s); }
      return s;
    };
    for (const { e, text, part } of all) {
      const chain: Element[] = []; for (let x: Element | null = e; x; x = x.parentElement) chain.unshift(x);
      const own = getComputedStyle(e, part); let dim = 1;
      const paint = (i: number, under: number[]): [number[], number[]] => {
        const { back, opacity } = styleOf(chain[i]); dim *= opacity;
        const here = mix(back, under, back[3]); const color = read(own.color);
        const [t, b] = i === chain.length - 1 ? [mix(color, here, color[3] * (part ? Number(own.opacity) : 1)), here] : paint(i + 1, here);
        return opacity < 1 ? [mix(t, under, opacity), mix(b, under, opacity)] : [t, b];
      };
      const [t, b] = paint(0, [255, 255, 255]); const [x, y] = [light(t), light(b)];
      const ratio = (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); count++;
      if (ratio < 4.5) low.push({ theme, accent, what: what(e) + (part ?? ''), text: text.slice(0, 30), ratio, apart: apart(e) || (dim < 1 ? `faded to ${dim.toFixed(2)}` : ''), colors: `${t.map(Math.round)} on ${b.map(Math.round)}` });
    }
  }
  for (const key of ['theme', 'accent'] as const) if (before[key]) root.dataset[key] = before[key]; else delete root.dataset[key];
  void document.body.offsetWidth; getComputedStyle(document.body).color; still.remove();
  return { count, low, images: [...images] };
}

const found = new Map<string, Low & { accents: Set<string>; states: Set<string> }>();
const images = new Set<string>(); let count = 0; const from = Date.now();
const { failed, count: states } = await visitPages(folder, 4800 + Math.floor(Math.random() * 400), {}, async (state, page) => {
  const seen = await page.evaluate(measure, [...ACCENT_IDS]);
  count += seen.count; seen.images.forEach((i) => images.add(i));
  for (const one of seen.low) {
    const key = [one.theme, one.what, one.apart].join('|'); const had = found.get(key);
    if (!had) found.set(key, { ...one, accents: new Set([one.accent]), states: new Set([state]) });
    else { had.accents.add(one.accent); had.states.add(state); if (one.ratio < had.ratio) Object.assign(had, { ratio: one.ratio, text: one.text, colors: one.colors, accent: one.accent }); }
  }
}, only ? new RegExp(only) : undefined);
const list = [...found.values()].sort((a, b) => a.ratio - b.ratio);
const show = (l: (typeof list)[number]) => console.log(`${l.ratio.toFixed(2)}  ${l.theme.padEnd(5)} ${l.accents.size === 12 ? 'all accents' : [...l.accents].join(', ')}  ${l.what}  "${l.text}"  ${l.colors}  ${l.apart}  [${[...l.states].slice(0, 2).join('; ')}${l.states.size > 2 ? ` and ${l.states.size - 2} more` : ''}]`);
console.log(`${count} measurements on ${states} states in ${((Date.now() - from) / 1000).toFixed(0)} s. Backgrounds that are pictures: ${[...images].join(', ') || 'none'}`);
console.log(`\nBelow 4.5: ${list.filter((l) => !l.apart).length} kinds of text`); list.filter((l) => !l.apart).forEach(show);
console.log('\nBelow 4.5, but switched off, done or faded:'); list.filter((l) => l.apart).forEach(show);
failed.forEach((f) => console.log(`FAIL  ${f}`));
process.exit(0);
