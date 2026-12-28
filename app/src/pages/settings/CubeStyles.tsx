import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { STYLE_GROUPS, STYLE_IDS, STYLE_NAMES, type StyleId } from '../../cube3d/styles.ts';
import { changeSettings, useApp } from '../../state/appStore.ts';
import { IN_ROW, usedNow } from '../../state/look.ts';
import { PreviewCube, useCanDraw } from './PreviewCube.tsx';

/** They have the same names in every version, so a page that was open during an update still finds them. */
const pictureOf = (style: StyleId, accent: string) => `./cube-styles/${style === 'underglow' ? `${style}-${accent}` : style}.webp`;

/** The two sparkles of the app icon */
const Sparkles = () => (
  <svg className="sparkles" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M9 5c.8 5 2.6 6.8 7.5 7.5C11.6 13.3 9.8 15 9 20c-.8-5-2.6-6.700-7.5-7.5C6.400 11.800 8.200 10 9 5z" />
    <path d="M18 1c.4 2.600 1.300 3.500 4 4-2.700.5-3.600 1.400-4 4-.4-2.600-1.300-3.500-4-4 2.700-.5 3.600-1.400 4-4z" />
  </svg>
);

function StyleCard({ style }: { style: StyleId }) {
  const { cubeStyle, accent } = useApp((s) => s.settings);
  const isIcon = style === 'glossy';
  return (
    <button className={`style-card ${isIcon ? 'from-icon' : ''}`} aria-pressed={style === cubeStyle} title={isIcon ? 'The cube from the CubeForge icon' : undefined}
      onClick={() => changeSettings({ cubeStyle: style })}>
      <img src={pictureOf(style, accent)} alt="" draggable={false} />
      {STYLE_NAMES[style]}
      {isIcon && <Sparkles />}
    </button>
  );
}

/** The chosen style counts as used from now on. */
function keepStyle(style: StyleId, used: readonly StyleId[]): void {
  const next = usedNow(style, used);
  if (next !== used) changeSettings({ usedStyles: next });
}

/** The section in the Appearance tab. `isBack` is after closing the page with all styles. */
export function CubeStyleSection({ isBack, onSeeAll }: { isBack: boolean; onSeeAll: () => void }) {
  const { cubeStyle, usedStyles } = useApp((s) => s.settings);
  const works = useCanDraw();
  // Only a style you stayed with moves to the front, and never while you are choosing, so nothing jumps away under the mouse.
  const [row] = useState(() => usedNow(cubeStyle, usedStyles).slice(0, IN_ROW));
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => keepStyle(cubeStyle, usedStyles), []);
  useLayoutEffect(() => {
    if (!isBack) return;
    button.current?.scrollIntoView({ block: 'nearest' });
    button.current?.focus({ preventScroll: true });
  }, []);
  return (
    <section>
      <h2>Cube style</h2>
      <div className="style-row">{row.map((style) => <StyleCard key={style} style={style} />)}</div>
      <p className="see-all">
        <button ref={button} className="button" onClick={() => { keepStyle(cubeStyle, usedStyles); onSeeAll(); }}>See all {STYLE_IDS.length} styles</button>
        <span>The ones you used last come first.</span>
      </p>
      {!works && <p className="after">The graphics card can’t draw this style right now, so the cube is Classic.</p>}
    </section>
  );
}

/** Fills the window. A style is there as soon as it's clicked. */
export function StylesPage({ onClose }: { onClose: () => void }) {
  const done = useRef<HTMLButtonElement>(null);
  const onKey = useEffectEvent((e: KeyboardEvent) => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    onClose();
  });
  useEffect(() => {
    done.current?.focus();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return (
    <main className="styles-page">
      <header className="header">
        <h1>Cube styles</h1>
        <p>Used for the big cube on every page</p>
        <div className="tools"><button ref={done} className="button primary" onClick={onClose}>Done</button></div>
      </header>
      <div className="style-columns">
        <div className="panel">
          <div className="scroll">
            {Object.entries(STYLE_GROUPS).map(([group, styles]) => (
              <section key={group}>
                <h2>{group}</h2>
                <div className="style-grid">{(Object.keys(styles) as StyleId[]).map((style) => <StyleCard key={style} style={style} />)}</div>
              </section>
            ))}
          </div>
        </div>
        <PreviewCube />
      </div>
    </main>
  );
}
