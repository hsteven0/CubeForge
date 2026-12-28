// Reads the drawn picture back and checks the color of every part of it: many positions, all 24 ways to hold the cube, all color
// choices, and in the middle of turns. What must be there comes from a ray through that pixel and the separate sticker cube of the
// tests, so nothing of the drawing is used to check itself. Usage: node tools/check-picture.ts [positions per way] [flat, or a cube style]
import { chromium } from 'playwright-core';
import { type Color, COLORS, isSideOf } from '../src/cube/colors.ts';
import { applyMoves, ROTATIONS, SOLVED, turnOf } from '../src/cube/cube.ts';
import { rotate, type Vec } from '../src/cube/geometry.ts';
import { DEFAULT_ANGLE, dot, timesBack, toMatrix, viewOf } from '../src/cube3d/camera.ts';
import { seededRandom } from '../test/fake-cube.ts';
import { StickerCube } from '../test/sticker-cube.ts';
import { makeDemo } from './make-demo.ts';

const [positions, style] = [Number(process.argv[2] ?? 6), process.argv[3] ?? 'glossy']; const which = style === 'flat' ? 'flat' : 'gloss';
// Some styles are darker on purpose, so white is grayer there. Pearl shimmers when it's seen from the side, and next to the wide gaps of Underglow
// a side is hard to see from there. Only those views are left out.
const [WHITE, DARK] = ({ glow: [88, 38], underglow: [110, 60], metal: [118, 75], wood: [118, 75], carbon: [118, 75] } as Record<string, number[]>)[style] ?? [150, 75];
const FACING = ({ pearl: 0.5, underglow: 0.42 } as Record<string, number>)[style] ?? 0.22;
const random = seededRandom(11); const pick = <T>(all: readonly T[]) => all[Math.floor(random() * all.length)];
const [W, H] = [560, 420];
const MOVES = [...'URFDLB'].flatMap((f) => [f, `${f}'`, `${f}2`]);
const TURNS = [...MOVES, ...'MESurfdlbxyz'].flatMap((m) => (m.length > 1 ? [m] : [m, `${m}'`, `${m}2`]));
const b = await chromium.launch({ channel: 'chrome' }); const p = await b.newPage({ viewport: { width: 400, height: 700 } }); p.on('pageerror', (e) => console.log(String(e)));
await p.setContent(await makeDemo());
await p.evaluate((s) => { document.documentElement.dataset.cubeStyle = s; }, which === 'flat' ? 'classic' : style);
if (!(await p.evaluate(() => !!(window as any).demo.painters.gloss))) throw new Error('No graphics card in this browser.');

const cross = (a: Vec, b_: Vec): Vec => [a[1] * b_[2] - a[2] * b_[1], a[2] * b_[0] - a[0] * b_[2], a[0] * b_[1] - a[1] * b_[0]];
/** Where the colors of a real cube are, like in the mockup. Two of them fix all the others. */
const AT: Record<Color, Vec> = { White: [0, 1, 0], Yellow: [0, -1, 0], Red: [0, 0, 1], Orange: [0, 0, -1], Blue: [1, 0, 0], Green: [-1, 0, 0] };
const colorAt = (v: Vec) => COLORS.find((c) => AT[c].every((n, i) => n === v[i]))!;
const minus = (v: Vec): Vec => [-v[0], -v[1], -v[2]];
/** The separate cube, by color, with the whole cube turned as well. */
function expected(moves: readonly string[], [top, front]: [Color, Color]): Map<string, Color> {
  const right = cross(AT[top], AT[front]); const color = { U: top, F: front, R: colorAt(right), D: colorAt(minus(AT[top])), B: colorAt(minus(AT[front])), L: colorAt(minus(right)) } as Record<string, Color>;
  const letters = new StickerCube().apply(moves.filter((m) => !/[xyz]/.test(m)).join(' ')).facelets(); const sides: [Vec, Vec, Vec][] = [[[0, 1, 0], [1, 0, 0], [0, 0, 1]], [[1, 0, 0], [0, 0, -1], [0, -1, 0]], [[0, 0, 1], [1, 0, 0], [0, -1, 0]], [[0, -1, 0], [1, 0, 0], [0, 0, -1]], [[-1, 0, 0], [0, 0, 1], [0, -1, 0]], [[0, 0, -1], [-1, 0, 0], [0, -1, 0]]];
  let all = [...letters].map((l, i) => { const [n, r, d] = sides[Math.floor(i / 9)]; const [c, w] = [(i % 3) - 1, (Math.floor(i / 3) % 3) - 1]; return { at: n.map((v, k) => v + r[k] * c + d[k] * w) as unknown as Vec, n, color: color[l] }; });
  // Clockwise seen from the right, the top or the front.
  const quarter = (v: Vec, m: string): Vec => (m[0] === 'x' ? [v[0], v[2], -v[1]] : m[0] === 'y' ? [-v[2], v[1], v[0]] : [v[1], -v[0], v[2]]);
  for (const m of moves.filter((x) => /[xyz]/.test(x))) for (let i = 0; i < (m.includes('2') ? 2 : m.endsWith("'") ? 3 : 1); i++) all = all.map((s) => ({ ...s, at: quarter(s.at, m), n: quarter(s.n, m) }));
  return new Map(all.map((s) => [`${s.at.map((v) => v + 0)}/${s.n.map((v) => v + 0)}`, s.color]));
}

