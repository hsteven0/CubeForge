// What the colors of a cube are called when someone chose their own. Pink stickers in the place of white are called pink.

import { oklab } from './alike.ts';
import { type Color, COLORS } from './colors.ts';

/** Six digits each, without the #. Several shades can have the same name. */
const SHADES: Record<string, string> = {
  White: 'ffffff f4f4f4 e8e4da', Yellow: 'ffd60a ebda26 fff176 e6c200', Red: 'e21e24 d70627 b71c1c ff3b30', Orange: 'ff7a00 ff8505 ff9f43 e65c00',
  Blue: '145cf0 143fe1 0d2a8a 64a5ff', Green: '0ea450 00c853 1b5e20 7ed957', Pink: 'ff7fc8 ff4fa3 ffb3d4 e91e83', Purple: '8e44ff 6a1b9a b388ff 9c27b0',
  Turquoise: '1fd1c1 00a88c 5fe8dc 00838f', Brown: '7b4a21 a0693a 5d3714', Gray: '808080 a6a6a6 5c5c5c', Black: '000000 1c1c1c 2e2e2e',
};
const KNOWN = Object.entries(SHADES).flatMap(([name, list]) => list.split(' ').map((hex) => ({ name, at: oklab(`#${hex}`) })));

interface ColorWord {
  /** With a capital letter. */
  name: string;
  /** Which of its letters types it. */
  key: number;
}
export type ColorWords = Readonly<Record<Color, ColorWord>>;

const usual = Object.fromEntries(COLORS.map((c) => [c, { name: c, key: 0 }])) as ColorWords;

/** Null for the standard colors and the ones with more contrast, which have the usual names. */
export function wordsFor(own: Readonly<Record<Color, string>> | null): ColorWords {
  if (!own) return usual;
  const found = COLORS.map((color) => {
    const at = oklab(own[color]);
    const { name } = KNOWN.reduce((best, k) => { const far = Math.hypot(...k.at.map((v, i) => v - at[i])); return far < best.far ? { name: k.name, far } : best; }, { name: '', far: Infinity });
    return { color, name, light: at[0] };
  });
  const names = found.map(({ name, light }) => {
    const same = found.filter((f) => f.name === name).toSorted((a, b) => b.light - a.light);
    return same.length === 1 ? name : same.length === 2 ? `${same[0].light === light ? 'Light' : 'Dark'} ${name.toLowerCase()}` : null;
  });
  // With three of a kind no word would be clear, so they keep the names of their places.
  if (names.includes(null) || new Set(names).size < 6) return usual;
  const taken = new Set<string>();
  const words = new Map<Color, ColorWord>();
  // Whatever has its usual letter keeps it.
  const order = found.map((f, i) => ({ color: f.color, name: names[i]! })).toSorted((a, b) => Number(a.name !== a.color) - Number(b.name !== b.color));
  for (const { color, name } of order) {
    const key = Math.max(0, [...name].findIndex((letter) => letter !== ' ' && !taken.has(letter.toLowerCase())));
    taken.add(name[key].toLowerCase());
    words.set(color, { name, key });
  }
  return Object.fromEntries(words) as unknown as ColorWords;
}

const ALL = new RegExp(`\\b(${COLORS.join('|')})\\b(?! (?:cross|corners|face)\\b)`, 'gi');
/** The same sentence with the names of these colors. The steps keep theirs, like "white cross", because that's what everyone calls them. */
export function inWords(text: string, words: ColorWords): string {
  if (words === usual) return text;
  return text.replace(ALL, (word) => {
    const { name } = words[(word[0].toUpperCase() + word.slice(1).toLowerCase()) as Color];
    return word[0] === word[0].toLowerCase() ? name.toLowerCase() : name;
  });
}

/** "red, green and blue". */
export const listed = (list: readonly string[]) => (list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list.at(-1)}` : list[0]);
