import './theme/tokens.css';
import './theme/base.css';
import './theme/shell.css';
import './theme/controls.css';
import './theme/fonts.css';
import { Component, type ReactNode, StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { TitleBar } from './components/TitleBar.tsx';
import { loadPlatform, type Website, type WindowControls } from './platform/platform.ts';
import { FIRST_SETTINGS, reportSaveProblem, startApp } from './state/appStore.ts';
import { startAppearance } from './state/appearance.ts';
import { startFiles } from './state/files.ts';
import { startFonts } from './state/fonts.ts';
import { startSmartCube } from './state/smartCube.ts';
import { readPrintedKeys } from './keys/keys.ts';
import { startScrambler } from './scramble/scrambler.ts';
import { Saver } from './storage/Saver.ts';
import { getTiming } from './timer/timing.ts';

const root = createRoot(document.getElementById('root')!);

// It needs a moment to get ready, so it starts before anyone opens a timer.
startScrambler();

/** Something that keeps the app from showing. The window can still be moved and closed. */
function Problem({ title, lines, button, onClick, controls }: { title: string; lines: string[]; button: string; onClick: () => void; controls: WindowControls | null }) {
  return (
    <div className={`problem-page ${controls ? 'has-title-bar' : ''}`}>
      {controls && <TitleBar controls={controls} />}
      <div className="cannot-open">
        <h1>{title}</h1>
        {lines.map((line) => <p key={line}>{line}</p>)}
        <button className="button" onClick={onClick}>{button}</button>
      </div>
    </div>
  );
}

/** A mistake in the app must not leave an empty window. */
class Safety extends Component<{ children: ReactNode; controls: WindowControls | null }, { problem: string | null }> {
  override state = { problem: null };
  static getDerivedStateFromError(error: unknown) {
    return { problem: messageOf(error) };
  }
  override render() {
    if (this.state.problem === null) return this.props.children;
    return (
      <Problem title="Something went wrong" lines={['Your times and algorithms are saved.', this.state.problem]}
        button="Open CubeForge again" onClick={() => location.reload()} controls={this.props.controls} />
    );
  }
}

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Whether the app has run in this tab already. Then only a fresh page is sure to show what the other tab saved. */
let hasRun = false;

/** Another tab has the data. This one can ask for it. */
function OtherTab({ website }: { website: Website }) {
  const [step, setStep] = useState<'closed' | 'asking' | 'solving'>('closed');
  const use = async () => {
    setStep('asking');
    if ((await website.tab.takeOver()) === 'solving') return setStep('solving');
    if (hasRun) location.reload();
    else void run();
  };
  return (
    <div className="problem-page">
      <div className="cannot-open">
        <h1>CubeForge is open in another tab</h1>
        <p>{step === 'solving' ? 'A solve is running there. Finish it first, then try again.' : 'It only works in one tab at a time, so that no solve gets lost.'}</p>
        <button className="button primary" disabled={step === 'asking'} onClick={() => void use()}>Use it here</button>
      </div>
    </div>
  );
}

async function start(): Promise<void> {
  const { website } = await loadPlatform();
  if (website && !(await website.tab.enter())) root.render(<OtherTab website={website} />);
  else await run();
}

async function run(): Promise<void> {
  const [platform] = await Promise.all([loadPlatform(), readPrintedKeys()]);
  const { website } = platform;
  try {
    const saver = new Saver(platform.store, reportSaveProblem);
    platform.window?.beforeClosing(() => saver.settled());
    const leave = () => {
      saver.stop();
      root.render(<OtherTab website={website!} />);
    };
    website?.tab.whenLost(leave);
    website?.tab.whenAsked(async () => {
      if (getTiming()) return false;
      await saver.settled();
      leave();
      return true;
    });
    const { records, settings } = await saver.open(undefined, FIRST_SETTINGS);
    startApp(records, settings, saver);
    if (!hasRun) {
      startAppearance(platform);
      await startFonts(platform.fonts);
    }
    startFiles(platform.files);
    startSmartCube(platform.cubes);
    hasRun = true;
    root.render(<StrictMode><Safety controls={platform.window}><App controls={platform.window} website={website} /></Safety></StrictMode>);
  } catch (error) {
    // Nothing is saved from here, so whatever is stored stays as it is.
    root.render(
      <Problem title="CubeForge can't open your data" lines={[messageOf(error), 'Nothing was changed.']} button="Try again"
        onClick={() => void run()} controls={platform.window} />,
    );
  }
}

void start();
