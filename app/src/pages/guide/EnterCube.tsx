import { type ReactNode, type RefObject, useEffect, useEffectEvent, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { plural } from '../../algorithms/words.ts';
import { type Problem, stateOf, type Verdict } from '../../beginner/entry/checking.ts';
import { type ColorEntry, type EntryStatus, SIDES, squaresOf } from '../../beginner/entry/ColorEntry.ts';
import { GuideStage } from '../../components/GuideStage.tsx';
import { Icon } from '../../components/Icon.tsx';
import { MouseIcon } from '../../components/MouseIcon.tsx';
import { isPopupOpen, Menu } from '../../components/Popup.tsx';
import { whiteOn } from '../../cube/alike.ts';
import { type ColorWords, listed } from '../../cube/colorNames.ts';
import { type Color, COLORS } from '../../cube/colors.ts';
import { applyMoves, type CubeState } from '../../cube/cube.ts';
import type { CubeView } from '../../cube3d/CubeView.ts';
import { colorVariable } from '../../cube3d/look.ts';
import { NO_MARKS } from '../../cube3d/marks/marks.ts';
import type { MarksLayer } from '../../cube3d/marks/MarksLayer.ts';
import { setReplaying } from '../../keys/keyboard.ts';
import { stickerColors, useColorWords, useStickerColors } from '../../state/appearance.ts';

const colorOf = (color: Color) => `var(${colorVariable(color)})`;
/** Text on a sticker is white where that's easy to read, and black everywhere else. */
const EASY = 4.5;
const onColor = (color: Color) => (whiteOn(stickerColors()[color]) >= EASY ? 'var(--mark-line)' : 'var(--mark-edge)');
const low = (words: ColorWords, color: Color) => words[color].name.toLowerCase();
/** Like "red, green and blue". */

interface Props { entry: ColorEntry; onCancel: () => void; onSolve: (state: CubeState) => void }

/** Entering the colors of a real cube, one side after the other. */
export function EnterCube({ entry, onCancel, onSolve }: Props) {
  const status = useSyncExternalStore(entry.subscribe, () => entry.status);
  const words = useColorWords();
  useStickerColors();
  const box = useRef<HTMLDivElement>(null);
  // Nothing can be turned here, and the letters are colors.
  useLayoutEffect(() => {
    setReplaying(true);
    return () => setReplaying(false);
  }, []);

  const onKey = useEffectEvent((e: KeyboardEvent) => {
    if (isPopupOpen() || e.ctrlKey || e.metaKey || e.altKey) return;
    const color = COLORS.find((c) => words[c].name[words[c].key].toLowerCase() === e.key.toLowerCase());
    if (e.key === 'Escape') onCancel();
    else if (e.key === 'Backspace') void entry.back();
    else if (e.key === 'Enter') {
      if (e.repeat) return;
      box.current?.querySelector<HTMLButtonElement>('.go-on .primary:not(:disabled)')?.click();
    } else if (color && status.at === 'fill') void entry.fill(color);
    else return;
    e.preventDefault();
  });
  useEffect(() => {
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const { side, at, isBack, verdict } = status;
  const title = at === 'end' ? 'Hold your cube like this' : at === 'hold' ? (side && !isBack ? 'Do this with your cube' : 'Hold your cube like this') : 'Keep holding it like this';
  return (
    <main className="main">
      <Header words={words} />
      <div className="with-side-panel enter-cube" ref={box}>
        <div className="panel">
          <EntryCube status={status} title={title} />
          <div className="small-sides">
            {SIDES.map((s, i) => (
              <button key={s.color} className={i === side && at !== 'end' ? 'now' : ''} disabled={i > side && entry.missing(i, status) === 8 && at !== 'end'} aria-label={`${words[s.color].name} side`} onClick={() => void entry.goTo(i)}>
                <SmallSide status={status} side={i} />
              </button>
            ))}
          </div>
        </div>
        <div className="panel enter-panel">
          {at === 'end' ? <Result verdict={verdict!} entry={entry} words={words} onSolve={onSolve} />
            : at === 'hold' ? <HowToHold status={status} entry={entry} words={words} /> : <Fill status={status} entry={entry} words={words} />}
          <footer>
            <button className="button small quiet" onClick={onCancel}>Cancel</button>
            {at !== 'end' && <button className="button small quiet" onClick={() => entry.startOver()}>Start over</button>}
          </footer>
        </div>
      </div>
    </main>
  );
}

function Header({ words }: { words: ColorWords }) {
  const [open, setOpen] = useState(false);
  const [wasOpen, setWasOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  return (
    <header className="header">
      <h1>Your cube</h1>
      <p>Enter its colors</p>
      <div className="tools">
        <button ref={button} className={`button ${wasOpen ? '' : 'look-here'}`} onClick={() => { setOpen(!open); setWasOpen(true); }}><span className="with-icon"><Icon name="question" size={18} />Tips</span></button>
      </div>
      {open && (
        <Menu opener={button} side="below" width={350} label="Entering your cube" className="entry-tips" onClose={() => setOpen(false)}>
          <h3>Entering your cube</h3>
          <div className="shortcuts">
            <kbd className="letters">{COLORS.map((c) => words[c].name[words[c].key].toUpperCase()).join(' ')}</kbd>
            <span>{COLORS.every((c) => words[c].key === 0) ? 'A color, by its first letter' : 'A color, by the letter with the line under it'}</span>
            <kbd>Enter</kbd><span>Next page</span>
            <kbd>Backspace</kbd><span>Take the last color back</span>
          </div>
          <div className="mouse-tips">
            <MouseIcon part="left" /><span>Click a square to choose it</span>
            <MouseIcon part="twice" /><span>Click it again to go through the colors</span>
            <MouseIcon part="right" /><span>Right click it to let go of it</span>
          </div>
          <p className="note">Squares with a dot are filled in for you, because they can only have that color.</p>
        </Menu>
      )}
    </header>
  );
}

const ColorName = ({ color, words }: { color: Color; words: ColorWords }) => <b className="color-name" style={{ background: colorOf(color), color: onColor(color) }}>{low(words, color)}</b>;

function SmallSide({ status, side }: { status: EntryStatus; side: number }) {
  return (
    <span className="small-side">
      {squaresOf(SIDES[side]).map((i) => { const color = status.seen[i]; return <i key={i} className={status.verdict?.marked.includes(i) ? 'wrong' : ''} style={color ? { background: colorOf(color) } : undefined} />; })}
    </span>
  );
}

function HowToHold({ status: { side, isBack }, entry, words }: { status: EntryStatus; entry: ColorEntry; words: ColorWords }) {
  const { color, top, title } = SIDES[side];
  return (
    <>
      <div className="ask">
        <small>Side {side + 1} of 6</small>
        <h2>{isBack ? `Go back to ${low(words, color)}: ${low(words, top)} is on top` : side ? title : `${words[color].name} faces you, ${low(words, top)} is on top`}</h2>
        <p>{isBack ? 'A few squares are still missing there.' : side ? 'Turn your cube along with the one on screen.' : 'Look at the stickers in the middle of each side. They never move, so they show how you hold it.'}</p>
      </div>
      <div className="faces-you">
        <div>
          <span className="top-color" style={{ background: colorOf(top), color: onColor(top) }}>{words[top].name} on top</span>
          <span className="small-side">{Array.from({ length: 9 }, (_, i) => <i key={i} style={i === 4 ? { background: colorOf(color) } : undefined} />)}</span>
        </div>
        <p>The middle sticker facing you is <ColorName color={color} words={words} />, and the one on top is <ColorName color={top} words={words} />.</p>
      </div>
      <div className="go-on"><button className="button primary" onClick={() => void entry.holds()}>Yes, {low(words, color)} faces me</button></div>
    </>
  );
}

function Fill({ status, entry, words }: { status: EntryStatus; entry: ColorEntry; words: ColorWords }) {
  const { side, square, seen, typed, isOdd, isAlone, verdict } = status;
  const { top } = SIDES[side];
  const squares = squaresOf(SIDES[side]);
  const missing = entry.missing(side, status);
  const byItself = squares.filter((i) => !typed[i] && seen[i]).length;
  const isAll = seen.every(Boolean);
  const [title, text] = isOdd ? ['Something doesn’t fit', 'One color is wrong, or a side was held differently, so nothing fills in by itself now. Just go on, it gets sorted out at the end.']
    : byItself === 8 ? ['Does it look the same?', 'You’re done early. This side can only look like this, so it’s filled in already.']
      : byItself ? [missing ? 'What about the rest?' : 'Does it look the same?', 'The squares with a dot can only have that color, so they’re filled in already.']
        : ['What colors do you see?', `${isAlone ? 'From now on you enter every square yourself. ' : ''}Pick them on the right, row by row, or type their first letters. The pulsing square gets the color.`];
  const now = square === null ? null : seen[squares[square]];
  return (
    <>
      <div className="ask filling"><small>Side {side + 1} of 6</small><h2>{title}</h2><p>{text}</p></div>
      <div className="pick">
        <div className="big-side">
          <span className="top-color" style={{ background: colorOf(top), color: onColor(top) }}>{words[top].name} is on top</span>
          <div>
            {squares.map((i, k) => {
              const color = seen[i];
              return (
                <button key={i} disabled={k === 4} className={`${verdict?.marked.includes(i) ? 'wrong' : ''} ${k === square ? 'next' : ''} ${color ? '' : 'empty'} ${color && !typed[i] ? 'by-itself' : ''}`}
                  style={color ? { background: colorOf(color) } : undefined} aria-label={`Row ${Math.floor(k / 3) + 1}, sticker ${(k % 3) + 1}${color ? `: ${low(words, color)}` : ''}`}
                  onClick={() => void entry.tap(k)} onContextMenu={(e) => { e.preventDefault(); if (k === square) void entry.letGo(); }} />
              );
            })}
          </div>
        </div>
        <div className={`palette ${square === null ? 'resting' : ''}`} role="group" aria-label="Colors, for the square that pulses">
          {COLORS.map((c) => {
            const { name, key } = words[c];
            return (
              <button key={c} className={name.length > 7 && !name.includes(' ') ? 'long' : ''} disabled={square === null} aria-pressed={c === now} onClick={() => void entry.fill(c)}>
                <i style={{ background: colorOf(c) }} /><span>{name.slice(0, key)}<u>{name[key]}</u>{name.slice(key + 1)}</span>
              </button>
            );
          })}
        </div>
      </div>
      <div className="go-on">
        <button className="button primary" disabled={missing > 0} onClick={() => void entry.next()}>{side === 5 && isAll && byItself ? 'Yes, it does' : verdict || (side === 5 && isAll) ? 'Check my cube' : 'Next side'}</button>
        {missing ? <span>{plural(missing, 'sticker')} left</span> : byItself ? <button className="button small quiet" onClick={() => void entry.doesNotMatch()}>It doesn’t match</button> : <span>Wrong color? Click its square.</span>}
      </div>
    </>
  );
}

function said(problem: Problem, words: ColorWords, hasMarks: boolean): [title: string, text: string] {
  const compare = 'Compare the marked stickers with your cube.';
  const kindOf = (piece: readonly Color[]) => `${listed(piece.map((c) => low(words, c)))} ${piece.length === 3 ? 'corner' : 'edge'}`;
  switch (problem.kind) {
    case 'counts': return [problem.counts.length > 2 ? 'Some colors don’t add up' : 'One color is there too often',
      `Every color is on 9 stickers, but you have ${listed(problem.counts.map(([c, n]) => `${n} ${low(words, c)}`))}. ${hasMarks ? compare : 'Go through the sides once more and compare.'}`];
    case 'missing': return [`There is no ${kindOf(problem.piece)}`, compare];
    case 'twice': return [`There are two ${kindOf(problem.piece)}s`, compare];
    case 'many': return ['Some pieces don’t exist', 'Go through the sides once more and compare every sticker with your cube.'];
    case 'impossible': return ['This cube can’t be solved', 'All pieces are there, but one is twisted or two are swapped. Compare the sides once more. If they’re right, your cube came apart once and was put back together wrong. Then it has to be taken apart and put together solved.'];
  }
}

function Result({ verdict, entry, words, onSolve }: { verdict: Verdict; entry: ColorEntry; words: ColorWords; onSolve: (state: CubeState) => void }) {
  const { colors, turned, problem, isSolved, marked } = verdict;
  if (colors) {
    return (
      <>
        <div className="ask">
          <h2>Your cube is ready</h2>
          {turned.length > 0 && <p>The {listed(turned.map((c) => low(words, c)))} side{turned.length > 1 ? 's were' : ' was'} entered turned, so CubeForge turned {turned.length > 1 ? 'them' : 'it'} the right way.</p>}
          <p>Now hold your cube with <ColorName color="Yellow" words={words} /> on top and <ColorName color="Green" words={words} /> facing you, like the one on screen. It should look the same.</p>
        </div>
        <div className="go-on"><button className="button primary" onClick={() => onSolve(stateOf(colors))}>Start solving</button></div>
      </>
    );
  }
  if (isSolved) {
    return (
      <>
        <div className="ask"><h2 className="bad">This cube is solved already</h2><p>Mix it up first, then enter it again.</p></div>
        <div className="go-on"><button className="button primary" onClick={() => entry.startOver()}>Enter it again</button></div>
      </>
    );
  }
  const [title, text] = said(problem!, words, marked.length > 0);
  return (
    <>
      <div className="ask" role="alert"><h2 className="bad">{title}</h2><p>{text}</p></div>
      {marked.length > 0 ? (
        <div className="look-at">
          <b>Look at these sides</b>
          {SIDES.map((s, i) => squaresOf(s).some((k) => marked.includes(k)) && <button key={s.color} className="button" onClick={() => void entry.goTo(i)}><i style={{ background: colorOf(s.color) }} />{words[s.color].name}</button>)}
        </div>
      ) : <div className="go-on"><button className="button primary" onClick={() => void entry.goTo(0)}>Go through the sides</button></div>}
    </>
  );
}

// ---------------------------------------------------------------- the cube on screen

const ANGLES = { usual: { yaw: 30, pitch: 27, distance: 11 }, end: { yaw: 45, pitch: 35.264, distance: 11 } };
/** Showing how to turn the cube, in ms: it rests, the arrow draws itself, the cube turns, rests in its new position, and fades out. */
const SHOW = { rests: 420, arrow: 1150, turns: 1100, twice: 1700, between: 220, stays: 1200, away: 380 };
/** After this long it only shows the arrow, so a forgotten page isn't drawn all the time. In ms. */
const RESTS_AFTER = 30_000;
const hasColor = (sticker: string) => sticker !== 'X';

function EntryCube({ status, title }: { status: EntryStatus; title: string }): ReactNode {
  const view = useRef<CubeView>(null);
  const marks = useRef<MarksLayer>(null);
  const [isAway, setAway] = useState(false);
  const { seen, side, at, isBack } = status;
  const state = stateOf(seen);
  const shows = at === 'hold' && side > 0 && !isBack;
  useLayoutEffect(() => view.current?.setAngle(at === 'end' ? ANGLES.end : ANGLES.usual), [at === 'end']);
  useLayoutEffect(() => {
    if (!shows) view.current?.setState(applyMoves(state, at === 'end' ? [] : SIDES[side].held));
  }, [shows, state, side, at]);
  useEffect(() => (shows ? showTurn(view, marks, state, side, setAway) : undefined), [shows, state, side]);
  return (
    <div className={`entry-cube ${isAway ? 'away' : ''}`}>
      <GuideStage cube={view} marks={marks} shows={hasColor} gray="always"><div className="how">{title}</div></GuideStage>
    </div>
  );
}

/** Turns the cube over and over the way it should be turned. It never jumps or turns back, because that could look like one more turn. */
function showTurn(view: RefObject<CubeView | null>, marks: RefObject<MarksLayer | null>, state: CubeState, side: number, setAway: (away: boolean) => void): () => void {
  const cube = view.current!;
  const { turns } = SIDES[side];
  const start = applyMoves(state, SIDES[side - 1].held);
  let timer: ReturnType<typeof setTimeout>;
  let lap = 0;
  const wait = (work: () => void, ms: number) => { timer = setTimeout(work, ms); };
  const arrow = (i: number | null, isGoing = false) => {
    marks.current?.show(i === null ? NO_MARKS : { ...NO_MARKS, arrow: { move: turns[i], badge: turns[i].includes('2') ? '2×' : '', isGoing, once: 900 }, id: `${lap} ${i}` });
    cube.redrawLayers();
  };
  const since = performance.now();
  const step = (i: number) => {
    arrow(i);
    wait(() => {
      const time = turns[i].includes('2') ? SHOW.twice : SHOW.turns;
      arrow(i, true);
      cube.turn(turns[i], time, () => {
        arrow(null);
        if (i + 1 < turns.length) wait(() => step(i + 1), SHOW.between);
        else wait(() => { setAway(true); wait(begin, SHOW.away); }, SHOW.stays);
      });
    }, SHOW.arrow);
  };
  const begin = () => {
    lap++;
    cube.setState(start);
    setAway(false);
    if (performance.now() - since > RESTS_AFTER || matchMedia('(prefers-reduced-motion: reduce)').matches) arrow(0);
    else wait(() => step(0), SHOW.rests);
  };
  begin();
  return () => {
    clearTimeout(timer);
    setAway(false);
    // Whatever comes next puts its own position on the cube.
    if (view.current) arrow(null);
  };
}
