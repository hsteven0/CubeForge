// Which cube is drawn. There is one drawing by the graphics card for the whole app, and it moves along from page to page,
// because every new one would cost time and memory.

import { flatPainter } from './flatPainter.ts';
import { type GlossPainter, glossPainter } from './gloss/glossPainter.ts';
import type { Painter } from './painter.ts';
import type { StyleId } from './styles.ts';

/** After the graphics card has stopped this often, Classic stays until the app is opened again. */
const ENOUGH = 3;

let gloss: GlossPainter | null | undefined;
let stops = 0;
/** Whoever draws with the graphics card now, and how to tell it to choose again. */
let user: (() => void) | null = null;
/** Cubes that would rather have the graphics card, once it is back. */
const waiting = new Set<() => void>();
/** Whoever wants to know when `canDraw` changes. */
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());

function start(canvas?: HTMLCanvasElement): GlossPainter | null {
  const made = glossPainter(canvas);
  if (!made || canvas) return made;
  made.canvas.addEventListener('webglcontextlost', (e) => {
    // Without this it would never come back.
    e.preventDefault();
    gloss = null;
    stops++;
    const again = user;
    user = null;
    again?.();
    changed();
  });
  made.canvas.addEventListener('webglcontextrestored', () => {
    if (stops >= ENOUGH) return;
    gloss = start(made.canvas);
    for (const again of [...waiting]) again();
    changed();
  });
  return made;
}

/** Whether the graphics card can draw this style now. Otherwise the cube is Classic. */
export function canDraw(style: StyleId): boolean {
  if (style === 'classic') return true;
  if (gloss === undefined) gloss = start();
  return !!gloss?.prepare(style);
}
export function whenDrawingChanges(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** `again` is called when it's time to call this once more, because the graphics card stopped or came back. */
export function takePainter(again: () => void, style: StyleId): Painter {
  waiting.delete(again);
  if (style === 'classic') givePainterBack(again);
  else {
    const works = canDraw(style);
    if (gloss && works && (!user || user === again)) {
      user = again;
      return gloss;
    }
    waiting.add(again);
  }
  return flatPainter();
}

export function givePainterBack(again: () => void): void {
  waiting.delete(again);
  if (user === again) user = null;
}
