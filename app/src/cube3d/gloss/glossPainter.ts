// The cube with rounded pieces, drawn by the graphics card with WebGL, in every style but Classic.

import { pieceAt } from '../../cube/cube.ts';
import { type Face, PLACES, rotate, type Vec } from '../../cube/geometry.ts';
import { dot, timesBack, viewOf } from '../camera.ts';
import { litBy, type Painter, type Scene, turnedBy } from '../painter.ts';
import { GLOSSY, type LiveStyle, type Style, STYLES } from '../styles.ts';
import { glowPainter, LIGHT_REACH, type Lit, MOST_LIT } from './glow.ts';
import { fragment, numbersOf, VERTEX } from './shaders.ts';
import { roundedBox, SPACING } from './shape.ts';

const CELLS: Vec[] = [-1, 0, 1].flatMap((x) => [-1, 0, 1].flatMap((y) => [-1, 0, 1].map((z): Vec => [x, y, z]))).filter((c) => c.some((v) => v !== 0));
const STICKERS = new Map(PLACES.map(({ cubie, normal }, i) => [`${cubie}/${normal}`, i]));
/** Where to find the stickers of each piece along x, y and z, or nothing on the inside. */
const PLACES_OF = CELLS.map((cell) => [0, 1, 2].map((axis) => {
  const normal = [0, 0, 0];
  normal[axis] = cell[axis];
  return cell[axis] ? STICKERS.get(`${cell}/${normal}`)! : -1;
}));
/** The pieces in the order they are drawn. */
const ORDER = CELLS.map((_, i) => i);
/** cell, three colors and the filling. */
const NUMBERS = 3 + 4 * 3 + 4;
const LAYERS = 3;
/** On a screen with big pixels it's drawn twice as fine and made smaller, so the edges are smooth. */
const fineness = (density: number) => (density >= 2 ? density : Math.min(3, density * 2));
/** Less sharp never means fewer pixels than this for each one of the page. */
const COARSEST = 1;
/** How far the cube's farthest corner is from its middle, also in the middle of a turn. */
const reachOf = ({ half, radius }: Style) => Math.sqrt(3) * (SPACING + half - radius) + radius;
/** A center never moves, so it's a flat tile and never a block, and that only shows when its sticker can't be seen. `towards` is where you look from. */
function hiddenPart(cell: Vec, towards: Vec, distance: number): number {
  if (cell.filter(Boolean).length > 1) return 1;
  return 1 - Math.max(0, Math.min(1, (dot(cell, towards) - 1.4 / distance - 0.01) / 0.05));
}
/** What stays empty on this side of the cube, in steps, so that zooming doesn't need a new size every time. */
const STEP = 16;
const linear = (v: number) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
const empty = (size: number, needed: number) => Math.max(0, Math.floor((size - needed) / 2 / STEP) * STEP);
/** The three layers of the inside: how far they are apart, and half their size along the axis they turn around, and across. */
function insideOf({ half, radius, shines }: Style): { step: number; thick: (layer: number) => number; wide: number } {
  // With wide gaps you see it, so it's a cross that shines.
  if (shines) return { step: 0.946, thick: (layer) => (layer ? 0.35 : 0.40), wide: SPACING + half - 0.11 };
  // Otherwise it's just under the rounded edges, so you never look through the cube.
  const behind = radius * 0.75;
  return { step: 1, thick: () => half - behind, wide: SPACING + half - behind };
}

export interface GlossPainter extends Painter {
  /** Gets everything ready for a style. False when this graphics card can't draw it. */
  prepare(style: LiveStyle): boolean;
  /** Gives everything back to the graphics card. */
  dispose(): void;
}

/**
 * Null when there is no graphics card, or only a slow stand-in for one. With the `canvas` of an earlier one it starts again
 * there, after the graphics card had stopped.
 */
