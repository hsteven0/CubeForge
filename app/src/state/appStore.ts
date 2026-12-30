// What the app remembers: settings, known cases, group names, main algorithms and your own ones.
// Every change is saved right away.

import { useSyncExternalStore } from 'react';
import { builtIn, type Case, type CaseSetId, type Spot } from '../cases/cases.ts';
import { type Color, COLORS, frontFor, isSideOf } from '../cube/colors.ts';
import { DEFAULT_KEYS, type Keys, readKeys } from '../keys/keys.ts';
import { comparable, parseAlgorithm, type WideStyle } from '../cube/notation.ts';
import type { Change, SavedRecord, SavedSettings } from '../storage/DataStore.ts';
import type { Saver } from '../storage/Saver.ts';
import { nearestPosition } from '../playback/speed.ts';
import { type History, readHistory } from './history.ts';
import { type CelebrationId, CELEBRATION_IDS } from '../celebrations/names.ts';
import { STYLE_IDS, type StyleId } from '../cube3d/styles.ts';
import { type Method, METHODS, type PageId, PAGES_OF, type StepId } from '../pages/pages.ts';
import { type FontChoice, readFont } from './fontChoice.ts';
import { type Accent, ACCENT_IDS, type OwnColors, readOwnColors, readUsedStyles, type Stickers, STICKERS, type Theme, THEMES } from './look.ts';

export interface Settings {
  /** Null until someone new has chosen. Data from before there were methods is CFOP. */
  method: Method | null;
  /** Where someone was last with each method. */
  lastPages: Record<Method, PageId>;
  /** The mouse turns the cube on screen, in beginner mode and everywhere else. */
  mouse: Record<Method, boolean>;
  /**
   * What beginner mode has for itself: how fast turns are, saved like `speed`, and where only the stickers that matter have a color. On Solve and in
   * Practice the cube looks like the one in someone's hands, so there it starts with all of them.
   */
  beginner: { speed: number; grayOnSolve: boolean; grayInLearn: boolean };
  top: Color;
  front: Color;
  /** Only show the stickers that matter. */
  onlyRelevant: boolean;
  /** How fast turns are, as src/playback/speed.ts saves it. */
  speed: number;
  /** How wide moves are written. */
  wide: WideStyle;
  /** With a smart cube: the first turn starts the timer, or Space does. */
  startOnTurn: boolean;
  /** With a smart cube: F2L, OLL and PLL cases just appear on screen. */
  skipScramble: boolean;
  /** Then the next case comes by itself. */
  autoNext: boolean;
  /** After every solve, the way the cube is held counts as straight again. */
  recenterAfter: boolean;
  /** The scramble is below the cube instead of above it. */
  scrambleBelow: boolean;
  /** The keyboard turns the cube, unless a smart cube is connected. */
  keyboard: boolean;
  keys: Keys;
  guide: Guide;
  theme: Theme;
  accent: Accent;
  /** For the big cubes. The small pictures always look the same. */
  cubeStyle: StyleId;
  /** The styles someone stayed with, the newest first. */
  usedStyles: readonly StyleId[];
  stickers: Stickers;
  /** Kept while other ones are chosen. Null until someone wants their own. */
  ownColors: OwnColors | null;
  /** Null is Archivo. */
  font: FontChoice | null;
  /** The rest of the app stays in Archivo. */
  fontOnlyTimer: boolean;
  /** Something flies across the window after a new best time. */
  celebrate: boolean;
  celebration: CelebrationId;
  /** The pieces that are being solved glow: in a replay, for F2L, and in the solution of a cross. */
  highlight: boolean;
  /** On Solve, a smart cube can be held any way while scrambling. */
  anyHold: boolean;
}

/** The picture of the keys that floats over the page. */
export interface Guide {
  shown: boolean;
  /** Where it was put, or null for its usual place in the corner. */
  place: { left: number; top: number } | null;
  /** 1 is its usual size. */
  size: number;
}
export const GUIDE_SIZES = { smallest: 0.8, biggest: 2.2 };
const USUAL_GUIDE: Guide = { shown: true, place: null, size: 1 };

/** What someone gets who never had CubeForge before: the question which method they want. Then CFOP starts on Solve. */
export const FIRST_SETTINGS: SavedSettings = { method: null, lastPages: { cfop: 'solve' } };

