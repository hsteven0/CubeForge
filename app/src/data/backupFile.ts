// The .cubeforge file: a backup with everything in it. The Windows app and the website write and read exactly the same file.
//
// The first line is plain text, "CubeForge backup 1" with the version of the format. Everything after it is one gzip stream, whose own
// checksum finds out when a file is damaged or cut off. Inside there is one JSON text per line:
//   {"made": when, in ms since 1970, "app": "1.0.0"}
//   ["settings", {...}]
//   ["record", kind, id, value]      for every record
//   ["recording", id, value]         for every recording of a smart cube
//   ["font", "..."]                  the chosen font file, as base64 in pieces
//   ["end", {"records": how many, "recordings": how many}]
// Because of the lines, only a small part has to be in memory at a time.

import { findBadRecord } from './checkRecords.ts';
import type { RecordingText, SavedRecord, SavedSettings } from '../storage/DataStore.ts';
import { NewerDataError, upgrade } from '../storage/version.ts';

export const BACKUP_ENDING = '.cubeforge';
const MARK = 'CubeForge backup ';
const VERSION = 1;

/** More than anyone could ever save. A file can also be made to be tiny and still get endlessly big when it's read. */
export const LIMITS = { file: 2 ** 30, unpacked: 2 ** 32, everythingElse: 2 ** 29, line: 2 ** 24, font: 30 * 2 ** 20 };
/** Text is handed to the packer in pieces of about this many letters, and what comes out is saved in pieces of this many bytes. */
const PIECE = 2 ** 18;
const SAVED_PIECE = 2 ** 20;
const FONT_PIECE = 3 * 2 ** 16;
/** How many letters of recordings to hand on at once. */
const RECORDINGS_PIECE = 2 ** 20;

export interface SavedFont { id: string; bytes: Uint8Array<ArrayBuffer> }
export interface BackupContents {
  records: readonly SavedRecord[];
  settings: SavedSettings;
  recordings: AsyncIterable<readonly RecordingText[]>;
  font: SavedFont | null;
}

/** What a font file is saved as, made from what is in it. */
export const fontId = async (bytes: BufferSource): Promise<string> =>
  [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].slice(0, 16).map((b) => b.toString(16).padStart(2, '0')).join('');

const toBase64 = (bytes: Uint8Array) => {
  let text = '';
  // More at once would be too many arguments.
  for (let at = 0; at < bytes.length; at += 8192) text += String.fromCharCode(...bytes.subarray(at, at + 8192));
  return btoa(text);
};

async function* lines({ records, settings, recordings, font }: BackupContents, made: number, app: string): AsyncGenerator<string> {
  yield JSON.stringify({ made, app });
  yield JSON.stringify(['settings', settings]);
  for (const { kind, id, value } of records) yield JSON.stringify(['record', kind, id, value]);
  let count = 0;
  for await (const list of recordings) {
    for (const [id, json] of list) {
      count++;
      yield `["recording",${JSON.stringify(id)},${json}]`;
    }
  }
  for (let at = 0; font && at < font.bytes.length; at += FONT_PIECE) yield JSON.stringify(['font', toBase64(font.bytes.subarray(at, at + FONT_PIECE))]);
  yield JSON.stringify(['end', { records: records.length, recordings: count }]);
}

/** The whole file, piece by piece. */
export async function* packBackup(contents: BackupContents, made: number, app: string): AsyncGenerator<Uint8Array<ArrayBuffer>> {
  const bytes = new TextEncoder();
  yield bytes.encode(`${MARK}${VERSION}\n`);
  const source = lines(contents, made, app);
  const texts = new ReadableStream<Uint8Array<ArrayBuffer>>({
    async pull(stream) {
      let text = '';
      while (text.length < PIECE) {
        const { done, value } = await source.next();
        if (done) break;
        text += `${value}\n`;
      }
      if (text) stream.enqueue(bytes.encode(text));
      else stream.close();
    },
  });
  const reader = texts.pipeThrough(new CompressionStream('gzip')).getReader();
  let waiting: Uint8Array[] = [];
  let size = 0;
  const together = () => {
    const all = new Uint8Array(size);
    let at = 0;
    for (const piece of waiting) {
      all.set(piece, at);
      at += piece.length;
    }
    waiting = [];
    size = 0;
    return all;
  };
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    waiting.push(value);
    size += value.length;
    if (size >= SAVED_PIECE) yield together();
  }
  if (size) yield together();
}

/** Another kind of file, a damaged or cut off one, one from a newer version, one that is far too big, or one that can't be read any more. */
export type Trouble = 'other' | 'damaged' | 'newer' | 'too-big' | 'gone';
export class BackupFileError extends Error {
  readonly trouble: Trouble;
  constructor(trouble: Trouble, details = '') {
    super(details || trouble);
    this.trouble = trouble;
  }
}
const damaged = (details: string) => new BackupFileError('damaged', details);

export interface OpenedBackup {
  made: number;
  /** In today's format. */
  records: SavedRecord[];
  settings: SavedSettings;
  font: SavedFont | null;
  recordings: number;
  solves: number;
  /** How many algorithms someone added. */
  algorithms: number;
}

