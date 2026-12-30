// Theme, accent color, cube style and sticker colors. The page only carries their names, and tokens.css has the colors that go with
// them. Only the sticker colors someone picked are written on the page themselves.

import { useSyncExternalStore } from 'react';
import { type ColorWords, wordsFor } from '../cube/colorNames.ts';
import { type Color, COLORS } from '../cube/colors.ts';
import { colorVariable, sixDigits } from '../cube3d/look.ts';
import type { Platform } from '../platform/platform.ts';
import { getApp, type Settings, subscribe, useApp } from './appStore.ts';
import type { Accent, OwnColors, Theme } from './look.ts';

/** What public/first-look.js reads before anything is drawn. */
export const lookText = (theme: Theme, accent: Accent) => `${theme} ${accent}`;

const stickersText = ({ stickers, ownColors }: Settings) => (stickers === 'own' ? JSON.stringify(ownColors) : stickers);
const cubeText = (settings: Settings) => `${settings.cubeStyle} ${settings.accent} ${stickersText(settings)}`;

/** Whether the page is light now. */
let isLight = false;
const lightWatchers = new Set<() => void>();
const watchLight = (watcher: () => void) => {
  lightWatchers.add(watcher);
  return () => void lightWatchers.delete(watcher);
};

/** Changes whenever a cube on a canvas has to read its colors again. Ask for it wherever `caseLook` is used. */
export function useCubeColors(): string {
  const cube = useApp((s) => cubeText(s.settings));
  // A glow has another color on some cubes in light mode, and Windows can change that without any setting.
  return `${cube} ${useSyncExternalStore(watchLight, () => isLight)}`;
}
/** The same for the small pictures, which have no style. */
export const useStickerColors = () => useApp((s) => stickersText(s.settings));

let lastWords: { own: OwnColors | null; words: ColorWords } | null = null;
/** What the colors on screen are called. */
export function colorWords({ stickers, ownColors }: Settings = getApp().settings): ColorWords {
  const own = stickers === 'own' ? ownColors : null;
  if (!lastWords || lastWords.own !== own) lastWords = { own, words: wordsFor(own) };
  return lastWords.words;
}
export const useColorWords = (): ColorWords => useApp((s) => colorWords(s.settings));

/** The sticker colors on the page now, or the standard ones, each with six hex digits. */
export function stickerColors(kind: 'now' | 'standard' = 'now'): OwnColors {
  const values = getComputedStyle(document.documentElement);
  const read = (c: Color) => sixDigits(values.getPropertyValue(kind === 'now' ? colorVariable(c) : `--cube-standard-${c.toLowerCase()}`));
  return Object.fromEntries(COLORS.map((c) => [c, read(c)])) as OwnColors;
}

function showCube(page: HTMLElement, { cubeStyle, stickers, ownColors }: Settings): void {
  page.dataset.cubeStyle = cubeStyle;
  if (stickers === 'standard') delete page.dataset.stickers;
  else page.dataset.stickers = stickers;
  for (const color of COLORS) {
    if (stickers === 'own' && ownColors) page.style.setProperty(colorVariable(color), ownColors[color]);
    else page.style.removeProperty(colorVariable(color));
  }
}

/** Shows the chosen look, now and whenever it changes. Only colors change, so nothing on the page notices. */
export function startAppearance({ window: controls, rememberLook }: Platform): void {
  const page = document.documentElement;
  const isDeviceLight = matchMedia('(prefers-color-scheme: light)');
  let shown = '';
  let shownCube = '';
  const show = () => {
    const { settings } = getApp();
    const cube = cubeText(settings);
    if (cube !== shownCube) {
      shownCube = cube;
      showCube(page, settings);
    }
    const { theme, accent } = settings;
    isLight = theme === 'system' ? isDeviceLight.matches : theme === 'light';
    const now = `${lookText(theme, accent)} ${isLight}`;
    if (now === shown) return;
    shown = now;
    page.dataset.theme = isLight ? 'light' : 'dark';
    page.dataset.accent = accent;
    rememberLook(lookText(theme, accent));
    // The window itself shows for a moment when it gets bigger.
    controls?.matchTheme(isLight);
    lightWatchers.forEach((w) => w());
  };
  show();
  subscribe(show);
  isDeviceLight.addEventListener('change', show);
}
