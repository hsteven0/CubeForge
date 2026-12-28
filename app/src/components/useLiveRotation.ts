import { type RefObject, useLayoutEffect } from 'react';
import type { CubeView } from '../cube3d/CubeView.ts';
import { smartCube } from '../state/smartCube.ts';

/** Turns the cube on screen the way the real one is held. It only draws while something moves. */
export function useLiveRotation(view: RefObject<CubeView | null>, active: boolean): void {
  useLayoutEffect(() => {
    if (!active) {
      view.current?.setRotation(null);
      return;
    }
    let frame = 0;
    const glide = () => {
      frame = 0;
      view.current?.setRotation(smartCube.rotation());
      if (smartCube.isGliding()) frame = requestAnimationFrame(glide);
    };
    const start = () => { frame ||= requestAnimationFrame(glide); };
    start();
    const stops = [smartCube.on('sample', start), smartCube.on('jump', start)];
    return () => {
      cancelAnimationFrame(frame);
      stops.forEach((s) => s());
    };
  }, [view, active]);
}
