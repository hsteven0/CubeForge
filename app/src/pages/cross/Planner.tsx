import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { plural } from '../../algorithms/words.ts';
import { SLOT_NAMES } from '../../cases/cases.ts';
import { CubeStage } from '../../components/CubeStage.tsx';
import { MoveTiles, PlayerBar, playerKey } from '../../components/PlayerBar.tsx';
import { isPopupOpen } from '../../components/Popup.tsx';
import { SOLVED } from '../../cube/cube.ts';
import type { Move } from '../../cube/notation.ts';
import { useOnScreen, useTurns } from '../../keys/keyboard.ts';
import { TypedCube } from '../../keys/typing.ts';
import type { CubeView } from '../../cube3d/CubeView.ts';
import { PAIRS_IN } from '../../cross/options.ts';
import { NOT_PLAYING, Player, type PlayerStatus } from '../../playback/Player.ts';
import { turnTime } from '../../playback/speed.ts';
import { getApp, useApp } from '../../state/appStore.ts';
import { scrambleLine } from '../../state/scrambleLines.ts';
import { crossGlow, startText } from '../../smart/glow.ts';
import { crossGoal } from '../../smart/goals.ts';
import { countMoves } from '../../smart/ScrambleGuide.ts';
import { FollowedTiles, ScrambleTiles } from '../timer/ScramblePanel.tsx';
import { useFollowing } from '../timer/useFollowing.ts';
import { OptionsForm } from './OptionsForm.tsx';
import { markUsed, type Plan, planFor } from './plan.ts';
import { tablesText, useTables } from './tablesText.ts';

/** Putting the scramble on the cube takes at most this long for each turn, in ms. */
const APPLY = 150;
/** A turn with the keyboard takes at most this long. */
const TYPED_TURN = 100;
const NO_MOVES: readonly Move[] = [];

/** Four hints, or fewer when the solution is that short. */
function hintsFor(solution: readonly Move[], start: string): string[] {
  const hints = [`It can be done in ${plural(solution.length, 'move')}`, start, `Your first move is ${solution[0]}`];
  return solution.length > 1 ? [...hints, `Then ${solution.slice(1, 3).join(' ')}`] : hints;
}
/** The one that lets the pieces to start with glow. */
const GLOWS = 2;

