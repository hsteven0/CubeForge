import { type Backup, type BackupKind, type Change, type DataStore, RECORDING, type RecordingText, type SavedRecord, type SavedSettings } from './DataStore.ts';
import { applied, LATEST, upgrade, type UpgradeStep, UPGRADES } from './version.ts';

const two = (n: number) => String(n).padStart(2, '0');
const dayOf = (at: Date) => `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}`;
const today = () => dayOf(new Date());

interface Opened { records: SavedRecord[]; settings: SavedSettings }

/** The last one that was given out, so two at the same moment still differ. */
let lastNamed = 0;
export function backupName(kind: Exclude<BackupKind, 'daily'>): string {
  lastNamed = Math.max(Date.now(), lastNamed + 1);
  const at = new Date(lastNamed);
  return `${dayOf(at)} ${two(at.getHours())}-${two(at.getMinutes())}-${two(at.getSeconds())}-${String(at.getMilliseconds()).padStart(3, '0')} ${kind}`;
}

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Saves changes right away and in order, backs up once a day, and reports when something fails. */
export class Saver {
  private readonly store: DataStore;
  private readonly onProblem: (message: string | null) => void;
  private readonly day: () => string;
  private queue: Promise<void> = Promise.resolve();
  /** Not saved yet. After a failure they stay here and go along with the next save. */
  private changes: Change[] = [];
  private settings: SavedSettings | null = null;
  private saving = false;
  private backedUp: string | null = null;
  /** Something changed that is worth a copy of what was there before. */
  private isWorthACopy = false;
  private isStopped = false;

  constructor(store: DataStore, onProblem: (message: string | null) => void, day = today) {
    this.store = store;
    this.onProblem = onProblem;
    this.day = day;
  }

  /** `first` are the settings of someone who never had CubeForge. Every version leaves something behind the first time it starts, so there is no doubt. */
  async open(steps: readonly UpgradeStep[] = UPGRADES, first: SavedSettings | null = null): Promise<{ records: SavedRecord[]; settings: SavedSettings }> {
    let { records, settings } = await this.store.readAll();
    if (first && !records.length && !Object.keys(settings).length) await this.store.writeSettings(settings = first);
    // They stay when a solve is deleted, so that Undo brings them back. By now nobody can undo that any more.
    this.store.tidyRecordings().catch(() => {});
    this.backedUp = await this.store.lastBackup();
    const upgraded = upgrade(records, steps);
    if (upgraded.changes.length) {
      // Changing old data without a copy of it would be a risk, so here a failed backup stops everything.
      if (records.length) await this.store.backUp(backupName('before-update'), true);
      await this.store.writeRecords(upgraded.changes);
    }
    return { records: upgraded.records, settings };
  }

  save(changes: Change[]): void {
    this.isWorthACopy = true;
    this.changes.push(...changes);
    this.start();
  }

  /**
   * Only the newest settings are kept while a save is busy. Dragging a slider makes a lot of them. With `isMinor` they are saved without the daily
   * backup, which would push out an older one for nothing.
   */
  saveSettings(settings: SavedSettings, isMinor = false): void {
    if (!isMinor) this.isWorthACopy = true;
    this.settings = settings;
    this.start();
  }

  /** The recording of a solve, also one that is still being saved. Null when there is none. */
  async readRecording(id: string): Promise<unknown> {
    await this.queue;
    return this.store.readRecording(id);
  }

  /** Saves all of these or nothing. Unlike `save`, it fails right away and doesn't try again later. */
  saveNow(changes: Change[]): Promise<void> {
    return this.alone(() => this.store.writeRecords(changes));
  }

  /** Everything except the recordings, also what could not be saved yet. That may be the very reason someone wants a copy. */
  async readEverything(): Promise<Opened> {
    while (this.saving) await this.queue;
    const { records, settings } = await this.store.readAll();
    return { records: applied(records, this.changes.filter((c) => c.kind !== RECORDING)), settings: this.settings ?? settings };
  }

  /** As JSON text, in the same order. Empty for one that isn't there. */
  async readRecordings(ids: readonly string[]): Promise<string[]> {
    const waiting = new Map(this.changes.flatMap((c) => (c.kind === RECORDING ? [[c.id, c.value] as const] : [])));
    return (await this.store.readRecordings(ids)).map((text, i) => text || (waiting.has(ids[i]) ? JSON.stringify(waiting.get(ids[i])) : ''));
  }

  listBackups(): Promise<Backup[]> {
    return this.store.listBackups();
  }

