// Plays a celebration on a canvas over the whole window, and takes it away again afterwards. The same drawing as in design/mockup.html.

import { sharpness } from '../cube3d/sharpness.ts';
import { getTiming, whenTimingChanges } from '../timer/timing.ts';
import type { CelebrationId } from './names.ts';
import { type Piece, PIECES, type Stage } from './pieces.ts';

/** On the page, in pixels. */
export interface Place { left: number; right: number; top: number; bottom: number }

/** Everything a celebration needs to know about colors. */
export interface Colors extends Pick<Stage, 'accent' | 'cube' | 'fire' | 'own'> {
  isLightTheme: boolean;
  inside: string;
  silver: string;
  gold: string;
}

/** The same color, fully see-through. Fading to plain `transparent` passes through black, which shows on light. */
function faded(color: string): string {
  if (color === 'white') return 'hsl(0 0% 100% / 0)';
  return color.startsWith('#') ? `${color}00` : color.replace(')', ' / 0)').replaceAll(',', ' ');
}

/** Like "hsl(200 100% 65%)" as red, green and blue. */
function toRgb(hsl: string): number[] {
  const [hue, saturation, lightness] = hsl.match(/-?[\d.]+/g)!.map(Number);
  const a = saturation / 100 * Math.min(lightness / 100, 1 - lightness / 100);
  return [0, 8, 4].map((n) => {
    const k = ((n + hue / 30) % 12 + 12) % 12;
    return Math.round(255 * (lightness / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
  });
}

/**
 * Fireworks are made of light, which a light window swallows. There every color is deepened until it stands out, white turns into silver, and
 * yellow, which would go olive, into gold.
 */
export function deepened(color: string, { silver, gold }: Pick<Colors, 'silver' | 'gold'>): string {
  if (color === 'white') return silver;
  const parts = color.startsWith('hsl') ? toRgb(color) : color.startsWith('#') ? [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16)) : color.match(/[\d.]+/g)!.slice(0, 3).map(Number);
  const [highest, lowest] = [Math.max(...parts), Math.min(...parts)];
  if (highest - lowest < 40) return silver;
  if (parts[0] > parts[2] + 60 && parts[1] > parts[0] * 0.72 && parts[1] <= parts[0] * 1.05) return gold;
  const rich = parts.map((v) => highest - (highest - v) * Math.min(1.5, highest / (highest - lowest)));
  const light = (rich[0] * 0.2126 + rich[1] * 0.7152 + rich[2] * 0.0722) / 255;
  const k = Math.min(1, Math.max(0.76, 0.5 / light));
  return `rgb(${rich.map((v) => Math.round(Math.max(0, v) * k)).join(',')})`;
}

/** Where a piece is after `t` seconds. */
const across = (p: Piece, t: number) => p.x + p.vx * (p.drag ? (1 - Math.exp(-p.drag * t)) / p.drag : t);
const down = (p: Piece, t: number) => p.y + p.vy * (p.drag ? (1 - Math.exp(-p.drag * t)) / p.drag : t) + p.g * t * t / 2;
const ROUND = 7;

type Flying = Piece & { at: number; turn: number; tilt: number; r: number };

/** One soft dot for each color, drawn once. */
function softDots(isDeep: boolean): (color: string) => HTMLCanvasElement {
  const dots = new Map<string, HTMLCanvasElement>();
  return (color) => {
    const known = dots.get(color);
    if (known) return known;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const g = canvas.getContext('2d')!;
    const fill = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    fill.addColorStop(0, isDeep ? color : 'white');
    fill.addColorStop(0.18, color);
    fill.addColorStop(1, isDeep ? faded(color) : 'transparent');
    g.globalAlpha = 0.75;
    g.fillStyle = fill;
    g.fillRect(0, 0, 64, 64);
    dots.set(color, canvas);
    return canvas;
  };
}

/** Draws the pieces as they are after `now` seconds. */
function painter(g: CanvasRenderingContext2D, pieces: readonly Flying[], { W, H, isShining, isDeep, inside }: { W: number; H: number; isShining: boolean; isDeep: boolean; inside: string }) {
  const softDot = softDots(isDeep);
  g.lineCap = 'round';
  return (now: number) => {
    for (const p of pieces) {
      const t = now - p.at;
      if (t < 0 || t > p.life) continue;
      const u = t / p.life;
      const [x, y] = [across(p, t), down(p, t)];
      const s = p.s * (p.shrink ? 1 - u * p.shrink : 1);
      g.globalAlpha = p.shrink === 1 ? 1 : Math.min(1, (1 - u) * 2.5);
      g.globalCompositeOperation = isShining && !p.plain && !isDeep ? 'lighter' : 'source-over';
      g.fillStyle = g.strokeStyle = p.cc && u > 0.42 ? p.cc : p.c;
      switch (p.shape) {
        case 'line': {
          // The last moments of its way, thinner towards the end.
          const n = p.dots ? 7 : 4;
          for (let i = 0; i < n; i++) {
            const a = Math.max(0, t - p.len! * i / n);
            const b = Math.max(0, t - p.len! * (i + 1) / n);
            if (p.dots) {
              g.beginPath();
              g.arc(across(p, a), down(p, a), 1.5, 0, ROUND);
              g.fill();
              continue;
            }
            g.lineWidth = s * (1 - i / n * 0.75);
            g.globalAlpha = Math.min(1, (1 - u) * 2) * (1 - i / n * 0.8);
            g.beginPath();
            g.moveTo(across(p, a), down(p, a));
            g.lineTo(across(p, b), down(p, b));
            g.stroke();
          }
          break;
        }
        case 'glow':
          g.drawImage(softDot(p.c), x - s / 2, y - s / 2, s, s);
          break;
        case 'spark':
          g.globalAlpha = (1 - u) * (Math.sin(p.r * 9 + t * 38) > -0.35 ? 1 : 0.15);
          g.fillRect(x - s / 2, y - s / 2, s, s);
          break;
        case 'sky': {
          // The sky lights up in the color of the burst.
          const fill = g.createRadialGradient(x, y, 0, x, y, s);
          fill.addColorStop(0, p.c);
          fill.addColorStop(1, isDeep ? faded(p.c) : 'transparent');
          g.globalAlpha = 0.17 * (1 - u) ** 2;
          g.fillStyle = fill;
          g.fillRect(0, 0, W, H);
          break;
        }
        case 'ring':
          g.globalAlpha = (1 - u) * 0.6;
          g.lineWidth = 5 * (1 - u) + 0.5;
          g.beginPath();
          g.arc(x, y, 20 + s * (1 - (1 - u) ** 3), 0, ROUND);
          g.stroke();
          break;
        case 'ribbon': {
          const at = (j: number) => [x + Math.sin(p.ph! + t * 3.2 + j * 0.42) * p.amp!, y - j * 7] as const;
          for (let i = 0; i < 16; i++) {
            const w = Math.cos(p.ph! + t * 5 + i * 0.38);
            g.strokeStyle = w > 0 ? p.c : p.c2!;
            g.lineWidth = Math.max(1, Math.abs(w) * s * Math.sin((i + 1) / 17 * Math.PI) ** 0.5);
            g.beginPath();
            g.moveTo(...at(i));
            g.lineTo(...at(i + 1));
            g.stroke();
          }
          break;
        }
        case 'cone': {
          // It swells for a moment when it pops.
          const z = 1 + 0.22 * Math.sin(Math.min(1, t / 0.22) * Math.PI);
          g.save();
          g.translate(x, y);
          g.rotate(0.66);
          g.scale(2 - z, z);
          const fill = g.createLinearGradient(-12, 0, 12, 0);
          fill.addColorStop(0, p.c);
          fill.addColorStop(1, p.c2!);
          g.fillStyle = fill;
          g.beginPath();
          g.moveTo(0, s * 0.62);
          g.lineTo(-s * 0.3, -s * 0.38);
          g.quadraticCurveTo(0, -s * 0.52, s * 0.3, -s * 0.38);
          g.closePath();
          g.fill();
          g.fillStyle = inside;
          g.beginPath();
          g.ellipse(0, -s * 0.39, s * 0.3, s * 0.09, 0, 0, ROUND);
          g.fill();
          g.restore();
          break;
        }
        default:
          if (p.c0 && u < 0.12) g.fillStyle = p.c0;
          g.save();
          g.translate(x, y);
          g.rotate(p.r + p.turn * t);
          if (p.tilt) g.scale(1, Math.cos(p.r + p.tilt * t));
          g.beginPath();
          if (p.shape === 'dot') g.arc(0, 0, Math.max(0, s / 2), 0, ROUND);
          else if (p.shape === 'paper') g.rect(-s / 2, -s * 0.28, s, s * 0.56);
          else g.roundRect(-s / 2, -s / 2, s, s, s * 0.24);
          g.fill();
          g.restore();
      }
    }
  };
}

let stop: (() => void) | null = null;
/** Ends the one that is playing, right away. */
export const stopCelebration = () => stop?.();

/** Whether Windows or the browser is set to show fewer animations. Then only the text shows. */
export const wantsLessMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function playCelebration(id: CelebrationId, from: Place, colors: Colors): void {
  stopCelebration();
  if (wantsLessMotion() || getTiming()) return;
  const [W, H] = [window.innerWidth, window.innerHeight];
  const canvas = document.createElement('canvas');
  const density = Math.min(2, Math.max(1, devicePixelRatio || 1));
  Object.assign(canvas, { className: 'celebration', width: W * density, height: H * density, ariaHidden: 'true' });
  canvas.style.cssText = `width: ${W}px; height: ${H}px`;
  const g = canvas.getContext('2d');
  if (!g) return;
  document.body.append(canvas);

  const { make, isLight: isShining } = PIECES[id];
  const isDeep = isShining && colors.isLightTheme;
  const deep = (color: string) => deepened(color, colors);
  const pieces = make({ W, H, x: (from.left + from.right) / 2, y: (from.top + from.bottom) / 2, w: (from.right - from.left) / 2, ...colors }).map((p): Flying => ({
    at: 0, turn: 0, tilt: 0, ...p,
    // The flash of a shell stays as bright as it is.
    ...(isDeep && !(p.shape === 'glow' && p.life < 0.3) && { c: deep(p.c), ...(p.cc && { cc: deep(p.cc) }), ...(p.c0 && { c0: deep(p.c0) }), ...(p.c2 && { c2: deep(p.c2) }) }),
    r: p.flat ? 0 : Math.random() * 6.283,
  }));
  const end = Math.max(...pieces.map((p) => p.at + p.life));
  const paint = painter(g, pieces, { W, H, isShining, isDeep, inside: colors.inside });
  const start = performance.now();
  let frame = 0;
  const draw = () => {
    const now = (performance.now() - start) / 1000;
    g.setTransform(density, 0, 0, density, 0, 0);
    g.globalAlpha = 1;
    g.clearRect(0, 0, W, H);
    if (now > end) {
      stopCelebration();
      return;
    }
    frame = requestAnimationFrame(draw);
    paint(now);
  };
  // The next solve or inspection has the window for itself.
  const stopWatching = whenTimingChanges(() => { if (getTiming()) stopCelebration(); });
  // It makes the graphics card slower for a moment, which says nothing about the cube.
  sharpness.pause(true);
  stop = () => {
    stop = null;
    cancelAnimationFrame(frame);
    stopWatching();
    canvas.remove();
    // Its memory goes back now, and not only when the browser gets to it.
    canvas.width = canvas.height = 0;
    sharpness.pause(false);
  };
  draw();
}
