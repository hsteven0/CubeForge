import './timer.css';
import { type ReactNode, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { CubeStage, type Matters } from '../../components/CubeStage.tsx';
import { writeDigits } from '../../components/Digits.tsx';
import { isPopupOpen } from '../../components/Popup.tsx';
import type { CubeState } from '../../cube/cube.ts';
import type { Move } from '../../cube/notation.ts';
import type { CubeView, Glow } from '../../cube3d/CubeView.ts';
import { isForButton, readKey, setSolving, useOnScreen, useTurns } from '../../keys/keyboard.ts';
import { isRotation, TypedCube } from '../../keys/typing.ts';
import { turnTime } from '../../playback/speed.ts';
import { countMoves } from '../../smart/ScrambleGuide.ts';
import type { Scramble, ScrambleLine } from '../../scramble/ScrambleLine.ts';
import { getApp, useApp } from '../../state/appStore.ts';
import { loadRecording } from '../../state/recordings.ts';
import type { Solve, TimerPageId } from '../../state/history.ts';
import { addSolve, changeSolve, currentSession, deleteSolve, type NewSolve, solvesIn } from '../../state/solves.ts';
import { formatTime, type Penalty, resultOf, summarize } from '../../timer/averages.ts';
import { inspectionColor, inspectionPenalty } from '../../timer/inspection.ts';
import { cutOff, type Phase, SolveTimer } from '../../timer/SolveTimer.ts';
import { pack } from '../../smart/recording.ts';
import { holdText } from '../../smart/words.ts';
import { smartCube, useHeld, useIsLive } from '../../state/smartCube.ts';
import { setTiming } from '../../timer/timing.ts';
import { BreakdownPanel } from './replay/BreakdownPanel.tsx';
import { ReplayView } from './replay/ReplayView.tsx';
import { ReviewContext, type Shown } from './replay/review.ts';
import { ScramblePanel } from './ScramblePanel.tsx';
import { type ListPlace, SessionPanel } from './SessionPanel.tsx';
import { dateText } from './SolveDetails.tsx';
import { newBest } from '../../timer/newBest.ts';
import { celebrate } from '../../state/celebrate.ts';
import { useFollowing } from './useFollowing.ts';
import { lateWords, type Words, words } from './words.tsx';

/** How long "Solved" stays before the next scramble, in ms. */
const SOLVED_FOR = 1000;
/** They show how a smart cube is held. */
const TOP_AND_FRONT = ['U', 'F'];
/** A turn with the keyboard never takes longer than this on screen. The next one ends it at once. */
const TYPED_TURN = 100;

interface Props {
  page: TimerPageId;
  line: ScrambleLine;
  /** When a smart cube or the keyboard stops the timer. */
  isDone: (state: CubeState) => boolean;
  /** With a smart cube, the scramble can be skipped here. */
  canSkip?: boolean;
  /** With a smart cube, the scramble can be turned however the cube is held. */
  canHoldAny?: boolean;
  /** What else to save with a solve, like its case. */
  details?: (scramble: Scramble) => Partial<NewSolve>;
  matters?: Matters;
  /** Which pieces glow. Finding them is part of what's practiced, so only when someone asked for a hint. */
  glow?: Glow;
  /** With an inspection before the solve. The next scramble then only comes when asked for. */
  inspection?: {
    competition: boolean;
    onStart: () => void;
    /** On top of the cube, in the bottom left corner, before and after the solve. */
    corner: (scramble: Scramble, done: boolean) => ReactNode;
  };
  /** Instead of "Making a scramble…". */
  waiting?: string | null;
  /** On top of the cube, in the bottom left corner. */
  hint?: ReactNode;
  /** On top of the cube, in the bottom right corner. */
  slots?: ReactNode;
  /** Above the session in the side panel. */
  sideTop?: ReactNode;
  /** Takes the place of the session. */
  sideContent?: ReactNode;
  /** The down arrow. */
  onHintKey?: () => void;
}

/** Everything Solve and the Trainers have in common: scramble, cube, timer and session. */
export function TimerPage({ page, line, isDone, canSkip = false, canHoldAny = false, details, matters, glow, inspection, waiting, hint, slots, sideTop, sideContent, onHintKey }: Props) {
  const history = useApp((s) => s.history);
  const screenWith = useOnScreen();
  /** The cube on screen gets solved, with the keyboard or the mouse. */
  const onScreen = screenWith !== null;
  const input = onScreen ? 'keyboard' : 'cube';
  const session = currentSession(history, page, input);
  const solves = solvesIn(history, session);
  const { current, hasPrevious, problem, isComing } = useSyncExternalStore(line.subscribe, () => line.status);
  const [phase, setPhase] = useState<Phase>('idle');
  const cube = useRef<CubeView>(null);
  const area = useRef<HTMLDivElement>(null);
  const timing = phase === 'running' || phase === 'inspecting';
  /** The scramble that was just solved. Only with an inspection, because otherwise the next one comes by itself. */
  const [solved, setSolved] = useState<Scramble | null>(null);
  const done = solved !== null && solved === current;
  /** The scramble that was on screen when the hold began. Whatever happens after that, it belongs to the solve. */
  const solving = useRef<Scramble>(null);
  const { startOnTurn, skipScramble, autoNext, recenterAfter, scrambleBelow, anyHold: wantsAny } = useApp((s) => s.settings);
  const live = useIsLive();
  const skip = canSkip && skipScramble;
  const anyHold = canHoldAny && wantsAny && !onScreen;
  const held = useHeld();
  /** After a smart cube stopped the timer: first "Solved" for a moment, and then maybe waiting for the next case. */
  const [after, setAfter] = useState<'solved' | 'waiting' | null>(null);
  const [attempt, setAttempt] = useState(0);
  const isLate = useRef(false);
  /** A replay in the place of the timer. */
  const [shown, setShown] = useState<Shown | null>(null);
  const [lit, setLit] = useState<number | null>(null);
  /** An older solve that was opened from its details. It takes the place of the session. */
  const [opened, setOpened] = useState<{ solve: Solve; number: number } | null>(null);
  const place = useRef<ListPlace>(null);
  const isReplaying = shown !== null;
  /** The one that is wanted, because loading takes a moment and someone may have gone back already. */
  const wantedSolve = useRef<string>(null);
  const close = () => {
    wantedSolve.current = null;
    setShown(null);
    setOpened(null);
  };
  const review = {
    shown, lit,
    replay: (what: Omit<Shown, 'request'>) => setShown((before) => ({ ...what, request: (before?.request ?? 0) + 1 })),
    open: (solve: Solve, number: number) => {
      setOpened({ solve, number });
      wantedSolve.current = solve.id;
      void loadRecording(solve).then((loaded) => {
        if (wantedSolve.current !== solve.id) return;
        if (loaded.state === 'ready' && loaded.breakdown.why !== 'incomplete') review.replay({ solve, recording: loaded.recording, breakdown: loaded.breakdown, card: 0, play: false });
      });
    },
  };
  const goNext = () => {
    setAfter(null);
    setSolved(null);
    // The next one may still be on its way, and until then this one has to be there from the start.
    if (onScreen) scrambleTyped();
    line.next();
  };
  const goBack = () => {
    setAfter(null);
    setSolved(null);
    line.previous();
  };

  useEffect(() => line.start(), [line]);

  const { following, status: follow } = useFollowing({
    view: cube, scramble: current, isDone, skip, anyHold, attempt, hidden: isReplaying || onScreen, wanted: after === null && !done,
    mayStart: () => {
      const { phase: now } = timer.current!;
      return after === null && !isReplaying && !onScreen && (inspection ? now === 'inspecting' : startOnTurn && now !== 'running' && now !== 'stopped');
    },
    onStart: (at) => {
      line.stay();
      solving.current = current;
      timer.current!.startAt(at);
    },
    onFinish: (finish) => {
      isLate.current = finish.isLate;
      timer.current!.stopAt(finish.at, finish.time);
      isLate.current = false;
      // The next scramble does it by itself when the cube can be held in any way, and until then nobody knows how it is held.
      if (recenterAfter && !anyHold) smartCube.recenter();
      if (!inspection) setAfter('solved');
    },
  });

  /** Only while a scramble is followed, and that can be in any hold. */
  const known = onScreen ? null : holdText(follow);
  const isHeldKnown = known !== null && follow!.held !== null;

  // From the first press until it is done, nothing else takes over, even when a smart cube connects in the meantime.
  useLayoutEffect(() => setSolving(phase !== 'idle' || after === 'solved' ? (onScreen ? 'screen' : 'cube') : null), [phase, after, onScreen]);
  useLayoutEffect(() => () => setSolving(null), []);

  const typed = useRef(new TypedCube());
  /** The cube on screen, scrambled and untouched. */
  const scrambleTyped = () => {
    typed.current = new TypedCube(current?.state);
    cube.current?.setState(typed.current.state);
  };
  const showTyped = useEffectEvent(() => { if (onScreen && !isReplaying) scrambleTyped(); });
  useLayoutEffect(() => showTyped(), [onScreen, isReplaying, current]);
  const spin = (move: Move, at: number) => {
    cube.current?.turn(move, Math.min(turnTime(getApp().settings.speed), TYPED_TURN), () => {});
    const clock = timer.current!;
    if (clock.phase !== 'running' || !isDone(typed.current.straight)) return;
    clock.stopAt(at, null);
    if (!inspection) setAfter('solved');
  };
  const canTurn = () => Boolean(current) && !isReplaying && !after && !(done && timer.current!.phase === 'idle');
  useTurns({
    canTurn,
    turn(move, at) {
      const clock = timer.current!;
      if (!canTurn()) return;
      // Rotating the cube first is only looking at it.
      if (clock.phase !== 'running' && !isRotation(move)) {
        line.stay();
        solving.current = current;
        clock.startAt(at);
      }
      typed.current.turn(move);
      spin(move, at);
    },
    undo(at) {
      if (isReplaying || after || (done && timer.current!.phase === 'idle')) return;
      const back = typed.current.undo();
      if (back) spin(back, at);
    },
    switching() {
      if (after === 'solved') return false;
      timer.current!.cancel();
      return true;
    },
  });

  const goOn = useEffectEvent(() => {
    if (skip && !autoNext && !onScreen) setAfter('waiting');
    else goNext();
  });
  useEffect(() => {
    if (after !== 'solved') return;
    const wait = setTimeout(() => goOn(), SOLVED_FOR);
    return () => clearTimeout(wait);
  }, [after]);
  // Leaving the page now must not leave a case behind that is already solved.
  const leave = useEffectEvent(() => { if (after) line.next(); });
  useEffect(() => () => leave(), []);

  const finished = useEffectEvent((time: number, looked: number | null) => {
    const scramble = solving.current!;
    following.current!.end();
    const recording = following.current!.takeRecording();
    const moves = onScreen ? typed.current.count : recording && !recording.incomplete ? countMoves(recording.moves.map((m) => m.move)) : 0;
    addSolve(page, input, {
      // From an unsolved cube that is held in another way, the one on screen leads somewhere else.
      time, scramble: ((!onScreen && following.current!.scrambled) || scramble.moves).join(' '), ...details?.(scramble),
      ...(looked !== null && { inspection: looked, penalty: inspectionPenalty(looked, inspection!.competition) }),
      ...(isLate.current && { isLate: true }),
      ...(inspection && moves > 0 && { moves }),
    }, recording && pack(recording));
    if (inspection) setSolved(scramble);
    isFinished.current = true;
    const { history: now, settings } = getApp();
    // Only here, so changing a penalty or undoing something never starts another one. The time is on screen first.
    if (settings.celebrate && newBest(solvesIn(now, currentSession(now, page, input))) !== null) {
      requestAnimationFrame(() => { if (area.current) celebrate(settings.celebration, area.current.querySelector('.time')!); });
    }
  });
  const released = useEffectEvent(() => {
    if (!inspection) line.next();
  });
  /** Whether the timer went back to idle because of a solve, and not because someone gave up. */
  const isFinished = useRef(false);
  const changed = useEffectEvent((next: Phase) => {
    const isSolving = following.current?.status.mode === 'solving';
    if (next === 'running' && !isSolving) following.current?.begin(timer.current!.startedAt);
    if (next === 'idle' && isSolving) {
      // Given up. The cube is somewhere in the middle, so the scramble starts from there.
      following.current!.end();
      setAttempt((n) => n + 1);
    }
    setPhase(next);
    setTiming(next === 'running' || next === 'inspecting' ? next : null);
    if (next === 'inspecting' || next === 'running') inspection?.onStart();
    // The timer says so before it says that the solve is finished.
    if (next === 'idle' && onScreen) queueMicrotask(() => { if (!isFinished.current) scrambleTyped(); });
    if (next !== 'idle') isFinished.current = false;
  });
  const inspects = inspection !== undefined;
  const timer = useRef<SolveTimer>(null);
  useEffect(() => {
    const made = new SolveTimer({
      changed: (next) => changed(next),
      finished: (time, looked) => finished(time, looked),
      released: () => released(),
    }, inspects);
    timer.current = made;
    const loose = () => made.looseKeys();
    window.addEventListener('blur', loose);
    return () => {
      window.removeEventListener('blur', loose);
      made.cancel();
    };
  }, [inspects]);

  const onKeyDown = useEffectEvent((e: KeyboardEvent) => {
    // The replay has its own keys.
    if (isReplaying) return;
    const clock = timer.current!;
    if (e.key === 'Escape' && clock.phase !== 'idle') {
      e.preventDefault();
      clock.cancel();
      return;
    }
    const id = readKey(e);
    if (!id || (isPopupOpen() && clock.phase === 'idle')) return;
    if (id === 'go') {
      // Always, so that it never also presses a button that happens to have the focus.
      e.preventDefault();
      if (e.repeat || after === 'solved' || (!current && clock.phase === 'idle')) return;
      // The first turn starts the timer, and the last one stops it.
      if (onScreen && (!inspection || clock.phase !== 'idle')) return;
      if (clock.phase === 'idle') {
        // With a cube, there is nothing to time before it is scrambled.
        if (!done && !after && live && !onScreen && follow?.mode !== 'ready') return;
        if (done || after) {
          goNext();
          return;
        }
        line.stay();
        solving.current = current;
      }
      clock.press(e.timeStamp);
      return;
    }
    if (isForButton(e)) return;
    if (id === 'restart' && (timing || (onScreen && after !== 'solved'))) {
      e.preventDefault();
      if (timing) clock.cancel();
      else {
        setSolved(null);
        scrambleTyped();
      }
      return;
    }
    if (clock.phase !== 'idle' || after === 'solved') return;
    const action = id === 'next' ? goNext : id === 'previous' ? goBack : id === 'hint' ? onHintKey : undefined;
    if (!action || (e.repeat && id === 'hint')) return;
    e.preventDefault();
    action();
  });
  const onKeyUp = useEffectEvent((e: KeyboardEvent) => {
    // Also with a key like Ctrl held down, because letting go always counts.
    if (e.code !== getApp().settings.keys.go || isReplaying) return;
    const clock = timer.current!;
    if (clock.phase === 'idle') return;
    e.preventDefault();
    // The time of the key itself. This function may run later, when the window was busy.
    clock.release(e.timeStamp);
  });
  useEffect(() => {
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, []);

  // From the first press on, nothing may change what is being solved.
  const busy = phase !== 'idle';
  const scramble = <ScramblePanel scramble={current} below={scrambleBelow} hasPrevious={hasPrevious} problem={problem} waiting={waiting} busy={busy} isComing={inspection !== undefined && isComing} follow={onScreen ? null : follow} onPrevious={goBack} onNext={goNext} />;
  return (
    <ReviewContext value={review}>
    <div className="with-side-panel">
      {shown ? <ReplayView shown={shown} onLit={setLit} onClose={close} /> : (
      <div className="timer-side">
        {!scrambleBelow && scramble}
        <div className="panel solving">
          <CubeStage cube={cube} matters={matters} glow={isHeldKnown ? TOP_AND_FRONT : glow} pulses={isHeldKnown} held={anyHold && follow ? held : undefined} canHoldAny={canHoldAny} still={onScreen} keyboard={inspection ? 'Try your own solution on screen.' : 'No real cube needed. The timer starts on your first turn.'}>
            {known && <div className={`known-hold ${isHeldKnown ? 'found' : ''}`} role="status">{known}</div>}
            {hint && <div className="stage-hint" inert={timing}>{hint}</div>}
            {inspection && current && inspection.corner(current, done)}
            {slots && <div className="stage-slots" inert={timing}>{slots}</div>}
          </CubeStage>
          {scrambleBelow && scramble}
          <div ref={area} className={`timer-area ${inspection ? 'with-inspection' : ''}`}>
            {inspection && timing && <div className="phase">{phase === 'inspecting' ? 'Inspection' : 'Solve'}</div>}
            <TimerFace phase={phase} timer={timer} last={solves.length ? resultOf(solves[solves.length - 1]) : 0} inspection={inspection} words={words(phase, { follow, live, after, done, startOnTurn, inspects, screenWith })} />
            {(inspection || onScreen || (live && follow?.mode === 'solving')) && timing
              ? <div className="give-up"><GiveUp onClick={() => timer.current?.cancel()} /></div>
              : <Averages solves={solves} timing={timing} inspects={inspects} onGiveUp={() => timer.current?.cancel()} />}
          </div>
        </div>
      </div>
      )}
      <div className="panel side" inert={busy}>
        {opened ? (
          <>
            <div className="side-top opened">
              <div><b>Solve {opened.number}</b>{dateText(opened.solve.at)}</div>
              {!isReplaying && <button className="button small" onClick={close}>Back</button>}
            </div>
            <BreakdownPanel key={opened.solve.id} solve={opened.solve} />
          </>
        ) : (
          <>
            {sideTop && <div className="side-top">{sideTop}</div>}
            {sideContent ?? <SessionPanel key={session.id} session={session} solves={solves} place={place} />}
          </>
        )}
      </div>
    </div>
    </ReviewContext>
  );
}

interface FaceProps {
  phase: Phase;
  timer: { readonly current: SolveTimer | null };
  last: number;
  inspection?: { competition: boolean };
  words: Words;
}

/** The big number. While it runs it is written straight to the page, so nothing else has to be drawn again. */
function TimerFace({ phase, timer, last, inspection, words }: FaceProps) {
  const number = useRef<HTMLDivElement>(null);
  const [looked, setLooked] = useState({ color: 'calm', penalty: '' as Penalty });
  const competition = inspection?.competition ?? false;
  const font = useApp((s) => s.settings.font);
  useLayoutEffect(() => {
    const face = number.current!;
    if (phase !== 'running' && phase !== 'inspecting') {
      writeDigits(face, formatTime(last), font);
      return;
    }
    let frame = 0;
    const draw = () => {
      const clock = timer.current!;
      if (phase === 'running') writeDigits(face, formatTime(cutOff(performance.now() - clock.startedAt)), font);
      else {
        const time = cutOff(performance.now() - (clock.inspectedFrom ?? performance.now()));
        writeDigits(face, String(Math.floor(time / 1000)), font);
        const [color, penalty] = [inspectionColor(time, competition), inspectionPenalty(time, competition)];
        setLooked((now) => (now.color === color && now.penalty === penalty ? now : { color, penalty }));
      }
      frame = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(frame);
  }, [phase, last, timer, competition, font]);
  const { text, tone } = phase === 'inspecting' && looked.penalty ? lateWords(looked.penalty) : words;
  return (
    <div className={`timer ${phase} ${phase === 'inspecting' ? looked.color : ''}`}>
      <div ref={number} className="time" role="timer" />
      <div className={`say ${tone}`} role="status">{text}</div>
    </div>
  );
}

const GiveUp = ({ onClick }: { onClick: () => void }) => <button className="button small" title="Nothing is saved" onClick={onClick}>Give up this solve</button>;

function Averages({ solves, timing, inspects, onGiveUp }: { solves: readonly Solve[]; timing: boolean; inspects: boolean; onGiveUp: () => void }) {
  const { results, ao5, ao12 } = useMemo(() => summarize(solves), [solves]);
  const last = solves.at(-1);
  const faster = timing ? null : newBest(solves);
  const [now, before] = [results.at(-1), results.at(-2)];
  const change = now !== undefined && before !== undefined && now < Infinity && before < Infinity ? now - before : null;
  const toggle = (penalty: Penalty) => last && changeSolve(last, { penalty: last.penalty === penalty ? '' : penalty });
  return (
    <div className="averages">
      <span>ao5<b>{formatTime(ao5.at(-1))}</b></span>
      {inspects ? <span>Inspection<b>{formatTime(last?.inspection)}</b></span> : <span>ao12<b>{formatTime(ao12.at(-1))}</b></span>}
      {faster !== null ? <span className="new-best">New best, {formatTime(faster)} faster</span> : change !== null && <span>vs last<b className={change <= 0 ? 'good' : 'bad'}>{change > 0 ? '+' : '−'}{formatTime(Math.abs(change))}</b></span>}
      {timing
        ? <GiveUp onClick={onGiveUp} />
        : last && (
          <span className="quick">
            <button className="button small" aria-pressed={last.penalty === '+2'} title="Add 2 seconds to your last solve" onClick={() => toggle('+2')}>+2</button>
            <button className="button small" aria-pressed={last.penalty === 'dnf'} title="Your last solve did not finish" onClick={() => toggle('dnf')}>DNF</button>
            <button className="button small" title="Delete your last solve" onClick={() => deleteSolve(last)}>Delete</button>
          </span>
        )}
    </div>
  );
}
