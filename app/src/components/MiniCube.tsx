import { useLayoutEffect, useRef } from 'react';
import { HELD } from '../beginner/plan.ts';
import type { CubeState } from '../cube/cube.ts';
import { camera, STRAIGHT } from '../cube3d/camera.ts';
import { drawCube } from '../cube3d/draw.ts';
import { lookOf } from '../cube3d/look.ts';
import { useStickerColors } from '../state/appearance.ts';

const SIZE = 74;
const DENSITY = 2;

/** A small cube of beginner mode, seen from this height. `shows` has to stay the same function while nothing changes. */
export function MiniCube({ state, shows, pitch }: { state: CubeState; shows: (sticker: string, piece: string) => boolean; pitch: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const colors = useStickerColors();
  useLayoutEffect(() => {
    const context = canvas.current?.getContext('2d');
    if (!context) return;
    context.setTransform(DENSITY, 0, 0, DENSITY, 0, 0);
    context.clearRect(0, 0, SIZE, SIZE);
    drawCube(context, { lit: new Map(), pulse: 1, ...lookOf(HELD, shows), state, turn: null, rotation: STRAIGHT }, camera({ yaw: 45, pitch, distance: 9.4 }, SIZE, SIZE, SIZE * 1.75));
  }, [state, shows, pitch, colors]);
  return <canvas ref={canvas} className="mini-cube" width={SIZE * DENSITY} height={SIZE * DENSITY} aria-hidden="true" />;
}
