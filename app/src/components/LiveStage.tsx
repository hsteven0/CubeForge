import { type ReactNode, useLayoutEffect, useRef } from 'react';
import { SOLVED } from '../cube/cube.ts';
import { DEFAULT_ANGLE } from '../cube3d/camera.ts';
import { CubeView, LIVE_TURN } from '../cube3d/CubeView.ts';
import { caseLook } from '../cube3d/look.ts';
import { useCubeColors } from '../state/appearance.ts';
import { useApp } from '../state/appStore.ts';
import { smartCube } from '../state/smartCube.ts';
import { useLiveRotation } from './useLiveRotation.ts';

const CLOSE_UP = { ...DEFAULT_ANGLE, distance: 11 };
/** Mostly from the front, so the two colors are easy to see. */
const HOLDING = { yaw: 24, pitch: 30, distance: 11 };

/** The smart cube the way it's held. It only follows one that is connected. With `holding` it shows how to hold it: only the centers, with the colors from the settings. */
export function LiveStage({ live, holding, distance = CLOSE_UP.distance, children }: { live: boolean; holding: boolean; /** From further away in a wide and low panel, so all of it is in the picture. */ distance?: number; children?: ReactNode }) {
  const { top, front } = useApp((s) => s.settings);
  const colors = useCubeColors();
  const place = useRef<HTMLDivElement>(null);
  const view = useRef<CubeView>(null);
  // Declared first, so the cube exists when the next effects run.
  useLayoutEffect(() => {
    const made = new CubeView(place.current!, caseLook(top, front));
    view.current = made;
    return () => made.dispose();
  }, []);
  useLayoutEffect(() => {
    view.current?.setLook(caseLook(top, front, holding ? (_, piece) => piece.length === 1 : undefined));
  }, [top, front, holding, colors]);
  useLayoutEffect(() => view.current?.setAngle({ ...(holding ? HOLDING : CLOSE_UP), distance }), [holding, distance]);
  useLayoutEffect(() => {
    view.current?.setState((!holding && smartCube.position) || SOLVED);
    if (!live || holding) return;
    const stops = [
      smartCube.on('turn', ({ move }) => view.current?.turn(move, LIVE_TURN, () => {})),
      smartCube.on('jump', ({ state }) => view.current?.setState(state)),
    ];
    return () => stops.forEach((s) => s());
  }, [live, holding]);
  useLiveRotation(view, live && !holding);
  return (
    <div className={`stage ${live ? '' : 'dim'}`}>
      <div ref={place} className="cube" role="img" aria-label="3D cube" />
      {live && !holding && <div className="tag"><i />Live cube</div>}
      {children}
    </div>
  );
}

/** What is said next to it with `holding`, wherever someone recenters their cube. */
export const HOLD_TITLE = 'Hold your cube like this';
export function HowToHold() {
  const { top, front } = useApp((s) => s.settings);
  return <>Put <b>{top.toLowerCase()} on top</b> and <b>{front.toLowerCase()} in front</b>. Only look at the center of each side. It's fine if your cube is scrambled.</>;
}
