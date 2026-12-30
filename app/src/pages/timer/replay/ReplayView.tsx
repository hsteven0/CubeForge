import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { writeDigits } from '../../../components/Digits.tsx';
import { PlayerBar, playerKey } from '../../../components/PlayerBar.tsx';
import { useTileFill } from '../../../components/useTileFill.ts';
import { isPopupOpen } from '../../../components/Popup.tsx';
import { setReplaying } from '../../../keys/keyboard.ts';
import { CubeView } from '../../../cube3d/CubeView.ts';
import { caseLook } from '../../../cube3d/look.ts';
import { ReplaySlider, Toggle } from '../../../components/controls.tsx';
import { ORIGINAL, REPLAY_SPEEDS, replayTurn } from '../../../playback/speed.ts';
import { Replay, type ReplayStatus } from '../../../smart/replay/Replay.ts';
import { useCubeColors } from '../../../state/appearance.ts';
import { changeSettings, getApp, useApp } from '../../../state/appStore.ts';
import { formatTime } from '../../../timer/averages.ts';
import { MoveItems } from './MoveItems.tsx';
import type { Shown } from './review.ts';

/** A recorded solve in the place of the timer. */
export function ReplayView({ shown, onLit, onClose }: { shown: Shown; onLit: (card: number | null) => void; onClose: () => void }) {
  const { solve, recording, breakdown, request } = shown;
  const place = useRef<HTMLDivElement>(null);
  const time = useRef<HTMLDivElement>(null);
  const replay = useRef<Replay>(null);
  const view = useRef<CubeView>(null);
  const colors = useCubeColors();
  const [status, setStatus] = useState<ReplayStatus | null>(null);
  const lit = useEffectEvent(onLit);
  const { highlight } = useApp((s) => s.settings);
  /** On the slider of the replay. It's never saved, and has nothing to do with the other one. */
  const [chosen, setChosen] = useState(ORIGINAL);
  const speed = useRef(ORIGINAL);
  const choose = (step: number) => {
    speed.current = step;
    setChosen(step);
  };

  useLayoutEffect(() => {
    // The colors as they were then. They may be others today.
    const cube = new CubeView(place.current!, caseLook(recording.top, recording.front));
    view.current = cube;
    const made = new Replay(recording, breakdown, solve.time, {
      cube,
      pace: () => REPLAY_SPEEDS[speed.current],
      turnTime: (moves) => replayTurn(solve.time, breakdown.moves, REPLAY_SPEEDS[speed.current], moves),
      changed: (next) => {
        setStatus(next);
        lit(next.card);
      },
      showTime: (ms) => { writeDigits(time.current!, formatTime(Math.floor(ms / 10) * 10), getApp().settings.font); },
    });
    replay.current = made;
    made.show();
    return () => {
      made.dispose();
      cube.dispose();
      lit(null);
    };
  }, [recording, breakdown]);
  useLayoutEffect(() => view.current?.setLook(caseLook(recording.top, recording.front)), [recording, colors]);

  const start = useEffectEvent(() => {
    const { card, play } = shown;
    const player = replay.current!;
    player.jumpTo(card);
    if (!play) return;
    choose(ORIGINAL);
    player.togglePlay();
  });
  useLayoutEffect(() => start(), [request]);

  useLayoutEffect(() => {
    setReplaying(true);
    return () => setReplaying(false);
  }, []);

  const tiles = useRef<HTMLDivElement>(null);
  useTileFill(tiles, view, status?.fill ?? null);
  const playing = status?.playing ?? false;
  const glow = highlight ? status?.glow : undefined;
  useLayoutEffect(() => view.current?.setGlow(glow ?? [], playing), [glow, playing, recording, breakdown]);

  const act = (what: (player: Replay) => void) => () => {
    if (replay.current) what(replay.current);
  };
  const onKey = useEffectEvent((e: KeyboardEvent) => {
    if (isPopupOpen()) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
      return;
    }
    playerKey(e, {
      go: act((p) => p.togglePlay()), restart: act((p) => p.rewind()), next: act((p) => p.stepBy(1)), previous: act((p) => p.stepBy(-1)),
    });
  });
  useEffect(() => {
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const card = breakdown.cards[status?.card ?? breakdown.cards.findLastIndex((c) => c.moves > 0)];
  return (
    <div className="panel replay">
      <div className="stage">
        <div ref={place} className="cube" role="img" aria-label="3D cube" />
        <div className={`tag replaying ${playing ? 'playing' : ''}`} title={`Your ${formatTime(solve.time)}, exactly as you solved it`}><i />REPLAY</div>
        <div ref={time} className="replay-time" role="timer" />
      </div>
      {status && (
        <div className="plan">
          <div className="case-title">
            <div><h2>{card.name}</h2></div>
            <div className="actions">
              {breakdown.glow && <Toggle label="Highlight pieces" on={highlight} onChange={(on) => changeSettings({ highlight: on })} />}
              <button className="button" onClick={onClose}>Back to solving</button>
            </div>
          </div>
          <MoveItems ref={tiles} items={card.items} tileFor={(number) => ({
            className: number === status.fill?.tile ? 'fills' : number === status.step ? 'now' : number === status.goal ? 'goal' : number < status.step ? 'done' : '',
            title: number === status.goal && number !== status.step ? 'Stopping here' : number === status.step ? 'Undo this move' : 'Go to this move',
            onClick: act((p) => p.clickMove(number)),
          })} />
          <PlayerBar status={status} act={act} slider={<ReplaySlider step={chosen} onChange={choose} />} />
        </div>
      )}
    </div>
  );
}