const DEFAULTS: Settings = { method: 'cfop', lastPages: { beginner: 'help', cfop: 'oll' }, mouse: { beginner: true, cfop: false }, beginner: { speed: 260, grayOnSolve: false, grayInLearn: true }, top: 'White', front: 'Green', onlyRelevant: false, speed: 260, wide: 'r', startOnTurn: true, skipScramble: false, autoNext: false, recenterAfter: false, scrambleBelow: false, keyboard: false, keys: DEFAULT_KEYS, guide: USUAL_GUIDE, theme: 'dark', accent: 'neon-green',
  cubeStyle: 'glossy', usedStyles: readUsedStyles([]), stickers: 'standard', ownColors: null,
  font: null, fontOnlyTimer: false, celebrate: true, celebration: 'tiles', highlight: true, anyHold: true };

export interface AppState {
  settings: Settings;
  /** Keys look like "oll:21". A case is known or not, whatever the slot. */
  known: ReadonlySet<string>;
  /** The steps of beginner mode someone says they know. The app never decides that. */
  knownSteps: ReadonlySet<string>;
  /** What beginner mode shows only once and was seen. */
  seenOnce: ReadonlySet<string>;
  /** Keys look like "oll:21" or "f2l:4:BL". */
  mainAlgorithms: ReadonlyMap<string, string>;
  ownAlgorithms: ReadonlyMap<string, readonly string[]>;
  /** The last algorithm that was deleted, so it can be put back. */
  deleted: DeletedAlgorithm | null;
  /** Keys look like "oll:Dot Cases" and always use the original name. */
  groupNames: ReadonlyMap<string, string>;
  /** By Bluetooth address: what to put in front of a smart cube's own position to get the real one. */
  cubeCorrections: ReadonlyMap<string, string>;
  /** Solves, sessions and what is being practiced. */
  history: History;
  /** Why the last change could not be saved. */
  saveProblem: string | null;
}

export interface DeletedAlgorithm {
  spot: string;
  algorithm: string;
  /** Its place among your own algorithms there. */
  index: number;
  /** When, in ms since 1970. */
  at: number;
}

export const caseKey = (set: CaseSetId, c: Case) => `${set}:${c.number}`;
export const spotKey = ({ set, case: c, slot }: Spot) => (slot ? `${caseKey(set, c)}:${slot}` : caseKey(set, c));
const groupKey = (set: CaseSetId, group: string) => `${set}:${group}`;
const KNOWN = 'known';
const KNOWN_STEP = 'known-step';
const SEEN = 'seen-once';
const MAIN = 'main-algorithm';
const GROUP = 'group-name';
const OWN = 'own-algorithms';
const DELETED = 'deleted-algorithm';
const CUBE = 'smart-cube';
const LAST = 'last';
/** A deleted algorithm can be put back for a day, also after closing the app. */
const UNDO_FOR = 24 * 60 * 60 * 1000;

let state: AppState = {
  settings: DEFAULTS, known: new Set(), knownSteps: new Set(), seenOnce: new Set(), mainAlgorithms: new Map(), ownAlgorithms: new Map(), deleted: null, groupNames: new Map(), cubeCorrections: new Map(), history: readHistory([]), saveProblem: null,
};
let saver: Saver | null = null;
const listeners = new Set<() => void>();

function set(change: Partial<AppState>): void {
  state = { ...state, ...change };
  listeners.forEach((l) => l());
}

export const getApp = () => state;
export const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
export const useApp = <T>(pick: (state: AppState) => T): T => useSyncExternalStore(subscribe, () => pick(state));

