import './cross.css';
import { useEffect, useEffectEvent } from 'react';
import { PageHeader, Tabs } from '../../components/PageHeader.tsx';
import { openCross } from '../../cross/crossWork.ts';
import type { Scramble } from '../../scramble/ScrambleLine.ts';
import { scrambleLine } from '../../state/scrambleLines.ts';
import { CrossTrainer } from './CrossTrainer.tsx';
import { DownloadFailed } from './DownloadFailed.tsx';
import { isUsed, markUsed, useCrossPage } from './plan.ts';
import { Planner } from './Planner.tsx';

/** The Trainer goes on with the scramble from the Planner, unless its solution was already on screen. */
function skipUsed(): void {
  const line = scrambleLine('cross');
  if (isUsed(line.status.current)) line.newest();
}

export function CrossPage() {
  const { tab, plan, change } = useCrossPage();
  const opened = useEffectEvent(() => {
    void openCross();
    // Ready before anyone asks for it.
    scrambleLine('cross').getReady();
    if (tab === 'train') skipUsed();
  });
  useEffect(() => opened(), []);
  const planOut = (scramble: Scramble) => {
    markUsed(scramble);
    change({ tab: 'plan', plan: { for: scramble, hints: 0, shown: true, step: 0 } });
  };
  return (
    <main className="main">
      <PageHeader page="cross" shortcuts>
        <Tabs value={tab} tabs={[['plan', 'Planner', 'Work out solutions'], ['train', 'Trainer', 'Time yourself']]}
          onChange={(next) => {
            if (next === tab) return;
            if (next === 'train') skipUsed();
            change({ tab: next });
          }} />
      </PageHeader>
      {tab === 'plan' ? <Planner plan={plan} onChange={(next) => change({ plan: next })} /> : <CrossTrainer onPlan={planOut} />}
      <DownloadFailed />
    </main>
  );
}
