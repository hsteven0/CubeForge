// The shape of one piece: a box with rounded edges and corners, made of triangles.

/** Between the centers of two pieces. In most styles they touch, like in a real cube, and only their rounded edges leave a gap. */
export const SPACING = 0.909;
/** How many steps a rounded edge has, on each side of its middle. */
const STEPS = 5;

export interface Shape {
  /** x, y, z and the direction it points, for every corner of a triangle. */
  points: Float32Array;
  triangles: Uint16Array;
}

/** `half` is half its width, and `radius` how round its edges are. */
export function roundedBox(half: number, radius: number): Shape {
  const flat = half - radius;
  // Evenly around the edge, up to the middle of it, where the next side takes over.
  const bend = Array.from({ length: STEPS }, (_, i) => flat + radius * Math.tan((Math.PI / 4) * ((i + 1) / STEPS)));
  const line = [...bend.toReversed().map((v) => -v), -flat, flat, ...bend];
  const points: number[] = [];
  const triangles: number[] = [];
  const clamp = (v: number) => Math.max(-flat, Math.min(flat, v));
  for (let axis = 0; axis < 3; axis++) for (const sign of [1, -1]) {
    const first = points.length / 6;
    for (const a of line) for (const b of line) {
      const at = [0, 0, 0];
      at[axis] = sign * half;
      at[(axis + 1) % 3] = a;
      at[(axis + 2) % 3] = b;
      const inner = at.map(clamp);
      const out = at.map((v, i) => v - inner[i]);
      const length = Math.hypot(...out);
      const normal = out.map((v) => v / length);
      points.push(...inner.map((v, i) => v + normal[i] * radius), ...normal);
    }
    const n = line.length;
    for (let i = 0; i < n - 1; i++) for (let k = 0; k < n - 1; k++) {
      const [p, q, r, s] = [first + i * n + k, first + (i + 1) * n + k, first + (i + 1) * n + k + 1, first + i * n + k + 1];
      triangles.push(...(sign > 0 ? [p, q, r, p, r, s] : [p, r, q, p, s, r]));
    }
  }
  return { points: new Float32Array(points), triangles: new Uint16Array(triangles) };
}
