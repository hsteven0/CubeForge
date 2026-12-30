import { type PointerEvent, useContext, useLayoutEffect, useRef, useState } from 'react';
import { OpenPage } from '../pages/openPage.ts';
import { changeSettings, getApp, GUIDE_SIZES, useApp } from '../state/appStore.ts';
import { KeyMap } from './KeyMap.tsx';
import { switchKeyboard, useKeyboard, useReplaying } from './keyboard.ts';

/** Its size at 1. The styles have the width too. */
const WIDTH = 324;
const EDGE = 4;
/** From the edges of the window. The panels end one pixel sooner. */
const CORNER = 13;
/** Pulling less than this is only a click. */
const A_PULL = 4;

type Side = -1 | 0 | 1;
const EDGES: [Side, Side][] = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]];
interface Shown { left: number; top: number; size: number }

/** Which keys turn what, floating over the page. Drag it anywhere, pull an edge to resize it. */
export function KeyGuide({ below, raised = 0 }: { /** Height of the title bar. */ below: number; /** So much higher in the corner, where there are buttons below it. */ raised?: number }) {
  const on = useKeyboard();
  const replaying = useReplaying();
  const { shown } = useApp((s) => s.settings.guide);
  return on && shown && !replaying ? <Floating below={below} raised={raised} /> : null;
}

function Floating({ below, raised }: { below: number; raised: number }) {
  const { place, size } = useApp((s) => s.settings.guide);
  const openPage = useContext(OpenPage);
  const box = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(196);
  const [room, setRoom] = useState({ width: document.documentElement.clientWidth, height: document.documentElement.clientHeight });
  const [moving, setMoving] = useState<Shown | null>(null);
  const highest = below + 2 + (below ? 0 : EDGE - 2);
  useLayoutEffect(() => {
    setHeight(box.current!.offsetHeight);
    const update = () => setRoom({ width: document.documentElement.clientWidth, height: document.documentElement.clientHeight });
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [place]);

  /** Always completely inside the window, whatever was saved for a bigger one. */
  const inside = ({ left, top, size: wanted }: Shown): Shown => {
    const biggest = Math.min(GUIDE_SIZES.biggest, (room.width - 2 * EDGE) / WIDTH, (room.height - highest - EDGE) / height);
    const s = Math.max(GUIDE_SIZES.smallest, Math.min(biggest, wanted));
    return { size: s, left: Math.max(EDGE, Math.min(room.width - WIDTH * s - EDGE, left)), top: Math.max(highest, Math.min(room.height - height * s - EDGE, top)) };
  };
  const at = moving ?? (place && inside({ ...place, size }));

  const start = (e: PointerEvent<HTMLDivElement>, [x, y]: [Side, Side] | [] = []) => {
    if (e.button || (e.target as Element).closest('button')) return;
    e.preventDefault();
    e.stopPropagation();
    const from = box.current!.getBoundingClientRect();
    const [startX, startY] = [e.clientX, e.clientY];
    let last: Shown | null = null;
    const move = (m: globalThis.PointerEvent) => {
      const [dx, dy] = [m.clientX - startX, m.clientY - startY];
      if (!last && Math.hypot(dx, dy) < A_PULL) return;
      if (x === undefined || y === undefined) last = inside({ left: from.left + dx, top: from.top + dy, size: from.width / WIDTH });
      else {
        // In proportion, and the opposite side stays where it is.
        const wide = x ? (from.width + x * dx) / WIDTH : 0;
        const high = y ? (from.height + y * dy) / height : 0;
        const space = Math.min(x < 0 ? (from.right - EDGE) / WIDTH : (room.width - EDGE - from.left) / WIDTH, y < 0 ? (from.bottom - highest) / height : (room.height - EDGE - from.top) / height);
        const next = Math.max(GUIDE_SIZES.smallest, Math.min(GUIDE_SIZES.biggest, space, x && y ? Math.max(wide, high) : wide || high));
        last = inside({ size: next, left: x < 0 ? from.right - WIDTH * next : from.left, top: y < 0 ? from.bottom - height * next : from.top });
      }
      setMoving(last);
    };
    const stop = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
      setMoving(null);
      if (last) changeSettings({ guide: { shown: true, place: { left: Math.round(last.left), top: Math.round(last.top) }, size: Math.round(last.size * 1000) / 1000 } });
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
  };
  const reset = () => changeSettings({ guide: { shown: true, place: null, size: 1 } });

  return (
    <div ref={box} className={`key-guide ${moving ? 'moving' : ''}`} title="Drag to move, pull an edge to resize, right-click to reset"
      style={at ? { left: at.left, top: at.top, transform: `scale(${at.size})` } : { right: CORNER, bottom: CORNER + raised }}
      onPointerDown={start} onContextMenu={(e) => { e.preventDefault(); reset(); }}>
      <header>
        <svg width="10" height="14" viewBox="0 0 10 14" fill="var(--star)" aria-hidden="true"><path d="M1 1h3v3H1zM6 1h3v3H6zM1 5.5h3v3H1zM6 5.5h3v3H6zM1 10h3v3H1zM6 10h3v3H6z" /></svg>
        Keyboard
        <button className="toggle" role="switch" aria-checked="true" aria-label="Turn keyboard control off" onClick={switchKeyboard}><i /></button>
        <button className="icon-button" aria-label="Hide key guide" onClick={() => changeSettings({ guide: { ...getApp().settings.guide, shown: false } })}>×</button>
      </header>
      <KeyMap />
      <footer>
        <button onClick={() => openPage('settings', 'keyboard')}>Change keys</button>
        {place ? <button onClick={reset}>Reset</button> : <span>Drag to move or resize</span>}
      </footer>
      {EDGES.map(([x, y]) => (
        <div key={`${x}${y}`} className={`grip ${x && y ? (x === y ? 'nwse' : 'nesw') : x ? 'ew' : 'ns'} ${x ? (x < 0 ? 'left' : 'right') : ''} ${y ? (y < 0 ? 'top' : 'bottom') : ''}`}
          onPointerDown={(e) => start(e, [x, y])} />
      ))}
    </div>
  );
}
