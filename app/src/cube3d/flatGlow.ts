// The glow of the graphics card, for the cube on a plain canvas: made of shadows, because Safari has no filters for a canvas.
// The numbers come from design\mockup.html.

import type { Camera } from './camera.ts';
import { drawCube } from './draw.ts';
import type { Scene } from './painter.ts';

/** How wide and how strong the light and the line are, as shadows of the pieces. Sizes are parts of a piece. A pulse makes them smaller and weaker. */
const shadows = (pulse: number) => [{ size: 0.12 + 0.14 * pulse, strength: 0.35 + 0.55 * pulse, times: 1 }, { size: 0.05, strength: 0.5 + 0.4 * pulse, times: 1 }, { size: 0.02, strength: 1, times: 3 }];
/** The covered part: how much of it shows, and how dark each side is. They are about equally dark, and none is bright. */
const BLOCK = { strength: 0.86, shades: [0.5, 0.39, 0.28] };

const canvas = () => document.createElement('canvas').getContext('2d')!;
type Points = (readonly [x: number, y: number])[];

export function flatGlow(): (g: CanvasRenderingContext2D, scene: Scene, camera: Camera, density: number, unit: number) => void {
  /** What can be seen of the glowing pieces, as strong as they glow, and the same at full strength. And one to work on. */
  const [seen, whole, work] = [canvas(), canvas(), canvas()];
  const path = (c: CanvasRenderingContext2D, points: Points) => {
    c.beginPath();
    points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    c.closePath();
  };
  return (g, scene, camera, density, unit) => {
    const { width, height } = g.canvas;
    const color = `rgb(${scene.highlight.join(',')})`;
    for (const c of [seen, whole, work]) {
      Object.assign(c.canvas, { width, height });
      c.setTransform(density, 0, 0, density, 0, 0);
    }
    Object.assign(work, { fillStyle: color, strokeStyle: color, lineJoin: 'round', lineWidth: 2 });
    drawCube(g, scene, camera, {
      side(points, strength) {
        for (const c of [seen, whole]) {
          // Whatever is in front takes it away again.
          c.globalCompositeOperation = strength ? 'source-over' : 'destination-out';
          c.globalAlpha = c === seen && strength ? strength : 1;
          c.fillStyle = 'white';
          path(c, points);
          c.fill();
          c.globalAlpha = 1;
        }
      },
      block(sides, strength) {
        for (const { points, axis } of sides) {
          path(work, points);
          const paint = (how: GlobalCompositeOperation, alpha: number, fill = color) => {
            work.globalCompositeOperation = how;
            work.globalAlpha = alpha;
            work.fillStyle = fill;
            work.fill();
          };
          paint('destination-out', 1);
          paint('source-over', strength * BLOCK.strength);
          paint('source-atop', BLOCK.shades[axis], 'black');
          work.globalCompositeOperation = 'source-over';
          work.globalAlpha = strength;
          work.stroke();
        }
      },
    });
    const put = () => {
      g.save();
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.drawImage(work.canvas, 0, 0);
      g.restore();
    };
    for (const c of [seen, whole, work]) c.setTransform(1, 0, 0, 1, 0, 0);
    work.globalAlpha = 1;
    work.globalCompositeOperation = 'destination-out';
    work.drawImage(whole.canvas, 0, 0);
    put();

    // Only the shadows: the pieces themselves are far outside of the picture.
    work.canvas.width = width;
    work.shadowColor = 'white';
    work.shadowOffsetX = 2 * width;
    for (const { size, strength, times } of shadows(scene.pulse)) {
      work.globalAlpha = strength;
      work.shadowBlur = 2 * size * unit * density;
      for (let i = 0; i < times; i++) work.drawImage(seen.canvas, -2 * width, 0);
    }
    Object.assign(work, { shadowColor: 'transparent', shadowOffsetX: 0, shadowBlur: 0, globalAlpha: 1, globalCompositeOperation: 'source-in', fillStyle: color });
    work.fillRect(0, 0, width, height);
    work.globalCompositeOperation = 'destination-out';
    work.drawImage(whole.canvas, 0, 0);
    put();
  };
}
