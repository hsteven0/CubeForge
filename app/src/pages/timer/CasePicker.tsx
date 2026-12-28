import { useEffect, useEffectEvent, useState } from 'react';
import { type Case, CASES, type CaseSetId } from '../../cases/cases.ts';
import { CasePicture } from '../../components/CasePicture.tsx';
import { caseKey, groupName, useApp } from '../../state/appStore.ts';
import { PRACTICE_FILTERS, type PracticeFilter } from '../../state/history.ts';
import { practice } from '../../state/scrambleLines.ts';
import { GroupName } from '../algorithm/GroupName.tsx';
import { PAGES } from '../pages.ts';

const FILTER_NAMES: Record<PracticeFilter, string> = { all: 'All', learning: 'Learning', known: 'Known', none: 'None', mine: 'My picks' };

/** Fills the window. Nothing changes until Practice is pressed. */
export function CasePicker({ set, onClose }: { set: CaseSetId; onClose: () => void }) {
  const { history, known, settings, groupNames } = useApp((s) => s);
  const before = history.practice.get(set)!;
  const cases = CASES[set];
  const [chosen, setChosen] = useState<ReadonlySet<number>>(new Set(before.cases));
  const [mine, setMine] = useState<readonly number[]>(() =>
    // A choice from before that isn't one of the other buttons can only have been made by hand.
    (!before.mine.length && !before.filter && before.cases.length < cases.length ? before.cases : before.mine));
  const [clicked, setClicked] = useState(before.filter);

  const isKnown = (c: Case) => known.has(caseKey(set, c));
  const numbersFor = (filter: PracticeFilter): readonly number[] => {
    if (filter === 'mine') return mine;
    if (filter === 'none') return [];
    return cases.filter((c) => filter === 'all' || (filter === 'known') === isKnown(c)).map((c) => c.number);
  };
  const fits = (filter: PracticeFilter) => {
    const numbers = numbersFor(filter);
    return numbers.length === chosen.size && numbers.every((n) => chosen.has(n)) && (filter === 'none' || chosen.size > 0);
  };
  // The one that was clicked stays lit, even if another one means the same cases.
  const lit = clicked && fits(clicked) ? clicked : PRACTICE_FILTERS.find(fits);

  /** Any change by hand becomes My picks. */
  const choose = (next: ReadonlySet<number>) => {
    setChosen(next);
    if (!next.size) return;
    setMine(cases.map((c) => c.number).filter((n) => next.has(n)));
    setClicked('mine');
  };
  const toggle = (numbers: readonly number[], add: boolean) => {
    const next = new Set(chosen);
    for (const n of numbers) if (add) next.add(n); else next.delete(n);
    choose(next);
  };
  const done = () => {
    if (!chosen.size) return;
    practice(set, { ...before, cases: cases.map((c) => c.number).filter((n) => chosen.has(n)), filter: clicked, mine });
    onClose();
  };

  const onKey = useEffectEvent((e: KeyboardEvent) => {
    if (e.key === 'Escape') onClose();
  });
  useEffect(() => {
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const slots = before.slots;
  const pictureSlot = slots.includes('FR') ? 'FR' : slots[0];
  return (
    <main className="picker">
      <header className="header">
        <h1>{PAGES[set].title} cases</h1>
        <p>{chosen.size ? 'Click the patterns you want to practice' : 'Pick at least one pattern to practice'}</p>
        <div className="tools">
          <button className="button" onClick={onClose}>Cancel</button>
          <button className="button primary" autoFocus disabled={!chosen.size} onClick={done}>Practice</button>
        </div>
      </header>
      <div className="panel">
        <div className="segments">
          {PRACTICE_FILTERS.map((filter) => {
            const { length } = numbersFor(filter);
            return (
              <button key={filter} aria-pressed={filter === lit} disabled={!length && filter !== 'none'}
                onClick={() => { setChosen(new Set(numbersFor(filter))); setClicked(filter); }}>
                {FILTER_NAMES[filter]}{filter !== 'none' && <> <span className="count">{length}</span></>}
              </button>
            );
          })}
        </div>
        <div className="scroll">
          {[...new Set(cases.map((c) => c.group))].map((group) => {
            const inGroup = cases.filter((c) => c.group === group);
            const all = inGroup.every((c) => chosen.has(c.number));
            return (
              <section key={group}>
                <div className="group">
                  <div className="group-head"><GroupName set={set} group={group}><h2>{groupName(groupNames, set, group)}</h2></GroupName></div>
                  <button className="button small quiet" aria-label={`${all ? 'Remove' : 'Add'} all ${groupName(groupNames, set, group)}`}
                    onClick={() => toggle(inGroup.map((c) => c.number), !all)}>{all ? 'Clear' : 'Add all'}</button>
                </div>
                <div className="patterns">
                  {inGroup.map((c) => (
                    <button key={c.number} className="pattern" aria-pressed={chosen.has(c.number)} onClick={() => toggle([c.number], !chosen.has(c.number))}>
                      <CasePicture set={set} shownCase={c} top={settings.top} front={settings.front} slot={pictureSlot} />
                      <span>{c.name}</span>
                    </button>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      </div>
    </main>
  );
}
