import { type Color, type SideColors, sideColors } from '../cube/colors.ts';
import type { Face } from '../cube/geometry.ts';
import type { Look } from './CubeView.ts';
import type { Rgb } from './painter.ts';
import type { StyleId } from './styles.ts';

/** With six digits, because the website is built with short ones wherever they fit. */
export function sixDigits(color: string): string {
  const hex = color.trim().toLowerCase();
  return hex.length === 4 ? `#${[...hex.slice(1)].map((d) => d + d).join('')}` : hex;
}

export const colorVariable = (color: Color) => `--cube-${color.toLowerCase()}`;

/**
 * A canvas can't use CSS colors directly, so they are read from the same place. The page also carries the name of the cube style, next to
 * the theme and the accent.
 */
export function lookOf(colors: SideColors, shows: Look['shows']): Look {
  const page = document.documentElement;
  const values = getComputedStyle(page);
  const style = (page.dataset.cubeStyle ?? 'glossy') as StyleId;
  const rgb = (name: string): Rgb => {
    const hex = parseInt(sixDigits(values.getPropertyValue(name)).slice(1), 16);
    return [hex >> 16, (hex >> 8) & 255, hex & 255];
  };
  const all = (kind: string) => Object.fromEntries(Object.entries(colors).map(([face, color]) => [face, rgb(`--${kind}-${color.toLowerCase()}`)])) as Record<Face, Rgb>;
  // The colors of Glossy were measured in design/cube-style. The other styles have brighter ones, like in the mockup.
  const [kind, end] = style === 'glossy' || style === 'classic' ? ['plastic', ''] : ['plastic-bright', `-${style}`];
  return {
    style,
    colors: all('cube'),
    plastic: { ...all(kind), hidden: rgb(`--plastic-hidden${end}`), inside: rgb(`--plastic-inside${end}`) },
    glow: rgb('--accent'),
    // On light, the bright accent would hardly show next to white and silver plastic.
    highlight: rgb(page.dataset.theme === 'light' && (style === 'white' || style === 'silver') ? '--accent-on-light' : '--accent'),
    hidden: rgb('--cube-hidden'),
    body: values.getPropertyValue('--cube-body').trim(),
    shows,
  };
}

/** For the cube on a page: everything, or only the stickers that matter there. */
export const caseLook = (top: Color, front: Color, shows: Look['shows'] = () => true): Look => lookOf(sideColors(top, front), shows);
