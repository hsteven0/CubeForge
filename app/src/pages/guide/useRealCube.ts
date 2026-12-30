import { type RefObject, useEffect, useState } from 'react';
import type { Guide } from '../../beginner/Guide.ts';
import { isPopupOpen } from '../../components/Popup.tsx';
import { colorTurn, realState, watchHold } from '../../smart/beginner.ts';
import { watchWholeTurns } from '../../smart/WholeTurns.ts';
import { smartCube, useSmartCube } from '../../state/smartCube.ts';

/**
 * What a smart cube does with the cube on screen. 'same': both are in the same state, and stay so. 'turns': it only gives the turns, because the
 * cube on screen is another one.
 */
export type Real = 'same' | 'turns' | null;

/** This long after the last turn, both cubes are compared once more, in ms. */
const COMPARE_AFTER = 400;
/** And after this long, whether the piece or the step was done in another way than the plan's. Practice waits as long. */
const CATCH_UP_AFTER = 700;
const NEWS = 'Your cube was turned in the meantime, so here’s a new plan from where it is now.';

/** The guide follows a real cube. Returns what someone should know about it, until the next turn. */
export function useRealCube(guide: RefObject<Guide | null>, real: Real, start: unknown): string | null {
  const [news, setNews] = useState<string | null>(null);
  useEffect(() => {
    setNews(null);
    if (!real) return;
    let compare: ReturnType<typeof setTimeout>;
    let catchUp: ReturnType<typeof setTimeout>;
    const whenQuiet = () => {
      clearTimeout(catchUp);
      catchUp = setTimeout(() => { if (smartCube.position) guide.current?.catchUp(); }, CATCH_UP_AFTER);
    };
    const meet = () => {
      const state = realState(smartCube);
      if (state && guide.current && !guide.current.isOver && !guide.current.meet(state)) setNews(NEWS);
    };
    if (real === 'same') meet();
    const isIgnored = () => real === 'turns' && isPopupOpen();
    const stops = [
      smartCube.on('turn', ({ own }) => {
        if (isIgnored()) return;
        setNews(null);
        guide.current?.turnColor(colorTurn(own));
        clearTimeout(compare);
        if (real !== 'same') return;
        compare = setTimeout(meet, COMPARE_AFTER);
        whenQuiet();
      }),
      smartCube.on('jump', () => {
        if (real !== 'same') return;
        meet();
        whenQuiet();
      }),
      watchWholeTurns(smartCube, () => guide.current, isIgnored),
      watchHold(smartCube, () => guide.current),
    ];
    return () => {
      clearTimeout(compare);
      clearTimeout(catchUp);
      stops.forEach((stop) => stop());
    };
  }, [guide, real, start]);
  return news;
}

/** Connected, or it was a moment ago and comes back by itself. */
export function useIsThere(): boolean {
  const { phase } = useSmartCube();
  return phase === 'connected' || phase === 'lost';
}
