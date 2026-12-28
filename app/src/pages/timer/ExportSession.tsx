import { useEffect, useRef, useState } from 'react';
import { plural } from '../../algorithms/words.ts';
import { CsTimerWarning, IN_CSTIMER, SavedAs } from '../../components/SavedAs.tsx';
import { useFocusAfter } from '../../components/useFocusAfter.ts';
import type { SavedFile } from '../../platform/platform.ts';
import { getApp } from '../../state/appStore.ts';
import { exportSessions, type ExportFormat } from '../../state/exports.ts';
import { CASE_SETS } from '../../cases/cases.ts';
import type { Session } from '../../state/history.ts';
import { solvesIn } from '../../state/solves.ts';
import { problemText } from '../settings/DataTab.tsx';

type Step = { at: 'choosing' | 'csTimer' | 'saving' } | { at: 'done'; solves: number; file: SavedFile; format: ExportFormat } | { at: 'problem'; text: string };

/** Only the session on screen, inside the session menu. */
export function ExportSession({ session, onClose }: { session: Session; onClose: () => void }) {
  // The other pages have parts of solves, which only a spreadsheet can take.
  const isWhole = session.page === 'solve';
  const [step, setStep] = useState<Step>({ at: isWhole ? 'choosing' : 'saving' });
  const box = useFocusAfter<HTMLDivElement>(step.at, true);

  const save = async (format: ExportFormat) => {
    setStep({ at: 'saving' });
    const { history } = getApp();
    const page = CASE_SETS.some((s) => s === session.page) ? `${session.page.toUpperCase()} ` : '';
    try {
      const file = await exportSessions(`CubeForge ${page}${session.name}${format === 'csTimer' ? ' for csTimer' : ''}`, format, history, [session]);
      if (file) setStep({ at: 'done', solves: solvesIn(history, session).length, file, format });
      else if (isWhole) setStep({ at: format === 'csTimer' ? 'csTimer' : 'choosing' });
      else onClose();
    } catch (error) {
      setStep({ at: 'problem', text: problemText(error) });
    }
  };
  // There is nothing to choose, so it asks where to save right away.
  const hasAsked = useRef(false);
  useEffect(() => {
    if (isWhole || hasAsked.current) return;
    hasAsked.current = true;
    void save('csv');
  }, []);

  return (
    <div ref={box} className="question">
      {step.at === 'done' ? (
        <>
          <h3 className="good" role="status">Saved {plural(step.solves, 'solve')}</h3>
          <p><SavedAs file={step.file} more={step.format === 'csTimer' ? IN_CSTIMER : ''} /></p>
          <button className="button small" data-next onClick={onClose}>Done</button>
        </>
      ) : (
        <>
          <h3>Export {session.name}</h3>
          {step.at === 'saving' && <p className="last" role="status">Choose where to save it.</p>}
          {step.at === 'choosing' && (
            <>
              <p className="first">{plural(solvesIn(getApp().history, session).length, 'solve')}. Save for:</p>
              <button className="big-choice" onClick={() => void save('csv')}>Excel or Google Sheets<small>A spreadsheet (.csv)</small></button>
              <button className="big-choice" onClick={() => setStep({ at: 'csTimer' })}>csTimer<small>A file csTimer can import (.txt)</small></button>
              <div className="after"><button className="button small" onClick={onClose}>Cancel</button></div>
            </>
          )}
          {step.at === 'csTimer' && (
            <>
              <CsTimerWarning />
              <div className="after">
                <button className="button small primary" onClick={() => void save('csTimer')}>Export for csTimer</button> <button className="button small quiet" data-next onClick={() => setStep({ at: 'choosing' })}>Back</button>
              </div>
            </>
          )}
          {step.at === 'problem' && <><p className="bad" role="status">That file could not be saved. {step.text}</p><button className="button small" data-next onClick={onClose}>Close</button></>}
        </>
      )}
    </div>
  );
}
