// Goes through nearly every state of the app at 1100 x 700 with many fonts, and looks for text that is cut off, sticks out of its button or panel,
// or lies on other text. Whatever is the same in Archivo doesn't count.
// Usage: node tools/check-font-fit.ts <website folder> [only states with this in their name] [folder for pictures of what is wrong] [fonts, with commas]
import { mkdirSync } from 'node:fs';
import { visitPages } from './visit-pages.ts';

const [folder, only, out, some] = process.argv.slice(2); if (out) mkdirSync(out, { recursive: true });
const FONTS = some?.split(',') ?? ['Arial', 'Verdana', 'Courier New', 'Comic Sans MS', 'Impact', 'Segoe Script', 'Times New Roman', 'Arial Black', 'Bahnschrift', 'Georgia', 'Lucida Console', 'Consolas'];
interface Found { kind: string; what: string; text: string; by: number }

/** Runs in the page. The same names src/state/fonts.ts writes. */
function dress(font: string | null): void {
  const { style, dataset } = document.documentElement; delete dataset.font; for (const v of ['--font-tight', '--font', '--font-adjust', '--timer-font', '--timer-adjust', '--digit', '--digit-replay']) style.removeProperty(v); if (!font) return;
  const all = `"${font}", var(--archivo)`; for (const [k, v] of [['--font', all], ['--font-adjust', 'ex-height 0.531'], ['--timer-font', all], ['--timer-adjust', 'cap-height 0.703']]) style.setProperty(k, v);
  const width = (cls: string) => { const l = document.createElement('div'); l.className = cls; l.textContent = 'Learning 39 Known Connecting 6/12 known On my first turn'; l.style.cssText = 'position: absolute; visibility: hidden; white-space: nowrap; font-weight: 600'; document.body.append(l); const w = l.getBoundingClientRect().width; l.remove(); return w; }; style.setProperty('--font-tight', String(Math.min(1, Math.max(0.68, width('archivo') / width(''))))); dataset.font = 'all';
  for (const [name, place, cls] of [['--digit', 'timer', 'time'], ['--digit-replay', 'stage', 'replay-time']]) { const a = document.createElement('div'); a.className = place; a.style.cssText = 'position: absolute; visibility: hidden; white-space: nowrap'; const l = document.createElement('div'); l.className = cls; for (const d of '0123456789') l.append(Object.assign(document.createElement('span'), { textContent: d })); a.append(l); document.body.append(a); style.setProperty(name, `${Math.max(...[...l.children].map((d) => d.getBoundingClientRect().width)) / parseFloat(getComputedStyle(l).fontSize)}em`); a.remove(); }
}
function look(): Found[] {
  const found: Found[] = []; const name = (e: Element | null) => (e ? `${e.tagName.toLowerCase()}${[...e.classList].map((c) => `.${c}`).join('')}` : ''); const path = (e: Element) => [e.parentElement?.parentElement ?? null, e.parentElement, e].map(name).filter((n) => n && !/^(div|body|html)$/.test(n)).join(' > ');
  const layer = (e: Element) => e.closest('.popup, .key-guide, .notice, .save-problem, .celebration, .tip'); const all: { e: Element; text: string; r: DOMRect; layer: Element | null }[] = [];
  for (const e of document.body.querySelectorAll('*')) {
    if (e.matches('script, style, option, .digit') || !e.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;
    for (const node of e.childNodes) {
      if (node.nodeType !== 3 || !node.textContent!.trim()) continue; const range = document.createRange(); range.selectNodeContents(node); const text = node.textContent!.trim().slice(0, 40);
      for (let r of range.getClientRects()) {
        if (r.width < 1 || r.height < 1) continue; let visible = true;
        // Text that may end in … has done so. What's left of it is as wide as its place.
        const own = e.getBoundingClientRect(); if (getComputedStyle(e).textOverflow === 'ellipsis' && getComputedStyle(e).overflowX !== 'visible') r = new DOMRect(r.left, r.top, Math.min(r.right, own.right) - r.left, r.height);
        // A line is much taller than what is written on it, most of all in handwriting. The big digits have nothing below their line.
        if (e.closest('.timer .time')) { const size = parseFloat(getComputedStyle(e).fontSize); r = new DOMRect(r.left, r.top + (r.height - size * 0.74) / 2, r.width, size * 0.74); }
        for (let a: Element | null = e; a && a !== document.documentElement; a = a.parentElement) {
          const s = getComputedStyle(a); if (s.position === 'fixed') break; const b = a.getBoundingClientRect(); if (s.overflowX === 'visible' && s.overflowY === 'visible') continue;
          // Scrolled out of sight is not cut off.
          if (/auto|scroll/.test(s.overflowY) && (r.bottom <= b.top + 2 || r.top >= b.bottom - 2 || r.top < b.top || r.bottom > b.bottom)) { visible = false; break; }
          const wide = Math.max(r.right - b.right, b.left - r.left); if (wide > 1.5) found.push({ kind: 'cut off', what: path(e), text, by: wide });
          if (s.overflowY === 'hidden' && Math.max(r.bottom - r.height * 0.2 - b.bottom, b.top - r.top - r.height * 0.2) > 1) found.push({ kind: 'cut off below or above', what: path(e), text, by: r.bottom - b.bottom });
          if (/auto|scroll/.test(s.overflowX)) break;
        }
        if (!visible) continue; all.push({ e, text, r, layer: layer(e) });
        // Out of a button, a tile or a panel.
        const box = e.closest('button, .tile, .popup, .panel, .segments, .tabs, .key-guide, .notice, header'); if (box) { const b = box.getBoundingClientRect(); const by = Math.max(r.right - b.right, b.left - r.left); if (by > 0.5) found.push({ kind: `sticks out of ${name(box)}`, what: path(e), text, by }); const tall = Math.max(r.bottom - r.height * 0.22 - b.bottom, b.top - r.top - r.height * 0.22); if (tall > 0.5) found.push({ kind: `too tall for ${name(box)}`, what: path(e), text, by: tall }); }
        if (r.right > innerWidth + 0.5) found.push({ kind: 'out of the window', what: path(e), text, by: r.right - innerWidth });
      }
    }
  }
  // What an empty field says has no element of its own.
  for (const e of document.querySelectorAll<HTMLInputElement>('input[placeholder]')) {
    if (e.value || !e.checkVisibility()) continue; const s = getComputedStyle(e); const line = document.createElement('span'); line.textContent = e.placeholder; line.style.cssText = `position: absolute; visibility: hidden; white-space: nowrap; font: ${s.font}; font-size: ${getComputedStyle(e, '::placeholder').fontSize}; font-size-adjust: ${s.fontSizeAdjust}`; document.body.append(line);
    const by = line.getBoundingClientRect().width - (e.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight)); line.remove(); if (by > 1) found.push({ kind: 'cut off in its field', what: path(e), text: e.placeholder, by });
  }
  // Only one line each.
  for (const e of document.querySelectorAll('.averages > span, .segments button, .tabs button, .tabs small, .sidebar button > span, .sidebar small, .style-card, .celebrations button, .header h1, .header p, .button')) { const range = document.createRange(); for (const n of e.childNodes) if (n.nodeType === 3 && e.checkVisibility()) { range.selectNodeContents(n); const lines = new Set([...range.getClientRects()].map((r) => Math.round(r.top))); if (lines.size > 1) found.push({ kind: 'broken into lines', what: path(e), text: n.textContent!, by: lines.size }); } }
  for (let i = 0; i < all.length; i++) for (let k = i + 1; k < all.length; k++) {
    const [a, b] = [all[i], all[k]]; if (a.e === b.e || a.layer !== b.layer) continue; const x = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left); const y = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top) - Math.min(a.r.height, b.r.height) * 0.35;
    if (x > 1 && y > 2) found.push({ kind: 'lies on other text', what: `${path(a.e)}  AND  ${path(b.e)}`, text: `${a.text} / ${b.text}`, by: Math.min(x, y) });
  }
  if (document.documentElement.scrollWidth > innerWidth) found.push({ kind: 'the page is too wide', what: '', text: '', by: document.documentElement.scrollWidth - innerWidth });
  return found;
}

