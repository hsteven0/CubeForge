import { OWN } from '../platform/website/names.ts';
import { type Backup, type DataStore, RECORDING, type SavedRecord, type SavedSettings } from './DataStore.ts';
import { NewerDataError, versionOf } from './version.ts';

const BACKUPS_KEPT = 10;
/** How many changes to hand over before pausing. */
const AT_ONCE = 500;
const RECORDS = 'records';
const SETTINGS = 'settings';
const BACKUPS = 'backups';
const RECORDINGS = 'recordings';

let opening: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(OWN, 2);
    request.onupgradeneeded = ({ oldVersion }) => {
      request.result.createObjectStore(RECORDINGS);
      if (oldVersion) return;
      request.result.createObjectStore(RECORDS, { keyPath: ['kind', 'id'] });
      request.result.createObjectStore(SETTINGS);
      request.result.createObjectStore(BACKUPS, { keyPath: 'day' });
    };
    request.onsuccess = () => {
      // Lets a newer version of the site, open in another tab, update the storage.
      request.result.onversionchange = () => {
        request.result.close();
        opening = null;
      };
      resolve(request.result);
    };
    request.onerror = () => reject(request.error);
  }).catch((error: unknown) => {
    opening = null;
    throw error;
  });
  return opening;
}

const result = <T>(request: IDBRequest<T>) => new Promise<T>((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

async function write(stores: string[], work: (t: IDBTransaction) => void | Promise<void>): Promise<void> {
  const transaction = (await open()).transaction(stores, 'readwrite');
  const finished = new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = transaction.onabort = () => reject(transaction.error);
  });
  try {
    await Promise.all([work(transaction), finished]);
  } catch (error) {
    // What went wrong in between must not leave half of it.
    try { transaction.abort(); } catch { /* It is over already. */ }
    finished.catch(() => {});
    throw error;
  }
}

async function readAll(t: IDBTransaction): Promise<{ records: SavedRecord[]; settings: SavedSettings }> {
  const [records, settings] = await Promise.all([
    result<SavedRecord[]>(t.objectStore(RECORDS).getAll()),
    result<SavedSettings | undefined>(t.objectStore(SETTINGS).get('all')),
  ]);
  return { records, settings: settings ?? {} };
}

let hasAsked = false;
/** Asks the browser never to delete the data by itself. Only once there is something to lose, because Firefox shows a question. */
function askToKeep(): void {
  if (hasAsked) return;
  hasAsked = true;
  void navigator.storage?.persisted?.().then((isKept) => isKept || navigator.storage.persist()).catch(() => {});
}

