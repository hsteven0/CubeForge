// All cube styles on one page that works anywhere, also on a phone without internet. The same drawing and the same automatic sharpness as in
// the app.
import { type CubeState, SOLVED } from '../../src/cube/cube.ts';
import { inverse, type Move } from '../../src/cube/notation.ts';
import { type Angle, DEFAULT_ANGLE } from '../../src/cube3d/camera.ts';
import { CubeView } from '../../src/cube3d/CubeView.ts';
import { flatPainter } from '../../src/cube3d/flatPainter.ts';
import { glossPainter } from '../../src/cube3d/gloss/glossPainter.ts';
import { caseLook } from '../../src/cube3d/look.ts';
import type { Painter } from '../../src/cube3d/painter.ts';
import { STYLE_GROUPS, type StyleId } from '../../src/cube3d/styles.ts';

const page = document.documentElement;
const at = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const place = at('cube');
const speedLine = at('speed');
const live = glossPainter();
const flat = flatPainter();
let works = live !== null;
let done: Move[] = [];
let waiting: Move[] = [];
let isTurning = false;
let keepsTurning = false;
let speed = 260;
let again: () => void = () => {};

/** When the last pictures were drawn, and how sharp. */
let drawn: number[] = [];
let sharp = 1;
/** Draws with another one, and writes down when. */
const watched = (painter: Painter): Painter => ({
  canvas: painter.canvas,
  paint: (...all) => {
    drawn.push(performance.now());
    sharp = all[5] ?? 1;
    painter.paint(...all);
  },
});
const painters = { live: live && watched(live), flat: watched(flat) };
const view = new CubeView(place, caseLook('White', 'Green'), (change, style) => { again = change; return works && painters.live && style !== 'classic' ? painters.live : painters.flat; });
live?.canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); works = false; again(); });

setInterval(() => {
  const now = performance.now();
  drawn = drawn.filter((t) => now - t < 1000);
  // Between two turns there is always a picture. After a longer pause it stands still.
  const isStill = !drawn.length || now - drawn.at(-1)! > 200;
  const [first, last] = [drawn[0], drawn.at(-1)!];
  speedLine.textContent = isStill || drawn.length < 10 ? 'Standing still. Sharpness 100%'
    : `${Math.round((1000 * (drawn.length - 1)) / (last - first))} pictures a second. Sharpness ${Math.round(sharp * 100)}%`;
}, 250);

const pick = <T>(all: readonly T[]) => all[Math.floor(Math.random() * all.length)];
function anyMove(before?: Move): Move {
  const face = pick([...'URFDLB'].filter((f) => f !== before?.[0]));
  return (face + pick(['', "'", '2'])) as Move;
}
function next(): void {
  if (!waiting.length && keepsTurning) {
    const move = anyMove(done.at(-1));
    done.push(move);
    waiting.push(move);
    speed = 200;
  }
  const move = waiting.shift();
  isTurning = move !== undefined;
  if (move) view.turn(move, speed, next);
}
function turn(moves: Move[], ms: number): void {
  speed = ms;
  waiting.push(...moves);
  if (!isTurning) next();
}
function use(style: StyleId): void {
  page.dataset.cubeStyle = style;
  view.setLook(caseLook('White', 'Green'));
  at<HTMLSelectElement>('style').value = style;
  at('about').textContent = works ? '' : 'The graphics card can’t draw the styles here, so the cube is Classic.';
}

at('style').innerHTML = Object.entries(STYLE_GROUPS).map(([group, all]) => `<optgroup label="${group}">${Object.entries(all).map(([id, name]) => `<option value="${id}">${name}</option>`).join('')}</optgroup>`).join('');
at('style').onchange = (e) => use((e.target as HTMLSelectElement).value as StyleId);
const ids = () => [...at<HTMLSelectElement>('style').options].map((o) => o.value as StyleId);
const step = (by: number) => { const all = ids(); use(all[(all.indexOf(at<HTMLSelectElement>('style').value as StyleId) + by + all.length) % all.length]); };
at('before').onclick = () => step(-1);
at('after').onclick = () => step(1);
for (const move of ['R', "R'", 'U', "U'", 'F', "F'", 'M', 'x', 'y']) {
  const button = document.createElement('button');
  button.textContent = move;
  button.onclick = () => { done.push(move as Move); turn([move as Move], 260); };
  at('turns').append(button);
}
at('keep').onclick = () => {
  keepsTurning = !keepsTurning;
  at('keep').setAttribute('aria-pressed', String(keepsTurning));
  if (keepsTurning && !isTurning) next();
};
at('solve').onclick = () => { keepsTurning = false; at('keep').setAttribute('aria-pressed', 'false'); waiting = []; const back = inverse(done); done = []; turn(back.length > 60 ? [] : back, 110); if (back.length > 60) { view.setState(SOLVED); isTurning = false; } };
/** Closer than in the app, because a phone is narrow. */
const CLOSE: Angle = { ...DEFAULT_ANGLE, distance: 8.6 };
view.setAngle(CLOSE);
at('angle').onclick = () => view.setAngle(CLOSE);
at('light').onclick = () => { const isLight = page.dataset.theme !== 'light'; page.dataset.theme = isLight ? 'light' : 'dark'; at('light').textContent = isLight ? 'Dark' : 'Light'; };

// Two fingers zoom, which only phones need.
const fingers = new Map<number, [number, number]>();
let apart = 0;
place.addEventListener('pointerdown', (e) => { fingers.set(e.pointerId, [e.clientX, e.clientY]); });
place.addEventListener('pointermove', (e) => {
  if (!fingers.has(e.pointerId)) return;
  fingers.set(e.pointerId, [e.clientX, e.clientY]);
  if (fingers.size !== 2) return;
  const [a, b] = [...fingers.values()];
  const now = Math.hypot(a[0] - b[0], a[1] - b[1]);
  if (!apart) apart = now;
  if (Math.abs(now - apart) > 14) { place.dispatchEvent(new WheelEvent('wheel', { deltaY: now > apart ? -1 : 1, cancelable: true })); apart = now; }
});
for (const name of ['pointerup', 'pointercancel']) place.addEventListener(name, (e) => { fingers.delete((e as PointerEvent).pointerId); apart = 0; });
use('glossy');
// For the checks and the comparison pictures.
Object.assign(window, { demo: { view, SOLVED, painters: { gloss: live, flat }, caseLook, use, setAngle: (a: Angle) => view.setAngle(a), usual: DEFAULT_ANGLE, setState: (s: CubeState) => view.setState(s) } });