const seen = new Map<string, { by: number; text: string; fonts: Map<string, number>; states: Set<string> }>(); const from = Date.now(); let pictures = 0;
const { count, failed } = await visitPages(folder, 5000 + Math.floor(Math.random() * 400), { settings: { font: { name: 'Arial' } } }, async (state, page) => {
  await page.evaluate(dress, null); const usual = new Set((await page.evaluate(look)).map((f) => `${f.kind}|${f.what}`));
  for (const font of FONTS) {
    await page.evaluate(dress, font); const wrong = (await page.evaluate(look)).filter((f) => !usual.has(`${f.kind}|${f.what}`)); let isNew = false;
    for (const f of wrong) { const key = `${f.kind}|${f.what}`; let had = seen.get(key); if (!had) { isNew = true; seen.set(key, had = { by: 0, text: f.text, fonts: new Map(), states: new Set() }); } if (f.by > had.by) { had.by = f.by; had.text = f.text; } had.fonts.set(font, Math.max(had.fonts.get(font) ?? 0, f.by)); had.states.add(state); }
    if (isNew && out) { await page.screenshot({ path: `${out}/${String(++pictures).padStart(3, '0')} ${state}, ${font}.png` }); }
  }
  await page.evaluate(dress, 'Arial');
}, only ? new RegExp(only) : undefined);
console.log(`${count} states with ${FONTS.length} fonts in ${((Date.now() - from) / 1000).toFixed(0)} s: ${seen.size} kinds of problems`);
for (const [key, f] of [...seen].sort((a, b) => b[1].by - a[1].by)) { const [kind, what] = key.split('|'); console.log(`${f.by.toFixed(0).padStart(4)} px  ${kind}: ${what}  "${f.text}"  [${[...f.fonts].map(([n, by]) => `${n} ${by.toFixed(0)}`).join(', ')}]  (${[...f.states].slice(0, 2).join('; ')}${f.states.size > 2 ? ` +${f.states.size - 2}` : ''})`); }
failed.forEach((f) => console.log(`FAIL  ${f}`)); process.exit(seen.size ? 1 : 0);
