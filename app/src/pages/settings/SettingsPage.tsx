import './settings.css';
import { PageHeader, Tabs } from '../../components/PageHeader.tsx';
import type { SettingsTab } from '../openPage.ts';
import { AppearanceTab } from './AppearanceTab.tsx';
import { DataTab } from './DataTab.tsx';
import { GeneralTab } from './GeneralTab.tsx';
import { KeyboardTab } from './KeyboardTab.tsx';
import { PreviewCube } from './PreviewCube.tsx';

interface Props {
  tab: SettingsTab;
  onTab: (tab: SettingsTab) => void;
  onSeeAllStyles: () => void;
  /** After closing the page with all styles. */
  isBackFromStyles: boolean;
}

export function SettingsPage({ tab, onTab, onSeeAllStyles, isBackFromStyles }: Props) {
  return (
    <main className="main">
      <PageHeader page="settings">
        <Tabs value={tab} onChange={onTab}
          tabs={[['general', 'General', 'Cube position and layout'], ['appearance', 'Appearance', 'Colors and cube style'], ['keyboard', 'Keyboard', 'Shortcuts and turning keys'], ['data', 'Your data', 'Import, export, backups']]} />
      </PageHeader>
      {tab === 'appearance' ? (
        <div className="with-side-panel">
          <div className="panel settings"><div key={tab} className="scroll"><AppearanceTab isBack={isBackFromStyles} onSeeAll={onSeeAllStyles} /></div></div>
          <PreviewCube />
        </div>
      ) : (
        <div className="panel settings">
          <div key={tab} className="scroll">{tab === 'general' ? <GeneralTab /> : tab === 'keyboard' ? <KeyboardTab /> : <DataTab />}</div>
        </div>
      )}
    </main>
  );
}
