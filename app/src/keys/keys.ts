// Which key does what. Keys go by their place on the keyboard, so another layout keeps the same shape.

import type { Move } from '../cube/notation.ts';

/** With what each one turns. The defaults follow csTimer's virtual cube, with its duplicate keys used for f and M. */
const TURNS = {
  U: 'KeyJ', "U'": 'KeyF', R: 'KeyI', "R'": 'KeyK', F: 'KeyH', "F'": 'KeyG', D: 'KeyS', "D'": 'KeyL', L: 'KeyD', "L'": 'KeyE', B: 'KeyW', "B'": 'KeyO',
  u: 'Comma', "u'": 'KeyC', r: 'KeyU', "r'": 'KeyM', f: 'KeyT', "f'": 'KeyB', d: 'KeyZ', "d'": 'Slash', l: 'KeyV', "l'": 'KeyR',
  M: 'KeyX', "M'": 'Period', S: 'BracketLeft', "S'": 'Quote', x: 'KeyY', "x'": 'KeyN', y: 'Semicolon', "y'": 'KeyA', z: 'KeyP', "z'": 'KeyQ',
} as const;
const ACTIONS = { go: 'Space', next: 'ArrowRight', previous: 'ArrowLeft', undo: 'Backspace', restart: 'Enter', hint: 'ArrowDown', hide: 'ArrowUp', keyboard: 'Backquote' } as const;

export type TurnKey = keyof typeof TURNS;
export type ActionKey = keyof typeof ACTIONS;
export type KeyId = TurnKey | ActionKey;
export type Keys = Readonly<Record<KeyId, string>>;

export const DEFAULT_KEYS: Keys = { ...ACTIONS, ...TURNS };
const IDS = Object.keys(DEFAULT_KEYS) as KeyId[];
export const isTurn = (id: KeyId): id is TurnKey => id in TURNS;

export const ACTION_NAMES: [ActionKey, string][] = [
  ['go', 'Start and stop the timer, play and pause'], ['next', 'Next scramble or move'], ['previous', 'Previous scramble or move'],
  ['undo', 'Undo my last turn'], ['restart', 'Start over, or give up a solve'], ['hint', 'Show a hint'], ['hide', 'Hide or show the moves'],
  ['keyboard', 'Turn keyboard control on or off'],
];
export const TURN_NAMES: [TurnKey, string][] = [
  ['U', 'Top'], ['R', 'Right'], ['F', 'Front'], ['D', 'Bottom'], ['L', 'Left'], ['B', 'Back'],
  ['u', 'Top, wide'], ['r', 'Right, wide'], ['f', 'Front, wide'], ['d', 'Bottom, wide'], ['l', 'Left, wide'],
  ['M', 'Middle slice'], ['S', 'Front slice'], ['x', 'Rotate like R'], ['y', 'Rotate like U'], ['z', 'Rotate like F'],
];
export const otherWay = (id: TurnKey) => `${id}'` as TurnKey;

/** Escape always leaves something, and keys like Shift only change other keys. */
const USABLE = /^(Key[A-Z]|Digit\d|Numpad\w+|Arrow(Up|Down|Left|Right)|Intl\w+|Space|Enter|Backspace|Delete|Insert|Home|End|PageUp|PageDown|Backquote|Minus|Equal|BracketLeft|BracketRight|Backslash|Semicolon|Quote|Comma|Period|Slash)$/;
export const canUse = (code: string) => USABLE.test(code);

const NAMES: Record<string, string> = {
  Semicolon: ';', Comma: ',', Period: '.', Slash: '/', Quote: "'", BracketLeft: '[', BracketRight: ']', Backquote: '`', Minus: '-', Equal: '=', Backslash: '\\',
  ArrowRight: '→', ArrowLeft: '←', ArrowUp: '↑', ArrowDown: '↓', PageUp: 'Page Up', PageDown: 'Page Down',
  NumpadAdd: 'Num +', NumpadSubtract: 'Num -', NumpadMultiply: 'Num *', NumpadDivide: 'Num /', NumpadDecimal: 'Num .',
};
/** What is printed on the keys here, when the browser knows. On a German keyboard KeyY says Z. */
let printed: ReadonlyMap<string, string> = new Map();
export async function readPrintedKeys(): Promise<void> {
  const { keyboard } = navigator as Navigator & { keyboard?: { getLayoutMap?: () => Promise<Iterable<[string, string]>> } };
  const map = await keyboard?.getLayoutMap?.().catch(() => null);
  if (map) printed = new Map([...map].filter(([, text]) => /^[^\s\p{M}]$/u.test(text)));
}
export const keyName = (code: string): string => printed.get(code)?.toUpperCase()
  ?? NAMES[code] ?? code.replace(/^(Key|Digit)/, '').replace(/^Numpad/, 'Num ').replace(/^Intl/, '');

/** The key for a move, twice for a half turn. */
export function keysFor(keys: Keys, move: Move): string {
  const code = keys[(move[0] + (move.endsWith("'") ? "'" : '')) as KeyId];
  const name = code ? keyName(code) : '–';
  return move.includes('2') ? name + name : name;
}

export const idOf = (keys: Keys, code: string): KeyId | undefined => IDS.find((id) => keys[id] === code);

/** From a file anyone can edit. Everything always has exactly one key of its own. */
export function readKeys(saved: unknown): Keys {
  const from = typeof saved === 'object' && saved !== null ? (saved as Record<string, unknown>) : {};
  const keys: Partial<Record<KeyId, string>> = {};
  const taken = new Set<string>();
  const take = (id: KeyId, code: unknown) => {
    if (keys[id] || typeof code !== 'string' || !canUse(code) || taken.has(code)) return;
    keys[id] = code;
    taken.add(code);
  };
  for (const id of IDS) take(id, from[id]);
  for (const id of IDS) take(id, DEFAULT_KEYS[id]);
  for (const id of IDS) for (const code of Object.values(DEFAULT_KEYS)) take(id, code);
  return keys as Keys;
}

/** Gives something another key. Whatever had that key gets the old one. */
export function changeKey(keys: Keys, id: KeyId, code: string): { keys: Keys; moved: KeyId | null } {
  const other = idOf(keys, code);
  const moved = other && other !== id ? other : null;
  return { keys: { ...keys, [id]: code, ...(moved && { [moved]: keys[id] }) }, moved };
}
