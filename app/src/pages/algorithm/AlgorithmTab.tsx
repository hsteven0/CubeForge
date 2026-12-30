import './algorithm.css';
import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { builtIn, type Case, CASES, SLOT_NAMES, type Slot, type Spot, spotOf } from '../../cases/cases.ts';
import { CubeStage } from '../../components/CubeStage.tsx';
import { MoveTiles, PlayerBar, playerKey } from '../../components/PlayerBar.tsx';
import { isPopupOpen } from '../../components/Popup.tsx';
import { startOf } from '../../cube/cube.ts';
import { parseAlgorithm } from '../../cube/notation.ts';
import type { CubeView } from '../../cube3d/CubeView.ts';
import { NOT_PLAYING, Player, type PlayerStatus } from '../../playback/Player.ts';
import { turnTime } from '../../playback/speed.ts';
import { useTurns } from '../../keys/keyboard.ts';
import { algorithmsAt, caseKey, getApp, groupName, mainAlgorithm, type Placed, setKnown, spotKey, useApp } from '../../state/appStore.ts';
import { smartCube } from '../../state/smartCube.ts';
import { pairUntilIn } from '../../smart/glow.ts';
import { AddAlgorithm } from './AddAlgorithm.tsx';
import { AddMany } from './AddMany.tsx';
import { AlgorithmMenu } from './AlgorithmMenu.tsx';
import { CaseBrowser } from './CaseBrowser.tsx';
import type { AlgorithmPageState, ChangePage } from './pageState.ts';
import { SlotMap } from './SlotMap.tsx';

type Open = null | 'algorithms' | 'add-many' | { add: true; editing?: string };

interface Props {
  page: AlgorithmPageState;
  onChange: ChangePage;
  /** Shows a case with one of its algorithms, on whichever page it belongs to. */
  onGoTo: (placed: Placed) => void;
  onPractice: (spot: Spot) => void;
}

