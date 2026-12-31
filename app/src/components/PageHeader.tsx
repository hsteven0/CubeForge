import { type ReactNode, useContext, useRef, useState } from 'react';
import { useMouse } from '../keys/keyboard.ts';
import { ACTION_NAMES, keyName } from '../keys/keys.ts';
import { OpenPage } from '../pages/openPage.ts';
import { type PageId, PAGES } from '../pages/pages.ts';
import { useApp } from '../state/appStore.ts';
import { useTiming } from '../timer/timing.ts';
import { Icon } from './Icon.tsx';
import { Menu } from './Popup.tsx';

/** The title of a page, with its tabs on the right. Pages with a cube also have the list of keys. */
export function PageHeader({ page, shortcuts = false, words, children }: { page: PageId; shortcuts?: boolean; /** What the words of this page mean, next to the shortcuts. */ words?: ReactNode; children?: ReactNode }) {
  const keys = useApp((s) => s.settings.keys);
  const mouse = useMouse();
  const openPage = useContext(OpenPage);
  const { title, about } = PAGES[page];
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const list = (
    <>
      <h3>Shortcuts</h3>
      <div className="shortcuts">
        {[...ACTION_NAMES.map(([id, what]) => [keyName(keys[id]), what]), ['Drag', mouse ? 'Next to the cube, to look around it' : 'Turn the view'], ['Scroll', 'Zoom']].map(([key, what]) => [<kbd key={key}>{key}</kbd>, <span key={what}>{what}</span>])}
      </div>
      <button className="button small" onClick={() => openPage('settings', 'keyboard')}>Change keys</button>
    </>
  );
  return (
    <header className="header" inert={useTiming()}>
      <h1>{title}</h1>
      <p>{about}</p>
      <div className="tools">
        {children}
        {shortcuts && (
          <button ref={button} className="icon-button" aria-label="Shortcuts" title="Shortcuts" onClick={() => setOpen(!open)}><Icon name="question" size={18} /></button>
        )}
      </div>
      {open && shortcuts && (
        <Menu opener={button} side="below" width={words ? 730 : 330} className={words ? 'with-words' : ''} label="Shortcuts" onClose={() => setOpen(false)}>
          {words ? <><div className="words">{words}</div><div>{list}</div></> : list}
        </Menu>
      )}
    </header>
  );
}

/** In beginner mode, Solve has two sides. */
export function SolveTabs({ page }: { page: 'help' | 'solve' }) {
  const openPage = useContext(OpenPage);
  return <Tabs value={page} onChange={openPage} tabs={[['help', 'With help', 'Shows you every piece'], ['solve', 'Timer', 'When you can do it alone']]} />;
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: [T, name: string, about: string][]; value: T; onChange: (tab: T) => void }) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map(([id, name, about]) => (
        <button key={id} role="tab" aria-selected={id === value} onClick={() => onChange(id)}>{name}<small>{about}</small></button>
      ))}
    </div>
  );
}
