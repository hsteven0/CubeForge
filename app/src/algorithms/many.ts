// Adding a whole list of algorithms at once: one per line, with optional names and comments.

import { CASE_SETS, type Spot } from '../cases/cases.ts';
import { comparable } from '../cube/notation.ts';
import { type AppState, findSame, mainAlgorithm, type Placed, spotKey } from '../state/appStore.ts';
import { checkAlgorithm, type CheckResult, type Match } from './check.ts';
import { list, plural, shortReason, spotName } from './words.ts';

export const SAMPLE = `# One algorithm per line. Names are optional
T Perm: R U R' U' R' F R2 U' R' U' R U R' F'
Sune: (R U R' U) (R U2 R')
Jb Perm: RUR'F'RUR'U'R'FR2U'R'U'

# Spaces and brackets don't matter, but capitals do:
# R turns one layer, r (or Rw) turns two
R U R' U R U2 R' U R U' R'
fRUR'U'f'
Rw U R' U' Rw' F R F'

# Broken on purpose, to show what happens
R U R' U' R' F R2 U' R'
R U R' U' X F R F'`;

/** The lines with something to check. Empty lines and comments are left out. */
export const linesOf = (text: string) => text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !/^(#|\/\/)/.test(l));

/** Remembers results, because most lines stay the same while someone edits one of them. */
export type Checked = Map<string, CheckResult>;

/** Checks a few lines at a time, so the window stays responsive however long the list is. */
export async function checkLines(lines: readonly string[], checked: Checked, isCancelled: () => boolean): Promise<void> {
  let pause = performance.now() + 8;
  for (const line of lines) {
    if (checked.has(line)) continue;
    checked.set(line, checkAlgorithm(line));
    if (performance.now() < pause) continue;
    await new Promise((resolve) => setTimeout(resolve));
    if (isCancelled()) return;
    pause = performance.now() + 8;
  }
}

export interface Row {
  id: number;
  /** As it was typed. */
  line: string;
  kind: 'ready' | 'have' | 'repeat' | 'bad';
  /** What it solves, or what is wrong with it. */
  note: string;
  match?: Match;
  /** The moves with any missing turn, or the ones that are already there. */
  algorithm?: string;
  isMain?: boolean;
  /** The row above is for the same case. */
  sameCase?: boolean;
}

export interface Overview {
  /** In the order to show them. */
  rows: Row[];
  ready: number;
  bad: number;
  have: number;
  repeats: number;
  toAdd: Placed[];
  /** Stars that move to another algorithm. */
  newMains: Placed[];
}

/** The rows for one case, and the repeats of each. */
interface Group { spot: Spot; rows: Row[]; repeats: Map<Row, Row[]> }

/** `stars` holds the algorithm that was clicked for each spot. */
export function overview(lines: readonly string[], checked: Checked, app: Pick<AppState, 'ownAlgorithms' | 'mainAlgorithms'>, stars: ReadonlyMap<string, string>): Overview {
  const bad: Row[] = [];
  const groups = new Map<string, Group>();
  const seen = new Map<string, Row>();

  lines.forEach((line, id) => {
    const result = checked.get(line);
    if (!result || (result.kind === 'empty' && line.endsWith(':'))) return; // Only a heading, like "PLL:".
    if (result.kind !== 'solves') {
      bad.push({ id, line, kind: 'bad', note: shortReason(result) || 'No moves here' });
      return;
    }
    const [match] = result.matches;
    const key = spotKey(match.spot);
    const group: Group = groups.get(key) ?? { spot: match.spot, rows: [], repeats: new Map() };
    groups.set(key, group);
    const first = seen.get(`${key} ${comparable(match.moves)}`);
    if (first) {
      const row: Row = { id, line, kind: 'repeat', note: 'Same as above', match };
      group.repeats.set(first, [...(group.repeats.get(first) ?? []), row]);
      return;
    }
    const same = findSame(app, match.spot, match.moves.join(' '));
    const name = spotName(match.spot);
    const row: Row = same === undefined
      ? { id, line, kind: 'ready', note: name + (match.before || match.after ? ', turn added' : ''), match, algorithm: match.moves.join(' ') }
      : { id, line, kind: 'have', note: `Already in ${name}`, match, algorithm: same };
    seen.set(`${key} ${comparable(match.moves)}`, row);
    group.rows.push(row);
  });

  const newMains: Placed[] = [];
  for (const [key, { spot, rows }] of groups) {
    const now = mainAlgorithm(app, spot);
    const clicked = stars.get(key);
    const main = rows.some((r) => r.algorithm === clicked) ? clicked : now;
    rows.forEach((row, i) => {
      row.isMain = row.algorithm === main;
      row.sameCase = i > 0;
      if (row.isMain && main !== now) newMains.push({ spot, algorithm: row.algorithm! });
    });
  }

  // What needs fixing first, then cases with something new, then the rest.
  const isNew = (g: { rows: Row[] }) => g.rows.some((r) => r.kind === 'ready');
  const sorted = [...groups.values()].sort((a, b) => Number(isNew(b)) - Number(isNew(a)));
  const good = sorted.flatMap(({ rows, repeats }) => rows.flatMap((r) => [r, ...(repeats.get(r) ?? [])]));
  const count = (kind: Row['kind']) => good.filter((r) => r.kind === kind).length;
  return {
    rows: [...bad, ...good],
    ready: count('ready'), bad: bad.length, have: count('have'), repeats: count('repeat'),
    toAdd: good.flatMap((r) => (r.kind === 'ready' ? [{ spot: r.match!.spot, algorithm: r.algorithm! }] : [])),
    newMains,
  };
}

/** The message after pressing the button. */
export function addedMessage({ toAdd, newMains, bad }: Overview): { title: string; detail: string } {
  if (!toAdd.length) {
    return {
      title: `Changed ${plural(newMains.length, 'main algorithm')}`,
      detail: bad ? 'The ones that need a look are still in the box, so you can fix them.' : 'Your other algorithms are still under each case.',
    };
  }
  const perSet = CASE_SETS.flatMap((set) => {
    const n = toAdd.filter((a) => a.spot.set === set).length;
    return n ? [`${n} ${set.toUpperCase()}`] : [];
  });
  return {
    title: `Added ${list(perSet)} algorithm${toAdd.length === 1 ? '' : 's'}`,
    detail: (newMains.length ? `${plural(newMains.length, 'main algorithm')} changed. ` : '')
      + (bad ? 'The ones that need a look are still in the box, so you can fix them.' : 'Find them under each case, marked as added by you.'),
  };
}
