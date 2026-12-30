import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { Guide, type GuideStatus, type Help, isPartDone, type Kind } from '../../beginner/Guide.ts';
import type { Plan } from '../../beginner/plan.ts';
import { glowFor, lookFor, marksFor } from '../../beginner/show.ts';
import { inWords } from '../../cube/colorNames.ts';
import { CameraMoves } from '../../cube3d/CameraMoves.ts';
import type { CubeView } from '../../cube3d/CubeView.ts';
import type { MarksLayer } from '../../cube3d/marks/MarksLayer.ts';
import { beginnerTurnTime } from '../../playback/speed.ts';
import { colorWords } from '../../state/appearance.ts';
import { getApp } from '../../state/appStore.ts';

/**
 * While the whole cube turns nothing glows until it's this far. A piece at the back shines through and goes the other way, which looks as if the
 * cube turned the wrong way.
 */
const NEARLY_THERE = 0.84;
const turnTime = () => beginnerTurnTime(getApp().settings.beginner.speed);

export interface Start { plan: Plan; at: number; step: number; help?: Help }

/** Leads through a plan on the cube of a GuideStage: its turns, the marks, the glow and the camera. */
export function useGuide({ view, marks, start, kind, onChange }: { kind: Kind; view: RefObject<CubeView | null>; marks: RefObject<MarksLayer | null>; start: Start; onChange: (status: GuideStatus) => void }) {
  const guide = useRef<Guide>(null);
  const camera = useRef<CameraMoves>(null);
  const [status, setStatus] = useState<GuideStatus | null>(null);
  const changed = useRef(onChange);
  useEffect(() => { changed.current = onChange; });

  useLayoutEffect(() => {
    const cube = view.current!;
    const moves = camera.current = new CameraMoves(cube);
    moves.reset();
    let isNew = true;
    let about = '';
    let isGlowOff = false;
    const glow = (now: GuideStatus, position: string | undefined) => {
      const wanted = glowFor(now);
      const has = !isGlowOff && position !== undefined && wanted(position).length > 0;
      cube.setGlow(isGlowOff ? [] : wanted, true, has, true);
    };
    const show = (now: GuideStatus) => {
      isGlowOff = 'xyz'.includes(now.turning?.move[0] ?? '-');
      const marksNow = marksFor(now, turnTime());
      const words = colorWords();
      marks.current?.show({ ...marksNow, sides: marksNow.sides.map((s) => ({ ...s, name: inWords(s.name, words) })) });
      cube.redrawLayers();
      glow(now, made?.position ?? now.plan.starts[now.at]);
      const topic = `${now.plan.starts[0]} ${now.at} ${isPartDone(now)} ${now.help}`;
      if (topic !== about) {
        about = topic;
        cube.wake();
      }
      moves.look(lookFor(now), isNew);
      isNew = false;
      setStatus(now);
      changed.current(now);
    };
    const stop = cube.watchTurn((part) => {
      if (!isGlowOff || part < NEARLY_THERE) return;
      isGlowOff = false;
      if (made) glow(made.status, made.position);
    });
    let made: Guide | null = null;
    made = guide.current = new Guide(start.plan, {
      cube, turnTime, changed: show,
      later: (ms, work) => {
        const wait = setTimeout(work, ms);
        return () => clearTimeout(wait);
      },
    }, { at: start.at, step: start.step, kind, help: start.help });
    return () => {
      made.dispose();
      stop();
      guide.current = null;
    };
  }, [start]);

  return { guide, camera, status };
}
