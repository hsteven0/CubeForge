import { type ReactNode, type RefObject, useRef } from 'react';
import type { CubeView } from '../cube3d/CubeView.ts';
import type { Move } from '../cube/notation.ts';
import { writeMove } from '../cube/notation.ts';
import { isForButton, readKey, useKeyboard } from '../keys/keyboard.ts';
import { type ActionKey, keysFor } from '../keys/keys.ts';
import type { PlayerStatus } from '../playback/Player.ts';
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

/** Tiles of an algorithm that follow along. Clicking one goes there. */
export function MoveTiles({ cube, moves, status: { step, goal, back, half, fill }, act, movesHidden = false }: Props & { cube: RefObject<CubeView | null>; moves: readonly Move[]; movesHidden?: boolean }) {
  const { wide, keys } = useApp((s) => s.settings);
  const typing = useKeyboard();
  const box = useRef<HTMLDivElement>(null);
  useTileFill(box, cube, fill);
  return (
    <div ref={box} className={`tiles ${typing ? 'with-keys' : ''}`}>
      {moves.map((move, i) => {
        const number = i + 1;
        const state = number === step ? 'now' : number === goal ? 'goal' : number < step ? 'done' : number === step + 1 ? (half ? 'half' : back.length ? 'bad' : '') : '';
        const hidden = movesHidden && number > step && number !== goal;
        const hint = number === goal && number !== step ? 'Stopping here' : number === step ? 'Undo this move' : 'Go to this move';
        return (
          <button key={i} data-number={number} className={`tile ${number === fill?.tile ? 'fills' : state} ${hidden ? 'hidden' : ''}`} title={hint} aria-label={hidden ? `Hidden move ${number}` : undefined}
            onClick={act((p) => p.clickMove(number))}>
            {writeMove(move, wide)}{typing && <small>{keysFor(keys, move)}</small>}
          </button>
        );
      })}
    </div>
  );
}

/** Play, pause, step and speed. A replay has a `slider` of its own. */
export function PlayerBar({ status: { step, length, playing, back, followed, held }, act, fromMemory = false, slider }: Props & { fromMemory?: boolean; slider?: ReactNode }) {
  const speed = useApp((s) => s.settings.speed);
  return (
    <div className="player">
      <button className="icon-button" aria-label="Back to start" title="Back to start" disabled={!step} onClick={act((p) => p.rewind())}><Icon name="rewind" /></button>
      <button className="icon-button" aria-label="Undo one move" title="Undo one move" disabled={!step} onClick={act((p) => p.stepBy(-1))}><Icon name="back" /></button>
      <button className="icon-button play" onClick={act((p) => p.togglePlay())}>
        <Icon name={playing ? 'pause' : 'play'} />{playing ? 'Pause' : step >= length && !held ? 'Play again' : 'Play'}
      </button>
      <button className="icon-button" aria-label="Next move" title="Next move" disabled={step >= length} onClick={act((p) => p.stepBy(1))}><Icon name="forward" /></button>
      {back.length ? <span className="position bad">Undo {back.slice(0, 2).join(' ')}{back.length > 2 && ' …'}</span>
        : followed && fromMemory ? <span className="position good">You got it!</span>
          : <span className="position">Move {step} of {length}</span>}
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
