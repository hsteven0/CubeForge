import { useContext } from 'react';
import { STEPS } from '../../beginner/chunk.ts';
import { Icon, PatternIcon } from '../../components/Icon.tsx';
import { STEP_PATTERNS } from '../../components/Sidebar.tsx';
import { useApp } from '../../state/appStore.ts';
import { ChooseMethod, OpenPage } from '../openPage.ts';
import { STEP_IDS, type StepId } from '../pages.ts';
import { Check } from './StepPanel.tsx';
import { openIn } from './stepWork.ts';

/** The first step that isn't known yet, or null when someone knows them all. */
export function useNextStep(): StepId | null {
  const known = useApp((s) => s.knownSteps);
  return STEP_IDS.find((id) => !known.has(id)) ?? null;
}
const COLORS = ['white', '', '', 'yellow', 'yellow', '', ''];

/** The other way in: learning the steps one by one. */
export function LearnBar() {
  const known = useApp((s) => s.knownSteps);
  const isAny = STEP_IDS.some((id) => known.has(id));
  // Someone who never finished anything first needs to know what the letters mean.
  const isTurnsFirst = !isAny && !known.has('turns');
  const next = useNextStep();
  const openPage = useContext(OpenPage);
  const chooseMethod = useContext(ChooseMethod);
  const [title, text] = !next ? ['Want to get faster?', 'You know all seven steps. Try CFOP, the method most speedcubers use.']
    : isAny ? ['Go on learning the steps', `Next: ${STEPS[STEP_IDS.indexOf(next)].toLowerCase()}, step ${STEP_IDS.indexOf(next) + 1} of 7`]
      : ['Learn the steps one by one', isTurnsFirst ? `First what the turns mean, then the ${STEPS[0].toLowerCase()}` : `Start with the ${STEPS[0].toLowerCase()}, step 1 of 7`];
  const go = () => {
    if (!next) return chooseMethod('cfop');
    if (isTurnsFirst) return openPage('turns');
    openIn(next, 'learn');
    openPage(next);
  };
  return (
    <button className="learn-bar" onClick={go}>
      <span aria-hidden="true">
        {STEP_IDS.map((id, i) => <i key={id} className={`${known.has(id) ? 'done' : id === next ? 'next' : ''} ${COLORS[i]}`}>{known.has(id) ? <Check /> : <PatternIcon pattern={STEP_PATTERNS[id]} size={19} />}</i>)}
      </span>
      <span><b>{title}</b><small>{text}</small></span>
      <Icon name="forward" size={14} />
    </button>
  );
}
