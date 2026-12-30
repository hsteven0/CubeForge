import { memo, useContext, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { plural } from '../../algorithms/words.ts';
import { OpenPage } from '../openPage.ts';
import { useApp } from '../../state/appStore.ts';
import { CROSS_PAGES, type Session, type Solve } from '../../state/history.ts';
import { undoDeleteSolve } from '../../state/solves.ts';
import { formatResult, formatTime, type Summary, summarize, toHundredths } from '../../timer/averages.ts';
import { SessionMenu } from './SessionMenu.tsx';
import { SolveDetails } from './SolveDetails.tsx';

/** How many solves the list shows at first, and how many the chart shows. */
const SHOWN_AT_FIRST = 200;
const IN_CHART = 20;

/** Where someone was in the list. */
export interface ListPlace { top: number; showAll: boolean }

/** The averages of a session and the list of its solves. */
export function SessionPanel({ session, solves, place }: { session: Session; solves: readonly Solve[]; place?: { current: ListPlace | null } }) {
  const deleted = useApp((s) => s.history.deleted);
  const summary = useMemo(() => summarize(solves), [solves]);
  const [menuOpen, setMenuOpen] = useState(false);
  const [showAll, setShowAll] = useState(place?.current?.showAll ?? false);
  const box = useRef<HTMLDivElement>(null);
  // Back where it was, after looking at the breakdown of a solve.
  useLayoutEffect(() => {
    if (place?.current) box.current!.scrollTop = place.current.top;
    if (place) place.current = null;
  }, [place]);
  const [picked, setPicked] = useState<{ id: string; row: DOMRect } | null>(null);
  const menuButton = useRef<HTMLButtonElement>(null);

  const { results, mo3, ao5, ao12, best, mean } = summary;
  const shown = showAll ? solves.length : Math.min(solves.length, SHOWN_AT_FIRST);
  const pickedIndex = picked ? solves.findIndex((s) => s.id === picked.id) : -1;
  const inspects = isCrossPage(session.page);
  const rows = [
    ['Single', results.at(-1), best.single], ['mo3', mo3.at(-1), best.mo3], ['ao5', ao5.at(-1), best.ao5], ['ao12', ao12.at(-1), best.ao12],
  ] as const;

  return (
    <div ref={box} className="scroll session">
      <div className="session-head">
        <button ref={menuButton} className="button small" onClick={() => setMenuOpen(true)}>{session.name} ▾</button>
        <span>{plural(solves.length, 'solve')}</span>
      </div>
      {session.input === 'keyboard' && <p className="which">Times on screen are kept apart from your real solves.</p>}
      {deleted?.solve.session === session.id && (
        <div className="solve-deleted" role="status"><span>Solve deleted</span><button className="button small" onClick={undoDeleteSolve}>Undo</button></div>
      )}
      {!solves.length ? <NoTimes session={session} /> : (
        <>
          <table className="stats">
            <thead><tr><th /><th>Now</th><th>Best</th></tr></thead>
            <tbody>
              {rows.map(([name, now, top]) => <tr key={name}><td>{name}</td><td>{formatTime(now)}</td><td>{formatTime(top)}</td></tr>)}
              <tr><td>Mean</td><td>{formatTime(mean)}</td><td /></tr>
              {inspects && <tr><td>Mean inspection</td><td>{formatTime(meanInspection(solves))}</td><td /></tr>}
            </tbody>
          </table>
          {solves.length > 1 && <Chart results={results.slice(-IN_CHART)} best={best.single} />}
          <div className="solve-row head"><span /><span>Time</span><span>{inspects ? 'Inspect' : 'ao5'}</span><span>{inspects ? 'ao5' : 'ao12'}</span></div>
          <SolveList solves={solves} summary={summary} shown={shown} inspects={inspects} pickedId={picked?.id ?? null}
            onPick={(solve, row) => setPicked({ id: solve.id, row })} />
          {shown < solves.length && (
            <button className="button small show-all" onClick={() => setShowAll(true)}>Show all {solves.length.toLocaleString('en')}</button>
          )}
        </>
      )}
      {menuOpen && <SessionMenu opener={menuButton} session={session} onClose={() => setMenuOpen(false)} />}
      {pickedIndex >= 0 && <SolveDetails solve={solves[pickedIndex]} number={pickedIndex + 1} row={picked!.row} onClose={() => setPicked(null)}
        onReview={() => { if (place) place.current = { top: box.current!.scrollTop, showAll }; }} />}
    </div>
  );
}

const isCrossPage = (page: Session['page']) => Object.values(CROSS_PAGES).some((p) => p === page);

function meanInspection(solves: readonly Solve[]): number | null {
  const all = solves.flatMap((s) => s.inspection ?? []);
  return all.length ? toHundredths(all.reduce((a, b) => a + b, 0) / all.length) : null;
}

function NoTimes({ session: { page, input } }: { session: Session }) {
  const openPage = useContext(OpenPage);
  return (
    <div className="no-times">
      <b>No times yet</b>Your solves and averages will show up here.
      {page === 'solve' && input === 'cube' && <><br /><br />Already have times in csTimer?<br /><button className="link" onClick={() => openPage('settings', 'data')}>Bring them over</button></>}
    </div>
  );
}

/** The last solves as bars. The best one of the session has the accent color, and a DNF is a short red line. */
function Chart({ results, best }: { results: readonly number[]; best: number | null }) {
  const finished = results.filter((r) => r < Infinity);
  const highest = Math.max(...finished);
  const floor = Math.min(...finished) * 0.8;
  return (
    <div className="chart" title={`Last ${results.length} solves`}>
      {results.map((r, i) => (r < Infinity
        ? <i key={i} className={r === best ? 'best' : ''} style={{ height: `${((r - floor) / (highest - floor || 1)) * 100}%` }} />
        : <i key={i} className="dnf" title="DNF" />))}
    </div>
  );
}

interface ListProps {
  solves: readonly Solve[];
  summary: Summary;
  shown: number;
  /** Shows the inspection instead of the ao12. */
  inspects: boolean;
  pickedId: string | null;
  onPick: (solve: Solve, row: DOMRect) => void;
}

/** Height of a row in the list. It is set in the styles as well. */
const ROW = 32.6;
/** Rows to draw above and below the ones in sight. */
const SPARE = 12;

/** Newest first. Only the rows in sight are on the page, so it stays fast with any number of solves. */
const SolveList = memo(function SolveList({ solves, summary, shown, inspects, pickedId, onPick }: ListProps) {
  const list = useRef<HTMLDivElement>(null);
  const [range, setRange] = useState({ from: 0, to: 40 });

  useLayoutEffect(() => {
    const box = list.current!.closest('.scroll')!;
    const update = () => {
      const above = box.getBoundingClientRect().top - list.current!.getBoundingClientRect().top;
      const from = Math.max(0, Math.floor(above / ROW) - SPARE);
      const to = Math.ceil((above + box.clientHeight) / ROW) + SPARE;
      setRange((now) => (now.from === from && now.to === to ? now : { from, to }));
    };
    update();
    // At once, so the new rows are there in the same frame, however far someone drags the scrollbar.
    const onScroll = () => flushSync(update);
    box.addEventListener('scroll', onScroll, { passive: true });
    const size = new ResizeObserver(update);
    size.observe(box);
    return () => {
      box.removeEventListener('scroll', onScroll);
      size.disconnect();
    };
  }, [shown]);

  const from = Math.min(range.from, shown);
  const to = Math.min(range.to, shown);
  const { results, ao5, ao12, best } = summary;
  return (
    <div ref={list} style={{ height: shown * ROW, paddingTop: from * ROW }}>
      {Array.from({ length: to - from }, (_, k) => {
        const i = solves.length - 1 - from - k;
        const solve = solves[i];
        const kind = results[i] === Infinity ? 'bad' : results[i] === best.single ? 'good' : '';
        return (
          <button key={solve.id} className={`solve-row ${solve.id === pickedId ? 'picked' : ''}`} title={solve.note || 'See or change this solve'}
            onClick={(e) => onPick(solve, e.currentTarget.getBoundingClientRect())}>
            <span>{i + 1}</span><b className={kind}>{formatResult(solve)}</b>{inspects && <span>{formatTime(solve.inspection)}</span>}<span>{formatTime(ao5[i])}</span>{!inspects && <span>{formatTime(ao12[i])}</span>}
          </button>
        );
      })}
    </div>
  );
});
