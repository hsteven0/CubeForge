import { type ReactNode, type RefObject, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { CubeView } from '../cube3d/CubeView.ts';
import { lookOf } from '../cube3d/look.ts';
import { MarksLayer } from '../cube3d/marks/MarksLayer.ts';
import { HELD } from '../beginner/plan.ts';
import { ControlsButton } from '../keys/ControlsButton.tsx';
import { mouseTurns, useMouse } from '../keys/keyboard.ts';
import { useCubeColors } from '../state/appearance.ts';
import { changeSettings, getApp, markSeen, useApp } from '../state/appStore.ts';
import { SpeedSlider, Toggle } from './controls.tsx';
import { Icon } from './Icon.tsx';
import { LiveTag } from './LiveTag.tsx';
import { Menu } from './Popup.tsx';

interface Props {
  /** Both are there before any effect of the page around it runs. */
  cube: RefObject<CubeView | null>;
  marks?: RefObject<MarksLayer | null>;
  /** Which stickers have their color. It has to stay the same function while nothing changes. */
  shows?: (sticker: string, piece: string) => boolean;
  /** Which switch for the gray stickers counts here, that they're always gray, or that nothing is. */
  gray?: 'grayOnSolve' | 'grayInLearn' | 'always' | 'never';
  /** The View button says that it's there, until it was opened once. */
  pointsToView?: boolean;
  /** Without it there are no buttons. */
  onResetAngle?: () => void;
  children?: ReactNode;
}
const EVERYTHING = () => true;
const changeOwn = (change: Partial<ReturnType<typeof getApp>['settings']['beginner']>) => changeSettings({ beginner: { ...getApp().settings.beginner, ...change } });

/** The cube of beginner mode, always with yellow on top, and with room for marks on it. */
export function GuideStage({ cube, marks, shows, gray = 'grayOnSolve', pointsToView = false, onResetAngle, children }: Props) {
  const { speed, ...switches } = useApp((s) => s.settings.beginner);
  const isGray = gray === 'always' || (gray !== 'never' && switches[gray]);
  const isViewSeen = useApp((s) => s.seenOnce.has('view'));
  const openView = () => {
    markSeen('view');
    setOpen(!open);
  };
  const theme = useApp((s) => `${s.settings.theme} ${s.settings.accent} ${JSON.stringify(s.settings.font)}`);
  const colors = useCubeColors();
  const mouse = useMouse();
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const place = useRef<HTMLDivElement>(null);
  const seen = isGray && shows ? shows : EVERYTHING;
  const look = useMemo(() => lookOf(HELD, seen), [seen, colors]);

  // Declared first, so the cube exists when the next effects run.
  useLayoutEffect(() => {
    const view = new CubeView(place.current!, look);
    cube.current = view;
    if (marks) view.addLayer(marks.current = new MarksLayer());
    return () => {
      view.dispose();
      cube.current = null;
    };
  }, [cube, marks]);
  useLayoutEffect(() => cube.current?.setLook(look), [cube, look]);
  useEffect(() => {
    marks?.current?.forgetColors();
    cube.current?.redrawLayers();
  }, [cube, marks, theme, colors]);
  useLayoutEffect(() => cube.current?.setHands(mouse && onResetAngle ? { ...mouseTurns, allowed: 'beginner' } : null), [cube, mouse, onResetAngle !== undefined]);

  return (
    <div className="stage">
      <div ref={place} className="cube" role="img" aria-label="3D cube" />
      {onResetAngle && <LiveTag />}
      {children}
      {onResetAngle && (
        <div className="stage-tools">
          <ControlsButton about="Follow the turns, and the steps follow along." />
          <button ref={button} className={`button small view ${pointsToView && !isViewSeen && !isGray ? 'look-here' : ''}`} title="What the cube shows" onClick={openView}><span className="with-icon"><Icon name="eye" />View</span></button>
        </div>
      )}
      {open && onResetAngle && (
        <Menu opener={button} side="below" width={286} className="view-menu guide-view" label="View" onClose={() => setOpen(false)}>
          {gray !== 'never' && <Toggle label="Only show the stickers that matter" note="The rest of the cube goes gray." on={isGray} onChange={(on) => changeOwn({ [gray]: on })} />}
          <b className="label">How fast the cube turns</b>
          <SpeedSlider value={speed} onChange={(value) => changeOwn({ speed: value })} />
          <p className="note">{mouse ? 'Drag next to the cube' : 'Drag the cube'} to look around it. Scroll to zoom.</p>
          <button className="button small" onClick={onResetAngle}>Reset angle</button>
        </Menu>
      )}
    </div>
  );
}
