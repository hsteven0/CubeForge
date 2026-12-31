import type { ReactNode } from 'react';
import type { Slot } from '../../cases/cases.ts';
import { Segments } from '../../components/controls.tsx';
import { MOVES } from '../../cross/difficulty.ts';
import { changeOptions, CROSS_TYPES, type CrossOptions, type CrossType, movesInWords, numberLabel, PAIRS_IN, SEEN, type Seen, toggleMoves } from '../../cross/options.ts';
import type { Scramble } from '../../scramble/ScrambleLine.ts';
import { getApp, useApp } from '../../state/appStore.ts';
import { setCross } from '../../state/scrambleLines.ts';
import { SlotGrid } from '../algorithm/SlotMap.tsx';
import { useTables } from './tablesText.ts';

const ABOUT: Record<CrossType, string> = {
  Cross: 'The four bottom edges.', 'X-Cross': 'The cross plus one F2L pair.', 'XX-Cross': 'The cross plus two F2L pairs.',
};
const ABOUT_SEEING: Record<Seen, string> = {
  Any: 'From easy to hard, whatever comes up.',
  Easy: 'Easier to find and follow than most with as many moves.',
  Medium: 'About as hard as most with as many moves.',
  Hard: 'Harder than most with as many moves: flipped or hidden pieces, and more to keep track of.',
};
const same = <T extends string>(all: readonly T[]) => all.map((x): [T, ReactNode] => [x, x]);

/** What to solve and how hard. The Planner and the Trainer share it. */
export function OptionsForm({ scramble }: { scramble: Scramble | null }) {
  const options = useApp((s) => s.history.cross);
  const tables = useTables();
  const { type, pairs, see } = options;
  const moves = movesInWords(options);
  const count = PAIRS_IN[type];
  const picked = pairs.slice(0, count);
  const change = (next: Partial<CrossOptions>) => {
    const before = getApp().history.cross;
    const after = changeOptions(before, next);
    if (JSON.stringify(before) !== JSON.stringify(after)) setCross(after);
  };
  const pick = (slot: Slot) => change({ pairs: picked.includes(slot) ? picked.filter((s) => s !== slot) : [...picked, slot].slice(-count) });

  return (
    <div className="scroll cross-options">
      <section>
        <b className="label">What to solve</b>
        <Segments options={same(CROSS_TYPES)} value={type} onChange={(t) => change({ type: t })} />
        <p>{ABOUT[type]}</p>
      </section>
      {count > 0 && (
        <section>
          <b className="label">Which {count > 1 ? 'two pairs' : 'pair'}</b>
          <div className="pairs">
            <SlotGrid label="Pairs" chosen={picked} random={scramble?.cross?.pairs.filter((s) => !picked.includes(s))} onPick={pick} />
            <div>
              <p>Seen from above, with the front of the cube at the bottom.</p>
              <button className="button small" onClick={() => change({ pairs: [] })}>{picked.length ? 'Pick at random' : 'Random: on'}</button>
            </div>
          </div>
          {picked.length > 0 && picked.length < count && <p>The other pair is random{scramble ? ', outlined above' : ''}.</p>}
        </section>
      )}
      <section>
        <b className="label">Moves</b>
        <div className="move-numbers" role="group" aria-label="Moves">
          {MOVES[type].map(({ number }) => (
            <button key={number} aria-pressed={options.moves[type].includes(number)} onClick={() => change({ moves: toggleMoves(options, number) })}>{numberLabel(type, number)}</button>
          ))}
        </div>
        <p>{moves ? `The shortest solution takes ${moves}.` : 'Any number of moves.'}</p>
      </section>
      <section>
        <b className="label">How hard to see</b>
        <Segments<Seen> options={same(SEEN)} value={see} onChange={(s) => change({ see: s })} />
        <p>{ABOUT_SEEING[see]}</p>
      </section>
      {tables.phase === 'ready' && tables.problem && <p className="tables-problem">The solver’s tables couldn’t be saved, so building them happens again next time. {tables.problem}</p>}
    </div>
  );
}
