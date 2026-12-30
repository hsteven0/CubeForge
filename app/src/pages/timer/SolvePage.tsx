import { useState } from 'react';
import { Segments } from '../../components/controls.tsx';
import { PageHeader, SolveTabs } from '../../components/PageHeader.tsx';
import { useApp } from '../../state/appStore.ts';
import { scrambleLine } from '../../state/scrambleLines.ts';
import { GOALS } from '../../smart/goals.ts';
import { LastSolve } from './replay/LastSolve.tsx';
import { TimerPage } from './TimerPage.tsx';

type Tab = 'session' | 'last';
/** Kept while the app is open. */
let lastTab: Tab = 'session';
/** For the times that were just imported. */
export const showSessionTab = () => { lastTab = 'session'; };

export function SolvePage() {
  const [tab, setTab] = useState(lastTab);
  const isBeginner = useApp((s) => s.settings.method === 'beginner');
  return (
    <main className="main">
      <PageHeader page="solve" shortcuts>{isBeginner && <SolveTabs page="solve" />}</PageHeader>
      <TimerPage page="solve" line={scrambleLine('solve')} isDone={GOALS.solve} canHoldAny
        sideTop={<Segments<Tab> value={tab} onChange={(t) => setTab(lastTab = t)} options={[['session', 'Session'], ['last', 'Last solve']]} />}
        sideContent={tab === 'last' ? <LastSolve /> : undefined} />
    </main>
  );
}
