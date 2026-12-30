import './guide.css';
import { type RefObject, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { gapFor, nameNow } from '../../beginner/Guide.ts';
import { HELD } from '../../beginner/plan.ts';
import { type DemoStatus, lookAt, nextQuestion, numberOf, ruleFor, sayTurn, TURN_GROUPS, TurnDemo } from '../../beginner/turns.ts';
import { GuideStage } from '../../components/GuideStage.tsx';
import { MiniCube } from '../../components/MiniCube.tsx';
import { PageHeader, Tabs } from '../../components/PageHeader.tsx';
import { useTileFill } from '../../components/useTileFill.ts';
import { inWords } from '../../cube/colorNames.ts';
import { SOLVED } from '../../cube/cube.ts';
import type { Move } from '../../cube/notation.ts';
import { CameraMoves } from '../../cube3d/CameraMoves.ts';
import { type CubeView, LIVE_TURN } from '../../cube3d/CubeView.ts';
import type { MarksLayer } from '../../cube3d/marks/MarksLayer.ts';
import { NO_MARKS } from '../../cube3d/marks/marks.ts';
import { useMouse, useTurns } from '../../keys/keyboard.ts';
import { beginnerTurnTime } from '../../playback/speed.ts';
import { colorTurn } from '../../smart/beginner.ts';
import { useColorWords } from '../../state/appearance.ts';
import { getApp, setKnownStep, useApp } from '../../state/appStore.ts';
import { smartCube, useIsLive } from '../../state/smartCube.ts';
import { OpenPage } from '../openPage.ts';
import { FilmView, isFilmFirst, WatchFilm } from './FilmView.tsx';
import { openIn } from './stepWork.ts';

type Mode = 'learn' | 'practice';
/** Kept while the app is open. */
let lastMode: Mode = 'learn';
const everything = () => true;
const turnTime = () => beginnerTurnTime(getApp().settings.beginner.speed);
/** A turn the mouse let go goes on with its own time. */
const BY_MOUSE = 260;
/** How long the arrow takes to draw itself. */
const DRAWS = 650;
const FRONT_CENTER = 22;

/** What the letters mean. */
export function TurnsPage() {
  const [mode, setMode] = useState(lastMode);
  const [hasFilm, setFilm] = useState(() => lastMode === 'learn' && isFilmFirst('turns'));
  const show = (to: Mode) => {
    setMode(lastMode = to);
    setFilm(to === 'learn' && isFilmFirst('turns'));
  };
  return (
    <main className="main">
      <PageHeader page="turns" shortcuts>
        <Tabs value={mode} onChange={show} tabs={[['learn', 'Learn', 'Click a turn and watch'], ['practice', 'Practice', 'Name the turn you see']]} />
      </PageHeader>
      {hasFilm ? <FilmView id="turns" onClose={() => setFilm(false)} /> : <Turns key={mode} mode={mode} onFilm={() => setFilm(true)} />}
    </main>
  );
}

function Turns({ mode, onFilm }: { mode: Mode; onFilm: () => void }) {
  const isLearn = mode === 'learn';
  const view = useRef<CubeView>(null);
  const marks = useRef<MarksLayer>(null);
  const demo = useRef<TurnDemo>(null);
  const camera = useRef<CameraMoves>(null);
  const [status, setStatus] = useState<DemoStatus | null>(null);
  /** The layer someone holds with the mouse. */
  const [pulled, setPulled] = useState<Move | null>(null);
  /** What someone picked in Practice. */
  const [picked, setPicked] = useState<Move | null>(null);
  const isLive = useIsLive();
  const mouse = useMouse();
  const words = useColorWords();
  const { move = null } = status ?? {};

  useLayoutEffect(() => {
    const cube = view.current!;
    camera.current = new CameraMoves(cube);
    const showMarks = ({ move: now, at, before }: DemoStatus) => {
      const isGoing = at === 'turning';
      const hasArrow = now !== null && at !== 'done' && isLearn;
      const quarter = at === 'between' || (isGoing && demo.current?.status.fill?.from === 50);
      marks.current?.show({
        ...NO_MARKS, names: true, id: `${before} ${now} ${at}`,
        arrow: hasArrow ? { move: now.includes('2') ? now[0] : now, badge: now.includes('2') ? (quarter ? '1×' : '2×') : '', isGoing, once: at === 'between' ? gapFor(turnTime()) * 0.85 : DRAWS, duringGlide: true } : null,
      });
      cube.redrawLayers();
    };
    const made = demo.current = new TurnDemo({
      cube, turnTime,
      changed: (now) => {
        setStatus(now);
        showMarks(now);
      },
      later: (ms, work) => {
        const wait = setTimeout(work, ms);
        return () => clearTimeout(wait);
      },
    });
    if (!isLearn) ask(made, camera.current);
    return () => {
      made.dispose();
      demo.current = null;
    };
  }, [isLearn]);
  useEffect(() => view.current?.watchPull((now) => setPulled(now)), []);

  const start = (next: Move) => {
    camera.current?.to(...lookAt(next));
    demo.current?.show(next);
  };
  const isRight = !isLearn && picked !== null && picked === move;
  const pick = (next: Move) => {
    if (isLearn) start(next);
    else if (!isRight) setPicked(next);
  };
  const goOn = () => {
    setPicked(null);
    if (demo.current && camera.current) ask(demo.current, camera.current);
  };
  const reset = () => {
    demo.current?.reset();
    camera.current?.to(45, 30);
  };
  useTurns({
    canTurn: () => isLearn,
    grab: () => demo.current?.finish(),
    turn: (next, _, isByMouse) => {
      if (isByMouse) demo.current?.made(next, BY_MOUSE);
      else if (numberOf(next)) pick(next);
    },
    undo: () => {},
  });
  useEffect(() => (isLearn ? smartCube.on('turn', ({ own }) => {
    const now = demo.current;
    if (now) now.made(nameNow(now.position, colorTurn(own)), LIVE_TURN);
  }) : undefined), [isLearn]);

  const [title, text] = isLearn
    ? move ? [sayTurn(move), ruleFor(move)] : ['Pick a turn', mouse ? 'Click one below, or drag a side of the cube.' : 'Click one below, and the cube shows what it does.']
    : isRight ? [`Right, that’s ${move}`, `${sayTurn(move!)}.`]
      : picked ? [`No, not ${picked}`, `${picked} means: ${sayTurn(picked)[0].toLowerCase()}${sayTurn(picked).slice(1)}. Watch it again.`] : ['Which turn is that?', 'Watch the cube, then pick the turn below.'];
  const front = HELD[(status?.before ?? SOLVED)[FRONT_CENTER] as keyof typeof HELD];
  return (
    <div className="with-side-panel">
      <div className="panel guide">
        <GuideStage cube={view} marks={marks} gray="never" onResetAngle={() => camera.current?.reset()}>
          {isLearn && isLive && <div className="hold-line" role="status">{inWords(`Hold your cube with yellow on top and ${front.toLowerCase()} in front`, words)}</div>}
        </GuideStage>
        <div className="case-panel turns-foot">
          <div className="case-title">
            <div aria-live="polite"><h2>{title}</h2><p>{text}</p></div>
            <div className="actions">
              {isLearn ? <button className="button" onClick={reset}>Reset the cube</button> : (
                <>
                  <button className="button" onClick={() => demo.current?.again()}>Show again</button>
                  <button className={`button ${isRight ? 'primary' : ''}`} onClick={goOn}>Next one</button>
                </>
              )}
            </div>
          </div>
          <TurnButtons cube={view} status={isLearn ? status : null} pulled={pulled} right={isRight ? move : null} wrong={!isLearn && !isRight ? picked : null} onPick={pick} />
        </div>
      </div>
      <SidePanel onFilm={onFilm} />
    </div>
  );
}

function ask(demo: TurnDemo, camera: CameraMoves): void {
  const next = nextQuestion(demo.status.move);
  camera.to(...lookAt(next));
  demo.show(next);
}

interface ButtonsProps { cube: RefObject<CubeView | null>; status: DemoStatus | null; pulled: Move | null; right: Move | null; wrong: Move | null; onPick: (move: Move) => void }
/** All 21 turns. Each one fills up along with its turn, also while the mouse holds its layer. */
function TurnButtons({ cube, status, pulled, right, wrong, onPick }: ButtonsProps) {
  const box = useRef<HTMLDivElement>(null);
  useTileFill(box, cube, pulled ? null : status?.fill ?? null);
  useLayoutEffect(() => {
    const button = pulled && box.current?.querySelector<HTMLElement>(`[data-number="${numberOf(pulled)}"]`);
    if (!button) return;
    const stop = cube.current?.watchPull((move, part) => { if (move === pulled) button.style.setProperty('--filled', `${(part * 100).toFixed(1)}%`); });
    return () => {
      stop?.();
      button.style.removeProperty('--filled');
    };
  }, [cube, pulled]);
  const classFor = (move: Move) => {
    if (move === right) return 'now';
    if (move === wrong) return 'bad';
    if (pulled) return move === pulled ? 'fills' : '';
    if (move !== status?.move) return '';
    return { arrow: 'next', turning: 'fills', between: 'half', done: 'now' }[status.at];
  };
  return (
    <div ref={box} className="all-turns" role="group" aria-label="All turns">
      {TURN_GROUPS.map(({ name, moves }) => (
        <div key={name}>
          <small>{name}</small>
          {moves.map((move) => <button key={move} data-number={numberOf(move)} className={`tile ${classFor(move)}`} title={sayTurn(move)} onClick={() => onPick(move)}>{move}</button>)}
        </div>
      ))}
    </div>
  );
}

const HOW_TO_READ = [['R', 'The letter is the side. Alone, it means clockwise.'], ["R'", 'The small line means the other way.'], ['R2', 'The 2 means twice.'], ['y', 'The whole cube, not one side.']];

function SidePanel({ onFilm }: { onFilm: () => void }) {
  const isKnown = useApp((s) => s.knownSteps.has('turns'));
  const openPage = useContext(OpenPage);
  return (
    <div className="panel guide-steps step-side">
      <div className="scroll">
        <div className="goal"><MiniCube state={SOLVED} shows={everything} pitch={32} /><div><b>The goal</b><p>Every turn has a short name. Once you can read them, you can follow any algorithm.</p><WatchFilm onClick={onFilm} /></div></div>
        <div className="how-to-read">
          <b>How to read them</b>
          {HOW_TO_READ.map(([move, what]) => <div key={move}><span className="tile">{move}</span><p>{what}</p></div>)}
        </div>
        <div className="run-into"><b>No need to learn them by heart</b>In every step, the words under the cube tell you the same thing.</div>
      </div>
      <footer>
        <button className={`button small ${isKnown ? 'known-step' : ''}`} aria-pressed={isKnown} onClick={() => setKnownStep('turns', !isKnown)}>I know the turns{isKnown && ' ✓'}</button>
        <button className="button small" onClick={() => { openIn('step1', 'learn'); openPage('step1'); }}>Next: White cross</button>
      </footer>
    </div>
  );
}
