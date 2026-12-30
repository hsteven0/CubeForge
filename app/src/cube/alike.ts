import { type Color, COLORS } from './colors.ts';

/** Closer together than this, two colors are hard to tell apart. Red and orange of a normal cube are about twice as far. */
const TOO_CLOSE = 0.1;

/** How far white text stands out from a color (WCAG), from 1 to 21. 4.5 is easy to read. */
export function whiteOn(hex: string): number {
  const [r, g, b] = linear(hex);
  return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05);
}
const linear = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));

/** A color as lightness and two directions, where the same distance looks about equally different everywhere (Oklab). `hex` has six digits. */
export function oklab(hex: string): number[] {
  const [r, g, b] = linear(hex);
  const l = Math.cbrt(0.41222 * r + 0.53633 * g + 0.05145 * b);
  const m = Math.cbrt(0.2119 * r + 0.6807 * g + 0.1074 * b);
  const s = Math.cbrt(0.0883 * r + 0.28172 * g + 0.62998 * b);
  return [0.21045 * l + 0.79362 * m - 0.00407 * s, 1.978 * l - 2.42859 * m + 0.45059 * s, 0.0259 * l + 0.07827 * m - 0.80868 * s];
}

/** The first two colors that look almost the same, if there are any. */
export function tooAlike(colors: Readonly<Record<Color, string>>): readonly [Color, Color] | null {
  const seen = COLORS.map((c) => [c, oklab(colors[c])] as const);
  for (const [i, [a, x]] of seen.entries()) for (const [b, y] of seen.slice(i + 1)) if (Math.hypot(...x.map((v, k) => v - y[k])) < TOO_CLOSE) return [a, b];
  return null;
}
