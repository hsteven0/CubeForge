import { type ChangeEvent, useRef, useState } from 'react';
import { plural } from '../../algorithms/words.ts';
import { SavedAs } from '../../components/SavedAs.tsx';
import { useFocusAfter } from '../../components/useFocusAfter.ts';
import { BACKUP_ENDING, BackupFileError, type OpenedBackup, type Trouble } from '../../data/backupFile.ts';
import { backupDate, checkBackup, checkBackupFile, kindOf, listBackups, restoreBackup, restoreBackupFile, saveBackupFile, tellBackups, useBackupNews } from '../../state/backups.ts';
import type { Backup } from '../../storage/DataStore.ts';
import { problemText } from './DataTab.tsx';

type Step =
  | { at: 'start' }
  | { at: 'list'; backups: Backup[] }
  | { at: 'question'; backup: Backup }
  | { at: 'file'; file: File; opened: OpenedBackup }
  | { at: 'unreadable'; name: string; why: string };

/** The first two are from CubeForge 1.0.0, or from the last seconds before something big. */
const ABOUT = { daily: '', 'by-hand': '', 'before-restore': ', before restoring', 'before-update': ', before an update' } as const;
const TROUBLE: Record<Trouble, string> = {
  other: 'It isn’t a CubeForge backup.',
  damaged: 'It is damaged, or a part of it is missing.',
  newer: 'It was made by a newer version of CubeForge. Update CubeForge to open it.',
  'too-big': 'It is too big to be a CubeForge backup.',
  gone: 'The file can’t be read. It was changed or moved in the meantime.',
};
const whyNot = (name: string, error: unknown) => {
  const trouble = error instanceof BackupFileError ? error.trouble : null;
  if (trouble === 'other' && !name.toLowerCase().endsWith(BACKUP_ENDING)) return `Backup files end in ${BACKUP_ENDING}.`;
  return trouble ? TROUBLE[trouble] : problemText(error);
};
const contentsOf = (solves: number, algorithms: number) => `It has ${solves || !algorithms ? plural(solves, 'solve') : ''}${solves && algorithms ? ' and ' : ''}${algorithms ? `${algorithms.toLocaleString('en')} of your own algorithms` : ''}.`;

