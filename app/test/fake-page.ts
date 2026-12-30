// Just enough of a page for the real CubeView and its marks to run in a test, one picture after the other, with a clock that only moves when it's told.
// Nothing is really drawn. What would be drawn over the cube is written down.
import type { CubeView as View } from '../src/cube3d/CubeView.ts';
import type { Marks } from '../src/cube3d/marks/marks.ts';
import type { MarksLayer as Layer } from '../src/cube3d/marks/MarksLayer.ts';

let clock = 1000;
let waiting = new Map<number, (time: number) => void>();
let last = 0;
/** What was put on a sheet since it was cleared: pictures with how strong they are, and where lines begin. */
export interface Drawn { images: number[]; starts: { x: number; y: number; alpha: number }[] }
const sheets = new WeakMap<object, Drawn>();

function context(canvas: object): object {
  const drawn: Drawn = { images: [], starts: [] };
  sheets.set(canvas, drawn);
  const saved: number[] = [];
  const own: Record<string, unknown> = {
    canvas, globalAlpha: 1,
    save: () => saved.push(own.globalAlpha as number), restore: () => { own.globalAlpha = saved.pop() ?? 1; },
    clearRect: () => { drawn.images = []; drawn.starts = []; },
    drawImage: () => drawn.images.push(own.globalAlpha as number),
    moveTo: (x: number, y: number) => drawn.starts.push({ x, y, alpha: own.globalAlpha as number }),
    createLinearGradient: () => ({ addColorStop: () => {} }), createRadialGradient: () => ({ addColorStop: () => {} }), measureText: () => ({ width: 10 }),
  };
  return new Proxy(own, { get: (all, name) => (name in all ? all[name as string] : () => {}), set: (all, name, value) => { all[name as string] = value; return true; } });
}
function element(): any {
  const its: any = { style: {}, className: '', width: 0, height: 0, clientWidth: 640, clientHeight: 390, dataset: {}, setAttribute() {}, append() {}, remove() {}, replaceChildren() {}, addEventListener() {}, removeEventListener() {}, toggleAttribute() {}, removeAttribute() {} };
  its.getContext = () => its.sheet ??= context(its);
  return its;
}
Object.assign(globalThis, {
  window: { devicePixelRatio: 1, addEventListener() {} },
  document: { createElement: element, createElementNS: element, documentElement: element(), addEventListener() {} },
  getComputedStyle: () => ({ getPropertyValue: () => '#336699', fontFamily: 'x' }),
  matchMedia: () => ({ matches: false, addEventListener() {} }),
  ResizeObserver: class { observe() {} disconnect() {} },
  requestAnimationFrame: (work: (time: number) => void) => { waiting.set(++last, work); return last; },
  cancelAnimationFrame: (id: number) => waiting.delete(id),
});
performance.now = () => clock;

const { CubeView } = await import('../src/cube3d/CubeView.ts');
const { MarksLayer } = await import('../src/cube3d/marks/MarksLayer.ts');

/** The next picture, so many ms later. Everything that waits for it runs in the order it asked. */
export function picture(ms = 1000 / 60): void {
  clock += ms;
  const now = waiting;
  waiting = new Map();
  for (const work of now.values()) work(clock);
}
export const later = (ms: number, work: () => void): (() => void) => {
  const at = clock + ms;
  let isOff = false;
  const look = () => { if (isOff) return; if (clock >= at) work(); else requestAnimationFrame(look); };
  requestAnimationFrame(look);
  return () => { isOff = true; };
};

/** What a picture showed: a turn or not, the marks it was drawn with, and how much of the arrow of glass there was. */
export interface Seen { isTurning: boolean; marks: Marks; arrow: number }
/** `atPicture` is called while the picture is made. */
export function makeCube(atPicture: () => void = () => {}): { cube: View; marks: Layer; seen: Seen; drawn: () => Drawn } {
  const seen = { isTurning: false, arrow: 0 } as Seen;
  const painter = { canvas: element(), paint: (scene: { turn: unknown }) => { seen.isTurning = scene.turn !== null; } };
  const cube = new CubeView(element(), { style: 'glossy' } as never, (() => painter) as never);
  const marks = new MarksLayer();
  const draw = marks.draw.bind(marks);
  marks.draw = (scene) => {
    const its = marks as unknown as { marks: Marks; last: { drawn: number } };
    const isMoving = draw(scene);
    atPicture();
    seen.marks = its.marks;
    seen.arrow = its.last.drawn;
    return isMoving;
  };
  cube.addLayer(marks);
  return { cube, marks, seen, drawn: () => sheets.get(marks.canvas)! };
}
