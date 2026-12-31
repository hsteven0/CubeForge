import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from 'react';
import { ABOUT_METHODS } from '../pages/methods.ts';
import { isStep, type Method, type PageId, PAGES, PAGES_OF, type StepId } from '../pages/pages.ts';
import { useApp } from '../state/appStore.ts';
import { useSmartCube } from '../state/smartCube.ts';
import { useTiming } from '../timer/timing.ts';
import { CubeIcon, Icon, PatternIcon, TurnIcon } from './Icon.tsx';
import { MethodCube } from './MethodCube.tsx';

export const STEP_PATTERNS: Record<StepId, string> = {
  step1: '010111010', step2: '000000111', step3: '000111111', step4: '010111010', step5: '111111111', step6: '101111111', step7: '111111111',
};
const PATTERNS: Partial<Record<PageId, string>> = {
  help: '111111111', solve: '111111111', cross: '010111010', f2l: '000111111', oll: '101010101', pll: '111000000', ...STEP_PATTERNS,
};
/** These show the color they are about. */
const COLORED: Partial<Record<PageId, string>> = { step1: 'white', step4: 'yellow', step5: 'yellow' };
const STEP_ICON = 21;
/** The pages of a method turn over one after another when it was just chosen. */
const TURNS_FOR = 900;

interface Props {
  page: PageId;
  method: Method;
  onOpen: (page: PageId) => void;
  onMethod: () => void;
}

export function Sidebar({ page, method, onOpen, onMethod }: Props) {
  const link = (id: PageId, isOpen = page === id) => ({ onClick: () => onOpen(id), 'aria-current': isOpen ? ('page' as const) : undefined });
  const { phase, cube, battery } = useSmartCube();
  const [name, about, live] = phase === 'connected' ? [cube?.name, battery === null ? 'connected' : `${battery}% battery`, 'cube-live']
    : phase === 'connecting' ? ['Connecting', 'please wait', 'cube-waiting']
      : phase === 'lost' ? ['Lost cube', 'reconnecting', 'cube-waiting'] : ['Connect', 'smart cube', undefined];
  const [shown, setShown] = useState({ method, isNew: false });
  if (shown.method !== method) setShown({ method, isNew: true });
  useEffect(() => {
    if (!shown.isNew) return;
    const over = setTimeout(() => setShown({ method, isNew: false }), TURNS_FOR);
    return () => clearTimeout(over);
  }, [shown.isNew, method]);
  const known = useApp((s) => s.knownSteps);
  const inOrder = (i: number) => ({ '--order': i }) as CSSProperties;
  // The first one is Solve, and the ones below the line are for practice.
  const cfop = PAGES_OF.cfop.map((id, i) => <button key={id} className="own" style={inOrder(i)} {...link(id)}><PatternIcon pattern={PATTERNS[id]!} />{PAGES[id].title}</button>);
  return (
    <nav className={`sidebar ${shown.isNew ? 'other-method' : ''}`} inert={useTiming()}>
      <button className="method" title="Change method" aria-haspopup="dialog" onClick={onMethod}>
        <MethodCube method={method} size={30} />
        <span>{ABOUT_METHODS[method].name}<svg width="8" height="8" viewBox="0 0 8 8" fill="currentColor" aria-hidden="true"><path d="M1 2.5h6L4 6.5z" /></svg></span>
      </button>
      {method === 'cfop' ? (
        <>
          {cfop.slice(0, 1)}
          <div className="practice">{cfop.slice(1)}</div>
        </>
      ) : (
        <>
          <button className="own" style={inOrder(0)} {...link('help', page === 'help' || page === 'solve')}><PatternIcon pattern={PATTERNS.help!} />{PAGES.help.title}</button>
          <Steps page={page}>
            {PAGES_OF.beginner.filter((id) => id === 'turns' || isStep(id)).map((id, i) => (
              <button key={id} className={`own step ${COLORED[id] ?? ''}`} style={inOrder(i + 1)} {...link(id)}>
                {id === 'turns' ? <TurnIcon size={STEP_ICON} /> : <PatternIcon pattern={PATTERNS[id]!} size={STEP_ICON} />}<span>{PAGES[id].title}</span>
                {known.has(id) && <svg className="tick" width="13" height="13" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" role="img" aria-label="known"><path d="M2 7.5l3.4 3.4L12 3.8" /></svg>}
              </button>
            ))}
          </Steps>
        </>
      )}
      <span className="gap" />
      <button {...link('smart')} className={live}><CubeIcon /><span>{name}<br /><small>{about}</small></span></button>
      <button {...link('settings')}><span className="gear"><Icon name="settings" size={22} /></span>{PAGES.settings.title}</button>
    </nav>
  );
}

/** They keep their size. When they don't all fit, the list scrolls and fades at the edge, and the open page is always in view. */
function Steps({ page, children }: { page: PageId; children: ReactNode }) {
  const list = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState({ above: false, below: false });
  const look = () => {
    const { scrollTop, clientHeight, scrollHeight } = list.current!;
    const next = { above: scrollTop > 2, below: scrollTop + clientHeight < scrollHeight - 2 };
    setMore((before) => (before.above === next.above && before.below === next.below ? before : next));
  };
  useEffect(() => {
    const show = () => {
      list.current!.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' });
      look();
    };
    show();
    const watcher = new ResizeObserver(show);
    watcher.observe(list.current!);
    return () => watcher.disconnect();
  }, [page]);
  return <div ref={list} className={`steps ${more.above ? 'more-above' : ''} ${more.below ? 'more-below' : ''}`} onScroll={look}>{children}</div>;
}
