import { type ReactNode, useEffect, useEffectEvent, useMemo, useRef, useSyncExternalStore } from 'react';
import { plural } from '../../algorithms/words.ts';
import { CubeStage } from '../../components/CubeStage.tsx';
import { Segments } from '../../components/controls.tsx';
import { Icon } from '../../components/Icon.tsx';
import { MoveTiles, PlayerBar, playerKey } from '../../components/PlayerBar.tsx';
import { isPopupOpen } from '../../components/Popup.tsx';
import { asUsual, TURN_TO } from '../../cross/holding.ts';
import { PAIRS_IN } from '../../cross/options.ts';
import { turnBack } from '../../cube/cube.ts';
import type { CubeView } from '../../cube3d/CubeView.ts';
import { useOnScreen, useTurns } from '../../keys/keyboard.ts';
import type { Player } from '../../playback/Player.ts';
import { crossGlow } from '../../smart/glow.ts';
import { useColorWords } from '../../state/appearance.ts';
import { useApp } from '../../state/appStore.ts';
import { scrambleLine } from '../../state/scrambleLines.ts';
import { useIsLive } from '../../state/smartCube.ts';
import { FollowedTiles, ScrambleTiles } from '../timer/ScramblePanel.tsx';
import { CopyButton } from './CopyButton.tsx';
import { HintRow, WHERE_TO_START } from './HintRow.tsx';
import { Hold } from './Hold.tsx';
import { OptionsForm } from './OptionsForm.tsx';
import { markUsed } from './plan.ts';
import { SolutionCards } from './SolutionCards.tsx';
import { tablesText, useTables } from './tablesText.ts';
import { usePlanning } from './usePlanning.ts';
import { WaysOut } from './WaysOut.tsx';
import { type Colors, copyText, frontAfter, thumbText, whatText } from './words.ts';

