import type { ReactNode } from 'react';
import { Key } from '../../keys/Key.tsx';
import type { FollowStatus } from '../../smart/Following.ts';
import type { Penalty } from '../../timer/averages.ts';
import type { Phase } from '../../timer/SolveTimer.ts';

/** The line under the big number. */
export interface Words { text: ReactNode; tone: '' | 'good' | 'bad' }

interface Situation {
  /** What the smart cube is doing. Null without one. */
  follow: FollowStatus | null;
  /** Whether it is connected right now. It can get lost during a solve. */
  live: boolean;
  after: 'solved' | 'waiting' | null;
  done: boolean;
  startOnTurn: boolean;
  inspects: boolean;
  /** What turns the cube on screen, which is scrambled already. Null when a real one gets solved. */
  screenWith: string | null;
}

const SPACE = <Key id="go" />;
const plain = (text: ReactNode): Words => ({ text, tone: '' });
const good = (text: ReactNode): Words => ({ text, tone: 'good' });

export const lateWords = (penalty: Penalty): Words =>
  ({ text: penalty === 'dnf' ? 'Too late, this one is a DNF' : 'Starting now adds 2 seconds', tone: 'bad' });

export function words(phase: Phase, { follow, live, after, done, startOnTurn, inspects, screenWith }: Situation): Words {
  const stopsItself = screenWith || (live && follow?.mode === 'solving');
  switch (phase) {
    case 'holding': return plain('Keep holding…');
    case 'ready': return plain('Release to start');
    case 'inspecting': return plain(screenWith || (live && startOnTurn) ? 'Plan your cross. Your first turn starts the timer' : <>Plan your cross. Press {SPACE} when you’re ready</>);
    case 'running':
      if (stopsItself) return plain(inspects ? 'The timer stops by itself when your cross is done' : 'Solve it. The timer stops by itself');
      return plain(inspects ? <>Press {SPACE} when your cross is done</> : <>Press {SPACE} to stop</>);
  }
  if (after === 'solved') return good('Solved');
  if (after === 'waiting') return plain(<>Press <Key id="next" /> for the next case</>);
  if (done) return plain(<>Press {SPACE} for the next scramble</>);
  if (screenWith) return plain(inspects ? <>Hold {SPACE} to start inspecting</> : `Solve it with ${screenWith}. The timer starts on your first turn`);
  if (!follow) return plain(inspects ? <>Scramble your cube, then hold {SPACE} to start inspecting</> : <>Scramble your cube, then hold {SPACE}</>);
  if (follow.back.length) return { text: 'Wrong turn. Do the red moves to get back', tone: 'bad' };
  switch (follow.mode) {
    case 'making': return plain('Your cube isn’t solved, so CubeForge makes a scramble from here');
    case 'scramble':
      return plain(follow.isRoute && !follow.tiles.includes('done') ? 'This scramble starts from how your cube is now. Turn the highlighted move' : 'Turn the highlighted move on your cube');
    case 'ready':
      if (follow.skipped) return good(startOnTurn ? 'The case is on screen. Solve it on your cube' : <>The case is on screen. Hold {SPACE} to start</>);
      if (inspects) return plain(<>Scrambled. Hold {SPACE} to start inspecting</>);
      return good(startOnTurn ? 'Scrambled. The timer starts on your first turn' : <>Scrambled. Hold {SPACE} to start</>);
    default: return plain('');
  }
}
