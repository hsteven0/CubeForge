import { type ChangeEvent, useContext, useMemo, useRef, useState } from 'react';
import { plural } from '../../algorithms/words.ts';
import { type ImportedSession, leaveOut, nameAll } from '../../data/csTimer.ts';
import { readCsTimerFile } from '../../data/readFile.ts';
import { changeSettings, getApp, useApp } from '../../state/appStore.ts';
import type { Session } from '../../state/history.ts';
import { importSessions, sessionsOn, solvesIn, switchSession } from '../../state/solves.ts';
import { OpenPage } from '../openPage.ts';
import { showSessionTab } from '../timer/SolvePage.tsx';
import { messageOf } from './DataTab.tsx';

type Step =
  | { at: 'start' }
  | { at: 'reading'; file: string }
  | { at: 'unreadable'; file: string }
  | { at: 'choosing'; file: string; sessions: ImportedSession[]; off: ReadonlySet<number>; busy?: boolean; problem?: string }
  | { at: 'done'; solves: number; sessions: number; first: Session };

/** Choose a file, then its sessions, and each becomes a new one here. */
export function ImportFromCsTimer() {
  const [step, setStep] = useState<Step>({ at: 'start' });
  const input = useRef<HTMLInputElement>(null);
  const history = useApp((s) => s.history);
  const openPage = useContext(OpenPage);
  const start = () => setStep({ at: 'start' });

  const read = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // So that choosing the same file again counts as a choice.
    e.target.value = '';
    if (!file) return;
    setStep({ at: 'reading', file: file.name });
    try {
      setStep({ at: 'choosing', file: file.name, sessions: await readCsTimerFile(file), off: new Set() });
    } catch {
      setStep({ at: 'unreadable', file: file.name });
    }
  };
  const sessions = step.at === 'choosing' ? step.sessions : null;
  const found = useMemo(() => {
    if (!sessions) return null;
    const here = sessionsOn(history, 'solve', 'cube');
    return nameAll(leaveOut(sessions, here.flatMap((s) => solvesIn(history, s))), here.map((s) => s.name));
  }, [sessions, history]);
  const chosen = step.at === 'choosing' && found ? found.filter((s, i) => !s.problem && !step.off.has(i)) : [];
  const total = chosen.reduce((sum, s) => sum + s.solves.length, 0);

  const add = async () => {
    if (step.at !== 'choosing') return;
    setStep({ ...step, busy: true, problem: undefined });
    try {
      const first = await importSessions(chosen);
      // The Solve page shows them from now on, also without "See them". With the keyboard on, it would show the sessions of the keyboard.
      setStep({ at: 'done', solves: total, sessions: chosen.length, first });
      showImported();
    } catch (error) {
      setStep({ ...step, busy: false, problem: messageOf(error) });
    }
  };
  const showImported = () => {
    const { keyboard, mouse } = getApp().settings;
    if (keyboard || mouse.cfop) changeSettings({ keyboard: false, mouse: { ...mouse, cfop: false } });
    showSessionTab();
  };
  const see = () => {
    showImported();
    // Someone may have looked at another one meanwhile.
    if (step.at === 'done' && history.sessions.has(step.first.id)) switchSession(history.sessions.get(step.first.id)!);
    openPage('solve');
  };
  const choose = () => input.current!.click();

  return (
    <section>
      <h2>Import from csTimer</h2>
      {step.at === 'start' && (
        <>
          <p>Bring over your times, scrambles, penalties and notes.</p>
          <ol>
            <li>Open csTimer where you normally use it, and click <b>Export</b>.</li>
            <li>Choose <b>Export to file</b>.</li>
            <li>Pick that file here.</li>
          </ol>
          <button className="button primary" onClick={choose}>Choose file</button>
        </>
      )}
      {step.at === 'reading' && <p className="only" role="status">Reading {step.file}…</p>}
      {step.at === 'unreadable' && (
        <>
          <p className="title">CubeForge can't read {step.file}</p>
          <p className="before">Pick the file you get from Export, then Export to file, in csTimer. Nothing was changed.</p>
          <div className="buttons"><button className="button primary" onClick={choose}>Choose another file</button><button className="button" onClick={start}>Cancel</button></div>
        </>
      )}
      {step.at === 'choosing' && found && (
        <>
          <p className="file"><b>{step.file}</b><br />Choose what to bring over. Each one becomes a new session.</p>
          {found.map(({ name, solves, known, problem }, i) => (
            <button key={i} className="choose-row" aria-pressed={!problem && !step.off.has(i)} disabled={problem !== null || step.busy}
              onClick={() => { const off = new Set(step.off); if (!off.delete(i)) off.add(i); setStep({ ...step, off }); }}>
              <i /><span>{name}</span><small>{problem ?? plural(solves.length, 'solve') + (known ? `, ${known.toLocaleString('en')} already here` : '')}</small>
            </button>
          ))}
          {step.problem && <p className="message bad" role="status">Nothing was added, because it could not be saved. {step.problem}</p>}
          <div className="buttons after">
            <button className="button primary" disabled={!total || step.busy} onClick={add}>{step.busy ? 'Importing…' : total ? `Import ${plural(total, 'solve')}` : 'Nothing to import'}</button>
            <button className="button" disabled={step.busy} onClick={start}>Cancel</button>
          </div>
        </>
      )}
      {step.at === 'done' && (
        <>
          <p className="title good">Added {plural(step.solves, 'solve')}</p>
          <p className="before">They're in {step.sessions === 1 ? 'a new session' : `${step.sessions} new sessions`} on the Solve page. Your other times weren't touched.</p>
          <div className="buttons"><button className="button primary" onClick={see}>See them</button><button className="button" onClick={start}>Import another file</button></div>
        </>
      )}
      <input ref={input} type="file" accept=".txt,.json" hidden onChange={read} />
    </section>
  );
}
