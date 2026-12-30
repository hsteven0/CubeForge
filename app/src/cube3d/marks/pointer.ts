// A mouse pointer that takes a layer along, for the film about turning.

import { alongLayer, type Space, trace, withAlpha } from './space.ts';
import type { Pointer } from './marks.ts';

const SHAPE = [[0, 0], [0, 17], [4, 13.4], [6.8, 19.6], [9.6, 18.3], [6.9, 12.3], [12.2, 12]] as const;

export function drawPointer(space: Space, { at, strength, away, holds }: Pointer): void {
  const { g, colors, unit, density, project } = space;
  if (strength <= 0) return;
  const layer = at.map((v) => Math.max(-1, Math.min(1, Math.round(v)))) as [number, number, number];
  const [x, y] = project(alongLayer(space, layer)(at));
  g.save();
  g.globalAlpha = strength;
  g.translate(x + away * unit * 0.8, y + away * unit * 0.9);
  if (holds) {
    g.beginPath();
    g.arc(0, 0, unit * 0.26, 0, 2 * Math.PI);
    g.fillStyle = withAlpha(colors.glassHigh, 0.35);
    g.fill();
    g.strokeStyle = colors.line;
    g.lineWidth = unit * 0.04;
    g.stroke();
  }
  g.scale(unit * 0.034, unit * 0.034);
  trace(g, SHAPE, true);
  g.lineJoin = 'round';
  g.shadowColor = withAlpha(colors.shadow, 0.67);
  g.shadowBlur = unit * 0.12 * density;
  g.strokeStyle = colors.edge;
  g.lineWidth = 2.6;
  g.stroke();
  g.shadowColor = 'transparent';
  g.fillStyle = colors.line;
  g.fill();
  g.restore();
}
