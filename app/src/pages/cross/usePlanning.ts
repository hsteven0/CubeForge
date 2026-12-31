import { type RefObject, useLayoutEffect, useRef, useState } from 'react';
import { isPopupOpen } from '../../components/Popup.tsx';
import { solveHere } from '../../cross/crossWork.ts';
import { toPieces } from '../../cube/pieces.ts';
import type { CubeView } from '../../cube3d/CubeView.ts';
import { turnTime } from '../../playback/speed.ts';
import { askForScramble } from '../../scramble/scrambler.ts';
import type { Scramble } from '../../scramble/ScrambleLine.ts';
import { wantsLessMotion } from '../../celebrations/player.ts';
import { getApp } from '../../state/appStore.ts';
import { smartCube, trail } from '../../state/smartCube.ts';
import { keepPlan, keptPlan } from './plan.ts';
import { newPlan, Planning, type PlanningStatus } from './Planning.ts';

/** Connects the Planner with its cube on screen, the smart cube and the solver. */
export function usePlanning(view: RefObject<CubeView | null>, scramble: Scramble | null): { planning: RefObject<Planning | null>; status: PlanningStatus | null } {
  const planning = useRef<Planning>(null);
  const [status, setStatus] = useState<PlanningStatus | null>(null);
  useLayoutEffect(() => {
    const plan = keptPlan();
    const made = new Planning({
      view: view.current!, cube: smartCube, trail,
      // It has to end exactly there, so what it was made for doesn't matter.
      findRoute: (from, target) => askForScramble('any', { from, to: toPieces(target.state) }),
      solveHere, wantsLessMotion,
      turnTime: () => turnTime(getApp().settings.speed),
      isInFront: () => !isPopupOpen() && !document.hidden,
      changed: () => { if (planning.current) setStatus(planning.current.status); },
    }, plan.scramble === scramble ? plan : newPlan(scramble));
    planning.current = made;
    setStatus(made.status);
    return () => {
      planning.current = null;
      keepPlan(made.stop());
    };
  }, []);
  useLayoutEffect(() => planning.current!.open(scramble), [scramble]);
  // What belongs to another scramble is never drawn, not even once.
  return { planning, status: status?.plan.scramble === scramble ? status : null };
}
