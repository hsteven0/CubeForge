// Draws the positions of design\cube-style with the new cube from the same angle, and puts both next to each other.
// Usage: node tools/look-lab.ts <folder>. The angle in style-pose.json was worked out from the outline in still.png.
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { makeDemo } from './make-demo.ts';

/** Read from still.png: white on top, green at the left and red at the right. The sides nobody sees are made up. */
export const STILL = ['DDLDULURU', 'BDFBRLLLD', 'LFRRFURBD', 'FFFDDDUUU', 'UUULLLRRR', 'RRRBBBFFF'].join('');
/** How far the top layer has turned in turning.png, in degrees. */
const TURNED = Number(process.env.TURNED ?? 27);
const out = process.argv[2];
const pose = JSON.parse(readFileSync('tools/style-pose.json', 'utf8')) as { rotation: number[][]; distance: number; zoom: number; x: number; y: number };
const picture = (name: string) => `data:image/png;base64,${readFileSync(`../design/cube-style/${name}.png`).toString('base64')}`;
const b = await chromium.launch({ channel: 'chrome' }); const p = await b.newPage({ viewport: { width: 900, height: 900 } });
p.on('console', (m) => console.log(m.text().slice(0, 1500))); p.on('pageerror', (e) => console.log(String(e)));
await p.setContent(await makeDemo());
for (const [name, degrees] of [['still', 0], ['turning', TURNED]] as const) {
  // The drawing eases a turn, so this looks for the moment with the right angle.
  let done = 0; while (done < 1 && done * done * (3 - 2 * done) * 90 < degrees) done += 0.0005;
  const [mine, both] = await p.evaluate(async ([state, a, d, original]) => {
    const { painters, caseLook } = (window as any).demo; const g = painters.gloss; const make = (w: number) => { const c = document.createElement('canvas'); c.width = w; c.height = 900; const x = c.getContext('2d')!; x.fillStyle = '#000'; x.fillRect(0, 0, w, 900); return [c, x] as const; };
    const [box, c] = make(900); // The zoom follows from the width.
    const h = 900; const w = 2 * a.zoom * Math.tan(Math.PI / 8);
    g.paint({ ...caseLook('White', 'Green'), state, rotation: a.rotation, turn: d ? { axis: 1, layers: [1], quarters: -1, done: d } : null, lit: new Map(), pulse: 1 }, { yaw: 0, pitch: 0, distance: a.distance }, w, h, 2.0);
    const at = (k: 'left' | 'top' | 'width' | 'height', other: number) => parseFloat(g.canvas.style[k]) || other; c.drawImage(g.canvas, 450 - w / 2 + a.x + at('left', 0), 450 - h / 2 + a.y + at('top', 0), at('width', w), at('height', h));
    const image = new Image(); image.src = original; await image.decode(); const [two, t] = make(1800); t.drawImage(image, 0, 0); t.drawImage(box, 900, 0); return [box.toDataURL(), two.toDataURL()];
  }, [STILL, pose, done, picture(name)] as const);
  writeFileSync(`${out}/${name}.png`, Buffer.from(mine.split(',')[1], 'base64')); writeFileSync(`${out}/${name} (picture left, app right).png`, Buffer.from(both.split(',')[1], 'base64'));
}
await b.close();