/** The Algorithm tab for F2L, OLL and PLL. */
export function AlgorithmTab({ page, onChange, onGoTo, onPractice }: Props) {
  const { set, slot, picked, movesHidden } = page;
  const app = useApp((s) => s);
  const { known } = app;
  const [open, setOpen] = useState<Open>(null);

  const shownCase = CASES[set].find((c) => c.number === page.shown)!;
  const spot = useMemo(() => spotOf(set, shownCase, slot), [set, shownCase, slot]);
  const algorithms = algorithmsAt(app, spot);
  const algorithmOf = (c: Case) => {
    const at = spotOf(set, c, slot);
    const pick = picked.get(spotKey(at));
    return pick !== undefined && algorithmsAt(app, at).includes(pick) ? pick : mainAlgorithm(app, at);
  };
  const algorithm = algorithmOf(shownCase);
  const isOwn = algorithms.indexOf(algorithm) >= builtIn(spot).length;
  const moves = useMemo(() => parseAlgorithm(algorithm), [algorithm]);
  const isKnown = known.has(caseKey(set, shownCase));

  const { highlight } = app.settings;
  const glow = useMemo(() => (set === 'f2l' && highlight ? pairUntilIn(slot) : undefined), [set, slot, highlight]);

  const view = useRef<CubeView>(null);
  const player = useRef<Player>(null);
  const [status, setStatus] = useState<PlayerStatus>({ ...NOT_PLAYING, step: page.step, length: moves.length });

  // Declared first, so the player exists when the effects below run.
  useLayoutEffect(() => {
    player.current = new Player(view.current!, () => turnTime(getApp().settings.speed), setStatus);
  }, []);

  const load = useEffectEvent(() => player.current?.load(startOf(moves), moves, page.step));
  useLayoutEffect(() => load(), [moves, page.shown, slot, movesHidden]);

  // A smart cube turns the case on screen, whatever its own stickers are, and the tiles follow along.
  useEffect(() => smartCube.on('turn', ({ move }) => {
    if (!isPopupOpen()) player.current?.follow(move);
  }), []);

  // So do the keyboard and the mouse, move for move.
  useTurns({ grab: () => player.current?.halt(), turn: (move) => player.current?.type(move), undo: () => player.current?.untype() });

  const rememberStep = useEffectEvent(() => onChange({ step: status.step }));
  useEffect(() => () => rememberStep(), []);

  const act = (what: (player: Player) => void) => () => {
    if (player.current) what(player.current);
  };
  const hideMoves = () => onChange({ movesHidden: !movesHidden, step: 0 });
  const close = () => {
    player.current?.endPreview();
    setOpen(null);
  };
  const toStart = () => onChange({ step: 0 });

  const onKey = useEffectEvent((e: KeyboardEvent) => {
    if (isPopupOpen()) return;
    playerKey(e, {
      go: act((p) => p.togglePlay()), restart: act((p) => p.rewind()),
      next: act((p) => p.stepBy(1)), previous: act((p) => p.stepBy(-1)), hide: hideMoves,
    });
  });
  useEffect(() => {
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const algorithmButton = useRef<HTMLButtonElement>(null);

  return (
    <>
      <div className="with-side-panel">
        <div className="panel">
          <CubeStage cube={view} matters={{ set, slot }} keyboard="Type the algorithm and the tiles follow along."
            glow={glow} highlight={set === 'f2l' ? 'The pair glows, also through the cube.' : undefined}>
            {set === 'f2l' && (
              <SlotMap title="Slot" about={SLOT_NAMES[slot]} chosen={[slot]} onPick={(s: Slot) => onChange({ slot: s, step: 0 })} />
            )}
          </CubeStage>

          <div className="case-panel">
            <div className="case-title">
              <div>
                <h2>{shownCase.name}</h2>
                <p>{groupName(app.groupNames, set, shownCase.group)}{isOwn && ', your algorithm'}</p>
              </div>
              <div className="actions">
                <button ref={algorithmButton} className="button small tall" onClick={() => setOpen(open === 'algorithms' ? null : 'algorithms')}>
                  Algorithm {algorithms.indexOf(algorithm) + 1} of {algorithms.length} ▾
                </button>
                <button className="button" aria-pressed={isKnown} onClick={() => setKnown(set, shownCase, !isKnown)}>{isKnown ? 'Known ✓' : 'Mark as known'}</button>
                <button className="button" onClick={() => onPractice(spot)}>Practice this case</button>
              </div>
            </div>

            <div className="moves-row">
              <MoveTiles cube={view} moves={moves} status={status} act={act} movesHidden={movesHidden} />
              <button className="button small tall" title="Test yourself from memory" onClick={hideMoves}>{movesHidden ? 'Show moves' : 'Hide moves'}</button>
            </div>

            <PlayerBar status={status} act={act} fromMemory={movesHidden} />
          </div>
        </div>

        <CaseBrowser page={page} onChange={onChange} algorithmOf={algorithmOf} onAddMany={() => setOpen('add-many')}
          onOpen={(c) => onChange({ shown: c.number, step: 0 })} />
      </div>

      {open === 'algorithms' && (
        <AlgorithmMenu opener={algorithmButton} onClose={close} spot={spot} shown={algorithm} onChanged={toStart}
          onAdd={() => setOpen({ add: true })} onEdit={(a) => setOpen({ add: true, editing: a })}
          onPick={(a) => {
            onChange({ picked: new Map(picked).set(spotKey(spot), a), step: 0 });
            close();
          }} />
      )}
      {open !== null && typeof open === 'object' && (
        <AddAlgorithm spot={spot} editing={open.editing} onClose={close} onAddMany={() => { close(); setOpen('add-many'); }}
          onWatch={(start, watched) => player.current?.preview(start, watched)}
          onSaved={(placed) => { close(); onGoTo(placed); }} />
      )}
      {open === 'add-many' && <AddMany onAdded={toStart} onClose={close} />}
    </>
  );
}
