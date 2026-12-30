import { useContext, useEffect, useRef, useState } from 'react';
import { Toggle } from '../components/controls.tsx';
import { Icon } from '../components/Icon.tsx';
import { Menu } from '../components/Popup.tsx';
import { OpenPage } from '../pages/openPage.ts';
import { changeSettings, getApp, mouseSwitch, useApp } from '../state/appStore.ts';
import { useIsLive } from '../state/smartCube.ts';
import { useTiming } from '../timer/timing.ts';
import { KEYBOARD_MENU, switchKeyboard, switchMouse, useKeyboard, useOnScreen, usePressed } from './keyboard.ts';
import { KeyMap } from './KeyMap.tsx';

/** Opens the menu with what turns the cube on screen: the mouse and the keyboard. */
export function ControlsButton({ about }: { /** What the keyboard is good for here. */ about: string }) {
  const keyboard = useKeyboard();
  const onScreen = useOnScreen() !== null;
  const live = useIsLive();
  const wantsKeyboard = useApp((s) => s.settings.keyboard);
  const wantsMouse = useApp((s) => s.settings.mouse[mouseSwitch(s.settings)]);
  const isGuideShown = useApp((s) => s.settings.guide.shown);
  const openPage = useContext(OpenPage);
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  // The first turn closes the menu, because then someone is solving.
  const pressed = usePressed();
  useEffect(() => { if (pressed.size && keyboard) setOpen(false); }, [pressed, keyboard]);
  const showGuide = () => changeSettings({ guide: { ...getApp().settings.guide, shown: !isGuideShown } });
  return (
    <>
      <button ref={button} className="button small controls" inert={useTiming() && !onScreen} onClick={() => setOpen(!open)}>
        <span className="with-icon"><Icon name="keyboard" />Controls</span>
      </button>
      {open && (
        <Menu opener={button} side="below" width={568} className={KEYBOARD_MENU} label="Controls" onClose={() => setOpen(false)}>
          {live ? (
            <>
              <h3>Controls</h3>
              <p className="about last">Your smart cube is controlling the cube right now. Disconnect it to use the mouse or the keyboard.</p>
            </>
          ) : (
            <>
              <Toggle label="Turn the cube with my mouse" note="Drag a layer to turn it, or a center to turn the whole cube. Drag next to the cube to move the view." on={wantsMouse} onChange={switchMouse} />
              <hr />
              <Toggle label="Turn the cube with my keyboard" note={about} on={wantsKeyboard} onChange={() => { switchKeyboard(); setOpen(false); }} />
              <div className={`map ${wantsKeyboard ? '' : 'off'}`}><KeyMap /></div>
              <div className="bottom">
                <span className="note">Based on csTimer’s virtual cube keys.</span>
                <span className="buttons">
                  {keyboard && <button className="button small" onClick={showGuide}>{isGuideShown ? 'Hide key guide' : 'Show key guide'}</button>}
                  <button className="button small" onClick={() => openPage('settings', 'keyboard')}>Change keys</button>
                </span>
              </div>
            </>
          )}
        </Menu>
      )}
    </>
  );
}
