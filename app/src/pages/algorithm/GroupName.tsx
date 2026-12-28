import { type KeyboardEvent, type ReactNode, useRef, useState } from 'react';
import type { CaseSetId } from '../../cases/cases.ts';
import { Icon } from '../../components/Icon.tsx';
import { groupName, renameGroup, useApp } from '../../state/appStore.ts';

/** The name of a group with a pen to change it. `children` shows the name while it isn't being changed. */
export function GroupName({ set, group, children }: { set: CaseSetId; group: string; children: ReactNode }) {
  const name = useApp((s) => groupName(s.groupNames, set, group));
  const [renaming, setRenaming] = useState(false);
  if (renaming) {
    return (
      <RenameField group={group} name={name} onDone={(next) => {
        setRenaming(false);
        if (next !== null) renameGroup(set, group, next);
      }} />
    );
  }
  return (
    <>
      {children}
      <button className="rename" aria-label={`Rename ${name}`} title="Rename this group" onClick={() => setRenaming(true)}><Icon name="pen" size={13} /></button>
    </>
  );
}

/** Enter or a click elsewhere saves, Escape leaves the name as it was. */
function RenameField({ group, name, onDone }: { group: string; name: string; onDone: (name: string | null) => void }) {
  const finished = useRef(false);
  const finish = (result: string | null) => {
    if (finished.current) return;
    finished.current = true;
    onDone(result);
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') finish(e.currentTarget.value);
    if (e.key !== 'Escape') return;
    // Only leaves the field, not the window it is in.
    e.stopPropagation();
    finish(null);
  };
  return (
    <input className="new-name" autoFocus maxLength={32} defaultValue={name} placeholder={group} aria-label={`New name for ${group}`} spellCheck={false}
      onFocus={(e) => e.target.select()} onKeyDown={onKey} onBlur={(e) => finish(e.target.value)} />
  );
}
