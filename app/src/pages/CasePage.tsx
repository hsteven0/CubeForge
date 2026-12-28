import type { Spot } from '../cases/cases.ts';
import { PageHeader, Tabs } from '../components/PageHeader.tsx';
import type { Placed } from '../state/appStore.ts';
import { AlgorithmTab } from './algorithm/AlgorithmTab.tsx';
import type { AlgorithmPageState, ChangePage } from './algorithm/pageState.ts';
import { TrainerTab } from './timer/TrainerTab.tsx';

interface Props {
  page: AlgorithmPageState;
  onChange: ChangePage;
  onGoTo: (placed: Placed) => void;
  onPractice: (spot: Spot) => void;
  onPickCases: () => void;
}

/** F2L, OLL or PLL, with its two tabs. */
export function CasePage({ page, onChange, onGoTo, onPractice, onPickCases }: Props) {
  const { set, tab } = page;
  return (
    <main className="main">
      <PageHeader page={set} shortcuts>
        <Tabs value={tab} onChange={(next) => onChange({ tab: next })}
          tabs={[['algorithm', 'Algorithm', 'Learn each case'], ['trainer', 'Trainer', 'Drill random cases']]} />
      </PageHeader>
      {tab === 'trainer'
        ? <TrainerTab set={set} onPick={onPickCases} />
        : <AlgorithmTab page={page} onChange={onChange} onGoTo={onGoTo} onPractice={onPractice} />}
    </main>
  );
}
