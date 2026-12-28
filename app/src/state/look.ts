import { type Color, COLORS } from '../cube/colors.ts';
import { STYLE_IDS, type StyleId } from '../cube3d/styles.ts';

export const THEMES = ['dark', 'light', 'system'] as const;
export type Theme = (typeof THEMES)[number];

/** Red and yellow are missing on purpose: red means +2, DNF or a wrong turn, and yellow is a warning. */
export const ACCENTS = {
  'neon-green': 'Neon green', lime: 'Lime', mint: 'Mint', emerald: 'Emerald', teal: 'Teal', sky: 'Sky', blue: 'Blue', purple: 'Purple', lavender: 'Lavender',
  magenta: 'Magenta', pink: 'Pink', rose: 'Rose',
} as const;
export type Accent = keyof typeof ACCENTS;
export const ACCENT_IDS = Object.keys(ACCENTS) as Accent[];

/** Standard, more contrast, or your own. Whatever they look like, their names stay. */
export const STICKERS = ['standard', 'contrast', 'own'] as const;
export type Stickers = (typeof STICKERS)[number];
/** Six hex digits for each color, in small letters. */
export type OwnColors = Readonly<Record<Color, string>>;

export function readOwnColors(saved: unknown): OwnColors | null {
  if (typeof saved !== 'object' || !saved) return null;
  const all = COLORS.map((c) => [c, (saved as Record<string, unknown>)[c]] as const);
  return all.every(([, value]) => typeof value === 'string' && /^#[0-9a-f]{6}$/.test(value)) ? (Object.fromEntries(all) as OwnColors) : null;
}

/** How many styles the row in Settings has. */
export const IN_ROW = 5;
/** Before anyone has used another one. */
const FIRST_ROW: readonly StyleId[] = ['glossy', 'matte', 'black', 'metal', 'underglow'];
/** The styles used last, the newest first. Always enough of them for the row. */
export const readUsedStyles = (saved: unknown): readonly StyleId[] =>
  [...new Set([...(Array.isArray(saved) ? saved.filter((s): s is StyleId => STYLE_IDS.includes(s as StyleId)) : []), ...FIRST_ROW])];
/** After staying with a style. */
export const usedNow = (style: StyleId, before: readonly StyleId[]): readonly StyleId[] => (before[0] === style ? before : [style, ...before.filter((s) => s !== style)]);
