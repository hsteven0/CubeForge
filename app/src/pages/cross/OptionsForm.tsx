import type { ReactNode } from 'react';
import type { Slot } from '../../cases/cases.ts';
import { Segments } from '../../components/controls.tsx';
import {
  changeOptions, CROSS_TYPES, type CrossOptions, type CrossType, DIFFICULTIES, type Difficulty, highestLongest, LOWEST_LONGEST, PAIRS_IN,
} from '../../cross/options.ts';
import type { Scramble } from '../../scramble/ScrambleLine.ts';
import { getApp, useApp } from '../../state/appStore.ts';
import { setCross } from '../../state/scrambleLines.ts';
import { SlotGrid } from '../algorithm/SlotMap.tsx';
import { useTables } from './tablesText.ts';

const ABOUT: Record<CrossType, string> = {
  Cross: 'The four bottom edges.', 'X-Cross': 'The cross plus one F2L pair.', 'XX-Cross': 'The cross plus two F2L pairs.',
};
const same = <T extends string>(all: readonly T[]) => all.map((x): [T, ReactNode] => [x, x]);

/** What to solve and how hard. The Planner and the Trainer share it. */
export function OptionsForm({ scramble }: { scramble: Scramble | null }) {
  const options = useApp((s) => s.history.cross);
  const tables = useTables();
  const { type, pairs, difficulty, longest, scrambles } = options;
  const count = PAIRS_IN[type];
  const isRandom = scrambles === 'random';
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
      <section className={isRandom ? 'faded' : ''}>
        <b className="label">Difficulty</b>
        <Segments<Difficulty> options={same(DIFFICULTIES)} value={difficulty} disabled={isRandom} onChange={(d) => change({ difficulty: d })} />
      </section>
      <section className={isRandom ? 'faded' : ''}>
        <b className="label">Longest solution</b>
        <div className="stepper">
          <button className="button" aria-label="Shorter" disabled={isRandom || longest <= LOWEST_LONGEST} onClick={() => change({ longest: longest - 1 })}>−</button>
          <b>{longest}</b>
          <button className="button" aria-label="Longer" disabled={isRandom || longest >= highestLongest(type)} onClick={() => change({ longest: longest + 1 })}>+</button>
          <span>moves</span>
        </div>
      </section>
      <section>
        <b className="label">Scramble type</b>
        <Segments<CrossOptions['scrambles']> options={[['guaranteed', 'Guaranteed'], ['random', 'Random']]} value={scrambles} onChange={(s) => change({ scrambles: s })} />
        <p>{isRandom ? 'Any position, however many moves it needs.' : `Always solvable in ${longest} moves or fewer.`}</p>
      </section>
      {tables.phase === 'ready' && tables.problem && <p className="tables-problem">The solver’s tables couldn’t be saved, so building them happens again next time. {tables.problem}</p>}
    </div>
  );
}
