import { useState } from 'react';
import type { SavedFile } from '../platform/platform.ts';
import { Icon } from './Icon.tsx';

/** What a file was saved as, with a link to its folder. On the website only the name, because nobody tells it more. `more` comes after it. */
export function SavedAs({ file: { name, folder }, more = '' }: { file: SavedFile; more?: string }) {
  const [problem, setProblem] = useState('');
  if (!folder) return <>{name}{more && `. ${more}`}</>;
  const open = () => {
    setProblem('');
    folder.open().catch((e: unknown) => setProblem(e instanceof Error ? e.message : String(e)));
  };
  return (
    <>
      {name} is in your <button className="link folder" title="Open this folder" onClick={open}><Icon name="folder" size={13} />{folder.name}</button> folder.
      {more && ` ${more}`}{problem && <b className="bad"> {problem}</b>}
    </>
  );
}

export const IN_CSTIMER = 'In csTimer, click Export, then Import from file.';

/** Before a file for csTimer, because importing it there can't be undone. */
export const CsTimerWarning = () => (
  <div className="warning">
    <b>csTimer deletes its own times and settings when you import this</b>
    It replaces them with what's in this file. If you use csTimer, export from there first, so you have a copy.
  </div>
);
