import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { TABLE_BYTES, type TableName } from '../cross/tableInfo.ts';
import { desktopStore } from '../storage/desktopStore.ts';
import { desktopLink } from './desktopLink.ts';
import { OWN } from './website/names.ts';
import type { Platform, SavedFile } from './platform.ts';

const appWindow = getCurrentWindow();

/** Size of the pieces a table is sent in. The other half is in src-tauri/src/tables.rs. */
const PIECE = 1 << 20;

/** When the file is too short the rest stays empty, and the check of its contents finds that out. */
async function readTable(place: string, name: TableName): Promise<ArrayBuffer> {
  const table = new Uint8Array(TABLE_BYTES[name]);
  for (let at = 0; at < table.length;) {
    const piece = await invoke<ArrayBuffer>('read_table', { place, name, at });
    if (!piece.byteLength) break;
    table.set(new Uint8Array(piece, 0, Math.min(piece.byteLength, table.length - at)), at);
    at += piece.byteLength;
  }
  return table.buffer;
}

/** What Windows calls these files. */
const KINDS: Record<string, string> = { csv: 'Spreadsheet (CSV)', txt: 'Text file', cubeforge: 'CubeForge backup' };

/** The other half is in src-tauri/src/files.rs. */
async function save(name: string, contents: () => string | AsyncIterable<Uint8Array<ArrayBuffer>>): Promise<SavedFile | null> {
  if (!(await invoke<boolean>('choose_place', { name, kind: KINDS[name.slice(name.lastIndexOf('.') + 1)] }))) return null;
  const write = (piece: Uint8Array<ArrayBuffer>, last: boolean) => invoke<{ name: string; folder: string; number: number } | null>('write_file', piece, { headers: { last: last ? 'yes' : 'no' } });
  try {
    const all = contents();
    if (typeof all !== 'string') for await (const piece of all) await write(piece, false);
    const saved = (await write(typeof all === 'string' ? new TextEncoder().encode(all) : new Uint8Array(), true))!;
    return { name: saved.name, folder: { name: saved.folder, open: () => invoke('open_folder', { number: saved.number }) } };
  } catch (error) {
    await invoke('give_up_file').catch(() => {});
    throw error;
  }
}

export const desktop: Platform = {
  store: desktopStore,
  files: {
    save,
    openProject: () => invoke('open_project'),
    windowsApp: null,
  },
  // The other half is in src-tauri/src/fonts.rs.
  fonts: {
    list: () => invoke('list_fonts'),
    save: (id, bytes) => invoke('save_font', new Uint8Array(bytes), { headers: { id } }),
    read: (id) => invoke('read_font', { id }),
  },
  cubes: desktopLink,
  website: null,
  // The Windows side knows it when the app opens. This is for loading the page again.
  rememberLook: (look) => sessionStorage.setItem(`${OWN}.look`, look),
  tables: {
    // They come with the app. Ones that had to be built again are with the saved data.
    places: ['program', 'data'].map((place) => ({ read: (name) => readTable(place, name) })),
    async save(name, table) {
      for (let at = 0; at < table.byteLength; at += PIECE) {
        const headers = { name, piece: at ? 'more' : 'first', last: at + PIECE >= table.byteLength ? 'yes' : 'no' };
        await invoke('write_table', table.slice(at, at + PIECE), { headers });
      }
    },
  },
  window: {
    minimize: () => void appWindow.minimize(),
    toggleMaximize: () => void appWindow.toggleMaximize(),
    close: () => void appWindow.close(),
    watchMaximized(changed) {
      const check = () => void appWindow.isMaximized().then(changed);
      check();
      const listening = appWindow.onResized(check);
      return () => void listening.then((stop) => stop());
    },
    matchTheme: (isLight) => void invoke('match_theme', { isLight }),
    beforeClosing(finish) {
      void listen('closing', () => void finish().finally(() => invoke('everything_saved')));
    },
  },
};
