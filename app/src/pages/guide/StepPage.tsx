import './guide.css';
import { type ReactNode, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { STEPS } from '../../beginner/chunk.ts';
import type { GuideStatus } from '../../beginner/Guide.ts';
import { lettersOf, planFor } from '../../beginner/plan.ts';
import { isInLayers } from '../../beginner/show.ts';
import { cubeForCase } from '../../beginner/stepCubes.ts';
import { Icon } from '../../components/Icon.tsx';
import { MethodCube } from '../../components/MethodCube.tsx';
import { MiniCube } from '../../components/MiniCube.tsx';
import { PageHeader, Tabs } from '../../components/PageHeader.tsx';
import { inWords } from '../../cube/colorNames.ts';
import { applyMoves, type CubeState, SOLVED } from '../../cube/cube.ts';
import { nameOf } from '../../cube3d/painter.ts';
import { switchKeyboard, useKeyboard, useMouse } from '../../keys/keyboard.ts';
import { getApp, markSeen, setKnownStep, useApp } from '../../state/appStore.ts';
import { celebrate } from '../../state/celebrate.ts';
import { useColorWords } from '../../state/appearance.ts';
import { canConnect, ONLY_WINDOWS, smartCube, useIsLive, useSmartCube } from '../../state/smartCube.ts';
import { ChooseMethod, OpenPage } from '../openPage.ts';
import { STEP_IDS, type StepId } from '../pages.ts';
import { kept } from './example.ts';
import { FilmView, isFilmFirst, WatchFilm } from './FilmView.tsx';
import { GuideWork } from './GuideWork.tsx';
import { useNextStep } from './LearnBar.tsx';
import { type Listed, StepInside } from './StepPanel.tsx';
import { cameFromSolve, casesOf, forgetWhereFrom, freshCube, type Mode, startOfCase, stepIndex, workOf } from './stepWork.ts';
import { WaitForCube } from './RealPractice.tsx';
import type { Start } from './useGuide.ts';
import { useIsThere } from './useRealCube.ts';

const GOALS = [
  'Four white edges around the white center, and each one matches the center on its side.',
  'Each white corner goes between the two centers that have its other two colors. After this, the bottom layer is done.',
  'The four edges without yellow go between the corners. After this, two of the three layers are done.',
  'A cross of yellow edges on top. It doesn’t matter yet whether their sides match.',
  'All yellow on top. The same short algorithm, once, twice or three times.',
  'The corners go where they belong. On every side, the two top corners then have the same color.',
  'The last three or four edges move around, and the cube is solved.',
];
const CASE_NAMES: Record<string, string>[] = [
  { mid: 'In the middle layer', down: 'At the bottom, white down', low: 'At the bottom, white on the side', flip: 'At the top, white on the side', cross: 'From the daisy to the cross' },
  { R: 'White on the right', F: 'White in front', U: 'White on top', out: 'Stuck at the bottom' },
  { R: 'Goes in to the right', L: 'Goes in to the left', out: 'Stuck in the middle' },
  { LR: 'A line', BL: 'An L', dot: 'Only the center' },
  { 1: 'One corner yellow on top', 0: 'No corner yellow on top', 2: 'Two corners yellow on top' },
  { match: 'Two corners match', two: 'Two corners are in place', none: 'No two corners match' },
  { one: 'One side is done', none: 'No side is done' },
];

/** The page of one of the seven steps. */
export function StepPage({ page }: { page: StepId }) {
  const step = stepIndex(page);
  const work = workOf(step);
  const [mode, setMode] = useState<Mode>(work.mode);
  const [part, setPart] = useState(work.part);
  const [start, setStart] = useState(() => startFor(step, work.mode));
  const [isFromSolve] = useState(() => cameFromSolve(page));
  useEffect(() => forgetWhereFrom, []);
  const openPage = useContext(OpenPage);
  const chooseMethod = useContext(ChooseMethod);
  const isLive = useIsLive();
  const isThere = useIsThere();
  const { cube } = useSmartCube();
  const words = useColorWords();
  const nextStep = useNextStep();
  const next = STEP_IDS[step + 1] as StepId | undefined;

  // The first time, the film comes before anything else.
  const [hasFilm, setFilm] = useState(() => work.mode === 'learn' && isFilmFirst(page));
  const show = (to: Mode) => {
    setFilm(to === 'learn' && isFilmFirst(page));
    work.mode = to;
    setMode(to);
    setStart(startFor(step, to));
  };
  const showCase = (which: string) => {
    work.part = which;
    // A case always starts from its beginning, with the cube it had.
    const known = work.cases.get(which);
    if (known) work.cases.set(which, { ...known, at: 0, step: 0 });
    setPart(which);
    show('cases');
  };
  const another = () => {
    if (mode === 'cases') work.cases.set(part, { plan: cubeForCase(step, part), at: 0, step: 0 });
    else work[mode] = freshCube(step);
    setStart(startFor(step, mode));
  };
  const remember = (now: Start) => {
    if (mode === 'cases') work.cases.set(part, now);
    else work[mode] = now;
  };
  const isPractice = mode === 'practice';
  /** After its end someone tries it themself, with a new cube. */
  const closeFilm = (isAtEnd: boolean) => {
    if (isAtEnd) {
      work.learn = null;
      show('learn');
    }
    setFilm(false);
  };
  // Practice is on the real cube while there is one. When it's gone, the cube on screen is back.
  const isReal = isPractice && isThere;
  const [real, setReal] = useState<Start | null>(null);
  const startReal = (state: CubeState) => {
    work.isRealStarted = true;
    setReal({ plan: planFor(state, step), at: 0, step: 0 });
  };
  const isRealOver = useRef(false);
  useEffect(() => {
    if (!isReal) return setReal(null);
    // After it's done, the next turn is already about the next time.
    return smartCube.on('turn', () => {
      if (!isRealOver.current) return;
      isRealOver.current = false;
      work.isRealStarted = false;
      setReal(null);
    });
  }, [isReal]);

  const end = isPractice ? {
    title: `${STEPS[step]}: done!`,
    text: step === 6 && !nextStep ? <>You know all seven steps. Want to get faster? <button className="link" onClick={() => chooseMethod('cfop')}>Try CFOP</button></> : isReal ? `Mix up your cube${step ? ` and solve it up to the ${STEPS[step - 1].toLowerCase()}` : ''} to do it again. Practice starts by itself.` : 'Do it a few times, until you don’t need the moves any more.',
    actions: (
      <>
        <button className="button primary" disabled={isReal} onClick={another}>Another cube</button>
        {next
          ? <button className="button" onClick={() => openPage(next)}>Next: {STEPS[step + 1]}</button>
          : <button className="button" onClick={() => openPage('help')}>Solve a whole cube</button>}
      </>
    ),
  } : {
    title: `${STEPS[step]}: done!`, text: 'Do it with another cube, or try it without help.',
    actions: (
      <>
        <button className="button" onClick={another}>Another cube</button>
        <button className="button primary" onClick={() => { work.practice = null; show('practice'); }}>Try it on your own</button>
      </>
    ),
  };

  const panel = (status: GuideStatus | null, goTo: (at: number) => void) => {
    if (mode === 'cases') {
      return (
        <SidePanel title="What you can run into" footer={(
          <>
            <button className="button small" onClick={() => show('learn')}><span className="with-icon"><Icon name="back" size={12} />Your cube</span></button>
            <button className="button small" onClick={another}>Another example</button>
          </>
        )}>
          {casesOf(step).map((c) => {
            const [chunk] = startOfCase(step, c.part).plan.chunks;
            return (
              <button key={c.part} className="beginner-case" aria-pressed={c.part === part} onClick={() => showCase(c.part)}>
                <CasePicture step={step} part={c.part} />
                <span><b>{inWords(CASE_NAMES[step][c.part], words)}</b><small>{chunk.moves.slice(chunk.ready).join(' ')}</small></span>
              </button>
            );
          })}
        </SidePanel>
      );
    }
    const { at, help, plan } = status ?? { at: 0, help: 0, plan: { chunks: [] } };
    const list = plan.chunks.map((chunk, k): Listed => ({ chunk, at: k }));
    const classFor = (k: number) => (k < at ? 'done' : k === at && help ? 'now' : isPractice ? 'hidden' : '');
    // Before a hint, the pictures and the words of the last layer would give away what it is.
    const isSecret = isPractice && step > 2 && !help;
    return (
      <SidePanel footer={<><KnowStep page={page} /><button className="button small" disabled={isReal} onClick={another}>Another cube</button></>}>
        <div className="goal"><MiniCube state={SOLVED} shows={goalShows[step]} pitch={step < 2 ? -38 : 32} /><div><b>The goal</b><p>{inWords(GOALS[step], words)}</p><WatchFilm onClick={() => setFilm(true)} /></div></div>
        {status && !isSecret && <div className="inside" inert={isReal}><StepInside step={step} status={status} list={list} classFor={classFor} onGoTo={goTo} /></div>}
        {isPractice ? <HowToTurn step={step} isReal={isThere} name={cube?.name} /> : (
          <div className="run-into">
            <b>What you can run into</b>
            {step < 3 ? 'A piece can be in a few different spots' : 'You can get a few different positions here'}. Look at each one, and at the turns it takes.
            <div className="small-cases">
              {casesOf(step).map((c) => <button key={c.part} title={inWords(CASE_NAMES[step][c.part], words)} aria-label={inWords(CASE_NAMES[step][c.part], words)} onClick={() => showCase(c.part)}><CasePicture step={step} part={c.part} /></button>)}
            </div>
            <button className="button small" onClick={() => show('cases')}>Look at the {casesOf(step).length} cases</button>
          </div>
        )}
      </SidePanel>
    );
  };

  return (
    <main className="main">
      <PageHeader page={page} shortcuts>
        <Tabs value={isPractice ? 'practice' : 'learn'} onChange={(to) => show(to)} tabs={[['learn', 'Learn', 'Together, piece by piece'], ['practice', 'Practice', 'On your own']]} />
      </PageHeader>
      {hasFilm ? <FilmView id={page} onClose={closeFilm} /> : isReal && !real ? <div className="with-side-panel"><WaitForCube step={step} wasStarted={work.isRealStarted} onReady={startReal} />{panel(null, () => {})}</div> : (
      <GuideWork key={isReal ? 'real' : mode} start={real ?? start} real={isReal ? 'same' : isLive ? 'turns' : null} kind={mode === 'cases' ? 'case' : isPractice ? 'practice' : 'guide'} isLearning={!isPractice} onChange={(now) => { if (!isReal) return remember(now); isRealOver.current = now.at >= now.plan.chunks.length; if (isRealOver.current) work.isRealStarted = false; }} end={end} panel={panel}
        onStage={() => isFromSolve && (
          <button className={`button small back-to-solve ${isLive ? 'lower' : ''}`} onClick={() => openPage('help')}><span className="with-icon"><Icon name="back" size={12} />Back to {kept.source === 'example' ? 'the example' : 'your cube'}</span></button>
        )} />)}
    </main>
  );
}

function startFor(step: number, mode: Mode): Start {
  const work = workOf(step);
  if (mode !== 'cases') return work[mode] ??= freshCube(step);
  let start = work.cases.get(work.part);
  if (!start) work.cases.set(work.part, start = startOfCase(step, work.part));
  return start;
}

function SidePanel({ title, children, footer }: { title?: string; children: ReactNode; footer: ReactNode }) {
  return (
    <div className="panel guide-steps step-side">
      {title && <header><b>{title}</b></header>}
      <div className="scroll">{children}</div>
      <footer>{footer}</footer>
    </div>
  );
}

const goalShows = GOALS.map((_, step) => (sticker: string, piece: string) => isInLayers(step, sticker, nameOf(piece)));

/** The piece it's about and what's done before, already held the right way. */
function CasePicture({ step, part }: { step: number; part: string }) {
  const { state, shows } = useMemo(() => {
    const { plan: { starts: [start], chunks: [chunk] } } = startOfCase(step, part);
    const pieces = new Set(chunk.pieces.map(lettersOf));
    return {
      state: applyMoves(start, chunk.moves.slice(0, chunk.ready)),
      shows: (sticker: string, letters: string) => {
        const piece = nameOf(letters);
        if (piece.length === 1 || (step < 3 && pieces.has(piece))) return true;
        // For the white cross all four edges, and otherwise the layers before.
        return isInLayers(step === 0 || piece.includes('U') ? step : step - 1, sticker, piece);
      },
    };
  }, [step, part]);
  return <MiniCube state={state} shows={shows} pitch={step > 2 ? 52 : 32} />;
}

/** What to do with a real cube before this step can be practiced on it. */
const howToGetReady = (step: number) => (step ? `Solve your cube up to the ${STEPS[step - 1].toLowerCase()}` : 'Mix up your cube');

function HowToTurn({ step, isReal, name }: { step: number; isReal: boolean; name: string | undefined }) {
  const openPage = useContext(OpenPage);
  const [keyboard, mouse] = [useKeyboard(), useMouse()];
  if (isReal) return <div className="run-into"><b>Your {name ?? 'smart cube'} is connected</b>{howToGetReady(step)}, and practice {step ? 'goes on' : 'starts'} from there. If you get stuck, take a hint.</div>;
  return (
    <div className="run-into">
      <b>How do you want to turn it?</b>
      {mouse ? `Drag its layers with your mouse${keyboard ? ', or use the keyboard' : ''}. With a smart cube, you can practice on the real thing.`
        : keyboard ? 'The keyboard is on. With a smart cube, you can practice on the real thing.' : 'Use your mouse or keyboard, or a smart cube if you have one.'} If you get stuck, take a hint.
      <div>
        {!keyboard && <button className={`button small ${mouse ? '' : 'primary'}`} onClick={switchKeyboard}>Turn the keyboard on</button>}
        <button className="button small" disabled={!canConnect} onClick={() => openPage('smart')}>Connect a smart cube</button>
        {!canConnect && <small>{ONLY_WINDOWS}</small>}
      </div>
    </div>
  );
}

/** Only the person says so, never the app. */
function KnowStep({ page }: { page: StepId }) {
  const isKnown = useApp((s) => s.knownSteps.has(page));
  return <button className={`button small ${isKnown ? 'known-step' : ''}`} aria-pressed={isKnown} onClick={() => setKnownStep(page, !isKnown)}>I know this step{isKnown && ' ✓'}</button>;
}

/** After the last step is ticked off, once: the way on. */
export function AllStepsCard() {
  const isWanted = useApp((s) => STEP_IDS.every((id) => s.knownSteps.has(id)) && !s.seenOnce.has('all-steps'));
  const chooseMethod = useContext(ChooseMethod);
  if (!isWanted) return null;
  return <Card onClose={() => markSeen('all-steps')} onCfop={() => { markSeen('all-steps'); chooseMethod('cfop'); }} />;
}
function Card({ onClose, onCfop }: { onClose: () => void; onCfop: () => void }) {
  useEffect(() => {
    const { settings } = getApp();
    const title = document.querySelector('.all-steps h2');
    if (settings.celebrate && title) celebrate(settings.celebration, title);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return (
    <>
      <div className="shade dark" onClick={onClose} />
      <div className="popup all-steps" role="dialog" aria-label="You know all seven steps">
        <MethodCube method="cfop" size={92} inColor />
        <h2>You know all seven steps!</h2>
        <p>You can solve any cube now, all on your own.<br />Want to get faster? CFOP is the method most speedcubers use.</p>
        <div><button className="button" onClick={onClose}>Stay in beginner mode</button><button className="button primary" onClick={onCfop}>Try CFOP</button></div>
      </div>
    </>
  );
}