/** Settings from a file anyone can edit, so every value is checked. */
export function readSettings(saved: SavedSettings): Settings {
  const oneOf = <T>(value: unknown, options: readonly T[], otherwise: T) => (options.includes(value as T) ? (value as T) : otherwise);
  const top = oneOf(saved.top, COLORS, DEFAULTS.top);
  const front = oneOf(saved.front, COLORS, DEFAULTS.front);
  const ownColors = readOwnColors(saved.ownColors);
  const stickers = oneOf(saved.stickers, STICKERS, DEFAULTS.stickers);
  const speed = typeof saved.speed === 'number' && Number.isFinite(saved.speed) ? saved.speed : DEFAULTS.speed;
  const { lastPages, mouse, beginner } = saved as { beginner?: { speed?: unknown; grayOnSolve?: unknown; grayInLearn?: unknown } | null; lastPages?: Partial<Record<Method, unknown>> | null; mouse?: Partial<Record<Method, unknown>> | null };
  return {
    method: saved.method === null ? null : oneOf(saved.method, METHODS, 'cfop'),
    lastPages: { beginner: oneOf(lastPages?.beginner, PAGES_OF.beginner, DEFAULTS.lastPages.beginner), cfop: oneOf(lastPages?.cfop, PAGES_OF.cfop, DEFAULTS.lastPages.cfop) },
    mouse: { beginner: mouse?.beginner !== false, cfop: mouse?.cfop === true },
    beginner: { speed: nearestPosition(typeof beginner?.speed === 'number' && Number.isFinite(beginner.speed) ? beginner.speed : DEFAULTS.beginner.speed), grayOnSolve: beginner?.grayOnSolve === true, grayInLearn: beginner?.grayInLearn !== false },
    top,
    front: isSideOf(top, front) ? front : frontFor(top, front),
    onlyRelevant: saved.onlyRelevant === true,
    speed: nearestPosition(speed),
    wide: oneOf(saved.wide, ['r', 'Rw'] as const, DEFAULTS.wide),
    startOnTurn: saved.startOnTurn !== false,
    skipScramble: saved.skipScramble === true,
    autoNext: saved.autoNext === true,
    recenterAfter: saved.recenterAfter === true,
    scrambleBelow: saved.scrambleBelow === true,
    keyboard: saved.keyboard === true,
    keys: readKeys(saved.keys),
    guide: readGuide(saved.guide),
    theme: oneOf(saved.theme, THEMES, DEFAULTS.theme),
    accent: oneOf(saved.accent, ACCENT_IDS, DEFAULTS.accent),
    cubeStyle: oneOf(saved.cubeStyle, STYLE_IDS, DEFAULTS.cubeStyle),
    usedStyles: readUsedStyles(saved.usedStyles),
    stickers: stickers === 'own' && !ownColors ? DEFAULTS.stickers : stickers,
    ownColors,
    font: readFont(saved.font),
    fontOnlyTimer: saved.fontOnlyTimer === true,
    celebrate: saved.celebrate !== false,
    celebration: oneOf(saved.celebration, CELEBRATION_IDS, DEFAULTS.celebration),
    highlight: saved.highlight !== false,
    anyHold: saved.anyHold !== false,
  };
}

function readGuide(saved: unknown): Guide {
  const { shown, place, size } = (typeof saved === 'object' && saved ? saved : {}) as { [K in keyof Guide]?: unknown };
  const { left, top } = (typeof place === 'object' && place ? place : {}) as { left?: unknown; top?: unknown };
  const isNumber = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);
  return {
    shown: shown !== false,
    place: isNumber(left) && isNumber(top) ? { left, top } : null,
    size: isNumber(size) ? Math.max(GUIDE_SIZES.smallest, Math.min(GUIDE_SIZES.biggest, size)) : 1,
  };
}

export function startApp(records: SavedRecord[], settings: SavedSettings, newSaver: Saver): void {
  saver = newSaver;
  const texts = (kind: string) => new Map(records.flatMap((r) => (r.kind === kind && typeof r.value === 'string' ? [[r.id, r.value] as const] : [])));
  const deleted = records.find((r) => r.kind === DELETED && r.id === LAST)?.value as DeletedAlgorithm | undefined;
  set({
    settings: readSettings(settings),
    known: new Set(records.filter((r) => r.kind === KNOWN).map((r) => r.id)),
    knownSteps: new Set(records.filter((r) => r.kind === KNOWN_STEP).map((r) => r.id)),
    seenOnce: new Set(records.filter((r) => r.kind === SEEN).map((r) => r.id)),
    mainAlgorithms: texts(MAIN),
    groupNames: texts(GROUP),
    cubeCorrections: texts(CUBE),
    history: readHistory(records),
    ownAlgorithms: new Map(records.flatMap((r) => (r.kind === OWN && Array.isArray(r.value) ? [[r.id, r.value.filter((a) => typeof a === 'string')] as const] : []))),
    deleted: deleted && Date.now() - deleted.at < UNDO_FOR ? deleted : null,
  });
}

/** Everything the saving part can do besides saving changes. */
export const storage = () => {
  if (!saver) throw new Error('Nothing is open yet.');
  return saver;
};
/**
 * After going back to a backup. How the stickers of a real cube differ from what it reports isn't a thing of the past, so
 * that stays as it is now. For a cube that nobody used here yet, it comes from the backup.
 */
