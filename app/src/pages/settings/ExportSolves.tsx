import { useLayoutEffect, useMemo, useState } from 'react';
import { plural } from '../../algorithms/words.ts';
import { Segments } from '../../components/controls.tsx';
import { CsTimerWarning, IN_CSTIMER, SavedAs } from '../../components/SavedAs.tsx';
import { useFocusAfter } from '../../components/useFocusAfter.ts';
import type { SavedFile } from '../../platform/platform.ts';
import { getApp, useApp } from '../../state/appStore.ts';
import { exportSessions, type ExportFormat } from '../../state/exports.ts';
import { INPUTS, type Session, type TimerPageId } from '../../state/history.ts';
import { sessionsOn, solvesIn } from '../../state/solves.ts';
import { problemText } from './DataTab.tsx';

/** The pages as they are in the sidebar. All types of cross are on one. */
const PAGES: [name: string, pages: TimerPageId[]][] = [['Solve', ['solve']], ['Cross', ['cross', 'x-cross', 'xx-cross']], ['F2L', ['f2l']], ['OLL', ['oll']], ['PLL', ['pll']]];

type Step = { at: 'start' } | { at: 'choosing' | 'saving'; problem?: string } | { at: 'done'; solves: number; file: SavedFile; format: ExportFormat };

/** Any sessions, as a spreadsheet or for csTimer. */
export function ExportSolves({ count }: { count: number }) {
  const history = useApp((s) => s.history);
  const [step, setStep] = useState<Step>({ at: 'start' });
  const [format, setFormat] = useState<ExportFormat>('csv');
  /** What was left out. Kept while changing the format. */
  const [off, setOff] = useState<ReadonlySet<string>>(new Set());
  const section = useFocusAfter<HTMLElement>(step.at);
  const isOpen = step.at === 'choosing' || step.at === 'saving';

  const groups = useMemo(() => !isOpen ? [] : PAGES.flatMap(([name, pages]) => {
    // csTimer can only take whole solves, so the rest isn't listed.
    const sessions = format === 'csTimer' && name !== 'Solve' ? [] : INPUTS.flatMap((input) => pages.flatMap((page) => sessionsOn(history, page, input))).filter((s) => solvesIn(history, s).length);
    return sessions.length ? [{ name, sessions }] : [];
  }), [history, format, isOpen]);
  const all: Session[] = groups.flatMap((g) => g.sessions);
  const chosen = all.filter((s) => !off.has(s.id));
  const total = chosen.reduce((sum, s) => sum + solvesIn(history, s).length, 0);

  // It gets a lot longer, so it goes to the top, where all of it fits.
  useLayoutEffect(() => { if (step.at === 'choosing' && !step.problem) section.current!.scrollIntoView({ block: 'start' }); }, [step.at]);

  const change = (ids: string[], isOff: boolean) => {
    const next = new Set(off);
    for (const id of ids) if (isOff) next.add(id); else next.delete(id);
    setOff(next);
  };
  const save = async () => {
    setStep({ at: 'saving' });
    try {
      const file = await exportSessions(format === 'csTimer' ? 'CubeForge for csTimer' : 'CubeForge solves', format, getApp().history, chosen);
      setStep(file ? { at: 'done', solves: total, file, format } : { at: 'choosing', problem: '' });
    } catch (error) {
      setStep({ at: 'choosing', problem: problemText(error) });
    }
  };

  return (
    <section ref={section} className="export">
      <h2>Export</h2>
      {step.at === 'start' && (
        <>
          <p className="before">Save your solves for Excel, Google Sheets or csTimer.</p>
          <button className="button" data-next disabled={!count} onClick={() => { setOff(new Set()); setFormat('csv'); setStep({ at: 'choosing' }); }}>Export solves</button>
        </>
      )}
      {isOpen && (
        <>
          <b className="label">Save for</b>
          <Segments<ExportFormat> value={format} onChange={setFormat} options={[['csv', 'Excel or Google Sheets'], ['csTimer', 'csTimer']]} />
          {format === 'csTimer' && <CsTimerWarning />}
          <div className="sessions-head">
            <b className="label">Sessions</b>
            {all.length > 1 && <button className="link" onClick={() => change(all.map((s) => s.id), chosen.length === all.length)}>{chosen.length === all.length ? 'Select none' : 'Select all'}</button>}
          </div>
          {groups.map(({ name, sessions }) => (
            <div key={name} className="page-sessions" role="group" aria-label={name}>
              <b>{name}</b>
              <div>
                {sessions.map((s) => (
                  <button key={s.id} className="choose-row" aria-pressed={!off.has(s.id)} onClick={() => change([s.id], !off.has(s.id))}>
                    <i /><span>{s.name}</span><small>{plural(solvesIn(history, s).length, 'solve')}</small>
                  </button>
                ))}
              </div>
            </div>
          ))}
          {!groups.length && <p>No solves from the Solve page yet. csTimer can only take whole solves.</p>}
          {step.problem && <p className="message bad" role="status">That file could not be saved. {step.problem}</p>}
          <div className="buttons after">
            <button className="button primary" disabled={!total || step.at === 'saving'} onClick={save}>{total ? `Export ${plural(total, 'solve')}` : 'Nothing to export'}</button>
            <button className="button" disabled={step.at === 'saving'} onClick={() => setStep({ at: 'start' })}>Cancel</button>
          </div>
        </>
      )}
      {step.at === 'done' && (
        <>
          <p className="title good" role="status">Saved {plural(step.solves, 'solve')}</p>
          <p className="before"><SavedAs file={step.file} more={step.format === 'csTimer' ? IN_CSTIMER : ''} /></p>
          <button className="button" data-next onClick={() => setStep({ at: 'start' })}>Done</button>
        </>
      )}
    </section>
  );
}
