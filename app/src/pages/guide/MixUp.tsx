import { useLayoutEffect, useRef, useState } from 'react';
import { GuideStage } from '../../components/GuideStage.tsx';
import { HOLD_TITLE, HowToHold, LiveStage } from '../../components/LiveStage.tsx';
import { LiveTag } from '../../components/LiveTag.tsx';
import { TipButton } from '../../components/Tip.tsx';
import { useLiveRotation } from '../../components/useLiveRotation.ts';
import { type CubeState, SOLVED } from '../../cube/cube.ts';
import { DEFAULT_ANGLE } from '../../cube3d/camera.ts';
import { type CubeView, LIVE_TURN } from '../../cube3d/CubeView.ts';
import { setReplaying } from '../../keys/keyboard.ts';
import { colorTurn, realRotation, realState } from '../../smart/beginner.ts';
import { smartCube, useIsLive } from '../../state/smartCube.ts';

const asHeld = () => realRotation(smartCube);

/** A smart cube that is solved still has to be mixed up. It's shown the way it's held, and nothing starts by itself. */
export function MixUp({ onCancel, onSolve }: { onCancel: () => void; onSolve: (state: CubeState, box: DOMRect) => void }) {
  const cube = useRef<CubeView>(null);
  const panel = useRef<HTMLDivElement>(null);
  const isLive = useIsLive();
  const [isSolved, setSolved] = useState(() => realState(smartCube) === SOLVED);
  /** Recentering, exactly like on the smart cube page: another cube shows how to hold the real one. */
  const [isHolding, setHolding] = useState(false);
  useLayoutEffect(() => {
    let now = realState(smartCube) ?? SOLVED;
    const show = () => {
      now = realState(smartCube) ?? now;
      cube.current?.setState(now);
      setSolved(now === SOLVED);
    };
    show();
    const stops = [
      smartCube.on('turn', ({ own }) => {
        cube.current?.turn(colorTurn(own), LIVE_TURN, () => {});
        now = realState(smartCube) ?? now;
        setSolved(now === SOLVED);
      }),
      smartCube.on('jump', show),
    ];
    return () => stops.forEach((stop) => stop());
  }, [isHolding]);
  useLiveRotation(cube, !isHolding, asHeld);
  // Only the real cube turns here, and there are no keys to show.
  useLayoutEffect(() => {
    setReplaying(true);
    return () => setReplaying(false);
  }, []);
  const start = () => {
    const state = realState(smartCube);
    if (state && state !== SOLVED) onSolve(state, panel.current!.querySelector('.cube')!.getBoundingClientRect());
  };
  return (
    <div ref={panel} className="panel guide mix-up">
      {isHolding ? <LiveStage live={isLive} holding distance={DEFAULT_ANGLE.distance}><LiveTag /></LiveStage> : <GuideStage cube={cube} gray="never"><LiveTag /></GuideStage>}
      <div className="case-panel">
        {isHolding ? (
          <>
            <div className="case-title solved"><div><h2>{HOLD_TITLE}</h2><p><HowToHold /></p></div></div>
            <div className="buttons">
              <button className="button primary" disabled={!isLive} onClick={() => { smartCube.recenter(); setHolding(false); }}>Mine looks like this</button>
              <button className="button" onClick={() => setHolding(false)}>Cancel</button>
            </div>
          </>
        ) : (
          <>
            <div className="case-title solved"><div><h2>Mix up your cube</h2><p>Turn its sides until everything is mixed up. About 20 turns are enough.</p></div></div>
            <div className="buttons">
              <button className="button primary" disabled={!isLive || isSolved} onClick={start}>Start solving</button>
              <button className="button" onClick={onCancel}>Cancel</button>
              {isLive
                ? <TipButton className="button small" tip="Use this if the cube on screen is tilted or facing the wrong way." onClick={() => setHolding(true)}>Recenter</TipButton>
                : <span className="turn-real">Waiting for your cube. It goes on where you are.</span>}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
