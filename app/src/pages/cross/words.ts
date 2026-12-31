// How the Planner says things about a solution, on its card and in the text that gets copied.

import { SLOT_NAMES, type Slot } from '../../cases/cases.ts';
import { plural } from '../../algorithms/words.ts';
import { LIST } from '../../cross/costs.ts';
import { type Front, frontOf, sideInFront, TURN_TO } from '../../cross/holding.ts';
import type { Solution } from '../../cross/list.ts';
import type { ColorWords } from '../../cube/colorNames.ts';
import { type Color, sideColors } from '../../cube/colors.ts';
import type { Face } from '../../cube/geometry.ts';
import { type Move, writeAlgorithm, type WideStyle } from '../../cube/notation.ts';
import { type Plan, tilesOf } from './Planning.ts';

/** The colors as they are in the settings, and what they are called on screen. */
export interface Colors { top: Color; front: Color; words: ColorWords }
export const colorOf = ({ top, front }: Colors, side: string): Color => sideColors(top, front)[side as Face];
const nameOf = (colors: Colors, side: string) => colors.words[colorOf(colors, side)].name;
export const frontColor = (colors: Colors, front: Front): Color => colorOf(colors, sideInFront(front));
/** Like "Red in front". */
export const inFront = (colors: Colors, front: Front) => `${nameOf(colors, sideInFront(front))} in front`;
const lower = (text: string) => text[0].toLowerCase() + text.slice(1);

export const pairsText = (pairs: readonly Slot[]) => pairs.map((s) => SLOT_NAMES[s].toLowerCase()).join(' and ');
export const whatText = (type: string, pairs: readonly Slot[]) => `${type}${pairs.length ? `, ${pairsText(pairs)}` : ''}`;
/** The colors of a pair, because the cube may be held in another way by then. */
export const alsoText = (colors: Colors, slot: Slot) => `Also solves the ${nameOf(colors, slot[1]).toLowerCase()} and ${nameOf(colors, slot[0]).toLowerCase()} pair`;

/** How the cube is picked up, or null for home grip. */
export function thumbText({ start: [left, right] }: Solution): string | null {
  const place = left || right;
  if (!place) return null;
  return `${left ? 'Left' : 'Right'} thumb ${place === 1 ? 'on top' : place === 2 ? 'on the back' : 'at the bottom'}`;
}

export interface Reason { isGood: boolean; text: string }
/** So wide, in pixels, is what a card has room for, and about so wide are a letter, the sign and the gap in between. */
const ROOM = { all: 266, letter: 6.3, sign: 16, gap: 12 };

/** What's good about the turns and what costs time. The most important comes first when there isn't room for everything, and what's good is on the left. */
export function reasonsFor({ moves, regrips }: Solution): Reason[] {
  const backTurns = moves.filter((m) => m[0] === 'B').length;
  const halfTurns = moves.filter((m) => m === 'F2' || m === 'B2').length;
  const all: Reason[] = [regrips ? { isGood: false, text: plural(regrips, 'regrip') } : { isGood: true, text: 'No regrips' }];
  if (backTurns) all.push({ isGood: false, text: plural(backTurns, 'B turn') });
  if (halfTurns > 1) all.push({ isGood: false, text: `${halfTurns} slow turns` });
  if (!backTurns) all.push({ isGood: true, text: 'No B turns' });
  let width = 0;
  const fits = all.filter(({ text }) => {
    const more = text.length * ROOM.letter + ROOM.sign + (width ? ROOM.gap : 0);
    if (width + more > ROOM.all) return false;
    width += more;
    return true;
  });
  return [...fits.filter((r) => r.isGood), ...fits.filter((r) => !r.isGood)];
}

/** How easy it is to turn next to the nicest one, from 1 to 5. It isn't a time. */
export const easeOf = ({ rating }: Solution, nicest: Solution) => Math.max(1, 5 - Math.round((rating - nicest.rating) / LIST.forEachBar));

/** What the hint about the number of moves says: the nicest one can be longer than the shortest. */
export const movesText = (shortest: number, nicest: number) => (shortest < nicest ? `${shortest} or ${nicest}` : `${nicest}`);

/** The scramble and the solution as plain text. The turns in it always lead to the same cube, whoever does them. */
export function copyText(plan: Plan, colors: Colors, wide: WideStyle): string {
  const { scramble, here, own, pick } = plan;
  const { type, pairs, list } = scramble!.cross!;
  const write = (moves: readonly Move[]) => writeAlgorithm(moves, wide);
  const start = [
    whatText(type, pairs),
    `Scramble: ${write(scramble!.moves)} (${nameOf(colors, 'U').toLowerCase()} on top, ${nameOf(colors, 'F').toLowerCase()} in front)`,
  ];
  if (here) {
    const { moves } = here.solution;
    return [...start, `Then I turned: ${write(here.turn ? [...own, here.turn] : own)}`, `Solution: ${write(moves)} (${plural(moves.length, 'move')})`].join('\n');
  }
  const solution = list.solutions[pick];
  const { moves, front, endsHome, also } = solution;
  const [first, ...reasons] = [...reasonsFor(solution).map(({ text }, i) => (i ? text.replace(/^No /, 'no ') : text)), ...(endsHome ? ['ends in home grip'] : [])];
  const isShortest = pick > 0 && pick === shortestOf(list.solutions, list.shortest);
  const place = pick ? `Number ${pick + 1} of ${list.solutions.length}${isShortest ? ', the shortest' : ''}` : 'Nicest';
  return [
    ...start,
    `Solution: ${write(tilesOf(solution))} (${plural(moves.length, 'move')})`,
    `Start: ${[...(front ? [lower(inFront(colors, front))] : []), lower(thumbText(solution) ?? 'Home grip')].join(', ')}`,
    `${[first, ...reasons].join(', ')}. ${place}. ${list.level} to see.${pick && pick === list.easiest ? ' The easiest one to see.' : ''}`,
    ...also.map((slot) => `${alsoText(colors, slot)}.`),
  ].join('\n');
}
/** The one that's marked as the shortest. */
export const shortestOf = (solutions: readonly Solution[], shortest: number) => solutions.findIndex(({ moves }) => moves.length === shortest);
/** Which side a solution from here has in front, when the cube was turned as a whole. */
export const frontAfter = (turn: Move): Front => (turn ? TURN_TO.indexOf(turn) as Front : frontOf('F'));
