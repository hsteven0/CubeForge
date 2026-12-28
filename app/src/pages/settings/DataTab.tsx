import { isTauri } from '@tauri-apps/api/core';
import { useEffect, useState } from 'react';
import { plural } from '../../algorithms/words.ts';
import { SavedAs } from '../../components/SavedAs.tsx';
import { countOwn, toAlgorithmsText } from '../../data/algorithmsText.ts';
import { loadPlatform, type SavedFile } from '../../platform/platform.ts';
import { getApp, useApp } from '../../state/appStore.ts';
import { files } from '../../state/files.ts';
import { AddMany } from '../algorithm/AddMany.tsx';
import { Backups } from './Backups.tsx';
import { ExportSolves } from './ExportSolves.tsx';
import { ImportFromCsTimer } from './ImportFromCsTimer.tsx';

/** Most messages come from Windows, the database or the browser. The one that people can do something about is said in plain words. */
export function messageOf(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  if (error instanceof DOMException && error.name === 'QuotaExceededError') return 'There isn’t enough space for it in this browser.';
  return /disk is full/i.test(text) ? 'There isn’t enough space on the disk.' : text;
}
/** As a sentence of its own. */
export const problemText = (error: unknown) => `${messageOf(error).replace(/[.\s]*$/, '')}.`;

/** On the website, where the data really is and how it can get lost. */
function OnlyHere() {
  const [isKept, setKept] = useState<boolean | null>(null);
  useEffect(() => void loadPlatform().then(async ({ website }) => { if (website) setKept(await website.isKept()); }), []);
  if (isKept === null) return null;
  return (
    <p className="after">
      It is only in this browser, on this device. <b>If you clear the browser’s data, your solves are gone, and so are the backups below.</b>{' '}
      {isKept ? 'The browser has promised not to delete them by itself.' : 'Some browsers also delete them by themselves, when the disk is full or you haven’t been here for a while.'}{' '}
      Save a backup now and then, and keep the file somewhere else. With it you can bring everything back.
    </p>
  );
}

/** Everything that was saved, and getting it in and out. */
export function DataTab() {
  const { solves } = useApp((s) => s.history);
  const own = useApp(countOwn);
  const [adding, setAdding] = useState(false);
  const [saved, setSaved] = useState<{ count: number; file: SavedFile } | { problem: string } | null>(null);
  const used = [...solves.values()].filter((list) => list.length);
  const count = used.reduce((sum, list) => sum + list.length, 0);
  const saveAlgorithms = async () => {
    setSaved(null);
    try {
      const file = await files.save('CubeForge algorithms.txt', () => toAlgorithmsText(getApp()));
      setSaved(file && { count: own, file });
    } catch (error) {
      setSaved({ problem: problemText(error) });
    }
  };
  return (
    <div className="settings-list">
      <section>
        <h2>Your solves</h2>
        <p className="only">
          {count ? `${plural(count, 'solve')} in ${plural(used.length, 'session')}` : 'No solves yet'}. Everything is saved {isTauri() ? 'on this computer' : 'in this browser'} as soon as you finish a solve.
        </p>
        <OnlyHere />
      </section>
      <ImportFromCsTimer />
      <section>
        <h2>Your algorithms</h2>
        <p className="before">{own ? `You've added ${plural(own, 'algorithm')}.` : 'Add the algorithms you already use for F2L, OLL and PLL. Paste a list or pick a .txt file.'}</p>
        <div className="buttons">
          <button className="button" onClick={() => setAdding(true)}>Add algorithms</button>
          {own > 0 && <button className="button" onClick={saveAlgorithms}>Export as .txt</button>}
        </div>
        {saved && ('file' in saved
          ? <p className="message" role="status"><span className="good">Saved {plural(saved.count, 'algorithm')}.</span> <SavedAs file={saved.file} /></p>
          : <p className="message bad" role="status">That file could not be saved. {saved.problem}</p>)}
      </section>
      <ExportSolves count={count} />
      <Backups />
      {adding && <AddMany onAdded={() => {}} onClose={() => setAdding(false)} />}
    </div>
  );
}
