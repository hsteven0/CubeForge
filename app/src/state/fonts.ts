// The font: Archivo, another one from this computer, or one from a file. For the whole app, or only for the timer.

import { useSyncExternalStore } from 'react';
import { fontId, LIMITS, type SavedFont } from '../data/backupFile.ts';
import type { FontFiles } from '../platform/platform.ts';
import { changeSettings, getApp, type Settings, subscribe } from './appStore.ts';
import { type FontChoice, LONGEST_NAME } from './fontChoice.ts';

/** The fonts people often have. Where a browser doesn't say what is installed, these are tried one by one. */
const COMMON = ('Arial|Arial Black|Bahnschrift|Berlin Sans FB|Book Antiqua|Bookman Old Style|Calibri|Cambria|Candara|Cascadia Code|Cascadia Mono|Century Gothic|'
  + 'Century Schoolbook|Comic Sans MS|Consolas|Constantia|Corbel|Courier New|DejaVu Sans|DejaVu Serif|Ebrima|Fira Code|Franklin Gothic Medium|Futura|Gabriola|'
  + 'Garamond|Georgia|Gill Sans MT|Helvetica Neue|Impact|Ink Free|Inter|JetBrains Mono|Leelawadee UI|Liberation Sans|Liberation Serif|Lucida Console|'
  + 'Lucida Sans Unicode|Malgun Gothic|Menlo|Microsoft Sans Serif|Montserrat|Nirmala UI|Open Sans|Palatino Linotype|Poppins|Rockwell|Roboto|Segoe Print|'
  + 'Segoe Script|Segoe UI|Segoe UI Variable|Sitka Text|Source Code Pro|Sylfaen|Tahoma|Times New Roman|Trebuchet MS|Tw Cen MT|Ubuntu|Verdana|Yu Gothic').split('|');
/** Fonts for symbols, icons and emoji. A browser lists them too. */
const SYMBOLS = /symbol|dings|marlett|\bicons?\b|emoji|mdl2|\bassets\b|ornament|bookshelf|reference special|mt extra/i;

const quoted = (name: string) => `"${name.replace(/["\\]/g, '\\$&')}"`;
let pen: CanvasRenderingContext2D | null = null;
/** Whether text gets another width with this font than without it. Then it's here, and it has letters and digits. */
export function isHere(name: string): boolean {
  pen ??= document.createElement('canvas').getContext('2d')!;
  const width = (font: string) => {
    pen!.font = `600 100px ${font}`;
    return pen!.measureText('mmwRUF1234lli').width;
  };
  return ['monospace', 'serif'].some((other) => Math.abs(width(`${quoted(name)}, ${other}`) - width(other)) > 0.5);
}

let files: FontFiles;
let isGone = false;
const listeners = new Set<() => void>();
const setGone = (next: boolean) => {
  if (isGone === next) return;
  isGone = next;
  listeners.forEach((l) => l());
};
/** The chosen font can't be found any more, so everything is in Archivo. */
export const useFontIsGone = () => useSyncExternalStore((l) => { listeners.add(l); return () => void listeners.delete(l); }, () => isGone);

/** The names of the font files that are loaded. */
const loaded = new Map<string, string>();
async function load(id: string, bytes: ArrayBuffer): Promise<string> {
  const name = `file-${id}`;
  const face = await new FontFace(name, bytes, { weight: '100 900' }).load();
  document.fonts.add(face);
  if (!isHere(name)) {
    document.fonts.delete(face);
    throw new Error('It has no letters and digits.');
  }
  loaded.set(id, name);
  return name;
}

/** What the browser knows the chosen font by, or null when it's gone. */
async function find({ name, id }: FontChoice): Promise<string | null> {
  if (id === undefined) return isHere(name) ? name : null;
  try {
    return loaded.get(id) ?? (await load(id, await files.read(id)));
  } catch {
    return null;
  }
}

const VALUES = ['--font', '--font-adjust', '--font-tight', '--timer-font', '--timer-adjust', '--digit', '--digit-replay'] as const;
/** Every digit gets the room of the widest one, so a running timer never shakes. Measured as it will be on the page, in parts of its size. */
function widestDigit(place: string, className: string): number {
  const around = document.createElement('div');
  around.className = place;
  around.style.cssText = 'position: absolute; visibility: hidden; width: auto; white-space: nowrap';
  const line = document.createElement('div');
  line.className = className;
  line.append(...[...'0123456789'].map((digit) => Object.assign(document.createElement('span'), { textContent: digit })));
  around.append(line);
  document.body.append(around);
  const widest = Math.max(...[...line.children].map((d) => d.getBoundingClientRect().width)) / parseFloat(getComputedStyle(line).fontSize);
  around.remove();
  return widest;
}

