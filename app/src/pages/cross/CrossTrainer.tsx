import { useEffect, useEffectEvent, useState, useSyncExternalStore } from 'react';
import { plural } from '../../algorithms/words.ts';
import { SLOT_NAMES } from '../../cases/cases.ts';
import { Toggle } from '../../components/controls.tsx';
import { isPopupOpen } from '../../components/Popup.tsx';
import { changeOptions, optionsInWords, PAIRS_IN } from '../../cross/options.ts';
import { sideColors } from '../../cube/colors.ts';
import type { Scramble } from '../../scramble/ScrambleLine.ts';
import { useOnScreen } from '../../keys/keyboard.ts';
import { currentSession, solvesIn } from '../../state/solves.ts';
import { useApp } from '../../state/appStore.ts';
import { CROSS_PAGES } from '../../state/history.ts';
import { crossGoal } from '../../smart/goals.ts';
import { scrambleLine, setCross } from '../../state/scrambleLines.ts';
import { TimerPage } from '../timer/TimerPage.tsx';
import { OptionsForm } from './OptionsForm.tsx';
import { markUsed } from './plan.ts';
import { tilesOf } from './Planning.ts';
import { tablesText, useTables } from './tablesText.ts';

/** Inspect, solve the cross, and stop. */
export function CrossTrainer({ onPlan }: { onPlan: (scramble: Scramble) => void }) {
  const line = scrambleLine('cross');
  const { current } = useSyncExternalStore(line.subscribe, () => line.status);
  const options = useApp((s) => s.history.cross);
  const { top, front } = useApp((s) => s.settings);
  const tables = tablesText(useTables());
  const [choosing, setChoosing] = useState(false);
  const [solutionFor, setSolutionFor] = useState<Scramble | null>(null);
  const { type, competition } = options;

  const onKey = useEffectEvent((e: KeyboardEvent) => {
    if (e.key === 'Escape' && choosing && !isPopupOpen()) setChoosing(false);
  });
  useEffect(() => {
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const onScreen = useOnScreen() !== null;
  const last = useApp(({ history }) => solvesIn(history, currentSession(history, CROSS_PAGES[type], onScreen ? 'keyboard' : 'cube')).at(-1));

  const corner = (scramble: Scramble, done: boolean) => {
    const { pairs, list } = scramble.cross!;
    const [nicest] = list.solutions;
    if (!done) {
      return (
        <div className="stage-goal">
          <b>{sideColors(top, front).D} cross</b>
          {pairs.length > 0 && <span>plus {pairs.map((s) => SLOT_NAMES[s].toLowerCase()).join(' and ')} pair{pairs.length > 1 && 's'}</span>}
        </div>
      );
    }
    if (solutionFor !== scramble) return <div className="stage-hint"><button className="button small" onClick={() => setSolutionFor(scramble)}>Show solution</button></div>;
    return (
      <div className="stage-hint">
        <div>
          <b>{scramble.cross!.type} in {plural(nicest.moves.length, 'move')}</b>
          {last?.moves && <div className="yours">Yours took {last.moves}</div>}
          <div className="tiles small solution">{tilesOf(nicest).map((m, i) => <span key={i} className="tile">{m}</span>)}</div>
          <button className="button small" onClick={() => onPlan(scramble)}>Step through it</button>
        </div>
      </div>
    );
  };

  return (
    <TimerPage page={CROSS_PAGES[type]} line={line} waiting={tables} isDone={crossGoal(current?.cross?.pairs ?? [])}
      matters={{ set: 'cross', slots: current?.cross?.pairs ?? options.pairs.slice(0, PAIRS_IN[type]) }}
      details={(scramble) => {
        markUsed(scramble);
        return { type: scramble.cross!.type, pairs: scramble.cross!.pairs };
      }}
      inspection={{ competition, corner, onStart: () => setChoosing(false) }}
      sideTop={(
        <div className={choosing ? 'cross-side choosing' : 'cross-side'}>
          <button className="button practicing" aria-expanded={choosing} onClick={() => setChoosing(!choosing)}><span>{optionsInWords(options)}</span><span>{choosing ? 'Done' : 'Change'}</span></button>
          {!choosing && (
            <Toggle label="Competition inspection" note={competition ? '+2 after 15 seconds, DNF after 17.' : 'No limit. Turns red after 15 seconds.'} on={competition}
              onChange={(on) => setCross(changeOptions(options, { competition: on }))} />
          )}
        </div>
      )}
      sideContent={choosing ? <OptionsForm scramble={current} /> : undefined} />
  );
}
