import { FINGERPRINTS, TABLE_BYTES, type TableName } from '../cross/tableInfo.ts';
import { browserStore } from '../storage/browserStore.ts';
import type { Platform } from './platform.ts';
import { download } from './website/download.ts';
import { keepWorkers } from './website/keepWorkers.ts';
import { OWN } from './website/names.ts';
import { watchForNewVersion } from './website/newVersion.ts';
import { onlyTab } from './website/onlyTab.ts';

/** The Windows app has the same address in src-tauri/src/files.rs. */
const PROJECT = 'https://github.com/hsteven0/CubeForge';
const SAVED_FONTS = `${OWN}.fonts`;
/** So that going back to a backup usually still finds its font. */
const FONTS_KEPT = 3;
const fontAt = (id: string) => `./saved-font/${id}`;
/** Only Chrome and Edge have it, and they ask first. */
declare global { interface Window { queryLocalFonts?(): Promise<{ family: string; fullName: string }[]> } }
const SAVED_TABLES = `${OWN}.tables`;
/** The fingerprint is in the name, so a new table never gets mixed up with an old one. */
const savedName = (name: TableName) => `./tables/${name}-${FINGERPRINTS[name].slice(0, 8)}`;

// Before anything else, while the files of this version are surely still online.
void keepWorkers();

export const browser: Platform = {
  store: browserStore,
  files: {
    async save(name, contents) {
      const all = contents();
      const parts: BlobPart[] = [];
      if (typeof all === 'string') parts.push(all);
      else for await (const piece of all) parts.push(piece);
      const link = document.createElement('a');
      // A browser may add .txt to the name of what is called text.
      link.href = URL.createObjectURL(new Blob(parts, { type: typeof all === 'string' ? 'text/plain' : 'application/octet-stream' }));
      link.download = name;
      link.click();
      // The browser needs a moment to take it.
      setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
      return { name, folder: null };
    },
    openProject: async () => void window.open(PROJECT, '_blank', 'noopener'),
    windowsApp: `${PROJECT}/releases/latest`,
  },
  fonts: {
    async list() {
      try {
        const all = await window.queryLocalFonts?.();
        return all?.length ? all.map((f) => f.family) : null;
      } catch {
        return null;
      }
    },
    async save(id, bytes) {
      const saved = await caches.open(SAVED_FONTS);
      await saved.delete(fontAt(id));
      await saved.put(fontAt(id), new Response(bytes));
      // The oldest comes first.
      for (const old of (await saved.keys()).slice(0, -FONTS_KEPT)) await saved.delete(old);
    },
    async read(id) {
      const found = await (await caches.open(SAVED_FONTS)).match(fontAt(id));
      if (!found) throw new Error('It is gone.');
      return found.arrayBuffer();
    },
  },
  window: null,
  cubes: null,
  rememberLook(look) {
    try {
      localStorage.setItem(`${OWN}.look`, look);
    } catch { /* Then the page starts dark and changes a moment later. */ }
  },
  website: { tab: onlyTab(), watchForNewVersion, isKept: async () => (await navigator.storage?.persisted?.()) ?? false },
  tables: {
    places: [
      { read: async (name) => (await (await caches.open(SAVED_TABLES)).match(savedName(name)))?.arrayBuffer() ?? null },
      {
        keep: true,
        // The small one is there at once, so only the big one shows how far it is.
        read: (name, progress) => download(`./tables/${name}.tbl`, TABLE_BYTES[name], name === 'xcross' ? progress : () => {}),
      },
    ],
    save: async (name, table) => (await caches.open(SAVED_TABLES)).put(savedName(name), new Response(table)),
  },
};
