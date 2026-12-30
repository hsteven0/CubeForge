import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { STEPS } from '../../beginner/chunk.ts';
import { planFor } from '../../beginner/plan.ts';
import { GuideStage } from '../../components/GuideStage.tsx';
import { type CubeState, SOLVED } from '../../cube/cube.ts';
import { type CubeView, LIVE_TURN } from '../../cube3d/CubeView.ts';
import { colorTurn, realState } from '../../smart/beginner.ts';
import { smartCube, useSmartCube } from '../../state/smartCube.ts';

/** Someone who mixes up their cube or solves the steps before isn't interrupted. It starts after this long without a turn, in ms. */
const QUIET = { mixing: 1500, usual: 700 };
/** So many white edges have to be out of place, so that there is something to do. */
const MIXED = 3;

const name = (step: number) => STEPS[step].toLowerCase();
const isOrAre = (step: number, one: string, more: string) => (/s$/.test(STEPS[step]) && STEPS[step] !== 'White cross' && STEPS[step] !== 'Yellow cross' ? more : one);

/** What a cube still needs before this step can be practiced on it, or null when it's ready. */
function whatIsMissing(state: CubeState, step: number, wasStarted = false): { title: string; text: string } | null {
  const { chunks } = planFor(state);
  const first = chunks[0]?.step ?? STEPS.length;
  const before = step ? `Mix up your cube and solve it up to the ${name(step - 1)}. ` : '';
  const byItself = 'Practice starts by itself.';
  if (first === step) {
    if (step || wasStarted || chunks.filter((c) => c.part === 'cross').length >= MIXED) return null;
    return { title: 'Mix up your cube', text: `Go on a little. Some white edges are still in place. ${byItself}` };
  }
  if (!step) return { title: 'Mix up your cube', text: `The white cross is done on it. Turn its sides until everything is mixed up. ${byItself}` };
  if (first > step) return { title: `The ${name(step)} ${isOrAre(step, 'is', 'are')} done already`, text: before + byItself };
  return { title: `Solve your cube up to the ${name(step - 1)}`, text: `The ${name(first)} ${isOrAre(first, 'is', 'are')} still missing. ${byItself}` };
}

/** The cube on screen shows the real one, until it's ready for this step. */
export function WaitForCube({ step, wasStarted, onReady }: { step: number; wasStarted: boolean; onReady: (state: CubeState) => void }) {
  const cube = useRef<CubeView>(null);
  const { phase } = useSmartCube();
  const [state, setState] = useState(() => realState(smartCube) ?? SOLVED);
  const ready = useRef(onReady);
  useEffect(() => { ready.current = onReady; });
  useLayoutEffect(() => {
    let quiet: ReturnType<typeof setTimeout>;
    let now = realState(smartCube) ?? SOLVED;
    const look = (ms: number, isFirst = false) => {
      clearTimeout(quiet);
      quiet = setTimeout(() => { if (smartCube.position && !whatIsMissing(now, step, isFirst && wasStarted)) ready.current(now); }, ms);
    };
    cube.current?.setState(now);
    look(0, true);
    const stops = [
      smartCube.on('turn', ({ own }) => {
        cube.current?.finish();
        cube.current?.setState(now);
        cube.current?.turn(colorTurn(own), LIVE_TURN, () => {});
        now = realState(smartCube)!;
        setState(now);
        look(step ? QUIET.usual : QUIET.mixing);
      }),
      smartCube.on('jump', () => {
        now = realState(smartCube) ?? now;
        cube.current?.setState(now);
        setState(now);
        look(QUIET.usual);
      }),
    ];
    return () => {
      clearTimeout(quiet);
      stops.forEach((stop) => stop());
    };
  }, [step, wasStarted]);
  const missing = phase === 'lost' ? { title: 'Your cube is away', text: 'Practice goes on as soon as it’s back.' } : whatIsMissing(state, step, wasStarted);
  return (
    <div className="panel guide">
      <GuideStage cube={cube} onResetAngle={() => cube.current?.resetAngle()} />
      <div className="case-panel"><div className="case-title solved" role="status"><div><h2>{missing?.title ?? 'Your cube is ready'}</h2><p>{missing?.text ?? 'Here it comes.'}</p></div></div></div>
    </div>
  );
}