/** What a ray hits first: a colored side, the dark inside, or nothing. Pieces are simple boxes here. */
function hit(eye: Vec, ray: Vec, turn: { axis: number; layers: readonly number[]; by: number } | null): { cell: Vec; normal: Vec; middle: boolean; outside: boolean } | null {
  let best = Infinity; let found: ReturnType<typeof hit> = null; const [step, half] = which === 'flat' ? [0.88, 0.452] : [0.909, style === 'underglow' ? 0.409 : 0.4545];
  for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) {
    const cell: Vec = [x, y, z]; const moves = turn?.layers.includes(cell[turn.axis]); const [o, d] = moves ? [rotate(eye, turn!.axis, -turn!.by), rotate(ray, turn!.axis, -turn!.by)] : [eye, ray];
    let [from, to, side] = [-Infinity, Infinity, 0];
    for (let i = 0; i < 3; i++) { const [a, c] = [(cell[i] * step - half - o[i]) / d[i], (cell[i] * step + half - o[i]) / d[i]]; const [lo, hi] = a < c ? [a, c] : [c, a]; if (lo > from) { from = lo; side = i; } to = Math.min(to, hi); }
    if (from > to || from < 0 || from >= best) continue;
    best = from; const at = [0, 1, 2].map((i) => o[i] + d[i] * from - cell[i] * step); const normal = [0, 0, 0]; normal[side] = d[side] < 0 ? 1 : -1;
    found = { cell, normal: normal as unknown as Vec, outside: cell[side] === normal[side], middle: [0, 1, 2].every((i) => i === side || Math.abs(at[i]) < half * 0.6) };
  }
  return found;
}
/** Goes by the color itself, not by how bright it is. */
function name([r, g, c]: number[]): string {
  const [hi, lo] = [Math.max(r, g, c), Math.min(r, g, c)]; if (hi < DARK) return 'dark'; if (hi - lo < Math.min(34, hi * 0.25)) return hi > WHITE ? 'White' : 'gray';
  const h = hi === r ? ((g - c) / (hi - lo)) * 60 : hi === g ? 120 + ((c - r) / (hi - lo)) * 60 : 240 + ((r - g) / (hi - lo)) * 60;
  return h < 9 ? 'Red' : h < 34 ? 'Orange' : h < 70 ? 'Yellow' : h < 170 ? 'Green' : 'Blue';
}
const holds = COLORS.flatMap((top) => COLORS.filter((front) => isSideOf(top, front)).map((front): [Color, Color] => [top, front]));
let [pictures, checked, dark, edges] = [0, 0, 0, 0]; const wrong: string[] = []; const seen = new Set<string>();
for (const [n, rotation] of ROTATIONS.entries()) for (let i = 0; i < positions; i++) {
  const moves = [...Array.from({ length: 1 + Math.floor(random() * 25) }, () => pick(MOVES)), ...rotation]; const [top, front] = holds[(n + i * 7) % 24];
  const cube = expected(moves, [top, front]); const state = applyMoves(SOLVED, moves);
  // Half of them in the middle of a turn, a third of them turned like a real cube in someone's hands.
  const move = i % 2 ? pick(TURNS) : null; const done = 0.15 + random() * 0.7; const t = move ? turnOf(move) : null; const by = t ? done * done * (3 - 2 * done) * t.quarters * (Math.PI / 2) : 0;
  const q = i % 3 === 2 ? { w: random() - 0.5, x: random() - 0.5, y: random() - 0.5, z: random() - 0.5 } : { w: 1, x: 0, y: 0, z: 0 }; const matrix = toMatrix(q); const angle = i % 3 ? { yaw: random() * 360, pitch: -80 + random() * 160, distance: 9 + random() * 10 } : DEFAULT_ANGLE;
  const pixels = new Map((await p.evaluate(([s, m, a, turn, w, h, look, l]) => {
    const { painters, caseLook } = (window as any).demo; const g = painters[look]; g.paint({ ...caseLook(l[0], l[1]), state: s, rotation: m, turn, lit: new Map(), pulse: 1 }, a, w, h, 1); const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d')!; x.fillStyle = '#151515'; x.fillRect(0, 0, w, h); const at = (k: string, other: number) => parseFloat(g.canvas.style[k]) || other; x.drawImage(g.canvas, at('left', 0), at('top', 0), at('width', w), at('height', h)); const d = x.getImageData(0, 0, w, h).data; const out: [number, number[]][] = []; for (let k = 0; k < w * h; k += 41) out.push([k, [d[k * 4], d[k * 4 + 1], d[k * 4 + 2]]]); return out;
  }, [state, matrix, angle, t && { ...t, done }, W, H, which, [top, front]] as const)) as [number, number[]][]); pictures++;
  const v = viewOf(angle, W, H); const eye = timesBack(matrix, v.towards.map((k) => k * v.distance) as unknown as Vec);
  for (const [k, rgb] of pixels) {
    const [x, y] = [(k % W) + 0.5, Math.floor(k / W) + 0.5]; const ray = timesBack(matrix, [0, 1, 2].map((j) => ((x - W / 2) / v.zoom) * v.right[j] - ((y - H / 2) / v.zoom) * v.up[j] - v.towards[j]) as unknown as Vec);
    const h = hit(eye, ray, t && { axis: t.axis, layers: t.layers, by }); if (!h || !h.middle) { if (h) edges++; continue; }
    // Seen almost from the side, everything mirrors the lamps.
    const facing = Math.abs(dot(h.normal, (t && t.layers.includes(h.cell[t.axis]) ? rotate(ray, t.axis, -by) : ray))) / Math.hypot(...ray); if (facing < FACING) { edges++; continue; }
    if (!h.outside) { if (style !== 'glossy') continue; /* The inside of the others has another shape or color. */ dark++; if (name(rgb) !== 'dark' && Math.max(...rgb) > 95) wrong.push(`${moves.join(' ')} + ${move}: inside is ${rgb}`); continue; }
    const wanted = cube.get(`${h.cell}/${h.normal}`); checked++; seen.add(`${n} ${h.cell}/${h.normal}`); if (name(rgb) !== wanted) wrong.push(`hold ${n}, ${top}/${front}, ${move ?? 'still'}: ${wanted} at ${h.cell} is ${rgb} (${name(rgb)}), facing ${facing.toFixed(2)}`);
  }
}
await b.close();
console.log(`${wrong.length ? 'FAIL' : 'ok   '} ${style}: ${pictures} pictures, ${checked.toLocaleString('en')} points on stickers and ${dark.toLocaleString('en')} on the dark inside, ${wrong.length} wrong. ${seen.size} of ${24 * 54} stickers seen in all 24 ways to hold it (${edges.toLocaleString('en')} points near edges left out)`); for (const w of wrong.slice(0, 12)) console.log('   ', w);