/** The browser's own storage, for the website. */
export const browserStore: DataStore = {
  readAll: async () => readAll((await open()).transaction([RECORDS, SETTINGS])),

  writeRecords: (changes) => write([RECORDS, RECORDINGS], async (t) => {
    askToKeep();
    const records = t.objectStore(RECORDS);
    for (const [i, { kind, id, value }] of changes.entries()) {
      // The window gets a turn now and then. The browser still sees all of it as one change.
      if (i % AT_ONCE === AT_ONCE - 1) await result(records.count());
      if (kind === RECORDING) t.objectStore(RECORDINGS).put(value, id);
      else if (value === null) records.delete([kind, id]);
      else records.put({ kind, id, value });
    }
  }),

  readRecording: async (id) => (await result((await open()).transaction(RECORDINGS).objectStore(RECORDINGS).get(id))) ?? null,

  async readRecordings(ids) {
    const recordings = (await open()).transaction(RECORDINGS).objectStore(RECORDINGS);
    const found = await Promise.all(ids.map((id) => result<unknown>(recordings.get(id))));
    return found.map((value) => (value === undefined ? '' : JSON.stringify(value)));
  },

  async addRecordings(list) {
    const added: string[] = [];
    await write([RECORDINGS], async (t) => {
      const recordings = t.objectStore(RECORDINGS);
      const here = await Promise.all(list.map(([id]) => result(recordings.getKey(id))));
      list.forEach(([id, json], i) => {
        if (here[i] !== undefined) return;
        recordings.put(JSON.parse(json), id);
        added.push(id);
      });
    });
    return added;
  },

  removeRecordings: (ids) => write([RECORDINGS], (t) => ids.forEach((id) => t.objectStore(RECORDINGS).delete(id))),

  tidyRecordings: () => write([RECORDS, RECORDINGS, BACKUPS], async (t) => {
    const recordings = t.objectStore(RECORDINGS);
    const orphans: IDBValidKey[] = [];
    for (const id of await result(recordings.getAllKeys())) if (!(await result(t.objectStore(RECORDS).getKey(['solve', id as string])))) orphans.push(id);
    if (!orphans.length) return;
    // A backup may still have the solve.
    const backups = await result<SavedBackup[]>(t.objectStore(BACKUPS).getAll());
    const kept = new Set(backups.flatMap((b) => b.records.flatMap((r) => (r.kind === 'solve' ? [r.id] : []))));
    for (const id of orphans) if (!kept.has(id as string)) recordings.delete(id);
  }),

  writeSettings: (settings) => write([SETTINGS], (t) => void t.objectStore(SETTINGS).put(settings, 'all')),

  async lastBackup() {
    const days = await result((await open()).transaction(BACKUPS).objectStore(BACKUPS).getAllKeys());
    return (days.findLast((name) => kindOf(name as string) === 'daily') as string | undefined) ?? null;
  },

  backUp: (name) => write([RECORDS, SETTINGS, BACKUPS], (t) => backUp(t, name)),

  async listBackups() {
    const all = await result<SavedBackup[]>((await open()).transaction(BACKUPS).objectStore(BACKUPS).getAll());
    return all.reverse().map(({ day, at, records }): Backup => ({ name: day, at: at ?? null, solves: records.filter((r) => r.kind === 'solve').length }));
  },

  async readBackup(name) {
    const found = await result<SavedBackup | undefined>((await open()).transaction(BACKUPS).objectStore(BACKUPS).get(name));
    if (!found) throw new Error('This backup no longer exists.');
    return { records: found.records, settings: found.settings };
  },

  async restore(name, safety, latest) {
    let missing = 0;
    // The browser does all of a transaction or nothing, also when the page is closed in the middle.
    await write([RECORDS, SETTINGS, BACKUPS, RECORDINGS], async (t) => {
      const found = await result<SavedBackup | undefined>(t.objectStore(BACKUPS).get(name));
      if (!found) throw new Error('This backup no longer exists.');
      if ((versionOf(found.records) ?? 0) > latest) throw new NewerDataError();
      await backUp(t, safety, name);
      const have = new Set(await result(t.objectStore(RECORDINGS).getAllKeys()));
      missing = found.records.filter((r) => r.kind === 'solve' && (r.value as { recording?: string }).recording && !have.has(r.id)).length;
      await replaceAll(t, found.records, found.settings);
    });
    return { missing };
  },

  restoreFile: (all, settings, safety) => write([RECORDS, SETTINGS, BACKUPS], async (t) => {
    askToKeep();
    await backUp(t, safety);
    await replaceAll(t, all, settings);
  }),
};

async function replaceAll(t: IDBTransaction, all: readonly SavedRecord[], settings: SavedSettings): Promise<void> {
  const records = t.objectStore(RECORDS);
  records.clear();
  for (const [i, { kind, id, value }] of all.entries()) {
    if (i % AT_ONCE === AT_ONCE - 1) await result(records.count());
    records.put({ kind, id, value });
  }
  t.objectStore(SETTINGS).put(settings, 'all');
}

/** The field is called `day` because at first there were only daily ones. */
interface SavedBackup { day: string; at?: number; records: SavedRecord[]; settings: SavedSettings }

const kindOf = (name: string) => name.split(' ')[2] ?? 'daily';

async function backUp(t: IDBTransaction, name: string, keep?: string): Promise<void> {
  const backups = t.objectStore(BACKUPS);
  if (await result(backups.getKey(name))) {
    if (kindOf(name) === 'daily') return;
    throw new Error('There already is a backup with this name.');
  }
  backups.put({ day: name, at: Date.now(), ...(await readAll(t)) } satisfies SavedBackup);
  const same = (await result(backups.getAllKeys())).filter((n) => kindOf(n as string) === kindOf(name));
  for (const old of same.slice(0, -BACKUPS_KEPT)) if (old !== keep) backups.delete(old);
}
