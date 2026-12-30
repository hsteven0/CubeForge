// The arrow of glass that shows a turn. It lies along the layer, on the two sides you can see, and is built from thin slices on top of each
// other: each one a little higher, narrower and brighter, so its sides are really there and look right from every angle.

import { turnOf } from '../../cube/cube.ts';
import { rotate, type Vec } from '../../cube/geometry.ts';
import type { Move } from '../../cube/notation.ts';
import { dot } from '../camera.ts';
import { drawPill } from './labels.ts';
import { crossed, type Point, type Space, trace, vecFrom, walker, withAlpha } from './space.ts';

interface Size {
  /** Half the width of the body, how round its end is, how high it is, how long the tip is and half its width. */
  body: number; round: number; high: number; tip: number; wide: number;
  /** So long it has to be for a tip of full size. */
  full: number;
  /** How see-through it is, and how thick its rim. */
  glass: number; rim: number;
}
/** For a layer, and a bigger one across the middle for the whole cube. The centers have to show through that one, because they say how the cube is held. */
const LAYER: Size = { body: 0.165, round: 0.035, high: 0.07, tip: 0.56, wide: 0.37, full: 0.75, glass: 0.46, rim: 0.042 };
const WHOLE: Size = { body: 0.565, round: 0.06, high: 0.1, tip: 1.05, wide: 0.98, full: 1.35, glass: 0.4, rim: 0.05 };
const SLICES = 10;
/** The curve around an edge of the cube. */
const BEND = 0.3;
/** When the layer starts to turn, the arrow sticks to it and is gone after this many radians, before it would get to a side you can't see. */
const GONE_AFTER = 0.56;

/** Two sheets to draw on, once for the whole app. */
let sheets: { arrow: CanvasRenderingContext2D; shadow: CanvasRenderingContext2D } | null = null;
let onSheets = '';
const sheet = () => document.createElement('canvas').getContext('2d')!;

/** Where the arrow of this turn begins and ends, from one side over the edge to the other. */
function pathOf({ towards, spacing, outside }: Space, axis: number, layer: number, quarters: number): Vec[] {
  const [b, c] = [(axis + 1) % 3, (axis + 2) % 3];
  const [toB, toC] = [Math.sign(towards[b]) || 1, Math.sign(towards[c]) || 1];
  const out = outside + 0.03;
  const at = (x: number, y: number) => vecFrom(axis, layer * spacing, x, y);
  const curve = Array.from({ length: 13 }, (_, i) => (i / 12) * (Math.PI / 2));
  const path = [at(toB * out, -toC * 0.62), ...curve.map((t) => at(toB * (out - BEND + BEND * Math.cos(t)), toC * (out - BEND + BEND * Math.sin(t)))), at(-toB * 0.62, toC * out)];
  const way = crossed(vecFrom(axis, quarters, 0, 0), vecFrom(axis, 0, toB, toC));
  return -way[b] * toB + way[c] * toC > 0 ? path : path.reverse();
}

