import { useEffect, useRef } from 'react';
import { type Case, CASES, type CaseSetId } from '../../cases/cases.ts';
import { CasePicture } from '../../components/CasePicture.tsx';
import { Segments } from '../../components/controls.tsx';
import { parseAlgorithm, writeAlgorithm } from '../../cube/notation.ts';
import { caseKey, groupName, setKnown, useApp } from '../../state/appStore.ts';
import { findCases } from './findCases.ts';
import { GroupName } from './GroupName.tsx';
import type { AlgorithmPageState, ChangePage, Filter } from './pageState.ts';

interface Props {
  page: AlgorithmPageState;
  onChange: ChangePage;
  onOpen: (c: Case) => void;
  algorithmOf: (c: Case) => string;
  onAddMany: () => void;
}

export function CaseBrowser({ page, onChange, onOpen, algorithmOf, onAddMany }: Props) {
  const { set, search, filter, folded, shown, movesHidden } = page;
  const known = useApp((s) => s.known);
  const names = useApp((s) => s.groupNames);
  const { top, front, wide } = useApp((s) => s.settings);
  const cases = CASES[set];
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (page.reveal) list.current?.querySelector('.case-row.shown')?.scrollIntoView({ block: 'center' });
  }, [page.reveal]);

  const isKnown = (c: Case) => known.has(caseKey(set, c));
  const nameOf = (group: string) => groupName(names, set, group);
  const knownCount = cases.filter(isKnown).length;
  const found = findCases(cases, search, filter, isKnown, nameOf);
  const groups = [...new Set(found.map((c) => c.group))];

  const count = (label: string, n: number) => <>{label} <span className="count">{n}</span></>;
  const fold = (group: string) => {
    const next = new Set(folded);
    if (!next.delete(group)) next.add(group);
    onChange({ folded: next });
  };

  return (
    <div className="panel case-browser">
      <div className="case-filters">
        <div className="search-row">
          <input className="search" placeholder="Search by name, group or number" aria-label="Search cases" spellCheck={false}
            value={search} onChange={(e) => onChange({ search: e.target.value })} />
          <button className="icon-button plus" aria-label="Add your own algorithms" title="Add your own algorithms" onClick={onAddMany}>+</button>
        </div>
        <Segments<Filter> value={filter} onChange={(f) => onChange({ filter: f })} options={[
          ['all', count('All', cases.length)],
          ['learning', count('Learning', cases.length - knownCount)],
          ['known', count('Known', knownCount)],
        ]} />
        <div className="progress" title={`${knownCount} of ${cases.length} known`}>
          <i style={{ width: `${(knownCount / cases.length) * 100}%` }} />
        </div>
      </div>
      <div className="scroll" ref={list}>
        {!found.length && <NoCases set={set} search={search.trim()} filter={filter} />}
        {groups.map((group) => {
          const inGroup = found.filter((c) => c.group === group);
          const open = !folded.has(group);
          return (
            <section key={group}>
              <div className="group-head">
                <GroupName set={set} group={group}>
                  <button className="name" aria-expanded={open} onClick={() => fold(group)}>{nameOf(group)}</button>
                </GroupName>
                <button className="fold" aria-label={`Show or hide ${nameOf(group)}`} onClick={() => fold(group)}>
                  {inGroup.filter(isKnown).length}/{inGroup.length} known {open ? '▾' : '▸'}
                </button>
              </div>
              {open && inGroup.map((c) => (
                <div key={c.number} className={`case-row ${c.number === shown ? 'shown' : ''}`}>
                  <CasePicture set={set} shownCase={c} top={top} front={front} />
                  <button className="open" aria-current={c.number === shown || undefined} onClick={() => onOpen(c)}>
                    <b>{c.name}</b>
                    <span>{movesHidden ? 'Moves hidden' : writeAlgorithm(parseAlgorithm(algorithmOf(c)), wide)}</span>
                  </button>
                  <button className="known" aria-pressed={isKnown(c)} title={isKnown(c) ? 'Mark as still learning' : 'Mark as known'}
                    onClick={() => setKnown(set, c, !isKnown(c))}>
                    {isKnown(c) ? 'Known' : 'Learning'}
                  </button>
                </div>
              ))}
            </section>
          );
        })}
      </div>
    </div>
  );
}

const SEARCH_TIPS: Record<CaseSetId, string> = {
  f2l: 'Try a group like Free Pairs or a number.',
  oll: 'Try a group like Fish Shapes or a number.',
  pll: 'Try a name like T Perm or a number.',
};

function NoCases({ set, search, filter }: { set: CaseSetId; search: string; filter: Filter }) {
  const [title, hint] = search
    ? [`No cases match “${search}”`, SEARCH_TIPS[set]]
    : filter === 'known'
      ? ['Nothing marked as known yet', 'Mark a case as known once you can do it without looking.']
      : ['You know every case', 'Switch to All to review them.'];
  return <div className="no-cases"><b>{title}</b>{hint}</div>;
}
