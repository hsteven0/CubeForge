import { camera, viewOf } from './camera.ts';
import { drawCube } from './draw.ts';
import { flatGlow } from './flatGlow.ts';
import type { Painter } from './painter.ts';

/** Classic, the cube with flat stickers. It needs no graphics card, so it always works. */
export function flatPainter(): Painter {
  const canvas = document.createElement('canvas');
  /** Made the first time something glows. */
  let glow: ReturnType<typeof flatGlow> | undefined;
  return {
    canvas,
    paint(scene, angle, width, height, screen, sharpness = 1) {
      const density = Math.max(Math.min(1, screen), screen * sharpness);
      const context = canvas.getContext('2d');
      if (!context) return;
      const [wide, high] = [Math.round(width * density), Math.round(height * density)];
      if (canvas.width !== wide || canvas.height !== high) Object.assign(canvas, { width: wide, height: high });
      context.setTransform(density, 0, 0, density, 0, 0);
      context.clearRect(0, 0, width, height);
      const seen = camera(angle, width, height);
      if (scene.lit.size) (glow ??= flatGlow())(context, scene, seen, density, viewOf(angle, width, height).zoom / angle.distance);
      else drawCube(context, scene, seen);
    },
  };
}
