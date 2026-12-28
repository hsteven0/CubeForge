// Everything that differs between the Windows app and the website goes through here.

import { isTauri } from '@tauri-apps/api/core';
import type { TableName } from '../cross/tableInfo.ts';
import type { CubeLink } from '../smart/link.ts';
import type { DataStore } from '../storage/DataStore.ts';
import type { OnlyTab } from './website/onlyTab.ts';

export interface WindowControls {
  minimize(): void;
  toggleMaximize(): void;
  close(): void;
  /** Calls back now and whenever it changes. Returns how to stop. */
  watchMaximized(changed: (maximized: boolean) => void): () => void;
  /** The color behind the page, which shows for a moment while the window gets bigger. */
  matchTheme(isLight: boolean): void;
  /** Before the window closes, it waits for this. */
  beforeClosing(finish: () => Promise<void>): void;
}

/** Where the tables of the Cross page are. */
export interface TableFiles {
  /** Places to look, in order. What comes from a place with `keep` gets saved for next time. */
  places: { read: (name: TableName, progress: (part: number) => void) => Promise<ArrayBuffer | null>; keep?: boolean }[];
  save(name: TableName, table: ArrayBuffer): Promise<void>;
}

export interface SavedFile {
  /** The name it got. */
  name: string;
  /** Null in a browser, which doesn't say where it is. */
  folder: { name: string; open(): Promise<void> } | null;
}

/** Files for other programs, and what opens outside the app. */
export interface Files {
  /**
   * The Windows app asks where to save, and `contents` is only made after that. Null when it was cancelled. A browser puts the file
   * where its downloads go. When anything fails, a file that was there before stays as it was.
   */
  save(name: string, contents: () => string | AsyncIterable<Uint8Array<ArrayBuffer>>): Promise<SavedFile | null>;
  openProject(): Promise<void>;
  /** Where to get the Windows app. Null in the Windows app. */
  windowsApp: string | null;
}

/** The fonts of this computer, and the files someone chose. Those never leave it. */
export interface FontFiles {
  /** The names of all installed fonts, or null when the browser doesn't tell. May ask for permission, so only after a click. */
  list(): Promise<string[] | null>;
  save(id: string, bytes: ArrayBuffer): Promise<void>;
  /** Fails or is empty when it's gone. */
  read(id: string): Promise<ArrayBuffer>;
}

export interface Website {
  tab: OnlyTab;
  watchForNewVersion(found: () => void): void;
  /** Whether the browser promised not to delete the data by itself. */
  isKept(): Promise<boolean>;
}

export interface Platform {
  files: Files;
  fonts: FontFiles;
  store: DataStore;
  tables: TableFiles;
  /** Bluetooth, or null where smart cubes don't work yet. */
  cubes: CubeLink | null;
  /** Only the website: one tab at a time, new versions, and whether the browser keeps the data. Null in the Windows app. */
  website: Website | null;
  /** Keeps the look for public/first-look.js, which needs it before the settings can be read. */
  rememberLook(look: string): void;
  /** Only the desktop app draws its own title bar. */
  window: WindowControls | null;
}

/** Each version only loads its own half. */
export const loadPlatform = async (): Promise<Platform> =>
  isTauri() ? (await import('./desktop.ts')).desktop : (await import('./browser.ts')).browser;