export function reopenApp(records: SavedRecord[], settings: SavedSettings): void {
  const { cubeCorrections: now } = state;
  startApp(records, settings, storage());
  for (const [address, correction] of now) if (state.cubeCorrections.get(address) !== correction) setCubeCorrection(address, correction);
}

export const reportSaveProblem = (saveProblem: string | null) => {
  if (state.saveProblem !== saveProblem) set({ saveProblem });
};

/** Read only when someone wants to see it, because recordings are big and many. */
export const readSavedRecording = async (id: string): Promise<unknown> => saver?.readRecording(id) ?? null;

const save = (change: Change) => saver?.save([change]);

/** Changes the history and saves what goes with it. */
export function changeHistory(change: Partial<History>, changes: Change[]): void {
  // Saving comes first. Showing it takes longer, and by then a solve is already on the disk.
  if (changes.length) saver?.save(changes);
  set({ history: { ...state.history, ...change } });
}

/** Saves first, and only shows it when that worked. Either all of it happens or nothing. */
export async function addToHistory(changes: Change[], add: (history: History) => Partial<History>): Promise<void> {
  await storage().saveNow(changes);
  set({ history: { ...state.history, ...add(state.history) } });
}

/** With `isMinor` there is no daily backup before it. That is only for the page and the method someone goes to. */
export function changeSettings(change: Partial<Settings>, isMinor = false): void {
  const settings = { ...state.settings, ...change };
  settings.front = frontFor(settings.top, settings.front);
  set({ settings });
  saver?.saveSettings({ ...settings }, isMinor);
}

/** Which of the two switches for the mouse counts now. The Timer is the same page for everyone, so in beginner mode it still counts as CFOP. */
export const mouseSwitch = ({ method, lastPages }: Pick<Settings, 'method' | 'lastPages'>): Method =>
  (method === 'beginner' && lastPages.beginner !== 'solve' ? 'beginner' : 'cfop');

export function setKnown(set_: CaseSetId, c: Case, isKnown: boolean): void {
  const id = caseKey(set_, c);
  const known = new Set(state.known);
  if (isKnown) known.add(id);
  else known.delete(id);
  set({ known });
  save({ kind: KNOWN, id, value: isKnown ? true : null });
}

export function setKnownStep(step: StepId | 'turns', isKnown: boolean): void {
  const knownSteps = new Set(state.knownSteps);
  if (isKnown) knownSteps.add(step);
  else knownSteps.delete(step);
  set({ knownSteps });
  save({ kind: KNOWN_STEP, id: step, value: isKnown ? true : null });
}

/** The card after the last step, where the switch for the gray stickers is, and the film of each page. */
export type SeenOnce = 'all-steps' | 'view' | `film-${'turns' | StepId}`;
export function markSeen(what: SeenOnce): void {
  if (state.seenOnce.has(what)) return;
  set({ seenOnce: new Set(state.seenOnce).add(what) });
  save({ kind: SEEN, id: what, value: true });
}

export function setCubeCorrection(address: string, correction: string | null): void {
  const cubeCorrections = new Map(state.cubeCorrections);
  if (correction) cubeCorrections.set(address, correction);
  else cubeCorrections.delete(address);
  set({ cubeCorrections });
  save({ kind: CUBE, id: address, value: correction });
}

/** The built-in algorithms first, then your own. */
export const algorithmsAt = ({ ownAlgorithms }: Pick<AppState, 'ownAlgorithms'>, spot: Spot): string[] =>
  [...builtIn(spot), ...(ownAlgorithms.get(spotKey(spot)) ?? [])];

/** The algorithm with the star, or the first one when none was picked or it no longer exists. */
export function mainAlgorithm(app: Pick<AppState, 'ownAlgorithms' | 'mainAlgorithms'>, spot: Spot): string {
  const all = algorithmsAt(app, spot);
  const picked = app.mainAlgorithms.get(spotKey(spot));
  return picked !== undefined && all.includes(picked) ? picked : all[0];
}

/** The same moves as this one, if they are already there. */
export function findSame(app: Pick<AppState, 'ownAlgorithms'>, spot: Spot, algorithm: string): string | undefined {
  const wanted = comparable(parseAlgorithm(algorithm));
  return algorithmsAt(app, spot).find((a) => comparable(parseAlgorithm(a)) === wanted);
}

