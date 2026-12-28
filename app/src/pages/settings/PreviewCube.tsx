import { useLayoutEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { applyMoves, SOLVED } from '../../cube/cube.ts';
import { inverse, parseAlgorithm } from '../../cube/notation.ts';
import { type Angle, DEFAULT_ANGLE } from '../../cube3d/camera.ts';
import { CubeView } from '../../cube3d/CubeView.ts';
import { caseLook } from '../../cube3d/look.ts';
import { canDraw, whenDrawingChanges } from '../../cube3d/painters.ts';
import { STYLE_NAMES, type StyleId } from '../../cube3d/styles.ts';
import { useCubeColors } from '../../state/appearance.ts';
import { useApp } from '../../state/appStore.ts';

/** Something of every color in sight */
const SHOWN = applyMoves(SOLVED, parseAlgorithm("R2 B2 F2 D L2 U' L2 U B2 D' F2 R2 U' F R' D L' B2 U F'"));
const THERE = parseAlgorithm("R U R' U' R' F R2 U' R' U' R U R' F'");
const A_FEW_TURNS = [...THERE, ...inverse(THERE)];
/** How long each of them takes, in ms. Not the speed from the settings, which can be no animation at all. */
const TURN = 230;
const NEAR = { ...DEFAULT_ANGLE, distance: 7 };
const ABOUT: Partial<Record<StyleId, string>> = { glossy: 'The cube from the CubeForge icon', classic: 'Flat and simple. Easiest on your computer.' };

/** Whether the graphics card can draw the chosen style. Otherwise every cube is Classic for now. */
export function useCanDraw(): boolean {
  const style = useApp((s) => s.settings.cubeStyle);
  return useSyncExternalStore(whenDrawingChanges, () => canDraw(style));
}

/** Between the tab and the page with all styles it stays turned the same way. */
let leftAt: { angle: Angle; time: number } | null = null;
const SAME_MOMENT = 100;

/** The cube next to the choices, to see what they do. */
export function PreviewCube() {
  const { top, front, cubeStyle } = useApp((s) => s.settings);
  const shown = useCanDraw() ? cubeStyle : 'classic';
  const colors = useCubeColors();
  const place = useRef<HTMLDivElement>(null);
  const cube = useRef<CubeView | null>(null);
  const busy = useRef(false);
  const look = useMemo(() => caseLook(top, front), [top, front, colors]);
  // Declared first, so the cube exists when the next effect runs.
  useLayoutEffect(() => {
    const view = new CubeView(place.current!, look);
    view.setState(SHOWN);
    view.setAngle(leftAt && performance.now() - leftAt.time < SAME_MOMENT ? leftAt.angle : NEAR);
    cube.current = view;
    return () => {
      leftAt = { angle: view.seenFrom, time: performance.now() };
      view.dispose();
      cube.current = null;
      busy.current = false;
    };
  }, []);
  useLayoutEffect(() => cube.current?.setLook(look), [look]);

  const turn = () => {
    if (busy.current) return;
    busy.current = true;
    const next = (i: number) => {
      if (i < A_FEW_TURNS.length) cube.current?.turn(A_FEW_TURNS[i], TURN, () => next(i + 1));
      else busy.current = false;
    };
    next(0);
  };
  return (
    <div className="panel">
      <div className="stage">
        <div ref={place} className="cube" role="img" aria-label="3D cube" />
        <div className="tag style-name">{STYLE_NAMES[shown]}{ABOUT[shown] && <small>{ABOUT[shown]}</small>}</div>
      </div>
      <div className="preview-line"><span>Drag the cube to turn it</span><button className="button small" onClick={turn}>Do a few turns</button></div>
    </div>
  );
}