/** Work out a cross in your head, then look at the solutions that are nicest to turn. */
export function Planner() {
  const line = scrambleLine('cross');
  const { current, problem, isComing } = useSyncExternalStore(line.subscribe, () => line.status);
  const options = useApp((s) => s.history.cross);
  const { top, front, highlight, wide, scrambleBelow } = useApp((s) => s.settings);
  const colors: Colors = { top, front, words: useColorWords() };
  const tables = tablesText(useTables());
  const view = useRef<CubeView>(null);
  const { planning, status } = usePlanning(view, current);
  const live = useIsLive();
  const onScreen = useOnScreen();
  const hintRow = useRef<{ next: () => void }>(null);

  const cross = current?.cross;
  const plan = status?.plan;
  const { stage, pick = 0, here = null, way = [], from, won = null, hints = [] } = plan ?? {};
  const solution = here?.solution ?? cross?.list.solutions[pick];

  /** Only a solution from here starts somewhere else than at the scramble. */
  const start = here ? from : undefined;
  const glows = useMemo(() => {
    if (!current || !solution) return null;
    const usual = here?.usual ?? asUsual(solution.moves, solution.front);
    return crossGlow(start ? turnBack(start) : current.state, usual, current.cross!.pairs);
  }, [current, solution, here, start]);
  const follows = useMemo(() => glows?.next(), [glows, stage === 'solution']);
  const isOnWay = stage === 'solution' && status!.player.step < way.length;
  const isScrambled = !status?.follow || !['making', 'scramble'].includes(status.follow.mode);
  const glow = !glows || !status || status.busy === 'moving' ? undefined
    : stage === 'solution' ? (highlight && !isOnWay && isScrambled ? follows : undefined)
      : stage === 'plan' && won === null && hints[WHERE_TO_START] ? glows.start : undefined;

  useTurns({
    grab: () => planning.current?.grab(),
    turn: (move) => planning.current?.turn(move),
    undo: () => planning.current?.undo(),
  });
  const act = (what: (player: Player) => void) => () => planning.current?.play(what);
  const show = () => {
    markUsed(current!);
    planning.current?.show();
  };
  const onKey = useEffectEvent((e: KeyboardEvent) => {
    if (isPopupOpen() || !status || !current) return;
    if (stage === 'solution') {
      if (!live) playerKey(e, { go: act((p) => p.togglePlay()), restart: act((p) => p.rewind()), next: act((p) => p.stepBy(1)), previous: act((p) => p.stepBy(-1)) });
    } else if (stage === 'plan') playerKey(e, { hint: () => hintRow.current?.next(), ...(onScreen && { restart: () => planning.current?.back() }) });
  });
  useEffect(() => {
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const waiting = !current && line.wanted;
  const newScramble = <button className="button primary" disabled={isComing} onClick={() => line.newest()}>{current && isComing ? 'Making one…' : 'New scramble'}</button>;
  const follow = status?.follow;
  const scramble = current && (
    <div className={`${scrambleBelow ? 'scramble below' : 'panel scramble'} ${isComing ? 'coming' : ''}`}>
      {follow ? <FollowedTiles follow={follow} /> : <ScrambleTiles moves={current.moves} />}
      {!follow && <button className="button small" onClick={() => planning.current?.apply()}>Apply to cube</button>}
    </div>
  );

  const under = (): ReactNode => {
    if (!current || !cross) {
      return (
        <div className="case-title start">
          <div>
            <h2>{waiting && !problem ? 'Making a scramble…' : 'Ready to plan a cross?'}</h2>
            <p>{problem ? `That didn’t work. ${problem}` : tables ?? 'Get a scramble, work out your solution, then check it.'}</p>
          </div>
          <div className="actions">{newScramble}</div>
        </div>
      );
    }
    if (!status || !plan || !solution) return null;
    const what = whatText(cross.type, cross.pairs);
    const title = (name: ReactNode, about: string, buttons?: ReactNode) => (
      <div className="case-title">
        <div><h2>{name}</h2><p>{about}</p></div>
        <div className="actions">{buttons}{newScramble}</div>
      </div>
    );
    if (stage === 'back') {
      return (
        <>
          {title('Back to the scramble', 'Turn these on your cube. Then you can try again.', <button className="button" onClick={show}>Show solution</button>)}
          <MoveTiles cube={view} moves={way} status={status.player} act={act} isQuiet isFollowing />
          <PlayerBar status={status.player} act={act} isOff />
        </>
      );
    }
    if (stage === 'solution') {
      const about = way.length ? 'First back to the scramble, then the solution.' : `${what} in ${plural(solution.moves.length, 'move')}`;
      return (
        <>
          {title(<>{here ? 'From here' : 'Solution'}<CopyButton key={`${pick} ${stage}`} text={() => copyText(plan, colors, wide)} /></>, about, <button className="button" onClick={() => planning.current?.tryAgain()}>Try it again</button>)}
          <div className="solution-tiles">
            {way.length > 0 && <div><small>Back to the scramble</small>{tiles(way, 0)}</div>}
            {solutionTiles()}
          </div>
          <PlayerBar status={status.player} act={act} moves={path} isOff={live} />
        </>
      );
    }
    if (won !== null) {
      const { shortest } = cross.list;
      return title(`Solved in ${plural(won, 'move')}`, won <= shortest ? 'That’s as short as it gets.' : `It can be done in ${shortest}.`, <button className="button" onClick={show}>Compare solutions</button>);
    }
    const tryWith = live ? 'your cube' : onScreen;
    return (
      <>
        {title('Plan it in your head', tryWith ? `${what}. Then try it with ${tryWith}.` : 'Stuck? Take a hint.')}
        <HintRow ref={hintRow} list={cross.list} first={glows?.first ?? []} colors={colors} open={hints} onOpen={(n, isOpen) => planning.current?.setHint(n, isOpen)} onShow={show} />
      </>
    );
  };

  const tiles = (moves: readonly string[], after: number) => <MoveTiles cube={view} moves={moves} after={after} status={status!.player} act={act} isQuiet isFollowing={live} isLater={!isScrambled} />;
  /** How to hold the cube comes first, when that isn't how it's held now. It's a tile of its own, because it isn't a move. */
  const turnFirst = !here && solution?.front ? solution.front : 0;
  const path = solution ? [...way, ...(turnFirst ? [TURN_TO[turnFirst]] : []), ...solution.moves] : [];
  const solutionTiles = () => {
    const thumb = here ? null : thumbText(solution!);
    const hereFront = here ? frontAfter(here.turn) : 0;
    const moves = tiles(solution!.moves, way.length + (turnFirst ? 1 : 0));
    if (!turnFirst && !way.length && !thumb && !hereFront) return moves;
    return (
      <>
        {turnFirst > 0 && <div className="first-hold"><small>{way.length > 0 && 'Then '}<Hold colors={colors} front={turnFirst} small={way.length > 0} /></small>{tiles([TURN_TO[turnFirst]], way.length)}</div>}
        <div>
          <small>{way.length && !turnFirst ? 'Then the solution' : 'Solution'}
            {thumb && <b className="thumb"><Icon name="thumb" size={12} />{thumb}</b>}
            {hereFront > 0 && <b className="thumb"><Hold colors={colors} front={hereFront} /></b>}</small>
          {moves}
        </div>
      </>
    );
  };

  const isShowing = stage === 'solution' && cross !== undefined;
  const showsList = isShowing && plan!.tab === 'solutions';
  return (
    <div className="with-side-panel">
      <div className="planner">
        {!scrambleBelow && scramble}
        <div className="panel">
          <CubeStage cube={view} matters={{ set: 'cross', slots: cross?.pairs ?? options.pairs.slice(0, PAIRS_IN[options.type]) }} keyboard="Try your own solution on screen."
            glow={glow} highlight="In the solution, the pieces that go in next glow.">
            {status && stage === 'plan' && won === null && status.turns > 0 && (
              <WaysOut turns={status.turns} isOpen={plan!.bar === 'open'} isStuck={plan!.isStuck} isLooking={status.busy === 'looking'} problem={status.problem}
                onOpen={(isOpen) => planning.current?.setBar(isOpen)} onBack={() => planning.current?.back()} onSolve={() => { markUsed(current!); void planning.current?.solveFromHere(); }} />
            )}
          </CubeStage>
          {scrambleBelow && scramble}
          <div className="plan">{under()}</div>
        </div>
      </div>
      <div className="panel side">
        {isShowing && <div className="side-tabs"><Segments options={[['solutions', 'Solutions'], ['options', 'Options']]} value={plan!.tab} onChange={(tab) => planning.current?.setTab(tab)} /></div>}
        {showsList ? <SolutionCards list={cross.list} pick={pick} here={here} colors={colors} onPick={(n) => planning.current?.choose(n)} /> : <OptionsForm scramble={current} />}
      </div>
    </div>
  );
}
