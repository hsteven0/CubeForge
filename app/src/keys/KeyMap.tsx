import './keys.css';
import { FACES } from '../cube/geometry.ts';
import { sideColors } from '../cube/colors.ts';
import { writeMove } from '../cube/notation.ts';
import { colorVariable } from '../cube3d/look.ts';
import { useApp } from '../state/appStore.ts';
import { idOf, isTurn, keyName } from './keys.ts';
import { usePressed } from './keyboard.ts';

const letters = (text: string) => [...text].map((l) => `Key${l}`);
const ROWS = [[...letters('QWERTYUIOP'), 'BracketLeft'], [...letters('ASDFGHJKL'), 'Semicolon', 'Quote'], [...letters('ZXCVBNM'), 'Comma', 'Period', 'Slash']];

/** The three rows of letters, with what each key turns and the color of that side. */
export function KeyMap() {
  const { keys, top, front, wide } = useApp((s) => s.settings);
  const pressed = usePressed();
  const colors = sideColors(top, front);
  return (
    <div className="key-map">
      {ROWS.map((row, i) => (
        <div key={i} className={`row-${i}`}>
          {row.map((code) => {
            const id = idOf(keys, code);
            const turn = id && isTurn(id) ? writeMove(id, wide) : null;
            const side = turn && FACES.split('').find((f) => f === turn[0].toUpperCase()) as keyof typeof colors | undefined;
            return (
              <span key={code} className={`cap ${turn ? '' : 'free'} ${turn && pressed.has(code) ? 'hit' : ''}`}>
                {keyName(code)}
                {turn && <b className={turn.length > 2 ? 'long' : ''}>{turn}</b>}
                {side && <i style={{ background: `var(${colorVariable(colors[side])})` }} />}
              </span>
            );
          })}
        </div>
      ))}
    </div>
  );
}
