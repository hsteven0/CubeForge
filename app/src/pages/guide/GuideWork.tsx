import { type ReactNode, type RefObject, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { type Guide, type GuideStatus, isPartDone, type Kind } from '../../beginner/Guide.ts';
import { groupOf, HELD, isHold, stepName } from '../../beginner/plan.ts';
import { afterPart, moveGroups, sayNow, showsFor, titleFor } from '../../beginner/show.ts';
import { GuideStage } from '../../components/GuideStage.tsx';
import { GuideTiles } from '../../components/GuideTiles.tsx';
import { Icon } from '../../components/Icon.tsx';
import { playerKey } from '../../components/PlayerBar.tsx';
import { isPopupOpen } from '../../components/Popup.tsx';
import { type ColorWords, inWords } from '../../cube/colorNames.ts';
import type { CubeView } from '../../cube3d/CubeView.ts';
import type { MarksLayer } from '../../cube3d/marks/MarksLayer.ts';
import { useOnScreen, useTurns } from '../../keys/keyboard.ts';
import { useColorWords } from '../../state/appearance.ts';
import { getApp } from '../../state/appStore.ts';
import { celebrate } from '../../state/celebrate.ts';
import { recenterHeld } from '../../smart/beginner.ts';
import { smartCube, useSmartCube } from '../../state/smartCube.ts';
import { kept } from './example.ts';
import { YellowWay } from './StepPanel.tsx';
import { type Arrival, useArrival } from './useArrival.ts';
import { type Start, useGuide } from './useGuide.ts';
import { type Real, useRealCube } from './useRealCube.ts';

interface Props {
  /** Another one is another cube. */
  start: Start;
  kind: Kind;
  /** On the page of a step, with its cube grayed out like in Learn. */
  isLearning?: boolean;
  onChange: (now: Start) => void;
  /** What a smart cube has to do with it. */
  real?: Real;
  /** Where the cube was on the screen before, when it comes from there. */
  arrival?: Arrival | null;
  /** What is said at the end, and the buttons there. */
  end: { title: string; text: ReactNode; actions?: ReactNode };
  /** More on top of the cube. */
  onStage?: (status: GuideStatus) => ReactNode;
  panel: (status: GuideStatus, goTo: (at: number) => void) => ReactNode;
}

/** A cube that gets solved with help, and what belongs around it: the words, the turns, the buttons and a panel. */
export function GuideWork({ start, kind, isLearning = false, onChange, real = null, arrival = null, end, onStage, panel }: Props) {
  const view = useRef<CubeView>(null);
  const marks = useRef<MarksLayer>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const [isWhyOpen, setWhyOpen] = useState(kept.isWhyOpen);
  const showWhy = (now: boolean) => setWhyOpen(kept.isWhyOpen = now);
  const { guide, camera, status } = useGuide({ view, marks, start, kind, onChange: ({ plan, at, step, help }) => onChange({ plan, at, step, help }) });
  useArrival(view, marks, arrival);
  const news = useRealCube(guide, real, start);
  const { phase } = useSmartCube();
  const isSame = real === 'same';
  const words = useColorWords();
  const { plan, at } = status ?? start;
  const shows = useMemo(() => showsFor(plan, at, isLearning), [plan, at, isLearning]);
  const isOver = at >= plan.chunks.length;

  // Only when it just got solved, and not when someone comes back to it.
  const wasOver = useRef(isOver);
  const solved = useEffectEvent(() => {
    if (isOver && !wasOver.current) {
      const { settings } = getApp();
      if (settings.celebrate && title.current) celebrate(settings.celebration, title.current);
      if (plan.only === undefined) camera.current?.round();
    }
    wasOver.current = isOver;
  });
  useEffect(() => solved(), [isOver]);

  useTurns({
    // While a real cube is followed, nothing else may turn the one on screen.
    canTurn: () => !isSame && guide.current?.isOver === false,
    grab: () => guide.current?.halt(),
    turn: (move) => { if (!isSame) guide.current?.turn(move); },
    undo: () => { if (!isSame) guide.current?.undo(); },
  });
  const onKey = useEffectEvent((e: KeyboardEvent) => {
    const now = guide.current;
    if (isPopupOpen() || !now || now.isOver) return;
    const { help } = now.status;
    const next = () => { if (isSame && now.isHolding) { if (phase === 'connected') looksLikeThis(now); } else if (!isSame || isAtEnd(now.status)) now.next(); };
    playerKey(e, help < 2 ? { hint: () => now.showHelp(help ? 2 : 1) } : {
      go: next, next, ...(!isSame && { previous: () => now.stepBack(), restart: () => now.goTo(now.status.at) }),
      ...(kind !== 'case' && { hint: () => showWhy(!isWhyOpen) }),
    });
  });
  useEffect(() => {
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const chunk = plan.chunks[at];
  const isHidden = status !== null && status.help < 2;
  const say = status && sayNow(status);
  return (
    <div className="with-side-panel">
      <div className="panel guide">
        <GuideStage cube={view} marks={marks} shows={shows} gray={isLearning ? 'grayInLearn' : 'grayOnSolve'} pointsToView={kind === 'practice'} onResetAngle={() => camera.current?.reset()}>
          {say && <div className={`say-turn ${say.isBad ? 'bad' : ''}`} role="status">{inWords(say.text, words)}</div>}
          {status && real && <RealLine status={status} isFirstPlan={plan === start.plan} news={news} isLost={phase === 'lost'} words={words} />}
          {chunk && kind !== 'case' && !isHidden && status && !isPartDone(status) && !(isHold(chunk) && !chunk.moves.length) && (
            <div className="why">
              {isWhyOpen
                ? <div role="note" aria-label="Why?"><button aria-label="Close the explanation" onClick={() => showWhy(false)}>×</button><p>{inWords(chunk.why ?? '', words)}</p></div>
                : <button className="button small" aria-expanded="false" onClick={() => showWhy(true)}>Why?</button>}
            </div>
          )}
          {status && onStage?.(status)}
        </GuideStage>
        <div className="case-panel">
          {!status || !chunk ? <div className="case-title solved"><div><h2 ref={title}>{end.title}</h2><p>{end.text}</p></div><div className="actions">{end.actions}</div></div>
            : isHidden ? <YourTurn status={status} guide={guide} isReal={isSame} words={words} /> : <Turns status={status} kind={kind} guide={guide} view={view} isFollowed={isSame} isLost={phase === 'lost'} words={words} />}
        </div>
      </div>
      {status && panel(status, (to) => guide.current?.goTo(to))}
    </div>
  );
}

/** The big button before the first step. It goes on, whatever the sensor says. */
function looksLikeThis(guide: Guide): void {
  const { plan, at } = guide.status;
  // Only when the cube on screen was the way to hold it, and not when it had to be turned first.
  if (!plan.chunks[at].moves.length) recenterHeld(smartCube);
  guide.begin();
}

const isAtEnd = ({ plan, at, step }: GuideStatus) => step >= (plan.chunks[at]?.moves.length ?? 0) && at < plan.chunks.length - 1;

/** In the corner of the cube: how to hold the real one, as long as nothing was turned, or what happened to it. A new plan in the middle says nothing. */
function RealLine({ status, isFirstPlan, news, isLost, words }: { status: GuideStatus; isFirstPlan: boolean; news: string | null; isLost: boolean; words: ColorWords }) {
  const { plan, at, step, half, back, turning } = status;
  const isNew = isFirstPlan && !isHold(plan.chunks[at]) && !at && !step && !half && !back.length && !turning && plan.chunks.length > 0;
  if (isLost || (!news && !isNew)) return null;
  const front = HELD[plan.starts[0][FRONT_CENTER] as keyof typeof HELD];
  return <div className="hold-line" role="status">{news ?? inWords(`Hold your cube with yellow on top and ${front.toLowerCase()} in front`, words)}</div>;
}
const FRONT_CENTER = 22;

/** Practice, before the moves are shown. */
function YourTurn({ status, guide, isReal, words }: { status: GuideStatus; guide: RefObject<Guide | null>; isReal: boolean; words: ColorWords }) {
  const { plan, at, help } = status;
  const chunk = plan.chunks[at];
  const isOnScreen = useOnScreen() !== null || isReal;
  const isLastLayer = (plan.only ?? 0) > 2;
  const text = help
    ? isLastLayer ? (chunk.frame ? 'The frame shows where it has to be before you start.' : 'It doesn’t matter how you hold the cube.') : 'It’s glowing, and the striped frame shows where it goes.'
    : isOnScreen
      ? isLastLayer ? 'Work out which case it is, and solve it yourself.' : 'Find the next piece and solve it yourself.'
      : isLastLayer ? 'Work out which case it is, and think of the turns before you look.' : 'Find the next piece, and think of the turns before you look.';
  return (
    <div className="case-title solved">
      <div><h2>{help ? inWords(chunk.title, words) : 'Your turn'}</h2><p>{text}</p></div>
      <div className="actions">
        <button className="button" onClick={() => guide.current?.showHelp(2)}>Show the moves</button>
        {!help && <button className="button" onClick={() => guide.current?.showHelp(1)}>{isLastLayer ? 'Give me a hint' : 'Show me the piece'}</button>}
      </div>
    </div>
  );
}

/** The words under the cube, the turns, and three buttons that never move and never disappear, so your hand can learn them. */
function Turns({ status, kind, guide, view, isFollowed, isLost, words }: { isFollowed: boolean; isLost: boolean; words: ColorWords; status: GuideStatus; kind: Kind; guide: RefObject<Guide | null>; view: RefObject<CubeView | null> }) {
  const { plan, at, step, half, back, goal, fill, turning, isPlaying, isHeld } = status;
  const { chunks } = plan;
  const chunk = chunks[at];
  const isCase = kind === 'case';
  const isDone = isPartDone(status);
  const holds = isHold(chunk);
  // Only the words, because the cube is shown the way it has to be held.
  const isShown = holds && !chunk.moves.length;
  const group = chunks.flatMap((c, i) => (groupOf(c) === groupOf(chunk) ? [i] : []));
  const isRunning = turning !== null && !turning.isByHand;
  // A turn on its way still belongs to what was there before.
  const runs = isRunning && turning.isForward && turning.part !== 'first';
  const isThere = (runs ? step - 1 : step) >= chunk.moves.length;
  const isLast = at === chunks.length - 1;
  const pauses = (isPlaying || isRunning) && !isHeld;
  return (
    <>
      <div className="case-title">
        <div><h2>{inWords(titleFor(status), words)}</h2>{!isCase && <p>{stepName(chunk)}</p>}</div>
        {!holds && !(isCase && chunks.length < 2) && <div className="actions which">
          <button className="icon-button" aria-label="Previous step" title="Previous step" disabled={!at || isFollowed} onClick={() => guide.current?.goTo(at - 1)}><Icon name="back" size={13} /></button>
          <span>Step {group.indexOf(at) + 1} of {group.length}</span>
          <button className="icon-button" aria-label="Next step" title="Next step" disabled={isLast || isFollowed} onClick={() => guide.current?.goTo(at + 1)}><Icon name="forward" size={13} /></button>
        </div>}
      </div>
      {isCase && <p className="reason">{inWords(chunk.why ?? '', words)}</p>}
      <div className={`turns ${isDone || isShown ? 'done' : ''}`}>
        {isDone && <p>{inWords(afterPart(status), words)}</p>}
        {isShown && <p>{inWords(chunk.why ?? '', words)}</p>}
        <GuideTiles cube={view} moves={isShown ? ['y'] : chunk.moves} groups={moveGroups(chunk)} step={step} next={runs ? step : step + 1} isHalf={half !== null} isWrong={back.length > 0} goal={goal} fill={fill}
          onClick={(number) => { if (!isFollowed) guide.current?.clickTurn(number); }} />
        {isCase && <YellowWay status={status} size={30} />}
      </div>
      <div className="buttons">
        {holds && isFollowed ? <button className="button primary wide-words" disabled={isLost} onClick={() => looksLikeThis(guide.current!)}>{isShown ? 'Mine looks like this' : inWords('Yellow is on top', words)}</button>
          : <button className="button primary" disabled={isPlaying || (isFollowed && (!isThere || isLast))} onClick={() => guide.current?.next()}>{!isThere || (isLast && !isCase) ? 'Next turn' : isLast ? 'Start again' : group.at(-1) === at && !isLast ? 'Continue' : 'Next step'}</button>}
        <button className="button" disabled={isFollowed || (!pauses && !isHeld && step >= chunk.moves.length)} onClick={() => guide.current?.togglePlay()}><Icon name={pauses ? 'pause' : 'play'} />{pauses ? 'Pause' : isHeld ? 'Resume' : 'Play'}</button>
        <button className="button" disabled={isFollowed || (!step && !half && !turning && !back.length)} onClick={() => guide.current?.stepBack()}><Icon name="back" size={13} />Undo turn</button>
        {isFollowed && !back.length && <span className="turn-real">{isLost ? 'Waiting for your cube. It goes on where you are.' : 'Turn your real cube, and it goes on here.'}</span>}
        {back.length > 0 && !isCase && <button className="button small" title="Make a new plan from where your cube is now" onClick={() => guide.current?.replan()}>Go on from here</button>}
      </div>
    </>
  );
}
