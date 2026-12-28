// The checker's findings in plain words.

import { SLOT_NAMES, type Spot } from '../cases/cases.ts';
import { type Move, writeMove, type WideStyle } from '../cube/notation.ts';
import { type AppState, findSame, spotKey } from '../state/appStore.ts';
import { type Broken, type CheckResult, LONGEST, type Match } from './check.ts';

type Library = Pick<AppState, 'ownAlgorithms'>;

export const plural = (n: number, word: string) => `${n.toLocaleString('en')} ${word}${n === 1 ? '' : 's'}`;
export const list = (items: string[]) => (items.length < 2 ? items.join() : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`);

/** Like "F2L 4, back left". */
export const spotName = ({ case: c, slot }: Spot) => c.name + (slot ? `, ${SLOT_NAMES[slot].toLowerCase()}` : '');

const brokenParts = (broken: Broken[]) => list(broken.map((b) => (b === 'cross' ? 'the cross' : `the ${SLOT_NAMES[b].toLowerCase()} pair`)));

/** Why a line isn't an algorithm for any case, in a few words. */
export function shortReason(result: Exclude<CheckResult, { kind: 'solves' }>): string {
  switch (result.kind) {
    case 'empty': return '';
    case 'unreadable': return `Can't read “${result.text}”`;
    case 'too-long': return `More than ${LONGEST} moves`;
    case 'does-nothing': return 'Leaves the cube as it was';
    case 'breaks': return `Breaks ${brokenParts(result.broken)}`;
  }
}

const turns = ({ before, after }: Match, wide: WideStyle) => {
  const start = before && `start with ${writeMove(before, wide)}`;
  const finish = after && `finish with ${writeMove(after, wide)}`;
  return [start, finish].filter(Boolean).join(' and ');
};

export interface Verdict {
  tone: 'good' | 'other' | 'bad' | 'plain';
  title: string;
  detail: string;
  /** The moves to show as tiles, with any missing turn already added. */
  moves: Move[];
  unreadable?: string;
  /** What can be added or saved, and the words on its button. */
  add?: { match: Match; label: string };
  /** What to show on the cube: these moves, from this case or from wherever they start. */
  watchFrom?: 'case' | 'own start';
}

/** What to tell someone who is typing an algorithm for `wanted`. `editing` is the text it had before. */
export function verdictFor(result: CheckResult, wanted: Spot, library: Library, wide: WideStyle, editing?: string): Verdict {
  const { name } = wanted.case;
  switch (result.kind) {
    case 'empty':
      return { tone: 'plain', title: 'Type or paste your moves', detail: 'Brackets, Rw and missing spaces are all fine.', moves: [] };
    case 'unreadable': {
      const last = result.moves.at(-1);
      return {
        tone: 'bad', title: shortReason(result), moves: result.moves, unreadable: result.text,
        detail: last ? `Everything up to there is fine. Check what comes after ${writeMove(last, wide)}.` : "Moves look like R, U', F2, r or M.",
      };
    }
    case 'breaks':
      return {
        tone: 'bad', title: "This one doesn't solve a case", moves: result.moves, watchFrom: 'case',
        detail: `It breaks ${brokenParts(result.broken)}. A move may be missing or turned the wrong way.`,
      };
    case 'does-nothing':
      return { tone: 'bad', title: shortReason(result), detail: "All the moves cancel out, so there's nothing to solve with it.", moves: result.moves };
    case 'too-long':
      return { tone: 'bad', title: shortReason(result), detail: "That's longer than any normal algorithm.", moves: result.moves };
  }

  const match = result.matches.find((m) => spotKey(m.spot) === spotKey(wanted)) ?? result.matches[0];
  const isWanted = spotKey(match.spot) === spotKey(wanted);
  const algorithm = match.moves.join(' ');
  const watchFrom = isWanted ? 'case' : 'own start';
  if (algorithm === editing) {
    return { tone: 'plain', title: 'No changes yet', detail: 'Edit the moves above and CubeForge will check them again.', moves: result.moves, watchFrom };
  }
  const same = findSame(library, match.spot, algorithm);
  // While editing, turning a half turn the other way is still a change.
  if (same !== undefined && same !== editing) {
    return { tone: 'plain', title: 'You already have this one', detail: `It's in ${spotName(match.spot)}.`, moves: result.moves, watchFrom };
  }
  const missing = turns(match, wide);
  if (!isWanted) {
    return {
      tone: 'other', title: `This solves ${spotName(match.spot)}`, detail: `Not ${name}, but it's a good algorithm${missing && ` if you ${missing}`}.`,
      moves: match.moves, add: { match, label: `Add to ${match.spot.case.name}` }, watchFrom,
    };
  }
  if (missing) {
    return {
      tone: 'good', title: 'Works from a different angle', detail: `It solves ${name} if you ${missing}.`,
      moves: match.moves, add: { match, label: 'Add with that turn' }, watchFrom,
    };
  }
  const detail = {
    pll: 'The whole cube ends up solved.',
    oll: 'The top ends up all one color, and nothing else is disturbed.',
    f2l: 'The pair goes in, and nothing else is disturbed.',
  }[wanted.set];
  return { tone: 'good', title: `Solves ${name}`, detail, moves: match.moves, add: { match, label: editing ? 'Save changes' : 'Add algorithm' }, watchFrom };
}

