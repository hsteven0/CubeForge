import { useContext } from 'react';
import { useApp } from '../../../state/appStore.ts';
import { lastRecorded } from '../../../state/recordings.ts';
import { canConnect, ONLY_WINDOWS, useSmartCube } from '../../../state/smartCube.ts';
import { OpenPage } from '../../openPage.ts';
import { dateText } from '../SolveDetails.tsx';
import { BreakdownPanel, Message } from './BreakdownPanel.tsx';

/** The last solve that was recorded, also from before the app was closed, and without a cube. */
export function LastSolve() {
  const last = lastRecorded(useApp((s) => s.history));
  const { phase } = useSmartCube();
  const openPage = useContext(OpenPage);
  if (last) {
    return <BreakdownPanel key={last.solve.id} solve={last.solve} about={!last.isNewest && <p className="which">Your last solve with a smart cube, from {dateText(last.solve.at)}</p>} />;
  }
  return (
    <div className="scroll">
      {phase === 'connected' || phase === 'lost'
        ? <Message title="No solve recorded yet">Do the scramble and solve. Your breakdown appears here when the cube is solved.</Message>
        : (
          <Message title="See how your solve broke down">
            With a GAN smart cube, CubeForge records every turn and splits your solve into Cross, F2L, OLL and PLL.
            <br /><br />
            <button className="button primary" disabled={!canConnect} onClick={() => openPage('smart')}>Connect a smart cube</button>
            {!canConnect && <><br /><br />{ONLY_WINDOWS}</>}
          </Message>
        )}
    </div>
  );
}