async function* unpackedLines(file: Blob): AsyncGenerator<string> {
  if (file.size > LIMITS.file) throw new BackupFileError('too-big');
  const start = await file.slice(0, MARK.length + 12).text();
  const version = /^\d{1,9}(?=\n)/.exec(start.startsWith(MARK) ? start.slice(MARK.length) : '')?.[0];
  if (!version) throw new BackupFileError(start && (MARK.startsWith(start) || start.startsWith(MARK)) ? 'damaged' : 'other');
  if (Number(version) > VERSION) throw new BackupFileError('newer');
  const reader = file.slice(MARK.length + version.length + 1).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
  const text = new TextDecoder('utf-8', { fatal: true });
  try {
    let rest = '';
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > LIMITS.unpacked) throw new BackupFileError('too-big');
      const found = (rest + text.decode(value, { stream: true })).split('\n');
      rest = found.pop()!;
      if (rest.length > LIMITS.line) throw new BackupFileError('too-big');
      yield* found;
    }
    if (rest + text.decode()) throw damaged('The last line is cut off.');
  } finally {
    // Also when someone stops in the middle.
    void reader.cancel().catch(() => {});
  }
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

async function read(file: Blob, onRecordings?: (list: RecordingText[]) => Promise<void>): Promise<OpenedBackup> {
  let made: number | null = null;
  let settings: SavedSettings | null = null;
  let end: Record<string, unknown> | null = null;
  const records: SavedRecord[] = [];
  let kept = 0;
  const recorded = new Set<string>();
  const seen = new Set<string>();
  let batch: RecordingText[] = [];
  let batchSize = 0;
  const handOn = async () => {
    if (batch.length) await onRecordings?.(batch);
    batch = [];
    batchSize = 0;
  };
  const font: Uint8Array<ArrayBuffer>[] = [];
  let fontSize = 0;
  for await (const line of unpackedLines(file)) {
    if (end) throw damaged('There is something after the end.');
    const value = JSON.parse(line) as unknown;
    if (made === null) {
      if (!isObject(value) || typeof value.made !== 'number') throw damaged('It starts with something else.');
      made = value.made;
      continue;
    }
    if (!Array.isArray(value)) throw damaged('A line makes no sense.');
    const [what, ...parts] = value as unknown[];
    if (what !== 'recording' && what !== 'font' && (kept += line.length) > LIMITS.everythingElse) throw new BackupFileError('too-big');
    if (what === 'settings' && !settings && isObject(parts[0])) {
      settings = parts[0];
      // The place of the window on another computer.
      delete settings.window;
    } else if (what === 'record' && parts.length === 3) {
      const [kind, id, contents] = parts as [string, string, unknown];
      records.push({ kind, id, value: contents });
      if (kind === 'solve') recorded.add(id);
    } else if (what === 'recording' && parts.length === 2) {
      const [id, contents] = parts as [string, unknown];
      if (!recorded.has(id) || seen.has(id) || !isObject(contents)) throw damaged(`The recording ${id} belongs to nothing.`);
      seen.add(id);
      const before = `["recording",${JSON.stringify(id)},`;
      batch.push([id, line.startsWith(before) ? line.slice(before.length, -1) : JSON.stringify(contents)]);
      if ((batchSize += line.length) > RECORDINGS_PIECE) await handOn();
    } else if (what === 'font' && typeof parts[0] === 'string') {
      const piece = Uint8Array.from(atob(parts[0]), (c) => c.charCodeAt(0));
      if ((fontSize += piece.length) > LIMITS.font) throw new BackupFileError('too-big');
      font.push(piece);
    } else if (what === 'end' && isObject(parts[0])) end = parts[0];
    else throw damaged('A line makes no sense.');
  }
  if (made === null || !settings || !end || end.records !== records.length || end.recordings !== seen.size) throw damaged('A part is missing.');
  await handOn();
  const bad = findBadRecord(records);
  if (bad) throw damaged(bad);
  let bytes: Uint8Array<ArrayBuffer> | null = null;
  if (font.length) {
    bytes = new Uint8Array(await new Blob(font).arrayBuffer());
    if ((settings.font as { id?: unknown } | null)?.id !== await fontId(bytes)) throw damaged('The font is another one.');
  }
  return {
    made, records: upgrade(records).records, settings, font: bytes && { id: (settings.font as { id: string }).id, bytes }, recordings: seen.size,
    solves: recorded.size, algorithms: records.reduce((sum, r) => sum + (r.kind === 'own-algorithms' ? (r.value as string[]).length : 0), 0),
  };
}

/** Reads and checks all of it. The recordings only go to `onRecordings`, because together they can be very big. */
export async function readBackupFile(file: Blob, onRecordings?: (list: RecordingText[]) => Promise<void>): Promise<OpenedBackup> {
  // What goes wrong while saving is not the fault of the file.
  let saving: { error: unknown } | null = null;
  try {
    return await read(file, onRecordings && (async (list) => {
      try {
        await onRecordings(list);
      } catch (error) {
        saving = { error };
        throw error;
      }
    }));
  } catch (error) {
    if (saving) throw (saving as { error: unknown }).error;
    if (error instanceof BackupFileError) throw error;
    if (error instanceof NewerDataError) throw new BackupFileError('newer');
    if (error instanceof DOMException && /^Not(Readable|Found|Allowed)Error$/.test(error.name)) throw new BackupFileError('gone');
    throw damaged(error instanceof Error ? error.message : String(error));
  }
}
