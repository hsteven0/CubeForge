import './guide.css';
import { useContext, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { isPartDone } from '../../beginner/Guide.ts';
import { STEPS } from '../../beginner/chunk.ts';
import { groupOf } from '../../beginner/plan.ts';
import { GuideStage } from '../../components/GuideStage.tsx';
import { PageHeader, SolveTabs } from '../../components/PageHeader.tsx';
import { type CubeState, SOLVED } from '../../cube/cube.ts';
import type { CubeView } from '../../cube3d/CubeView.ts';
import { realState, startWith } from '../../smart/beginner.ts';
import { setReplaying } from '../../keys/keyboard.ts';
import { exampleLine } from '../../state/scrambleLines.ts';
import { canConnect, ONLY_WINDOWS, smartCube, useIsLive, useSmartCube } from '../../state/smartCube.ts';
import { OpenPage } from '../openPage.ts';
import { STEP_IDS } from '../pages.ts';
import { EnterCube } from './EnterCube.tsx';
import { type Example, isInTheMiddle, kept, newExample, type Source, theEntry } from './example.ts';
import { GuideWork } from './GuideWork.tsx';
import { LearnBar, useNextStep } from './LearnBar.tsx';
import { MixUp } from './MixUp.tsx';
import { StepPanel } from './StepPanel.tsx';
import { openIn, practiceFromSolve } from './stepWork.ts';
import type { Arrival } from './useArrival.ts';
import { useIsThere } from './useRealCube.ts';

/** Solve in beginner mode, "With help". */
export function GuidePage() {
  const [screen, setScreen] = useState(kept.screen);
  const [example, setExample] = useState(kept.example);
  const [arrival, setArrival] = useState<Arrival | null>(null);
  const isThere = useIsThere();
  useEffect(() => exampleLine.start(), []);
  const show = (next: typeof kept.screen) => setScreen(kept.screen = next);
  // It was disconnected on its own page, so there's nothing to mix up any more.
  useEffect(() => { if (screen === 'mix' && !isThere) show('start'); }, [screen, isThere]);
  const solve = (state: CubeState, source: Source) => {
    setArrival(null);
    kept.source = source;
    setExample(kept.example = newExample(state));
    show('guide');
  };
  /** A real cube begins the way it's held. `box` is where it was on screen before. */
  const solveReal = (state: CubeState, box: DOMRect | null = null) => {
    const { plan, away } = startWith(smartCube, state);
    setArrival({ rotation: away, box });
    kept.source = 'cube';
    setExample(kept.example = { plan, at: 0, step: 0 });
    show('guide');
  };
  const another = () => {
    const { current } = exampleLine.status;
    if (!current) return;
    solve(current.state, 'example');
    exampleLine.next();
  };
  const readCube = () => {
    const state = realState(smartCube);
    if (!state) return;
    if (state === SOLVED) show('mix');
    else solveReal(state);
  };
  const enter = (how: 'new' | 'change' | 'goOn') => {
    if (how === 'new') theEntry().startOver();
    if (how === 'change') void theEntry().change();
    show('enter');
  };
  if (screen === 'enter') return <EnterCube entry={theEntry()} onCancel={() => show('start')} onSolve={(state) => solve(state, 'own')} />;
  return (
    <main className="main">
      <PageHeader page="help" shortcuts><SolveTabs page="help" /></PageHeader>
      {screen === 'guide' && example
        ? <Solving start={example} source={kept.source} arrival={arrival} onEnd={() => show('start')} onAnother={another} onRead={readCube} onEnter={enter} />
        : screen === 'mix' && isThere ? <MixUp onCancel={() => show('start')} onSolve={solveReal} />
        : <Start onExample={another} onGoOn={() => { setArrival(null); setExample(kept.example); show('guide'); }} onOwn={() => enter('goOn')} onRead={readCube} />}
    </main>
  );
}

interface StartProps { onExample: () => void; onGoOn: () => void; onOwn: () => void; onRead: () => void }
/** Nothing moves or glows yet. It only asks which cube it's about. */
function Start({ onExample, onGoOn, onOwn, onRead }: StartProps) {
  const { current, problem } = useSyncExternalStore(exampleLine.subscribe, () => exampleLine.status);
  const cube = useRef<CubeView>(null);
  const openPage = useContext(OpenPage);
  const isLive = useIsLive();
  const { cube: smart } = useSmartCube();
  useLayoutEffect(() => { if (current) cube.current?.setState(current.state); }, [current]);
  // Nothing can be turned yet, and the key guide would lie on a card.
  useLayoutEffect(() => {
    setReplaying(true);
    return () => setReplaying(false);
  }, []);
  const { example } = kept;
  const card = (title: string, text: string, onClick?: () => void) => (
    <button disabled={!onClick} onClick={onClick}>{title}<small>{text}</small></button>
  );
  return (
    <div className="panel guide-start">
      <div className={`start-cube ${current ? '' : 'waiting'}`}><GuideStage cube={cube} /></div>
      <div className="choose">
        <LearnBar />
        <h2>Which cube do you want to solve?</h2>
        {isInTheMiddle(example)
          ? <p><button className="link" onClick={onGoOn}>Go on where you stopped, at {STEPS[example.plan.chunks[example.at].step].toLowerCase()}</button></p>
          : <p>CubeForge goes through it with you, one piece at a time.</p>}
        <div>
          {card('My own cube', 'Enter its colors, then turn it along with the steps.', onOwn)}
          {isLive ? card(`My ${smart?.name ?? 'smart cube'}`, 'It’s connected. The steps follow your turns.', onRead)
            : !canConnect ? <button className="not-here" disabled>My smart cube<small>{ONLY_WINDOWS}</small></button>
            : card('My smart cube', 'Connect a GAN i4, and the steps follow your turns.', () => openPage('smart'))}
          {card('Show me an example', problem ? `That didn’t work. ${problem}` : 'No cube needed. Watch a mixed-up cube get solved, at your own pace.', current ? onExample : undefined)}
        </div>
      </div>
    </div>
  );
}

interface SolvingProps { start: Example; source: Source; arrival: Arrival | null; onEnd: () => void; onAnother: () => void; onRead: () => void; onEnter: (how: 'new' | 'change') => void }
function Solving({ start, source, arrival, onEnd, onAnother, onRead, onEnter }: SolvingProps) {
  const openPage = useContext(OpenPage);
  const next = useNextStep();
  const isLive = useIsLive();
  const isThere = useIsThere();
  const { cube } = useSmartCube();
  const isFollowed = source === 'cube' && isThere;
  const again = <button className="button small" disabled={!isLive} onClick={onRead}>Read my cube again</button>;
  return (
    <GuideWork start={start} arrival={arrival} kind="guide" real={isFollowed ? 'same' : isLive ? 'turns' : null} onChange={(now) => { kept.example = now; }}
      end={{
        title: 'You solved it!', text: 'Every cube goes like this, always in the same seven steps.',
        actions: source === 'own' ? <button className="button primary" onClick={() => onEnter('new')}>Enter another cube</button>
          : source === 'cube' ? <button className="button primary" disabled={!isLive} onClick={onRead}>Read my cube again</button> : (
            <>
              {next && <button className="button" onClick={() => { openIn(next, 'learn'); openPage(next); }}>Learn the steps</button>}
              <button className="button primary" onClick={() => onEnter('new')}>Solve your own cube</button>
            </>
          ),
      }}
      // Not after the daisy, because that's only half of the cross.
      onStage={(status) => isPartDone(status) && groupOf(status.plan.chunks[status.at]) !== 'daisy' && (
        <button className="button small practice-step" onClick={() => {
          const page = STEP_IDS[status.plan.chunks[status.at].step];
          practiceFromSolve(page);
          openPage(page);
        }}>Practice this step</button>
      )}
      panel={(status, goTo) => (
        <StepPanel status={status} title={source === 'own' ? 'Your own cube' : source === 'cube' ? `Your ${cube?.name ?? 'smart cube'}` : 'Example'} onGoTo={goTo} isFixed={isFollowed} footer={(
          <>
            <button className="button small" onClick={onEnd}>{source === 'example' ? 'End example' : 'End solve'}</button>
            {source === 'own' ? <button className="button small" onClick={() => onEnter('change')}>Change colors</button>
              : source === 'cube' ? again : <button className="button small" onClick={onAnother}>Another example</button>}
          </>
        )} />
      )} />
  );
}
