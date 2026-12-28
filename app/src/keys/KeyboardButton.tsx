import { useContext, useEffect, useRef, useState } from 'react';
import { Toggle } from '../components/controls.tsx';
import { Icon } from '../components/Icon.tsx';
import { Menu } from '../components/Popup.tsx';
import { OpenPage } from '../pages/openPage.ts';
import { changeSettings, getApp, useApp } from '../state/appStore.ts';
import { useIsLive } from '../state/smartCube.ts';
import { useTiming } from '../timer/timing.ts';
import { KEYBOARD_MENU, switchKeyboard, useKeyboard, usePressed } from './keyboard.ts';
import { KeyMap } from './KeyMap.tsx';

/** Opens the menu, or shows and hides the key guide while the keyboard turns the cube. */
export function KeyboardButton({ about }: { about: string }) {
  const on = useKeyboard();
  const live = useIsLive();
  const wanted = useApp((s) => s.settings.keyboard);
  const openPage = useContext(OpenPage);
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  // The first turn closes the menu, because then someone is solving.
  const pressed = usePressed();
  useEffect(() => { if (pressed.size && on) setOpen(false); }, [pressed, on]);
  const press = () => {
    if (!on) setOpen(!open);
    else changeSettings({ guide: { ...getApp().settings.guide, shown: !getApp().settings.guide.shown } });
  };
  return (
    <>
      <button ref={button} className={`button small keyboard ${on ? 'on' : ''}`} inert={useTiming() && !on} onClick={press}>
        <span className="with-icon"><Icon name="keyboard" />Keyboard{on && ' on'}</span>
      </button>
      {open && (
        <Menu opener={button} side="below" width={568} className={KEYBOARD_MENU} label="Keyboard control" onClose={() => setOpen(false)}>
          {live ? (
            <>
              <h3>Keyboard control</h3>
              <p className="about last">Your smart cube is controlling the cube right now. Disconnect it to use the keyboard.</p>
            </>
          ) : (
            <>
              <Toggle label="Turn the cube with my keyboard" note={about} on={wanted} onChange={() => { switchKeyboard(); setOpen(false); }} />
              <div className={`map ${wanted ? '' : 'off'}`}><KeyMap /></div>
              <div className="bottom">
                <span className="note">Based on csTimer’s virtual cube keys.</span>
                <button className="button small" onClick={() => openPage('settings', 'keyboard')}>Change keys</button>
              </div>
            </>
          )}
        </Menu>
      )}
    </>
  );
}
