import { type PageId, PAGES } from '../pages/pages.ts';
import { useSmartCube } from '../state/smartCube.ts';
import { useTiming } from '../timer/timing.ts';
import { CubeIcon, Icon, PatternIcon } from './Icon.tsx';

const PATTERNS = [['solve', '111111111'], ['cross', '010111010'], ['f2l', '000111111'], ['oll', '101010101'], ['pll', '111000000']] as const;

export function Sidebar({ page, onOpen }: { page: PageId; onOpen: (page: PageId) => void }) {
  const link = (id: PageId) => ({ onClick: () => onOpen(id), 'aria-current': page === id ? ('page' as const) : undefined });
  const { phase, cube, battery } = useSmartCube();
  const [name, about, live] = phase === 'connected' ? [cube?.name, battery === null ? 'connected' : `${battery}% battery`, 'cube-live']
    : phase === 'connecting' ? ['Connecting', 'please wait', 'cube-waiting']
      : phase === 'lost' ? ['Lost cube', 'reconnecting', 'cube-waiting'] : ['Connect', 'smart cube', undefined];
  return (
    <nav className="sidebar" inert={useTiming()}>
      {PATTERNS.map(([id, pattern]) => (
        <button key={id} {...link(id)}><PatternIcon pattern={pattern} />{PAGES[id].title}</button>
      ))}
      <span className="gap" />
      <button {...link('smart')} className={live}><CubeIcon /><span>{name}<br /><small>{about}</small></span></button>
      <button {...link('settings')}><span className="gear"><Icon name="settings" size={22} /></span>{PAGES.settings.title}</button>
    </nav>
  );
}