/** Saving everything in a file, and going back to such a file or to a daily backup. */
export function Backups() {
  const [step, setStep] = useState<Step>({ at: 'start' });
  const { said, undo, isSaving } = useBackupNews();
  const [busy, setBusy] = useState<string | null>(null);
  const section = useFocusAfter<HTMLElement>(`${step.at} ${busy} ${said?.what}`);
  const input = useRef<HTMLInputElement>(null);
  const start = () => setStep({ at: 'start' });

  /** One thing at a time, with its problem on screen when there is one. */
  const act = (doing: string, work: () => Promise<void>) => async () => {
    tellBackups({ said: null });
    setBusy(doing);
    try {
      await work();
    } catch (error) {
      tellBackups({ said: { what: 'problem', text: `${error instanceof BackupFileError ? TROUBLE[error.trouble] : problemText(error)} Nothing was changed.` } });
    } finally {
      setBusy(null);
    }
  };
  const save = async () => {
    tellBackups({ said: null, undo: null });
    try {
      const file = await saveBackupFile(() => tellBackups({ isSaving: true }));
      tellBackups({ isSaving: false, said: file && { what: 'saved', file } });
    } catch (error) {
      tellBackups({ isSaving: false, said: { what: 'problem', text: `The backup could not be saved. ${problemText(error)}` } });
    }
  };
  const list = act('Looking…', async () => {
    tellBackups({ undo: null });
    setStep({ at: 'list', backups: await listBackups() });
  });
  const pick = (backup: Backup) => act('Checking…', async () => {
    await checkBackup(backup.name);
    setStep({ at: 'question', backup });
  });
  const open = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // So that choosing the same file again counts as a choice.
    e.target.value = '';
    if (!file) return;
    await act('Checking…', async () => {
      try {
        setStep({ at: 'file', file, opened: await checkBackupFile(file) });
      } catch (error) {
        setStep({ at: 'unreadable', name: file.name, why: whyNot(file.name, error) });
      }
    })();
  };
  const restore = (work: () => Promise<{ safety: string; missing?: number }>, isUndo = false) => act('Restoring…', async () => {
    const { safety, missing = 0 } = await work();
    start();
    tellBackups({ undo: isUndo ? null : safety, said: { what: isUndo ? 'undone' : 'restored', missing } });
  });
  const choose = () => input.current!.click();
  const stop = () => {
    tellBackups({ said: null });
    start();
  };

  const question = (title: string, solves: number, algorithms: number, work: () => Promise<{ safety: string }>) => (
    <>
      <p className="title">{title}</p>
      <p className="before">{contentsOf(solves, algorithms)} It replaces everything here, including your settings. We'll back up what you have now first, so you can undo this.</p>
      <div className="buttons">
        <button className="button primary" onClick={restore(work)}>Restore</button>
        <button className="button" data-next onClick={stop}>Cancel</button>
      </div>
    </>
  );

  return (
    <section ref={section} className="backups">
      <h2>Backups</h2>
      {step.at === 'question' && question(`Go back to ${backupDate(step.backup)}?`, step.backup.solves ?? 0, 0, () => restoreBackup(step.backup.name))}
      {step.at === 'file' && question(`Restore ${step.file.name}?`, step.opened.solves, step.opened.algorithms, () => restoreBackupFile(step.file, step.opened))}
      {step.at === 'unreadable' && (
        <>
          <p className="title">CubeForge can't open {step.name}</p>
          <p className="before">{step.why} Nothing was changed.</p>
          <div className="buttons"><button className="button primary" onClick={choose}>Choose another file</button><button className="button" onClick={stop}>Cancel</button></div>
        </>
      )}
      {step.at === 'list' && (
        <>
          <p className="before-list">Pick a day, or a backup file you saved.</p>
          {step.backups.map((b) => (
            <button key={b.name} className="choose-row" disabled={b.solves === null} onClick={pick(b)}>
              <span>{backupDate(b)}{ABOUT[kindOf(b.name)]}</span><small>{b.solves === null ? 'Damaged' : plural(b.solves, 'solve')}</small>
            </button>
          ))}
          <div className="buttons end-of-list"><button className="button" onClick={choose}>Choose a file</button><button className="button" onClick={stop}>Cancel</button></div>
        </>
      )}
      {step.at === 'start' && (
        <>
          <p className="before">CubeForge backs up by itself once a day and keeps the last 10. Save one yourself to keep it somewhere safe or move to another computer.</p>
          <div className="buttons">
            <button className="button" data-next disabled={isSaving} onClick={save}>{isSaving ? 'Saving…' : 'Save a backup'}</button>
            <button className="button" disabled={isSaving} onClick={list}>Restore a backup</button>
          </div>
        </>
      )}
      {said?.what === 'saved' && <p className="message" role="status"><span className="good">Backup saved.</span> <SavedAs file={said.file} /></p>}
      {said?.what === 'problem' && <p className="message bad" role="status">{said.text}</p>}
      {(said?.what === 'restored' || said?.what === 'undone') && (
        <div className="said" role="status">
          <span className="good">
            {said.what === 'restored' ? 'Backup restored' : 'Everything is back to how it was'}
            {said.missing > 0 && `. ${plural(said.missing, 'recording')} of a smart cube couldn't be found any more`}
          </span>
          {undo && <button className="button small" data-next onClick={restore(() => restoreBackup(undo), true)}>Undo</button>}
        </div>
      )}
      <input ref={input} type="file" accept={BACKUP_ENDING} hidden onChange={open} />
      {/* Nothing may change while everything is being replaced. */}
      {busy && <><div className="shade working" /><div className="popup working" role="status">{busy}</div></>}
    </section>
  );
}
