import { type RefObject, useContext, useState } from 'react';
import { plural } from '../../algorithms/words.ts';
import { Menu } from '../../components/Popup.tsx';
import { OpenPage } from '../openPage.ts';
import { useApp } from '../../state/appStore.ts';
import type { Session } from '../../state/history.ts';
import { ExportSession } from './ExportSession.tsx';
import { deleteSession, newSession, renameSession, sessionsOn, solvesIn, switchSession } from '../../state/solves.ts';

/** Switch between sessions, and add, rename or delete one. */
export function SessionMenu({ opener, session, onClose }: { opener: RefObject<HTMLElement | null>; session: Session; onClose: () => void }) {
  const history = useApp((s) => s.history);
  const [step, setStep] = useState<'list' | 'rename' | 'delete' | 'export'>('list');
  const [name, setName] = useState(session.name);
  const openPage = useContext(OpenPage);
  const sessions = sessionsOn(history, session.page, session.input);
  const act = (work: () => void) => () => {
    work();
    onClose();
  };
  const rename = act(() => renameSession(session, name));
  return (
    <Menu opener={opener} side="below-left" width={step === 'export' ? 290 : 250} className="session-menu" label="Sessions" onClose={onClose}>
      {step === 'list' && (
        <>
          <div className="session-list">
            {sessions.map((s) => (
              <button key={s.id} aria-current={s.id === session.id || undefined} onClick={act(() => switchSession(s))}>
                <span>{s.name}</span><span className="count">{solvesIn(history, s).length.toLocaleString('en')}</span>
              </button>
            ))}
          </div>
          <hr />
          <button onClick={act(() => newSession(session.page, session.input))}>New session</button>
          <button onClick={() => setStep('rename')}>Rename</button>
          <button disabled={sessions.length < 2} onClick={() => setStep('delete')}>Delete</button>
          <hr />
          <button disabled={!solvesIn(history, session).length} onClick={() => setStep('export')}>Export session</button>
          {session.page === 'solve' && session.input === 'cube' && <button onClick={() => openPage('settings', 'data')}>Import from csTimer</button>}
        </>
      )}
      {step === 'rename' && (
        <form className="question" onSubmit={(e) => { e.preventDefault(); rename(); }}>
          <b className="label">Rename session</b>
          <input className="search" autoFocus maxLength={40} aria-label="Session name" spellCheck={false} value={name}
            onFocus={(e) => e.target.select()} onChange={(e) => setName(e.target.value)} />
          <button className="button small primary" type="submit">Save</button> <button className="button small quiet" type="button" onClick={onClose}>Cancel</button>
        </form>
      )}
      {step === 'export' && <ExportSession session={session} onClose={onClose} />}
      {step === 'delete' && (
        <div className="question">
          <h3>Delete {session.name}?</h3>
          <p>{deleteWarning(solvesIn(history, session).length)}</p>
          <button className="button small danger" onClick={act(() => deleteSession(session))}>Delete session</button> <button className="button small quiet" autoFocus onClick={onClose}>Cancel</button>
        </div>
      )}
    </Menu>
  );
}

const deleteWarning = (n: number) => (n ? `Its ${plural(n, 'solve')} will be gone for good.` : 'It has no solves.');