/** Work out a cross in your head, then look at a shortest solution. */
export function Planner({ plan, onChange }: { plan: Plan; onChange: (plan: Plan) => void }) {
  const line = scrambleLine('cross');
  const { current, problem } = useSyncExternalStore(line.subscribe, () => line.status);
  const options = useApp((s) => s.history.cross);
  const tables = tablesText(useTables());
  const { hints, shown, step } = planFor(plan, current);
  const { type, pairs, solution = NO_MOVES } = current?.cross ?? {};
  const { top, front, highlight } = useApp((s) => s.settings);
  const way = useMemo(() => (current ? crossGlow(current.state, solution, pairs ?? []) : null), [current]);
  const texts = hintsFor(solution, startText(way?.first ?? [], top, front));

  const view = useRef<CubeView>(null);
  const player = useRef<Player>(null);
  const [status, setStatus] = useState<PlayerStatus>({ ...NOT_PLAYING, step, length: solution.length });
  useLayoutEffect(() => {
    player.current = new Player(view.current!, () => turnTime(getApp().settings.speed), setStatus);
  }, []);
  const load = useEffectEvent(() => player.current?.load(current?.state ?? SOLVED, solution, step));
  useLayoutEffect(() => load(), [current]);
  const rememberStep = useEffectEvent(() => {
    if (shown) onChange({ ...planFor(plan, current), step: status.step });
  });
  useEffect(() => () => rememberStep(), []);

  /** How many moves someone's own solution took on their smart cube or on screen. */
  const [won, setWon] = useState<{ for: typeof current; moves: number } | null>(null);
  const solvedIn = !shown && won?.for === current ? won?.moves : undefined;
  const screenWith = useOnScreen();
  const onScreen = screenWith !== null;
  const isSolved = crossGoal(pairs ?? []);
  const glow = useMemo(() => (!way || solvedIn !== undefined ? undefined : shown ? (highlight ? way.next() : undefined) : hints >= GLOWS ? way.start : undefined), [way, solvedIn, shown, highlight, hints >= GLOWS]);
  const typed = useRef(new TypedCube());
  const scrambleTyped = () => {
    typed.current = new TypedCube(current?.state);
    player.current?.letGo();
    view.current?.setState(typed.current.state);
  };
  const startTyping = useEffectEvent(() => { if (onScreen && !shown) scrambleTyped(); });
  useLayoutEffect(() => startTyping(), [onScreen, current]);
  const spin = (before: string, move: Move | null) => {
    if (!move) return;
    player.current?.letGo();
    view.current?.setState(before);
    view.current?.turn(move, Math.min(turnTime(getApp().settings.speed), TYPED_TURN), () => {});
    if (current && won?.for !== current && isSolved(typed.current.straight)) setWon({ for: current, moves: typed.current.count });
  };
  useTurns({
    grab: () => player.current?.halt(),
    turn(move) {
      // With the solution on screen its tiles follow along.
      if (shown) {
        player.current?.type(move);
        return;
      }
      const before = typed.current.state;
      typed.current.turn(move);
      spin(before, move);
    },
    undo() {
      if (shown) player.current?.untype();
      else spin(typed.current.state, typed.current.undo());
    },
  });

  const { following, status: follow } = useFollowing({
    view, scramble: current, isDone: isSolved,
    mayStart: () => true,
    onStart: () => {},
    onFinish: () => {
      const recording = following.current!.takeRecording();
      if (recording && !recording.incomplete) setWon({ for: current, moves: countMoves(recording.moves.map((m) => m.move)) });
    },
    onOff: () => load(),
    onShow: (_, move) => {
      // With the solution on screen its tiles follow along, once the cube is scrambled.
      if (shown && move && ['solving', 'over'].includes(following.current!.status.mode)) {
        player.current?.follow(move);
        return true;
      }
      player.current?.letGo();
      return false;
    },
  });
  const act = (what: (player: Player) => void) => () => {
    if (player.current) what(player.current);
  };
  const apply = act((p) => {
    p.rewind();
    p.preview(SOLVED, current!.moves, APPLY);
    typed.current = new TypedCube(current!.state);
  });
  const nextHint = () => {
    if (current && !shown && hints < texts.length) onChange({ for: current, hints: hints + 1, shown, step });
  };
  const show = () => {
    markUsed(current!);
    if (onScreen) player.current?.rewind();
    onChange({ for: current, hints, shown: true, step: 0 });
  };

  const onKey = useEffectEvent((e: KeyboardEvent) => {
    if (isPopupOpen() || !current) return;
    playerKey(e, shown ? {
      go: act((p) => p.togglePlay()), restart: act((p) => p.rewind()), next: act((p) => p.stepBy(1)), previous: act((p) => p.stepBy(-1)),
    } : { hint: nextHint, ...(onScreen && { restart: () => { setWon(null); scrambleTyped(); } }) });
  });
  useEffect(() => {
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const waiting = !current && line.wanted;
  const newScramble = <button className="button primary" disabled={waiting && !problem} onClick={() => line.newest()}>New scramble</button>;
  const { scrambleBelow } = useApp((s) => s.settings);
  const scramble = current && (
    <div className={scrambleBelow ? 'scramble below' : 'panel scramble'}>
      {follow ? <FollowedTiles follow={follow} /> : <ScrambleTiles moves={current.moves} />}
      {!follow && <button className="button small" onClick={apply}>Apply to cube</button>}
    </div>
  );
  return (
    <div className="with-side-panel">
      <div className="planner">
        {!scrambleBelow && scramble}
        <div className="panel">
          <CubeStage cube={view} matters={{ set: 'cross', slots: pairs ?? options.pairs.slice(0, PAIRS_IN[options.type]) }} keyboard="Try your own solution on screen."
            glow={glow} highlight="In the solution, the pieces that go in next glow." />
          {scrambleBelow && scramble}
          <div className="plan">
            {!current ? (
              <div className="case-title start">
                <div>
                  <h2>{waiting && !problem ? 'Making a scramble…' : 'Ready to plan a cross?'}</h2>
                  <p>{problem ? `That didn’t work. ${problem}` : tables ?? 'Get a scramble, work out your solution, then check it.'}</p>
                </div>
                <div className="actions">{newScramble}</div>
              </div>
            ) : (
              <>
                <div className="case-title">
                  <div>
                    <h2>{solvedIn !== undefined ? `Solved in ${plural(solvedIn, 'move')}` : shown ? 'Solution' : 'Plan it in your head'}</h2>
                    <p>{solvedIn !== undefined ? `The suggested solution takes ${solution.length}.` : shown ? `${type} in ${plural(solution.length, 'move')}${pairs?.length ? `, ${pairs.map((s) => SLOT_NAMES[s].toLowerCase()).join(' and ')}` : ''}` : onScreen ? `Then try it with ${screenWith}.` : 'Stuck? Take a hint.'}</p>
                  </div>
                  <div className="actions">
                    {!shown && (
                      <>
                        <button className="button" disabled={hints >= texts.length} onClick={nextHint}>{hints ? 'Another hint' : 'Give me a hint'}</button>
                        <button className="button" onClick={show}>Show solution</button>
                      </>
                    )}
                    {newScramble}
                  </div>
                </div>
                {shown ? (
                  <>
                    <MoveTiles cube={view} moves={solution} status={status} act={act} />
                    <PlayerBar status={status} act={act} />
                  </>
                ) : hints > 0 && <div className="hints" role="status">{texts.slice(0, hints).map((h) => <div key={h}>{h}</div>)}</div>}
              </>
            )}
          </div>
        </div>
      </div>
      <div className="panel side"><OptionsForm scramble={current} /></div>
    </div>
  );
}
