// Paints a cube on a canvas: black pieces with raised stickers, farthest parts first.

import { pieceAt } from '../cube/cube.ts';
import type { Face, Vec } from '../cube/geometry.ts';
import { PLACES, rotate } from '../cube/geometry.ts';
import { add, type Camera, dot, times, timesBack } from './camera.ts';
import { litBy, type Rgb, type Scene, turnedBy } from './painter.ts';

const SPACING = 0.88; // between the centers of two pieces
const PIECE = 0.452; // half the width of a piece
const STICKER = 0.33; // half the width of a sticker
const BASE = 0.45; // how far a side is from the center of its piece
const TOP = 0.48; // the same for the face of a sticker, which is slightly raised

const CORNERS = [[1, 1], [1, -1], [-1, -1], [-1, 1]] as const;
const css = ([r, g, b]: Rgb, shade: number) => `rgb(${Math.trunc(r * shade)},${Math.trunc(g * shade)},${Math.trunc(b * shade)})`;
const stickerAt = new Map(PLACES.map(({ cubie, normal }, i) => [`${cubie}/${normal}`, i]));

/** For the glow around some pieces: what of them can be seen, and where their blocks are, the farthest ones first. */
export interface Outlines {
  /** One side of a piece as it's drawn, so also what covers others. `strength` is 0 for a piece that doesn't glow. */
  side: (points: (readonly [x: number, y: number])[], strength: number) => void;
  /** The sides of a glowing piece that face you, whatever is in front of them. */
  block: (sides: { points: (readonly [x: number, y: number])[]; axis: number }[], strength: number) => void;
}
/** Half the width of a side for the glow, and of a block. */
const LIT = { side: 0.46, block: 0.44 };

export function drawCube(g: CanvasRenderingContext2D, scene: Scene, { eye, project }: Camera, outlines?: Outlines): void {
  const { state, turn, rotation, colors, shows, hidden, body } = scene;
  const axis = turn?.axis ?? 0;
  const across = [(axis + 1) % 3, (axis + 2) % 3];
  const angle = turn ? turnedBy(turn) : 0;
  const eyeInCube = timesBack(rotation, eye);

  const fill = (points: readonly Vec[], color: string) => {
    g.beginPath();
    points.forEach((p, i) => {
      const [x, y] = project(p);
      if (i) g.lineTo(x, y);
      else g.moveTo(x, y);
    });
    g.closePath();
    g.fillStyle = color;
    g.fill();
  };

  /** Farthest from the eye first. For parallel slabs this order is always right. */
  const backToFront = (from: number) => [-1, 0, 1].sort((a, b) => Math.abs(b * SPACING - from) - Math.abs(a * SPACING - from));

  for (const layer of backToFront(eyeInCube[axis])) {
    const moving = !!turn && turn.layers.includes(layer);
    const place = (v: Vec) => times(rotation, moving ? rotate(v, axis, angle) : v);
    // The eye as this layer sees it, so its own pieces can be ordered as if it never turned.
    const near = moving ? rotate(eyeInCube, axis, -angle) : eyeInCube;

    for (const p of backToFront(near[across[0]])) for (const q of backToFront(near[across[1]])) {
      const cubie: [number, number, number] = [0, 0, 0];
      cubie[axis] = layer;
      cubie[across[0]] = p;
      cubie[across[1]] = q;
      const center = place([cubie[0] * SPACING, cubie[1] * SPACING, cubie[2] * SPACING]);
      const letters = outlines && pieceAt(state, cubie);
      const strength = letters ? litBy(scene, letters) : 0;
      const block: Parameters<Outlines['block']>[0] = [];

      for (let i = 0; i < 3; i++) for (const sign of [1, -1]) {
        const outside = cubie[i] === sign;
        if (strength) {
          const [n, u, v] = [i, (i + 1) % 3, (i + 2) % 3].map((k) => place([0, 1, 2].map((m) => Number(m === k)) as unknown as Vec));
          const at = (a: number, b: number) => add(add(add(center, n, sign * LIT.block), u, a * LIT.block), v, b * LIT.block);
          const faces = dot(n, add(eye, add(center, n, sign * LIT.block), -1)) * sign > 0;
          // A center is only a flat tile where its sticker is, and only while that can't be seen.
          if (letters!.length > 1 ? faces : outside && !faces) block.push({ points: CORNERS.map(([a, b]) => project(at(a, b))), axis: i });
        }
        // Sides that touch another piece only show between a turning layer and the rest.
        if (!outside && (i !== axis || !turn)) continue;
        const normalHome: [number, number, number] = [0, 0, 0];
        const uHome: [number, number, number] = [0, 0, 0];
        const vHome: [number, number, number] = [0, 0, 0];
        normalHome[i] = sign;
        uHome[(i + 1) % 3] = 1;
        vHome[(i + 2) % 3] = 1;
        const normal = place(normalHome);
        if (dot(normal, add(add(eye, center, -1), normal, -BASE)) <= 0) continue;
        const u = place(uHome);
        const v = place(vHome);
        const at = (a: number, b: number, half: number, out: number) =>
          add(add(add(center, normal, out), u, a * half), v, b * half);

        fill(CORNERS.map(([a, b]) => at(a, b, PIECE, BASE)), body);
        outlines?.side(CORNERS.map(([a, b]) => project(at(a, b, LIT.side, LIT.side))), strength);
        if (!outside) continue;

        const letter = state[stickerAt.get(`${cubie}/${normalHome}`)!] as Face;
        const color = shows(letter, pieceAt(state, cubie)) ? colors[letter] : hidden;
        CORNERS.forEach(([a, b], k) => {
          const [c, d] = CORNERS[(k + 1) % 4];
          const ma = (a + c) / 2;
          const mb = (b + d) / 2;
          const out = add(add([0, 0, 0], u, ma), v, mb);
          if (dot(out, add(eye, at(ma, mb, STICKER, (BASE + TOP) / 2), -1)) > 0) {
            fill([at(a, b, STICKER, BASE), at(c, d, STICKER, BASE), at(c, d, STICKER, TOP), at(a, b, STICKER, TOP)], css(color, 0.62));
          }
        });
        // Sides facing up are a little darker, so the shape stays readable.
        fill(CORNERS.map(([a, b]) => at(a, b, STICKER, TOP)), css(color, 0.83 + 0.17 * (1 - Math.max(0, normal[1]))));
      }
      if (block.length) outlines!.block(block, strength);
    }
  }
}
