// The cube styles. All but Classic are drawn by the same program on the graphics card, and each is only a list of numbers for it.
// Their colors are in src/theme/tokens.css. The numbers come from design/cube-styles/live.js.

import { SPACING } from './gloss/shape.ts';

/** In the order and the groups of the page with all styles. */
export const STYLE_GROUPS = {
  Smooth: { glossy: 'Glossy', matte: 'Matte', metal: 'Metal', pearl: 'Pearl', frosted: 'Frosted', jelly: 'Jelly' },
  'Black or white cube': { black: 'Black stickered', white: 'White stickered', tiles: 'Puffy tiles', carbon: 'Carbon', classic: 'Classic' },
  Special: { gold: 'Gold trim', silver: 'Silver trim', wood: 'Wood', glow: 'Glow', underglow: 'Underglow' },
} as const;
type Groups = typeof STYLE_GROUPS;
export type StyleId = { [G in keyof Groups]: keyof Groups[G] }[keyof Groups];
/** The ones the graphics card draws. */
export type LiveStyle = Exclude<StyleId, 'classic'>;
export const STYLE_NAMES = Object.assign({}, ...Object.values(STYLE_GROUPS)) as Record<StyleId, string>;
export const STYLE_IDS = Object.keys(STYLE_NAMES) as StyleId[];

/**
 * How a surface takes the light: how much it mirrors on its flat sides, how much of the lamps shows there, how sharp they are, how much of
 * a metal it is, and how much it mirrors at its edges.
 */
export type Material = readonly [mirror: number, lamps: number, sharpness: number, metal: number, edges: number];

export interface Style {
  /** Half the width of a piece, and how round its edges are. */
  half: number;
  radius: number;
  /** Half the width of a sticker, its corners, and how much it bulges. Without stickers the plastic itself has the color. */
  sticker: readonly [size: number, corner: number, bulge: number] | null;
  /** The surface with the color, and the rest of the piece. */
  color: Material;
  body: Material;
  pattern: 'none' | 'carbon' | 'wood';
  /** How much light the plastic lets through. */
  soft: number;
  /** How black the gaps are. */
  dark: number;
  /** The shimmer of pearl. */
  sheen: number;
  /** See-through plastic. */
  clear: number;
  /** How wide the bright ring of a sticker is. */
  ring: number;
  /** How bright everything is. */
  gain: number;
  /** The accent color shines out of the gaps. */
  shines: boolean;
}

export const GLOSSY: Style = {
  half: SPACING / 2, radius: 0.1414, sticker: null, color: [0.10, 0.10, 1, 0, 0.45], body: [0.08, 0.08, 0.7, 0, 0.4], pattern: 'none',
  soft: 0, dark: 0.96, sheen: 0, clear: 0, ring: 0, gain: 1, shines: false,
};
const TRIM: Material = [0.3, 0.7, 0.8, 1, 0.9];
const DIFFERENT: Record<LiveStyle, Partial<Style>> = {
  glossy: {},
  matte: { color: [0.03, 0.02, 0.12, 0, 0.05] },
  metal: { color: [0.10, 0.45, 0.30, 0.8, 0.8] },
  pearl: { radius: 0.18, color: [0.16, 0.12, 0.8, 0, 0.6], soft: 0.35, dark: 0.4, sheen: 0.38 },
  frosted: { radius: 0.173, color: [0.02, 0.02, 0.1, 0, 0.05], soft: 0.55, dark: 0.3 },
  jelly: { color: [0.14, 0.12, 1.2, 0, 0.6], soft: 0.7, dark: 0.3, clear: 1 },
  black: { radius: 0.064, sticker: [0.386, 0.082, 0.12], color: [0.06, 0.05, 0.4, 0, 0.2] },
  white: { radius: 0.064, sticker: [0.386, 0.082, 0.12], color: [0.06, 0.05, 0.4, 0, 0.2], dark: 0.75 },
  tiles: { radius: 0.118, sticker: [0.414, 0.125, 0.8] },
  carbon: { radius: 0.064, sticker: [0.409, 0.073, 0.12], color: [0.12, 0.08, 1, 0, 0.4], pattern: 'carbon' },
  gold: { radius: 0.064, sticker: [0.368, 0.091, 0.12], color: [0.08, 0.06, 0.7, 0, 0.3], body: TRIM, dark: 0.8 },
  silver: { radius: 0.064, sticker: [0.368, 0.091, 0.12], color: [0.08, 0.06, 0.7, 0, 0.3], body: TRIM, dark: 0.8 },
  wood: { radius: 0.091, color: [0.03, 0.03, 0.2, 0, 0.1], pattern: 'wood', dark: 0.9 },
  glow: { radius: 0.064, sticker: [0.400, 0.091, 0.05], color: [0.10, 0.06, 1, 0, 0.4], body: [0.10, 0.12, 1, 0, 0.45], ring: 0.05, gain: 0.55 },
  underglow: { half: 0.409, radius: 0.058, sticker: [0.355, 0.073, 0.12], color: [0.04, 0.03, 0.4, 0, 0.15], gain: 0.72, shines: true },
};
export const STYLES = Object.fromEntries(Object.entries(DIFFERENT).map(([id, numbers]) => [id, { ...GLOSSY, ...numbers }])) as Record<LiveStyle, Style>;
