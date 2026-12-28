import { isTauri } from '@tauri-apps/api/core';
import { Segments } from '../../components/controls.tsx';
import { changeSettings, useApp } from '../../state/appStore.ts';
import { ACCENT_IDS, ACCENTS, type Theme } from '../../state/look.ts';
import { CubeStyleSection } from './CubeStyles.tsx';
import { FontSection } from './FontSection.tsx';
import { NewBestSection } from './NewBestSection.tsx';
import { StickerColorsSection } from './StickerColors.tsx';

/** `isBack` is after closing the page with all styles. */
export function AppearanceTab({ isBack, onSeeAll }: { isBack: boolean; onSeeAll: () => void }) {
  const { theme, accent } = useApp((s) => s.settings);
  return (
    <div className="settings-list">
      <section>
        <h2>Theme</h2>
        <div className="themes">
          <Segments<Theme> value={theme} options={[['dark', 'Dark'], ['light', 'Light'], ['system', isTauri() ? 'Same as Windows' : 'Same as your device']]}
            onChange={(next) => changeSettings({ theme: next })} />
        </div>
      </section>
      <section>
        <h2>Accent color</h2>
        <div className="accents" role="group" aria-label="Accent color">
          {ACCENT_IDS.map((id) => (
            <button key={id} style={{ background: `var(--accent-${id})` }} aria-label={ACCENTS[id]} title={ACCENTS[id]} aria-pressed={id === accent} onClick={() => changeSettings({ accent: id })} />
          ))}
        </div>
        <p className="accent-name">{ACCENTS[accent]}</p>
      </section>
      <CubeStyleSection isBack={isBack} onSeeAll={onSeeAll} />
      <StickerColorsSection />
      <FontSection />
      <NewBestSection />
    </div>
  );
}