/** What stands in the narrowest places. */
const TIGHT_TEXT = 'Learning 39 Known Connecting 6/12 known On my first turn';
/** Smaller than this nobody could read it any more. */
const SMALLEST = 0.68;
/** How much smaller text has to be to take as much room as Archivo does. */
function tightness(): number {
  const width = (className: string) => {
    const line = document.createElement('div');
    line.className = className;
    line.textContent = TIGHT_TEXT;
    line.style.cssText = 'position: absolute; visibility: hidden; white-space: nowrap; font-weight: 600';
    document.body.append(line);
    const found = line.getBoundingClientRect().width;
    line.remove();
    return found;
  };
  return Math.min(1, Math.max(SMALLEST, width('archivo') / width('')));
}

/** Sizes are evened out by the height of small letters, and in the timer by the height of the digits. */
function show(font: string | null, onlyTimer: boolean): void {
  const { style } = document.documentElement;
  VALUES.forEach((v) => style.removeProperty(v));
  delete document.documentElement.dataset.font;
  if (font === null) return;
  const all = `${quoted(font)}, var(--archivo)`;
  const own = getComputedStyle(document.documentElement);
  if (!onlyTimer) {
    style.setProperty('--font', all);
    style.setProperty('--font-adjust', `ex-height ${own.getPropertyValue('--archivo-small').trim()}`);
    style.setProperty('--font-tight', tightness().toFixed(3));
    // For src/theme/fonts.css
    document.documentElement.dataset.font = 'all';
  }
  style.setProperty('--timer-font', all);
  style.setProperty('--timer-adjust', `cap-height ${own.getPropertyValue('--archivo-digits').trim()}`);
  style.setProperty('--digit', `${widestDigit('timer', 'time').toFixed(4)}em`);
  style.setProperty('--digit-replay', `${widestDigit('stage', 'replay-time').toFixed(4)}em`);
}

const textOf = ({ font, fontOnlyTimer }: Settings) => (font ? JSON.stringify([font, fontOnlyTimer]) : '');
let wanted = '';
async function follow(): Promise<void> {
  const { settings } = getApp();
  const text = textOf(settings);
  if (text === wanted) return;
  wanted = text;
  const { font, fontOnlyTimer } = settings;
  const found = font && (await find(font));
  // Someone may have chosen another one in the meantime.
  if (wanted !== text) return;
  show(found, fontOnlyTimer);
  setGone(font !== null && found === null);
}

/** Before anything is drawn, so nothing jumps from one font to another. Afterwards it follows the settings. */
export async function startFonts(platform: FontFiles): Promise<void> {
  files = platform;
  await follow();
  subscribe(() => void follow());
}

/** All fonts to choose from, sorted by name. Only the ones that are really there. */
export async function listFonts(): Promise<string[]> {
  const all = await files.list();
  return [...new Set(all?.filter((name) => !SYMBOLS.test(name)) ?? COMMON)].filter(isHere).toSorted((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' }));
}

/** The file of the chosen font for a backup, or null when there is none, or when it's gone or damaged. */
export async function chosenFontFile(): Promise<SavedFont | null> {
  const id = getApp().settings.font?.id;
  if (!id) return null;
  const bytes = await files.read(id).catch(() => new ArrayBuffer(0));
  return (await fontId(bytes)) === id ? { id, bytes: new Uint8Array(bytes) } : null;
}

/** Keeps the font of a backup. Only a few are kept, so the one that Undo needs is saved again first and counts as new. */
export async function keepFont({ id, bytes }: SavedFont): Promise<void> {
  const now = await chosenFontFile();
  if (now?.id === id) return;
  if (now) await files.save(now.id, now.bytes.buffer);
  await files.save(id, bytes.buffer);
}

/** Copies the file into the app's own data and uses it. Returns what is wrong with it, or null. */
export async function useFontFile(file: File): Promise<string | null> {
  if (file.size > LIMITS.font) return `${file.name} is too big for a font. CubeForge takes files of up to 30 MB.`;
  let bytes: ArrayBuffer;
  let id: string;
  try {
    bytes = await file.arrayBuffer();
    id = await fontId(bytes);
    if (!loaded.has(id)) await load(id, bytes.slice(0));
  } catch {
    return `CubeForge can’t read ${file.name}. Use a .ttf, .otf, .woff or .woff2 file.`;
  }
  try {
    await files.save(id, bytes);
  } catch (error) {
    return `CubeForge couldn’t save ${file.name}: ${error instanceof Error ? error.message : String(error)}`;
  }
  changeSettings({ font: { name: file.name.replace(/\.\w+$/, '').slice(0, LONGEST_NAME) || file.name, id } });
  return null;
}