export interface Placed { spot: Spot; algorithm: string }

/** Changes your own algorithms and stars in one go, so either all of it is saved or nothing. */
function changeAlgorithms(work: (own: Map<string, readonly string[]>, mains: Map<string, string>) => void, deleted: DeletedAlgorithm | null): void {
  const own = new Map(state.ownAlgorithms);
  const mains = new Map(state.mainAlgorithms);
  work(own, mains);
  const changes: Change[] = [];
  const compare = (kind: string, before: ReadonlyMap<string, unknown>, after: ReadonlyMap<string, unknown>) => {
    for (const id of new Set([...before.keys(), ...after.keys()])) {
      if (before.get(id) !== after.get(id)) changes.push({ kind, id, value: after.get(id) ?? null });
    }
  };
  compare(OWN, state.ownAlgorithms, own);
  compare(MAIN, state.mainAlgorithms, mains);
  if (deleted !== state.deleted) changes.push({ kind: DELETED, id: LAST, value: deleted });
  set({ ownAlgorithms: own, mainAlgorithms: mains, deleted });
  if (changes.length) saver?.save(changes);
}

export const setMainAlgorithm = (spot: Spot, algorithm: string) =>
  changeAlgorithms((_, mains) => mains.set(spotKey(spot), algorithm), state.deleted);

/** Adding never changes the star by itself. Only what is listed in `mains` becomes the main algorithm. */
export function addAlgorithms(added: readonly Placed[], mains: readonly Placed[]): void {
  changeAlgorithms((own, stars) => {
    for (const { spot, algorithm } of added) {
      const key = spotKey(spot);
      // A star left behind by an algorithm that was deleted must not jump to a new one with the same moves.
      if (!algorithmsAt(state, spot).includes(stars.get(key) ?? '')) stars.delete(key);
      own.set(key, [...(own.get(key) ?? []), algorithm]);
    }
    for (const { spot, algorithm } of mains) stars.set(spotKey(spot), algorithm);
  }, null);
}

/** Replaces one of your own algorithms. It moves along when the new moves solve another case. */
export function editAlgorithm(from: Placed, to: Placed, isMain: boolean): void {
  changeAlgorithms((own, stars) => {
    const [oldKey, newKey] = [spotKey(from.spot), spotKey(to.spot)];
    const old = own.get(oldKey) ?? [];
    if (oldKey === newKey) own.set(oldKey, old.map((a) => (a === from.algorithm ? to.algorithm : a)));
    else {
      setOrRemove(own, oldKey, old.filter((a) => a !== from.algorithm));
      own.set(newKey, [...(own.get(newKey) ?? []), to.algorithm]);
    }
    if (stars.get(oldKey) === from.algorithm) stars.delete(oldKey);
    if (isMain) stars.set(newKey, to.algorithm);
  }, null);
}

const setOrRemove = (own: Map<string, readonly string[]>, key: string, list: readonly string[]) => {
  if (list.length) own.set(key, list);
  else own.delete(key);
};

/** Its star is remembered, so putting it back makes it the main one again if it was. */
export function deleteAlgorithm({ spot, algorithm }: Placed): void {
  const key = spotKey(spot);
  const list = state.ownAlgorithms.get(key) ?? [];
  const index = list.indexOf(algorithm);
  if (index < 0) return;
  changeAlgorithms((own) => setOrRemove(own, key, list.toSpliced(index, 1)), { spot: key, algorithm, index, at: Date.now() });
}

export function undoDelete(): void {
  const { deleted } = state;
  if (!deleted) return;
  changeAlgorithms((own) => own.set(deleted.spot, (own.get(deleted.spot) ?? []).toSpliced(deleted.index, 0, deleted.algorithm)), null);
}

export const groupName = (names: AppState['groupNames'], set_: CaseSetId, group: string) => names.get(groupKey(set_, group)) ?? group;

/** An empty name, or the original one, goes back to the default. */
export function renameGroup(set_: CaseSetId, group: string, name: string): void {
  const id = groupKey(set_, group);
  const clean = name.trim();
  const groupNames = new Map(state.groupNames);
  const custom = clean !== '' && clean !== group;
  if (custom) groupNames.set(id, clean);
  else groupNames.delete(id);
  set({ groupNames });
  save({ kind: GROUP, id, value: custom ? clean : null });
}
