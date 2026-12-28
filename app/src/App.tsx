import { type MouseEvent, useEffect, useState } from 'react';
import { CASE_SETS, type CaseSetId, type Spot } from './cases/cases.ts';
import { Sidebar } from './components/Sidebar.tsx';
import { TitleBar } from './components/TitleBar.tsx';
import { type AlgorithmPageState, newPageState } from './pages/algorithm/pageState.ts';
import { CasePage } from './pages/CasePage.tsx';
import { CrossPage } from './pages/cross/CrossPage.tsx';
import type { PageId } from './pages/pages.ts';
import { OpenPage, type SettingsTab } from './pages/openPage.ts';
import { StylesPage } from './pages/settings/CubeStyles.tsx';
import { SettingsPage } from './pages/settings/SettingsPage.tsx';
import { SmartPage } from './pages/smart/SmartPage.tsx';
import { CasePicker } from './pages/timer/CasePicker.tsx';
import { SolvePage } from './pages/timer/SolvePage.tsx';
import { useKeyboardListener } from './keys/keyboard.ts';
import { KeyGuide } from './keys/KeyGuide.tsx';
import { useTimingKind } from './timer/timing.ts';
import type { Website, WindowControls } from './platform/platform.ts';
import { NewVersion } from './components/NewVersion.tsx';
import { getApp, type Placed, spotKey, useApp } from './state/appStore.ts';
import { practice } from './state/scrambleLines.ts';

/** Height of the title bar, which the key guide stays below. */
const TITLE_BAR = 30;

/** After a mouse click the button lets go of the keyboard, so Space keeps meaning play. */
function releaseFocus(e: MouseEvent): void {
  if (e.detail && document.activeElement instanceof HTMLButtonElement) document.activeElement.blur();
}

export function App({ controls, website }: { controls: WindowControls | null; website: Website | null }) {
  const [page, setPage] = useState<PageId>('oll');
  const [casePages, setCasePages] = useState(() =>
    Object.fromEntries(CASE_SETS.map((set) => [set, newPageState(set)])) as Record<CaseSetId, AlgorithmPageState>);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('general');
  const openPage = (next: PageId, tab?: SettingsTab) => {
    if (tab) setSettingsTab(tab);
    setStyles('closed');
    setPage(next);
  };
  /** The page with all cube styles. 'back' is right after closing it. */
  const [styles, setStyles] = useState<'closed' | 'open' | 'back'>('closed');
  const [picking, setPicking] = useState<CaseSetId | null>(null);
  useKeyboardListener(picking === null && styles !== 'open');
  const timing = useTimingKind();
  const saveProblem = useApp((s) => s.saveProblem);
  useEffect(() => {
    // A file dropped next to where it belongs must not replace the whole app.
    const ignore = (e: DragEvent) => {
      if (!(e.target instanceof Element) || !e.target.closest('.popup, input, textarea')) e.preventDefault();
    };
    window.addEventListener('dragover', ignore);
    window.addEventListener('drop', ignore);
    return () => {
      window.removeEventListener('dragover', ignore);
      window.removeEventListener('drop', ignore);
    };
  }, []);

  const changeCasePage = (set: CaseSetId, change: Partial<AlgorithmPageState>) =>
    setCasePages((before) => ({ ...before, [set]: { ...before[set], ...change } }));
  const goTo = ({ spot, algorithm }: Placed) => {
    const { set, slot } = spot;
    setCasePages((before) => {
      const { picked, folded, reveal } = before[set];
      const unfolded = new Set(folded);
      unfolded.delete(spot.case.group);
      return {
        ...before,
        [set]: {
          ...before[set], shown: spot.case.number, slot: slot ?? before[set].slot, step: 0, search: '', filter: 'all',
          folded: unfolded, picked: new Map(picked).set(spotKey(spot), algorithm), reveal: reveal + 1,
        },
      };
    });
    setPage(set);
  };
  /** Practices only this case, in the slot it was shown in. */
  const practiceOnly = ({ set, case: c, slot }: Spot) => {
    const before = getApp().history.practice.get(set)!;
    practice(set, { ...before, cases: [c.number], filter: null, slots: slot ? [slot] : before.slots });
    changeCasePage(set, { tab: 'trainer' });
  };
  const caseSet = CASE_SETS.find((set) => set === page);

  return (
    <div className={`app ${controls ? 'has-title-bar' : ''} ${timing ? `timing ${timing}` : ''}`} onClick={releaseFocus}>
      {controls && <TitleBar controls={controls} />}
      <OpenPage value={openPage}>
      {picking ? <CasePicker set={picking} onClose={() => setPicking(null)} /> : styles === 'open' ? <StylesPage onClose={() => setStyles('back')} /> : (
        <>
          <Sidebar page={page} onOpen={openPage} />
          {caseSet
            ? <CasePage key={caseSet} page={casePages[caseSet]} onChange={(change) => changeCasePage(caseSet, change)} onGoTo={goTo}
                onPractice={practiceOnly} onPickCases={() => setPicking(caseSet)} />
            : page === 'solve' ? <SolvePage /> : page === 'cross' ? <CrossPage /> : page === 'smart' ? <SmartPage /> : <SettingsPage tab={settingsTab} onTab={(tab) => openPage('settings', tab)} onSeeAllStyles={() => setStyles('open')} isBackFromStyles={styles === 'back'} />}
          {page !== 'smart' && page !== 'settings' && <KeyGuide below={controls ? TITLE_BAR : 0} />}
        </>
      )}
      </OpenPage>
      {website && <NewVersion website={website} />}
      {saveProblem && <div className="save-problem" role="alert"><b>CubeForge couldn't save your last change</b>{saveProblem}</div>}
    </div>
  );
}
