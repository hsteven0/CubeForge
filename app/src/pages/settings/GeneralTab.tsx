import { Segments, SpeedSlider, Swatches } from '../../components/controls.tsx';
import { isSideOf } from '../../cube/colors.ts';
import { parseAlgorithm, type WideStyle, writeAlgorithm } from '../../cube/notation.ts';
import { changeSettings, useApp } from '../../state/appStore.ts';
import { VERSION } from '../../state/appVersion.ts';
import { files } from '../../state/files.ts';

/** From package.json, filled in when the app is built. */
const EXAMPLE = parseAlgorithm("r U R' U' r'");

/** The same settings as everywhere else in the app. */
export function GeneralTab() {
  const { top, front, scrambleBelow, wide, speed } = useApp((s) => s.settings);
  return (
    <div className="settings-list">
      <section>
        <h2>Cube</h2>
        <div className="colors">
          <div><Swatches label="Top color" value={top} onChange={(c) => changeSettings({ top: c })} /></div>
          <div><Swatches label="Front color" value={front} allows={(c) => isSideOf(top, c)} onChange={(c) => changeSettings({ front: c })} /></div>
        </div>
      </section>
      <section>
        <h2>Scramble position</h2>
        <div className="narrow">
          <Segments<'above' | 'below'> value={scrambleBelow ? 'below' : 'above'} options={[['above', 'Above the cube'], ['below', 'Below the cube']]}
            onChange={(v) => changeSettings({ scrambleBelow: v === 'below' })} />
        </div>
        <p className="after">Used on Solve, Cross and every Trainer.</p>
      </section>
      <section>
        <h2>Wide moves</h2>
        <div className="narrow"><Segments<WideStyle> value={wide} options={[['r', 'r'], ['Rw', 'Rw']]} onChange={(v) => changeSettings({ wide: v })} /></div>
        <p className="after">How two-layer turns are written: {writeAlgorithm(EXAMPLE, wide)}. You can type either one when adding algorithms.</p>
      </section>
      <section>
        <h2>Move animation</h2>
        <SpeedSlider value={speed} onChange={(value) => changeSettings({ speed: value })} />
        <p className="after">Slide all the way right to skip the animation.</p>
      </section>
      <section>
        <h2>About</h2>
        <p className="before">CubeForge {VERSION}</p>
        <button className="button small" onClick={() => void files.openProject().catch(() => {})}>Open on GitHub</button>
        {files.windowsApp && <p className="after"><a className="link" href={files.windowsApp} target="_blank" rel="noopener noreferrer">Get the Windows app</a>, which also works with a smart cube.</p>}
      </section>
    </div>
  );
}
