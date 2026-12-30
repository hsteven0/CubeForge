import { type RefObject, useLayoutEffect } from 'react';
import { DEFAULT_ANGLE, fittingZoom, type Rotation } from '../../cube3d/camera.ts';
import type { CubeView } from '../../cube3d/CubeView.ts';
import type { MarksLayer } from '../../cube3d/marks/MarksLayer.ts';
import { between } from '../../smart/hold.ts';

/** How far the live cube was from the way it's held in the guide when the steps began, and where it was on screen, if it was there. */
export interface Arrival { rotation: Rotation | null; box: DOMRect | null }

/** In ms. */
const TAKES = 900;
const STRAIGHT: Rotation = { w: 1, x: 0, y: 0, z: 0 };
const softly = (t: number) => t * t * (3 - 2 * t);

/** The cube glides from there to its place in the guide. The arrows and frames come once it's there. */
export function useArrival(view: RefObject<CubeView | null>, marks: RefObject<MarksLayer | null>, arrival: Arrival | null): void {
  useLayoutEffect(() => {
    const cube = view.current;
    const sheet = marks.current?.canvas;
    const place = sheet?.parentElement;
    if (!arrival || !cube || !sheet || !place || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const { rotation } = arrival;
    const now = place.getBoundingClientRect();
    const box = arrival.box ?? now;
    const [x, y] = [box.x + box.width / 2 - now.x - now.width / 2, box.y + box.height / 2 - now.y - now.height / 2];
    const size = fittingZoom(box.width, box.height) / fittingZoom(now.width, now.height);
    const { pitch } = cube.seenFrom;
    if (pitch !== DEFAULT_ANGLE.pitch) {
      cube.setAngle(DEFAULT_ANGLE);
      cube.glide((part) => ({ pitch: DEFAULT_ANGLE.pitch + (pitch - DEFAULT_ANGLE.pitch) * softly(part) }), TAKES);
    }
    sheet.style.opacity = '0';
    let frame = 0;
    const start = performance.now();
    const stop = () => {
      cancelAnimationFrame(frame);
      cube.setRotation(null);
      place.style.transform = sheet.style.opacity = '';
    };
    const move = () => {
      const part = Math.min(1, (performance.now() - start) / TAKES);
      if (part === 1) return stop();
      const left = 1 - softly(part);
      cube.setRotation(between(rotation ?? STRAIGHT, STRAIGHT, 1 - left));
      place.style.transform = `translate(${x * left}px, ${y * left}px) scale(${1 + (size - 1) * left})`;
      frame = requestAnimationFrame(move);
    };
    move();
    return stop;
  }, [view, marks, arrival]);
}
