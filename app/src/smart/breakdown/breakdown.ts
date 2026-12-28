// Everything the "Last solve" tab and the replay show, worked out from a recording.

import { applyMove, type CubeState, SOLVED } from '../../cube/cube.ts';
import { sideColors } from '../../cube/colors.ts';
import type { Face } from '../../cube/geometry.ts';
import type { Move } from '../../cube/notation.ts';
import type { Recording } from '../recording.ts';
import { toCountedMoves } from './moves.ts';
import type { Arrivals } from './goesIn.ts';
import { asHandsSaw, rotationsBetween, waysHeld } from './rotations.ts';
import { type Group, splitSolve, splitStart, type Step } from './split.ts';

/** Turning the whole cube is shown, but it isn't a move. */
export type Item = { kind: 'rotation'; move: Move } | {
  kind: 'move';
  move: Move;
  /** 1 for the first move of the solve. */
  number: number;
  /** It got lost on the way and was asked for again. */
  recovered: boolean;
};

export interface Card {
  /** The part of the bar it belongs to. Null when the solve isn't split. */
  group: Group | null;
  name: string;
  /** Like "yellow" for the cross. */
  about?: string;
  items: Item[];
  /** How many of them are moves. */
  moves: number;
  /** In ms since the solve started. Looking before the first move belongs to it. */
  start: number;
  end: number;
  /** The time isn't exact, because a turn at its start or end got lost on the way. */
  isAbout: boolean;
  skipped?: boolean;
}

/** One turn for the replay. */
export interface Quarter { move: Move; time: number; /** The move it belongs to, from 1. */ number: number }

export interface Breakdown {
  cards: Card[];
  /** Why there are no steps, or not all of them. */
  why: null | 'other-method' | 'not-solved' | 'incomplete';
  moves: number;
  recovered: number;
  quarters: Quarter[];
  /** Which pieces went in when, counted in quarter turns. Null when the solve has no such steps or wasn't finished. */
  glow: Arrivals | null;
}

/** What was practiced, when it wasn't a whole solve. */
export type Practiced = { group: Group; name: string; /** The side of the cross. */ bottom?: Face } | null;

/** Turns without a known time are spread evenly between the ones around them. */
export function spreadTimes(times: readonly (number | null)[], total: number): number[] {
  const all = [...times];
  for (let i = 0; i < all.length; i++) {
    if (all[i] !== null) continue;
    let to = i;
    while (to < all.length && all[to] === null) to++;
    const [before, after] = [i ? all[i - 1]! : 0, to < all.length ? all[to]! : total];
    // The last turn of a solve is its end.
    const parts = to < all.length ? to - i + 1 : to - i;
    for (let k = i; k < to; k++) all[k] = before + ((after - before) * (k - i + 1)) / parts;
  }
  return all as number[];
}

export function breakDown(recording: Recording, total: number, practiced: Practiced): Breakdown {
  const { start, moves: recorded, held, asAsked = null, incomplete, gap } = recording;
  const turns = recorded.map((m) => m.move);
  const times = spreadTimes(recorded.map((m) => m.time), total);
  const states: CubeState[] = [start];
  for (const turn of turns) states.push(applyMove(states.at(-1)!, turn));

  const end = turns.length;
  const whole: Step = { group: practiced?.group ?? 'cross', name: practiced?.name ?? (incomplete ? 'The moves that arrived' : 'All moves'), from: 0, to: end };
  let steps: Step[] = [whole];
  let bottom: Face | null = practiced?.bottom ?? null;
  let why: Breakdown['why'] = null;
  let glow: Arrivals | null = null;
  if (incomplete) {
    why = 'incomplete';
    // Up to where the first turns went missing, everything is certain.
    const split = practiced || gap === undefined ? null : splitStart(states.slice(0, gap + 1), turns.slice(0, gap), times);
    if (split) {
      bottom = split.bottom;
      whole.name = 'The rest, as far as it arrived';
      steps = [...split.steps, { ...whole, from: split.steps.at(-1)!.to }];
    }
  } else if (!practiced) {
    const split = splitSolve(states, turns, times);
    if (split) ({ bottom, steps, glow } = split);
    else why = states[end] === SOLVED ? 'other-method' : 'not-solved';
  }

  const ways = waysHeld(held, times, asAsked);
  const quarters: Quarter[] = [];
  let way = 0;
  let number = 0;
  const cards = steps.map((step): Card => {
    const items: Item[] = [];
    for (const { move, quarters: parts } of toCountedMoves(turns, step.from, step.to)) {
      const next = ways[parts[0]];
      items.push(...rotationsBetween(way, next).map((r) => ({ kind: 'rotation' as const, move: r })));
      way = next;
      number++;
      items.push({ kind: 'move', move: asHandsSaw(move, way), number, recovered: parts.some((i) => recorded[i].recovered) });
      for (const i of parts) quarters[i] = { move: turns[i], time: times[i], number };
    }
    const [from, to] = [step.from ? times[step.from - 1] : 0, step.to === end ? Math.max(total, times[end - 1] ?? 0) : step.to ? times[step.to - 1] : 0];
    const unknown = (i: number) => i >= 0 && recorded[i]?.time === null;
    const looks = step.looks ? `${['', '', 'two', 'three', 'four'][step.looks] ?? step.looks} looks` : undefined;
    const group = practiced || (bottom && step.name !== whole.name) ? step.group : null;
    return {
      group,
      name: step.name, items, moves: items.filter((i) => i.kind === 'move').length,
      about: group === 'cross' && bottom ? sideColors(recording.top, recording.front)[bottom].toLowerCase() : step.skipped ? 'skipped' : looks,
      start: from, end: Math.max(from, to), isAbout: unknown(step.from - 1) || unknown(step.to - 1), ...(step.skipped && { skipped: true }),
    };
  });
  return { cards, why, moves: number, recovered: recorded.filter((m) => m.recovered).length, quarters, glow };
}