  /** What is in a backup, in today's format. Fails when it is damaged or from a newer version. */
  async readBackup(name: string): Promise<{ records: SavedRecord[]; settings: SavedSettings }> {
    const { records, settings } = await this.store.readBackup(name);
    return { records: upgrade(records).records, settings };
  }

  /** Goes back to a backup and returns everything in it. `safety` is the copy of what was there before. */
  async restore(name: string): Promise<{ records: SavedRecord[]; settings: SavedSettings; safety: string; missing: number }> {
    await this.readBackup(name);
    const safety = backupName('before-restore');
    return this.alone(async () => {
      const { missing } = await this.store.restore(name, safety, LATEST);
      // Anything that changed meanwhile belongs to the data from before.
      this.changes = [];
      this.settings = null;
      return { ...(await this.open()), safety, missing };
    });
  }

  /**
   * The same with what was in a file. `readRecordings` hands over the recordings first. Nobody sees those before everything else is
   * replaced in one go, so when anything fails they are simply taken away again.
   */
  async restoreFile({ records, settings }: Pick<Opened, 'records' | 'settings'>, readRecordings: (save: (list: RecordingText[]) => Promise<void>) => Promise<void>): Promise<Opened & { safety: string }> {
    const safety = backupName('before-restore');
    return this.alone(async () => {
      const added: string[] = [];
      try {
        await readRecordings(async (list) => { added.push(...await this.store.addRecordings(list)); });
        await this.store.restoreFile(records, settings, safety);
      } catch (error) {
        // What even this can't remove goes when the app starts the next time.
        await this.store.removeRecordings(added).catch(() => {});
        throw error;
      }
      this.changes = [];
      this.settings = null;
      return { ...(await this.open()), safety };
    });
  }

  /** Does something after everything so far is saved, while new changes wait. */
  private async alone<T>(work: () => Promise<T>): Promise<T> {
    if (this.isStopped) throw new Error('CubeForge is open in another tab.');
    while (this.saving) await this.queue;
    // What failed before gets another chance, because the copy should have it.
    if (this.changes.length || this.settings) {
      this.start();
      await this.queue;
      while (this.saving) await this.queue;
      if (this.changes.length || this.settings) throw new Error('Your last changes could not be saved yet.');
    }
    const daily = this.day();
    this.saving = true;
    const result = (async () => {
      // The first change of a day needs its copy from before, like any other.
      if (this.backedUp === null || this.backedUp < daily) await this.backUp(daily);
      return work();
    })();
    this.queue = result.then(() => {}, () => {}).then(() => { this.saving = false; });
    try {
      return await result;
    } finally {
      await this.queue;
      if (this.changes.length || this.settings) this.start();
    }
  }

  /** From now on nothing is saved any more, because another tab has the data. */
  stop(): void {
    this.isStopped = true;
  }

  /** Resolves when nothing is being saved or waiting for it. What can't be saved doesn't hold this up. */
  async settled(): Promise<void> {
    do await this.queue; while (this.saving);
  }

  private start(): void {
    if (this.saving || this.isStopped) return;
    this.saving = true;
    this.queue = this.run().then(
      (problem) => this.onProblem(problem),
      (error: unknown) => this.onProblem(messageOf(error)),
    ).finally(() => { this.saving = false; });
  }

  private async run(): Promise<string | null> {
    let problem: string | null = null;
    while ((this.changes.length || this.settings) && !this.isStopped) {
      // Without waiting for anything if possible, so a change is on its way to the disk at once.
      const day = this.day();
      if (this.isWorthACopy && (this.backedUp === null || this.backedUp < day)) problem = await this.backUp(day);
      this.isWorthACopy = false;
      const { changes, settings } = this;
      this.changes = [];
      this.settings = null;
      try {
        if (changes.length) await this.store.writeRecords(changes);
      } catch (error) {
        this.changes = [...changes, ...this.changes];
        this.settings ??= settings;
        throw error;
      }
      try {
        if (settings) await this.store.writeSettings(settings);
      } catch (error) {
        this.settings ??= settings;
        throw error;
      }
    }
    return problem;
  }

  /**
   * Before the first change of a day, so the copy holds everything up to the day before.
   * A failed backup is reported but doesn't stop the save itself.
   */
  private async backUp(day: string): Promise<string | null> {
    try {
      await this.store.backUp(day);
      this.backedUp = day;
      return null;
    } catch (error) {
      return `The daily backup failed. ${messageOf(error)}`;
    }
  }
}
