import { useState } from 'react';
import { Segments } from '../../components/controls.tsx';
import { PageHeader } from '../../components/PageHeader.tsx';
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
  return (
    <main className="main">
      <PageHeader page="solve" shortcuts />
      <TimerPage page="solve" line={scrambleLine('solve')} isDone={GOALS.solve} canHoldAny
        sideTop={<Segments<Tab> value={tab} onChange={(t) => setTab(lastTab = t)} options={[['session', 'Session'], ['last', 'Last solve']]} />}
        sideContent={tab === 'last' ? <LastSolve /> : undefined} />
    </main>
  );
}
