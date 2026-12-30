import { type RefObject, useLayoutEffect } from 'react';
import type { CubeView } from '../cube3d/CubeView.ts';
import type { Fill } from '../playback/Player.ts';

/** Fills a tile along with the turn on screen. The tiles are in `box`, each with its number in `data-number`. This is written straight to the page, so nothing else has to be drawn again. */
export function useTileFill(box: RefObject<HTMLElement | null>, cube: RefObject<CubeView | null>, fill: Fill | null): void {
  useLayoutEffect(() => {
    const tile = fill && box.current?.querySelector<HTMLElement>(`[data-number="${fill.tile}"]`);
    if (!tile) return;
    const show = (part: number) => tile.style.setProperty('--filled', `${(fill.from + (fill.to - fill.from) * part).toFixed(1)}%`);
    show(0);
    const stop = cube.current?.watchTurn(show);
    return () => {
      stop?.();
      tile.style.removeProperty('--filled');
    };
  }, [box, cube, fill]);
}
