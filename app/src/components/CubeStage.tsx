import { type ReactNode, type RefObject, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { type CaseSetId, matters as mattersInCase, mattersInCross, type Slot } from '../cases/cases.ts';
import { isSideOf } from '../cube/colors.ts';
import { CubeView, type Glow } from '../cube3d/CubeView.ts';
import { caseLook } from '../cube3d/look.ts';
import { useCubeColors } from '../state/appearance.ts';
import { changeSettings, mouseSwitch, useApp } from '../state/appStore.ts';
import { useTiming } from '../timer/timing.ts';
import { Swatches, Toggle } from './controls.tsx';
import { ControlsButton } from '../keys/ControlsButton.tsx';
import { mouseTurns, useMouse } from '../keys/keyboard.ts';
import { smartCube, useIsLive } from '../state/smartCube.ts';
import type { Held } from '../smart/HoldFinder.ts';
import { howHeld } from '../smart/words.ts';
import { Icon } from './Icon.tsx';
import { LiveTag } from './LiveTag.tsx';
import { Menu } from './Popup.tsx';
import { useLiveRotation } from './useLiveRotation.ts';

/** What is being solved: a case, or a cross with these pairs. */
export type Matters = { set: CaseSetId; slot: Slot } | { set: 'cross'; slots: readonly Slot[] };

interface Props {
  /** Gets the cube before any effect of the page around it runs. */
  cube: RefObject<CubeView | null>;
  /** Which stickers matter here. Without it the View menu has no switch for that. */
  matters?: Matters;
  /** What the keyboard is good for here. */
  keyboard: string;
  /** Which pieces glow here. */
  glow?: Glow;
  /** They pulse, because someone should look there. */
  pulses?: boolean;
  /** What it's good for here. Then the View menu has a switch for it. */
  highlight?: string;
  /** How the smart cube is really held, when that isn't always as chosen. */
  held?: Held;
  /** Here a scramble can be turned however the cube is held. */
  canHoldAny?: boolean;
  /** Something else turns this cube, so it doesn't move along with a smart cube. */
  still?: boolean;
  /** Anything on top of the cube. */
  children?: ReactNode;
}

const NOTHING: Glow = [];

/** The 3D cube with its View menu. */
export function CubeStage({ cube, matters, keyboard, glow, pulses = false, highlight: about, held, canHoldAny = false, still = false, children }: Props) {
  const { top: chosenTop, front: chosenFront, onlyRelevant, highlight, anyHold } = useApp((s) => s.settings);
  const { top, front } = held ?? { top: chosenTop, front: chosenFront };
  const colors = useCubeColors();
  const timing = useTiming();
  const live = useIsLive();
  const follows = live && canHoldAny && anyHold;
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const place = useRef<HTMLDivElement>(null);
  // As text, so an equal value doesn't draw the cube again.
  const only = onlyRelevant && matters ? JSON.stringify(matters) : null;
  const look = useMemo(() => {
    const goal = only && (JSON.parse(only) as Matters);
    if (!goal) return caseLook(top, front);
    return caseLook(top, front, (sticker, piece) => (goal.set === 'cross' ? mattersInCross(goal.slots, piece) : mattersInCase(goal.set, goal.slot, sticker, piece)));
  }, [top, front, only, colors]);

  // Declared first, so the cube exists when the next effect runs.
  useLayoutEffect(() => {
    const view = new CubeView(place.current!, look);
    cube.current = view;
    return () => {
      view.dispose();
      cube.current = null;
    };
  }, [cube]);
  useLayoutEffect(() => cube.current?.setLook(look), [cube, look]);
  useLayoutEffect(() => cube.current?.setGlow(glow ?? NOTHING, canHoldAny, pulses), [cube, glow, canHoldAny, pulses]);
  const mouse = useMouse();
  const allowed = useApp((s) => mouseSwitch(s.settings)) === 'beginner' ? 'beginner' : 'everything';
  useLayoutEffect(() => cube.current?.setHands(mouse ? { ...mouseTurns, allowed } : null), [cube, mouse, allowed]);
  useLiveRotation(cube, live && !still);

  return (
    <div className="stage">
      <div ref={place} className="cube" role="img" aria-label="3D cube" />
      <LiveTag />
      {children}
      <div className="stage-tools">
        <ControlsButton about={keyboard} />
        <button ref={button} className="button small view" inert={timing} onClick={() => setOpen(!open)}><span className="with-icon"><Icon name="eye" />View</span></button>
      </div>
      {open && (
        <Menu opener={button} side="below" width={286} className="view-menu" label="View" onClose={() => setOpen(false)}>
          {live && (
            <div className="recenter">
              <button className="button" onClick={() => { smartCube.recenter(); cube.current?.resetAngle(); setOpen(false); }}>Recenter</button>
              <p className="note">{follows ? 'Hold your cube like the one on screen' : `Hold your cube with ${howHeld({ top, front })}`}, then click.</p>
            </div>
          )}
          {live && canHoldAny && <Toggle label="Any color on top" note="Scramble however you hold your cube. The app works it out from your first turns." on={anyHold} onChange={(on) => changeSettings({ anyHold: on })} />}
          {!follows && (
            <>
              <Swatches label="Top color" value={chosenTop} onChange={(c) => changeSettings({ top: c })} />
              <Swatches label="Front color" value={chosenFront} allows={(c) => isSideOf(chosenTop, c)} onChange={(c) => changeSettings({ front: c })} />
            </>
          )}
          {matters && (
            <Toggle label="Only show the stickers that matter" note="The rest of the cube goes gray." on={onlyRelevant}
              onChange={(on) => changeSettings({ onlyRelevant: on })} />
          )}
          {about && <Toggle label="Highlight pieces" note={about} on={highlight} onChange={(on) => changeSettings({ highlight: on })} />}
          <p className="note">{mouse ? 'Drag next to the cube to look around it' : 'Drag the cube to turn it'}. Scroll to zoom.</p>
          {!live && <button className="button small" onClick={() => cube.current?.resetAngle()}>Reset angle</button>}
        </Menu>
      )}
    </div>
  );
}
