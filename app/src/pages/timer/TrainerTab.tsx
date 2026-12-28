import { useMemo, useState, useSyncExternalStore } from 'react';
import { plural } from '../../algorithms/words.ts';
import { CASES, type CaseSetId, type Slot, SLOT_NAMES, SLOTS } from '../../cases/cases.ts';
import { CasePicture } from '../../components/CasePicture.tsx';
import { parseAlgorithm, writeMove } from '../../cube/notation.ts';
import type { Scramble } from '../../scramble/ScrambleLine.ts';
import { mainAlgorithm, spotKey, useApp } from '../../state/appStore.ts';
import { practice, scrambleLine } from '../../state/scrambleLines.ts';
import { pairUntilIn } from '../../smart/glow.ts';
import { GOALS } from '../../smart/goals.ts';
import { SlotMap } from '../algorithm/SlotMap.tsx';
import { TimerPage } from './TimerPage.tsx';

/** Random cases against the clock, for F2L, OLL and PLL. */
export function TrainerTab({ set, onPick }: { set: CaseSetId; onPick: () => void }) {
  const app = useApp((s) => s);
  const choice = app.history.practice.get(set)!;
  const line = scrambleLine(set);
  const { current } = useSyncExternalStore(line.subscribe, () => line.status);
  // A hint belongs to one scramble. 1 is the name of the case, and from 2 on it shows moves.
  const [hint, setHint] = useState<{ for: Scramble | null; level: number }>({ for: null, level: 0 });
  const level = hint.for === current ? hint.level : 0;
  const spot = current?.spot ?? null;
  const moves = spot ? parseAlgorithm(mainAlgorithm(app, spot)) : [];
  const slot = level > 0 ? spot?.slot : undefined;
  const glow = useMemo(() => (slot ? pairUntilIn(slot) : undefined), [slot]);
  const more = () => {
    if (spot && level <= moves.length) setHint({ for: current, level: level + 1 });
  };

  const toggleSlot = (slot: Slot) => {
    const slots = choice.slots.includes(slot) ? choice.slots.filter((s) => s !== slot) : SLOTS.filter((s) => s === slot || choice.slots.includes(s));
    if (slots.length) practice(set, { ...choice, slots });
  };
  const slotsText = choice.slots.length === 4 ? 'All four' : choice.slots.length === 1 ? SLOT_NAMES[choice.slots[0]] : `${choice.slots.length} of 4`;
  const count = choice.cases.length;

  return (
    <TimerPage page={set} line={line} isDone={GOALS[set]} canSkip onHintKey={more}
      details={(scramble) => (scramble.spot ? { spot: spotKey(scramble.spot) } : {})}
      matters={{ set, slot: spot?.slot ?? 'FR' }} glow={glow}
      slots={set === 'f2l' && <SlotMap title="Slots to practice" about={slotsText} chosen={choice.slots} onPick={toggleSlot} />}
      hint={spot && (level === 0
        ? <button className="button small" onClick={more}>Show a hint</button>
        : <>
            <CasePicture set={set} shownCase={spot.case} top={app.settings.top} front={app.settings.front} slot={spot.slot ?? undefined} />
            <div>
              <b>{spot.case.name}</b>
              {level > 1 && <div className="tiles small">{moves.slice(0, level - 1).map((m, i) => <span key={i} className="tile">{writeMove(m, app.settings.wide)}</span>)}</div>}
              {level <= moves.length && <button className="button small" onClick={more}>{level > 1 ? 'Next move' : 'Show first move'}</button>}
            </div>
          </>)}
      sideTop={(
        <button className="button practicing" onClick={onPick}>
          <span>Practicing {count === CASES[set].length ? 'all ' : ''}{plural(count, 'case')}</span><span>Change</span>
        </button>
      )} />
  );
}
