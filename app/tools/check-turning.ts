// Turns a cube with glowing pieces all the way around, a degree at a time and also in the middle of a turn, and checks that what shows through it never
// jumps, flickers or fills in, that it's the same while it fades, and that without a glow the picture is untouched.
// Usage: node tools/check-turning.ts [folder for pictures] [only this style]
import { mkdirSync, writeFileSync } from 'node:fs'; import { chromium } from 'playwright-core'; import { applyMoves, SOLVED } from '../src/cube/cube.ts'; import { parseAlgorithm } from '../src/cube/notation.ts'; import { STYLE_IDS } from '../src/cube3d/styles.ts'; import { makeDemo } from './make-demo.ts';
const [out, only] = process.argv.slice(2); if (out) mkdirSync(out, { recursive: true });
const state = applyMoves(SOLVED, parseAlgorithm("R U2 F' L D B2 R' U F2 L2"));
const b = await chromium.launch({ channel: 'chrome' }); const p = await b.newPage({ viewport: { width: 600, height: 600 } }); p.on('pageerror', (e) => console.log('FAIL ', String(e))); p.on('console', (m) => { if (m.type() !== 'log') console.log('FAIL ', m.text().slice(0, 400)); }); await p.setContent(await makeDemo());
let bad = 0;
for (const style of STYLE_IDS.filter((s) => !only || s === only)) {
  const found = await p.evaluate(async ([id, start, wantsPictures]) => {
    document.documentElement.dataset.cubeStyle = id; const { painters, caseLook } = (window as any).demo; const g = id === 'classic' ? painters.flat : painters.gloss; if (!g) throw new Error('No graphics card.');
    const [W, H] = [300, 260]; const copy = document.createElement('canvas'); copy.width = W; copy.height = H; const c = copy.getContext('2d', { willReadFrequently: true })!;
    const straight = [[1, 0, 0], [0, 1, 0], [0, 0, 1]]; const look = caseLook('White', 'Green');
    const draw = (yaw: number, pitch: number, lit: Map<string, number>, turn: object | null = null) => { g.paint({ ...look, state: start, rotation: straight, turn, lit, pulse: 1 }, { yaw, pitch, distance: 13.86 }, W, H, 1); c.fillStyle = '#151515'; c.fillRect(0, 0, W, H); const st = g.canvas.style; const at = (k: 'left' | 'top' | 'width' | 'height', other: number) => parseFloat(st[k]) || other; c.drawImage(g.canvas, at('left', 0), at('top', 0), at('width', W), at('height', H)); return c.getImageData(0, 0, W, H).data; };
    const none = new Map<string, number>(); const sheet: string[] = []; const said: string[] = [];
    /** How much changes because of the glow, all of it and how strongly on average. */
    const differs = (a: Uint8ClampedArray, d: Uint8ClampedArray) => { let area = 0, sum = 0; for (let k = 0; k < a.length; k += 4) { const by = Math.max(Math.abs(a[k] - d[k]), Math.abs(a[k + 1] - d[k + 1]), Math.abs(a[k + 2] - d[k + 2])); if (by > 24) area++; sum += by; } return [area, sum] as const; };
    let worst = 0, worstAt = '', center = 0;
    // An edge, a corner, a center, and a pair next to each other.
    for (const [name, pieces] of [['edge', ['DF']], ['corner', ['BDL']], ['center', ['B']], ['pair', ['DFR', 'FR']]] as const) for (const [pitch, turn] of [[35, null], [-30, null], [20, { axis: 1, layers: [1], quarters: -1, done: 0.45 }], [10, { axis: 0, layers: [1], quarters: -1, done: 0.3 }]] as const) {
      const lit = new Map(pieces.map((x) => [x, 1])); const seen: { area: number; sum: number }[] = [];
      for (let yaw = 0; yaw < 360; yaw += 2) { const plain = draw(yaw, pitch, none, turn); const [area, sum] = differs(plain, draw(yaw, pitch, lit, turn)); seen.push({ area, sum }); if (wantsPictures && name === 'corner' && pitch === 35 && yaw % 30 === 0) sheet.push(copy.toDataURL()); }
      const most = Math.max(...seen.map((s) => s.sum));
      // From one step to the next it may change as fast as something that turns does, but not jump away from the line of the steps around it.
      seen.forEach((now, i) => { const at = (k: number) => seen[(i + k + seen.length) % seen.length].sum; const jump = Math.abs(now.sum - (at(-1) + at(1)) / 2) / most; if (name === 'center') center = Math.max(center, jump); else if (jump > worst) { worst = jump; worstAt = `${name}, ${i * 2}° from ${pitch}°${turn ? ' in a turn' : ''}`; } });
      if (name !== 'center' && Math.min(...seen.map((s) => s.sum)) < most * 0.12) said.push(`${name} nearly disappears from ${pitch}°`);
    }
    // While it fades it's the same picture, only weaker: nothing shows up that isn't there at the end.
    const plain = draw(200, 30, none), full = draw(200, 30, new Map([['DF', 1], ['BDL', 1]])); let last = 0; for (const part of [0.1, 0.25, 0.5, 0.75, 1]) { const now = draw(200, 30, new Map([['DF', part], ['BDL', part]])); const [, sum] = differs(plain, now); if (sum < last) said.push(`it gets weaker again at ${part}`); last = sum; let outside = 0; for (let k = 0; k < now.length; k += 4) { const by = (x: Uint8ClampedArray) => Math.max(Math.abs(x[k] - plain[k]), Math.abs(x[k + 1] - plain[k + 1]), Math.abs(x[k + 2] - plain[k + 2])); if (by(now) > by(full) + 34) outside++; } if (outside > 60) said.push(`at ${part} ${outside} pixels look different than at the end`); }
    const again = draw(200, 30, none); if (again.some((v, k) => v !== plain[k])) { let far = 0; again.forEach((v, k) => { far = Math.max(far, Math.abs(v - plain[k])); }); if (far > 2) said.push(`without a glow it isn't as before: ${far}`); }
    return { worst, worstAt, center, said, sheet };
  }, [style, state, !!out] as const);
  // A center goes from seen to covered within 3 degrees, just when it's seen from the side.
  const fine = found.worst < 0.07 && found.center < 0.2 && !found.said.length; if (!fine) bad++; console.log(`${fine ? 'ok   ' : 'FAIL '} ${style}: the biggest step away from the ones around it is ${(found.worst * 100).toFixed(1)}% (${found.worstAt}), for a center ${(found.center * 100).toFixed(1)}%${found.said.length ? `. ${found.said.join('. ')}` : ''}`);
  if (out) { const q = await b.newPage({ viewport: { width: 1800, height: 520 } }); await q.setContent(`<body style="margin:0;display:grid;grid-template-columns:repeat(6,300px)">${found.sheet.map((s) => `<img src="${s}">`).join('')}`); await q.waitForTimeout(200); writeFileSync(`${out}/${style}.png`, await q.screenshot()); await q.close(); }
}
await b.close(); process.exit(bad ? 1 : 0);
