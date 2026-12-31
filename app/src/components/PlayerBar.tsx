import { type ReactNode, type RefObject, useRef } from 'react';
import type { CubeView } from '../cube3d/CubeView.ts';
import type { Move } from '../cube/notation.ts';
import { writeMove } from '../cube/notation.ts';
import { isForButton, readKey, useKeyboard } from '../keys/keyboard.ts';
import { type ActionKey, keysFor } from '../keys/keys.ts';
import { nextTile, type PlayerStatus } from '../playback/Player.ts';
import { changeSettings, useApp } from '../state/appStore.ts';
import { SpeedSlider } from './controls.tsx';
import { Icon } from './Icon.tsx';
import { useTileFill } from './useTileFill.ts';

/** Whatever these buttons work on: an algorithm, or the replay of a solve. */
export interface Playable {
  rewind(): void;
  togglePlay(): void;
  stepBy(steps: number): void;
  clickMove(number: number): void;
}

interface Props {
  status: PlayerStatus;
  act: (what: (player: Playable) => void) => () => void;
}

interface TileProps extends Props {
  cube: RefObject<CubeView | null>;
  moves: readonly Move[];
  movesHidden?: boolean;
  /** So many moves come before these, in tiles of their own. */
  after?: number;
  /** Nothing is said when the mouse is over one. */
  isQuiet?: boolean;
  /** The next move has no ring, because something else comes before it. */
  isLater?: boolean;
  /** They only follow a real cube, and can't be clicked. */
  isFollowing?: boolean;
}

/** Tiles of an algorithm that follow along. Clicking one goes there. */
export function MoveTiles({ cube, moves, status, act, movesHidden = false, after = 0, isQuiet = false, isFollowing = false, isLater = false }: TileProps) {
  const { step, goal, back, half, fill } = status;
  const next = isLater ? null : nextTile(status);
  const { wide, keys } = useApp((s) => s.settings);
  const typing = useKeyboard();
  const box = useRef<HTMLDivElement>(null);
  useTileFill(box, cube, fill);
  return (
    <div ref={box} className={`tiles ${typing ? 'with-keys' : ''} ${isFollowing ? 'following' : ''}`}>
      {moves.map((move, i) => {
        const number = after + i + 1;
        const state = number === step ? 'now' : number === goal ? 'goal' : number < step ? 'done' : number === step + 1 ? (half ? 'half' : back.length ? 'bad' : '') : '';
        const hidden = movesHidden && number > step && number !== goal;
        const hint = number === goal && number !== step ? 'Stopping here' : number === step ? 'Undo this move' : 'Go to this move';
        return (
          <button key={i} data-number={number} className={`tile ${number === fill?.tile ? 'fills' : state} ${number === next ? 'next' : ''} ${hidden ? 'hidden' : ''}`} title={isQuiet ? undefined : hint} tabIndex={isFollowing ? -1 : undefined} aria-label={hidden ? `Hidden move ${number}` : undefined}
            onClick={act((p) => p.clickMove(number))}>
            {writeMove(move, wide)}{typing && <small>{keysFor(keys, move)}</small>}
          </button>
        );
      })}
    </div>
  );
}

interface BarProps extends Props {
  fromMemory?: boolean;
  slider?: ReactNode;
  /** Only when some of them turn the whole cube, because those don't count. */
  moves?: readonly Move[];
  /** A real cube can't play along. */
  isOff?: boolean;
}

/** Play, pause, step and speed. A replay has a `slider` of its own. */
export function PlayerBar({ status: { step, length, playing, back, followed, held }, act, fromMemory = false, slider, moves, isOff = false }: BarProps) {
  const count = (n: number) => (moves ? moves.slice(0, n).filter((m) => !'xyz'.includes(m[0])).length : n);
  const speed = useApp((s) => s.settings.speed);
  return (
    <div className="player">
      <button className="icon-button" aria-label="Back to start" title="Back to start" disabled={isOff || !step} onClick={act((p) => p.rewind())}><Icon name="rewind" /></button>
      <button className="icon-button" aria-label="Undo one move" title="Undo one move" disabled={isOff || !step} onClick={act((p) => p.stepBy(-1))}><Icon name="back" /></button>
      <button className="icon-button play" disabled={isOff} onClick={act((p) => p.togglePlay())}>
        <Icon name={playing ? 'pause' : 'play'} />{playing ? 'Pause' : step >= length && !held ? 'Play again' : 'Play'}
      </button>
      <button className="icon-button" aria-label="Next move" title="Next move" disabled={isOff || step >= length} onClick={act((p) => p.stepBy(1))}><Icon name="forward" /></button>
      {back.length ? <span className="position bad">Undo {back.slice(0, 2).join(' ')}{back.length > 2 && ' …'}</span>
        : followed && fromMemory ? <span className="position good">You got it!</span>
          : <span className="position">Move {count(step)} of {count(length)}</span>}
      {slider ?? <SpeedSlider value={speed} onChange={(value) => changeSettings({ speed: value })} />}
    </div>
  );
}

/** What a key does on a page with a player. A button that has the focus keeps Space and Enter, and a slider its arrows. */
export function playerKey(e: KeyboardEvent, actions: Partial<Record<ActionKey, () => void>>): void {
  const id = readKey(e);
  const action = id && actions[id as ActionKey];
  if (!action || (e.target instanceof Element && e.target.matches('input:focus-visible')) || (isForButton(e) && (e.target as Element).matches(':focus-visible'))) return;
  e.preventDefault();
  if (!e.repeat || id === 'next' || id === 'previous') action();
}
