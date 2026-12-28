import './smart.css';
import { type ReactNode, useContext, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { Segments, Swatches } from '../../components/controls.tsx';
import { PageHeader } from '../../components/PageHeader.tsx';
import { TipButton } from '../../components/Tip.tsx';
import { useLiveRotation } from '../../components/useLiveRotation.ts';
import { isSideOf } from '../../cube/colors.ts';
import { SOLVED } from '../../cube/cube.ts';
import { CubeView, LIVE_TURN } from '../../cube3d/CubeView.ts';
import { DEFAULT_ANGLE } from '../../cube3d/camera.ts';
import { caseLook } from '../../cube3d/look.ts';
import { useKeyName } from '../../keys/Key.tsx';
import { useCubeColors } from '../../state/appearance.ts';
import { changeSettings, type Settings, useApp } from '../../state/appStore.ts';
import { canConnect, openBluetoothSettings, smartCube, useSmartCube } from '../../state/smartCube.ts';
import { howHeld } from '../../smart/words.ts';
import { OpenPage } from '../openPage.ts';

const CLOSE_UP = { ...DEFAULT_ANGLE, distance: 11 };
/** Mostly from the front, so the two colors are easy to see. */
const HOLDING = { yaw: 24, pitch: 30, distance: 11 };

/** Finding, connecting and setting up a smart cube, one step at a time. */
export function SmartPage() {
  const { phase } = useSmartCube();
  const live = phase === 'connected';
  // Connecting always ends with holding the cube as asked, because it only says how far it has turned.
  const [holding, setHolding] = useState(false);
  const [asking, setAsking] = useState(false);
  const wasLive = useRef(live);
  useEffect(() => {
    if (live && !wasLive.current) setHolding(true);
    if (!live) { setHolding(false); setAsking(false); }
    wasLive.current = live;
  }, [live]);

  const look = useEffectEvent(() => void smartCube.look());
  useEffect(() => {
    if (phase === 'off') look();
  }, [phase]);
  useEffect(() => () => smartCube.stopLooking(), []);

  return (
    <main className="main">
      <PageHeader page="smart" />
      <div className="with-side-panel">
        <div className="panel">
          <LiveStage live={live} holding={holding} />
          {live && !holding && (
            <div className="cube-buttons">
              {asking ? (
                <>
                  <span>Is your cube solved right now?</span>
                  <button className="button primary" onClick={() => { smartCube.resetToSolved(); setAsking(false); }}>Yes, reset</button>
                  <button className="button" onClick={() => setAsking(false)}>No</button>
                </>
              ) : (
                <>
                  <TipButton className="button" tip="Use this if the cube on screen is tilted or facing the wrong way." onClick={() => setHolding(true)}>Recenter</TipButton>
                  <TipButton className="button" tip="Use this if the stickers on screen don't match your cube. Solve your cube first." onClick={() => setAsking(true)}>Reset to solved</TipButton>
                </>
              )}
            </div>
          )}
        </div>
        <div className="panel smart">
          <div className="scroll">
            {holding && live ? <HoldLikeThis onDone={() => { smartCube.recenter(); setHolding(false); }} /> : <Step />}
          </div>
        </div>
      </div>
    </main>
  );
}

/** The cube on the left. It only follows a cube that is connected. */
function LiveStage({ live, holding }: { live: boolean; holding: boolean }) {
  const { top, front } = useApp((s) => s.settings);
  const colors = useCubeColors();
  const place = useRef<HTMLDivElement>(null);
  const view = useRef<CubeView>(null);
  // Declared first, so the cube exists when the next effects run.
  useLayoutEffect(() => {
    const made = new CubeView(place.current!, caseLook(top, front));
    view.current = made;
    return () => made.dispose();
  }, []);
  useLayoutEffect(() => {
    view.current?.setLook(caseLook(top, front, holding ? (_, piece) => piece.length === 1 : undefined));
  }, [top, front, holding, colors]);
  useLayoutEffect(() => view.current?.setAngle(holding ? HOLDING : CLOSE_UP), [holding]);
  useLayoutEffect(() => {
    view.current?.setState((!holding && smartCube.position) || SOLVED);
    if (!live || holding) return;
    const stops = [
      smartCube.on('turn', ({ move }) => view.current?.turn(move, LIVE_TURN, () => {})),
      smartCube.on('jump', ({ state }) => view.current?.setState(state)),
    ];
    return () => stops.forEach((s) => s());
  }, [live, holding]);
  useLiveRotation(view, live && !holding);
  return (
    <div className={`stage ${live ? '' : 'dim'}`}>
      <div ref={place} className="cube" role="img" aria-label="3D cube" />
      {live && !holding && <div className="tag"><i />Live cube</div>}
    </div>
  );
}

function Title({ title, children }: { title: string; children: ReactNode }) {
  return <><h2>{title}</h2><p className="about">{children}</p></>;
}

function HoldLikeThis({ onDone }: { onDone: () => void }) {
  const { top, front } = useApp((s) => s.settings);
  return (
    <>
      <Title title="Hold your cube like this">
        Put <b>{top.toLowerCase()} on top</b> and <b>{front.toLowerCase()} in front</b>. Only look at the center of each side. It's fine if your cube is scrambled.
      </Title>
      <button className="button primary wide" onClick={onDone}>Mine looks like this</button>
      <div className="part">
        <h3>Hold it differently?</h3>
        <Swatches label="Top color" value={top} onChange={(c) => changeSettings({ top: c })} />
        <Swatches label="Front color" value={front} allows={(c) => isSideOf(top, c)} onChange={(c) => changeSettings({ front: c })} />
        <p className="note">CubeForge uses these colors on every page.</p>
      </div>
    </>
  );
}

/** Whatever comes next, from looking for a cube to its settings. */
function Step() {
  const { phase, found, cube, battery, problem } = useSmartCube();
  const openPage = useContext(OpenPage);
  const again = () => void smartCube.look();
  const connect = () => { if (cube) void smartCube.connect(cube); };
  if (!canConnect) return <Title title="Smart cubes come later here">Connecting a smart cube only works in the Windows app for now. It comes to the website later.</Title>;
  switch (phase) {
    case 'connected': return (
      <>
        <div className="head"><h2>{cube?.name}</h2>{battery !== null && <span>{battery}% battery</span>}</div>
        <p className="about">Turn a side to check that it follows.</p>
        <button className="button primary wide" onClick={() => openPage('solve')}>Go to Solve</button>
        <div className="part choices"><Choices /></div>
        <div className="part"><button className="button quiet-large disconnect" onClick={() => smartCube.disconnect()}>Disconnect</button></div>
      </>
    );
    case 'connecting': return (
      <><Title title={`Connecting to your ${cube?.name ?? 'cube'}`}>Keep it close and awake.</Title><button className="button" onClick={() => smartCube.disconnect()}>Cancel</button></>
    );
    case 'lost': return (
      <>
        <Title title="Lost your cube">Turn any side to wake it up. CubeForge keeps trying to reconnect.</Title>
        <div className="buttons"><button className="button primary" onClick={() => smartCube.tryNow()}>Try now</button><button className="button" onClick={() => smartCube.disconnect()}>Stop trying</button></div>
      </>
    );
    case 'bluetooth-off': return (
      <>
        <Title title="Bluetooth is off">Turn it on in Windows, then look again.</Title>
        <div className="buttons"><button className="button primary" onClick={again}>Look again</button><button className="button" onClick={openBluetoothSettings}>Open Windows settings</button></div>
      </>
    );
    case 'no-bluetooth': return (
      <><Title title="No Bluetooth found">This PC doesn't seem to have Bluetooth. Plug in a Bluetooth adapter, then look again.</Title><button className="button primary" onClick={again}>Look again</button></>
    );
    case 'none': return (
      <>
        <Title title="No cubes found">Turn any side to wake your cube up, and keep it close to your computer. If your phone is connected to it, disconnect it there first.</Title>
        <button className="button primary" onClick={again}>Look again</button>
      </>
    );
    case 'failed': return (
      <>
        <Title title="Couldn't connect">
          {problem === 'unsupported' ? 'This cube isn\'t a GAN i4, so CubeForge can\'t read it yet.' : 'Turn any side of your cube to wake it up, then try again.'}
        </Title>
        <div className="buttons"><button className="button primary" onClick={connect}>Try again</button><button className="button" onClick={again}>Back</button></div>
      </>
    );
    default: return (
      <>
        <Title title="Connect your cube">Turn any side to wake it up. It shows up here when CubeForge finds it.</Title>
        {found.map((f) => (
          <div key={f.address} className="found">
            <div>{f.name}{found.filter((x) => x.name === f.name).length > 1 && <small>{f.address}</small>}</div>
            <button className="button small primary" onClick={() => void smartCube.connect(f)}>Connect</button>
          </div>
        ))}
        <p className="note">Still looking…</p>
        <p className="note works-with">Works with the GAN i4. Older GAN cubes may show up here but won't connect.</p>
      </>
    );
  }
}

type Choice = 'startOnTurn' | 'skipScramble' | 'anyHold' | 'autoNext' | 'recenterAfter';

function Choices() {
  const settings = useApp((s) => s.settings);
  const [go, next] = [useKeyName('go'), useKeyName('next')];
  const choice = (key: Choice, title: string, options: [value: boolean, label: string][], tip: string, note?: string) => (
    <div className="choice">
      <b>{title}<TipButton className="info" tip={tip} aria-label={`About ${title.toLowerCase()}`}>i</TipButton></b>
      <Segments<'yes' | 'no'> value={settings[key] ? 'yes' : 'no'} options={options.map(([value, label]) => [value ? 'yes' : 'no', label])}
        onChange={(v) => changeSettings({ [key]: v === 'yes' } satisfies Partial<Settings>)} />
      {note && <p>{note}</p>}
    </div>
  );
  return (
    <>
      {choice('startOnTurn', 'Timer starts', [[true, 'On my first turn'], [false, `With ${go}`]],
        `Your first turn can start the timer, or you can hold ${go} and let go like a normal timer. It stops by itself when your cube is solved.`)}
      {choice('skipScramble', 'Scrambling', [[false, 'I scramble it'], [true, 'Skip it']],
        'Scramble your real cube by following the moves, or skip that and have F2L, OLL and PLL cases appear on screen. If you skip, your real cube won\'t match the screen, so watch the screen.')}
      {choice('anyHold', 'Scramble with', [[true, 'Any color on top'], [false, `${settings.top} on top`]],
        `For the Solve page.\nAny color on top: hold your cube however you like. The app works it out from your first turns.\n${settings.top} on top: always scramble with ${howHeld(settings)}.`,
        settings.anyHold ? undefined : `With ${settings.front.toLowerCase()} in front.`)}
      {settings.skipScramble && choice('autoNext', 'Next case', [[false, 'Manually'], [true, 'Automatically']],
        `Manually: press ${next} when you're ready for the next case.\nAutomatically: the next case appears as soon as you solve this one.`)}
      {choice('recenterAfter', 'Recenter', [[false, 'Manually'], [true, 'After each solve']],
        'The cube on screen can slowly drift from how you\'re holding yours. Recentering lines them up again.' + (settings.anyHold ? ' On the Solve page, every scramble does that by itself.' : ''),
        settings.recenterAfter ? `End with ${howHeld(settings).replace(' and', ',')}.` : undefined)}
    </>
  );
}