export function glossPainter(canvas = document.createElement('canvas')): GlossPainter | null {
  const context = canvas.getContext('webgl2', { alpha: true, antialias: true, depth: true, failIfMajorPerformanceCaveat: true });
  if (!context) return null;
  const gl: WebGL2RenderingContext = context;
  /** Null when it can't be made. The style is built in, or it's for all of them. */
  function makeProgram(style: Style | null) {
    const program = gl.createProgram();
    for (const [kind, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, fragment(style)]] as const) {
      const shader = gl.createShader(kind);
      if (!shader) return null;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      if (!gl.isContextLost()) console.warn('The cube could not be drawn:', gl.getProgramInfoLog(program), ...(gl.getAttachedShaders(program) ?? []).map((s) => gl.getShaderInfoLog(s)));
      return null;
    }
    const names = ['turned', 'moving', 'along', 'screen', 'studio', 'eye', 'body', 'glow'];
    if (!style) {
      const { floats, ...rest } = numbersOf(GLOSSY);
      names.push(...Object.keys(floats), ...Object.keys(rest));
    }
    return { program, at: Object.fromEntries(names.map((name) => [name, gl.getUniformLocation(program, name)])), given: null as Style | null };
  }
  type Program = NonNullable<ReturnType<typeof makeProgram>>;
  const glossy = makeProgram(GLOSSY);
  if (!glossy) {
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return null;
  }
  /** Made the first time another style is needed, because it takes a moment. */
  let others: Program | null | undefined;
  /** Made the first time something glows. */
  let glows: ReturnType<typeof glowPainter> | undefined;
  const programFor = (style: LiveStyle) => (style === 'glossy' ? glossy : (others = others === undefined ? makeProgram(null) : others));

  const pieces = new Float32Array((CELLS.length + LAYERS) * NUMBERS);
  const piecesBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, piecesBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, pieces.byteLength, gl.DYNAMIC_DRAW);
  /** The shape of a piece, once for each size. The styles only have a few. */
  const shapes = new Map<string, { corners: WebGLVertexArrayObject; count: number }>();
  function shapeFor({ half, radius }: Style) {
    const name = `${half}/${radius}`;
    const known = shapes.get(name);
    if (known) return known;
    const { points, triangles } = roundedBox(half, radius);
    const corners = gl.createVertexArray();
    gl.bindVertexArray(corners);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, points, gl.STATIC_DRAW);
    for (const i of [0, 1]) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 24, i * 12);
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, triangles, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, piecesBuffer);
    let offset = 0;
    for (const [i, size] of [[2, 3], [3, 4], [4, 4], [5, 4], [6, 4]]) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, size, gl.FLOAT, false, NUMBERS * 4, offset * 4);
      gl.vertexAttribDivisor(i, 1);
      offset += size;
    }
    const made = { corners, count: triangles.length };
    shapes.set(name, made);
    return made;
  }
  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.CULL_FACE);

  return {
    canvas,
    prepare: (style) => programFor(style) !== null,
    dispose: () => gl.getExtension('WEBGL_lose_context')?.loseContext(),
    paint({ state, turn, rotation, plastic, shows, style: id, glow, lit: strengths, highlight, pulse, isGentle }: Scene, angle, width, height, density, sharpness = 1) {
      if (gl.isContextLost() || id === 'classic') return;
      const drawn = programFor(id);
      if (!drawn) return;
      const { program, at } = drawn;
      const style = STYLES[id];
      const fine = Math.max(COARSEST, fineness(density) * sharpness);
      const { towards, right, up, distance, zoom } = viewOf(angle, width, height);
      // Only the square around the cube, in the middle of its place. The rest of a big window would only cost memory.
      const reach = reachOf(style);
      const unit = zoom / distance;
      const lit = CELLS.flatMap((cell): Lit[] => {
        const strength = strengths.size ? litBy({ lit: strengths, pulse, isGentle }, pieceAt(state, cell)) : 0;
        return strength ? [[...cell, strength, hiddenPart(cell, timesBack(rotation, towards), distance)]] : [];
      }).sort((a, b) => b[3] - a[3]).slice(0, MOST_LIT);
      // The light goes past the cube.
      const needed = 2 * zoom * reach / Math.sqrt(distance ** 2 - reach ** 2) + 4 + (lit.length ? 2 * LIGHT_REACH * unit : 0);
      const [left, top] = [empty(width, needed), empty(height, needed)];
      const [w, h] = [width - 2 * left, height - 2 * top];
      const [wide, high] = [Math.round(w * fine), Math.round(h * fine)];
      if (canvas.width !== wide || canvas.height !== high) Object.assign(canvas, { width: wide, height: high });
      Object.assign(canvas.style, { position: 'absolute', left: `${left}px`, top: `${top}px`, width: `${w}px`, height: `${h}px` });
      gl.viewport(0, 0, wide, high);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

      const axis = turn?.axis ?? 0;
      const by = turn ? turnedBy(turn) : 0;
      const [r, u, t] = [right, up, towards].map((v) => timesBack(rotation, v));
      // The nearest pieces first, so the ones they cover cost nothing.
      const nearness = CELLS.map((cell) => dot(turn?.layers.includes(cell[axis]) ? rotate(cell, axis, by) : cell, t));
      let k = 0;
      ORDER.sort((a, b) => nearness[b] - nearness[a]).forEach((i) => {
        const cell = CELLS[i];
        const piece = pieceAt(state, cell);
        pieces.set(cell, k);
        PLACES_OF[i].forEach((place, side) => {
          const letter = state[place] as Face | undefined;
          const color = letter && (shows(letter, piece) ? plastic[letter] : plastic.hidden);
          pieces.set(color ? [color[0] / 255, color[1] / 255, color[2] / 255, 1] : [0, 0, 0, 0], k + 3 + side * 4);
        });
        pieces.set([0, 0, 0, 0], k + 15);
        k += NUMBERS;
      });
      const { step, thick, wide: across } = insideOf(style);
      for (const layer of [-1, 0, 1]) {
        const cell = [0, 0, 0];
        cell[axis] = layer * step;
        const half = [across, across, across];
        half[axis] = thick(layer);
        pieces.set([...cell, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, ...half, 1], k);
        k += NUMBERS;
      }
      const { corners, count } = shapeFor(style);
      gl.useProgram(program);
      gl.bindVertexArray(corners);
      gl.bindBuffer(gl.ARRAY_BUFFER, piecesBuffer);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, pieces);
      if (drawn === others && drawn.given !== style) {
        drawn.given = style;
        const { floats, sticker, colorMaterial, bodyMaterial, pattern } = numbersOf(style);
        for (const [name, value] of Object.entries(floats)) gl.uniform1f(at[name], value);
        gl.uniform3fv(at.sticker, sticker);
        gl.uniform1fv(at.colorMaterial, colorMaterial);
        gl.uniform1fv(at.bodyMaterial, bodyMaterial);
        gl.uniform1i(at.pattern, pattern);
      }

      // Columns, the way the graphics card wants them.
      const turned = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].flatMap((v) => rotate(v as unknown as Vec, axis, by));
      const moving = [-1, 0, 1].map((layer) => Number(turn?.layers.includes(layer) ?? false));
      const along = [0, 1, 2].map((i) => Number(i === axis));
      // The same as `project` in camera.ts, but seen from inside the cube. Near and far only sort what covers what.
      const [near, far] = [Math.max(0.5, distance - 4), distance + 4];
      const depth = (far + near) / (far - near);
      const screen = [0, 1, 2].flatMap((i) => [(2 * zoom * r[i]) / w, (2 * zoom * u[i]) / h, -t[i] * depth, -t[i]])
        .concat([0, 0, distance * depth - (2 * far * near) / (far - near), distance]);
      const place = (to: typeof at) => {
        gl.uniformMatrix3fv(to.turned, false, turned);
        gl.uniform3fv(to.moving, moving);
        gl.uniform3fv(to.along, along);
        gl.uniformMatrix4fv(to.screen, false, screen);
      };
      place(at);
      gl.uniformMatrix3fv(at.studio, false, [0, 1, 2].flatMap((i) => [r[i], u[i], t[i]]));
      gl.uniform3fv(at.body, plastic.inside.map((v) => v / 255));
      gl.uniform3fv(at.glow, glow.map(linear));
      gl.uniform3fv(at.eye, t.map((v) => v * distance));
      const draw = () => gl.drawElementsInstanced(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0, CELLS.length + LAYERS);
      draw();
      if (!lit.length) return;
      glows = glows === undefined ? glowPainter(gl) : glows;
      glows?.({ size: [wide, high], lit, color: highlight, pulse, unit: unit * fine, corners, draw, place });
    },
  };
}