/** `drawn` is how much of it is there, from 0 to 1. With `isGoing` it goes along with the turn on screen. */
export function drawGlassArrow(space: Space, move: Move, badge: string, { drawn, strength, isGoing }: { drawn: number; strength: number; isGoing: boolean }): void {
  const { g, colors, project, unit, density, turn, turned, width, height } = space;
  const { axis, layers, quarters } = turnOf(move);
  const size = layers.length === 3 ? WHOLE : LAYER;
  let path = pathOf(space, axis, layers.length === 3 ? 0 : layers[0], quarters);
  let alpha = strength;
  // It belongs to a turn that is over, or hasn't begun.
  if (isGoing && !turn) return;
  if (isGoing) {
    path = path.map((v) => rotate(v, axis, turned));
    alpha *= Math.max(0, 1 - Math.abs(turned) / GONE_AFTER);
  }
  if (alpha < 0.01) return;
  const { length, at } = walker(path);
  const end = drawn * length;
  if (end < 0.14) return;
  const across = vecFrom(axis, 1, 0, 0);

  const big = Math.min(1, end / size.full);
  const tip = size.tip * big;
  const wide = Math.max(size.body + 0.02, size.wide * big);
  const { round, high } = size;
  const neck = end - tip;
  const half: [way: number, aside: number][] = [[round, 0]];
  for (let i = 0; i <= 34; i++) half.push([round + (Math.max(0.01, neck - round) * i) / 34, size.body]);
  half.push([neck, wide]);
  for (const f of [0.2, 0.4, 0.6, 0.8]) half.push([neck + (tip - round) * f, wide * (1 - f)]);
  half.push([end - round, 0]);
  /** Straight up from the cube, wherever the arrow bends. */
  const upAt = (way: number): Vec => {
    const [p, q, o] = [at(way - 0.03), at(way + 0.03), at(way)];
    const n = crossed([q[0] - p[0], q[1] - p[1], q[2] - p[2]], across);
    const scale = (dot(n, vecFrom(axis, 0, o[(axis + 1) % 3], o[(axis + 2) % 3])) < 0 ? -1 : 1) / (Math.hypot(...n) || 1);
    return [n[0] * scale, n[1] * scale, n[2] * scale];
  };
  const base = half.map(([way, aside]) => ({ on: at(way), up: upAt(way), aside }));
  const ring = (above: number): Point[] => {
    const side = (sign: number) => base.map(({ on, up, aside }) => project([0, 1, 2].map((i) => on[i] + across[i] * aside * sign + up[i] * above) as unknown as Vec));
    return [...side(1), ...side(-1).reverse()];
  };
  const [low, top] = [ring(0), ring(high)];

  // Its beginning fades out.
  const [tailFrom, tailTo] = [project(at(0)), project(at(Math.max(0.3, end * 0.55)))];
  const tail = (on: CanvasRenderingContext2D, rgb: readonly number[]) => {
    if (Math.hypot(tailFrom[0] - tailTo[0], tailFrom[1] - tailTo[1]) < unit * 0.04) return null;
    const fade = on.createLinearGradient(...tailFrom, ...tailTo);
    for (const [stop, a] of [[0, 0], [0.35, 0.22], [0.7, 0.72], [1, 1]]) fade.addColorStop(stop, withAlpha(rgb, a));
    return fade;
  };

  sheets ??= { arrow: sheet(), shadow: sheet() };
  const { arrow, shadow } = sheets;
  const [W, H] = [g.canvas.width, g.canvas.height];
  const [xs, ys] = [0, 1].map((i) => [...low, ...top].map((p) => p[i]));
  const room = unit * 0.7;
  const left = Math.max(0, Math.floor((Math.min(...xs) - room) * density));
  const upper = Math.max(0, Math.floor((Math.min(...ys) - room) * density));
  const box = [left, upper, Math.min(W, Math.ceil((Math.max(...xs) + room) * density)) - left, Math.min(H, Math.ceil((Math.max(...ys) + room) * density)) - upper] as const;
  if (box[2] < 1 || box[3] < 1) return;
  // The arrow didn't change since the last picture: use it again.
  const key = [move, end, width, height, density, unit, ...low[3], ...top[20]].join();
  if (key !== onSheets) {
    onSheets = key;
    for (const s of [arrow, shadow]) {
      if (s.canvas.width !== W || s.canvas.height !== H) Object.assign(s.canvas, { width: W, height: H });
      s.setTransform(1, 0, 0, 1, 0, 0);
      s.globalCompositeOperation = 'source-over';
      s.clearRect(0, 0, W, H);
    }
    arrow.setTransform(density, 0, 0, density, 0, 0);
    arrow.lineCap = arrow.lineJoin = 'round';
    for (let i = 0; i <= SLICES; i++) {
      const f = i / SLICES;
      const edge = round * Math.cos((f * Math.PI) / 2);
      const bright = f ** 1.6;
      arrow.fillStyle = arrow.strokeStyle = `rgb(${colors.glassLow.map((v, k) => Math.round(v + (colors.glassHigh[k] - v) * bright)).join(' ')})`;
      arrow.lineWidth = Math.max(0.01, edge * 2 * unit);
      trace(arrow, ring(0.012 + high * Math.sin((f * Math.PI) / 2)), true);
      arrow.fill();
      if (edge > 0.004) arrow.stroke();
    }
    const fade = tail(arrow, colors.shadow);
    if (fade) {
      arrow.globalCompositeOperation = 'destination-in';
      arrow.fillStyle = fade;
      arrow.fillRect(0, 0, W, H);
    }
    // The shadow only falls around it, because the inside is see-through.
    for (const [a, blur, down] of [[0.75, 0.12, 0.03], [0.5, 0.3, 0.07]]) {
      shadow.shadowColor = withAlpha(colors.shadow, a);
      shadow.shadowBlur = blur * unit * density;
      shadow.shadowOffsetY = down * unit * density;
      shadow.drawImage(arrow.canvas, ...box, ...box);
    }
    shadow.shadowColor = 'transparent';
    shadow.shadowBlur = shadow.shadowOffsetY = 0;
    shadow.globalCompositeOperation = 'destination-out';
    shadow.drawImage(arrow.canvas, ...box, ...box);
  }
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalAlpha = alpha;
  g.drawImage(shadow.canvas, ...box, ...box);
  g.globalAlpha = alpha * size.glass;
  g.drawImage(arrow.canvas, ...box, ...box);
  g.restore();
  g.save();
  g.globalAlpha = alpha;
  g.lineJoin = 'round';
  g.lineWidth = unit * size.rim;
  g.strokeStyle = tail(g, colors.glassHigh) ?? colors.line;
  trace(g, top, true);
  g.stroke();
  if (badge && drawn > 0.45) {
    const high_ = Math.max(10, unit * (size === WHOLE ? 0.19 : 0.21));
    g.globalAlpha = alpha * Math.min(1, (drawn - 0.45) * 6);
    drawPill(space, badge, project(at(length * 0.5)), high_, high_ * 1.35, high_ * 1.15);
  }
  g.restore();
}
