import { type RefObject, useRef } from 'react';
import type { Move } from '../cube/notation.ts';
import type { CubeView } from '../cube3d/CubeView.ts';
import { useKeyboard } from '../keys/keyboard.ts';
import { keysFor } from '../keys/keys.ts';
import type { Fill } from '../playback/Player.ts';
import { useApp } from '../state/appStore.ts';
import { useTileFill } from './useTileFill.ts';

interface Props {
  cube: RefObject<CubeView | null>;
  moves: readonly Move[];
  groups: readonly { name: string; from: number; to: number }[];
  /** So many are done or on their way. */
  step: number;
  /** The one with the ring: what's next, or what is turning now. */
  next: number;
  isHalf: boolean;
  isWrong: boolean;
  goal: number | null;
  fill: Fill | null;
  onClick: (number: number) => void;
}
/** From here on the tiles are a little smaller, so that they stay on one line. */
const MANY = 13;

/** Turns in groups with a name, like "Line it up" and "Then this algorithm". */
export function GuideTiles({ cube, moves, groups, step, next, isHalf, isWrong, goal, fill, onClick }: Props) {
  const keys = useApp((s) => s.settings.keys);
  const typing = useKeyboard();
  const box = useRef<HTMLDivElement>(null);
  useTileFill(box, cube, fill);
  const classFor = (number: number) => {
    if (number === step + 1 && isWrong) return 'bad';
    const state = number === fill?.tile ? 'fills' : number === step ? 'now' : number === goal ? 'to' : number < step ? 'done' : number === next && isHalf ? 'half' : '';
    return number === next ? `${state} next` : state;
  };
  return (
    <div ref={box} className={`guide-tiles ${moves.length > MANY ? 'many' : ''}`}>
      {groups.map(({ name, from, to }) => (
        <div key={from}>
          <small>{name}</small>
          <div className={`tiles ${typing ? 'with-keys' : ''}`}>
            {moves.slice(from, to).map((move, i) => {
              const number = from + i + 1;
              return (
                <button key={number} data-number={number} className={`tile ${classFor(number)}`} title={number === step ? 'Undo this turn' : number < step ? 'Go back to this turn' : 'Go to this turn'}
                  onClick={() => onClick(number)}>
                  {move}{typing && <small>{keysFor(keys, move)}</small>}
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
