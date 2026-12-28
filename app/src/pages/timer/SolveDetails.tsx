import { useContext, useLayoutEffect, useRef, useState } from 'react';
import { Segments } from '../../components/controls.tsx';
import { Popup } from '../../components/Popup.tsx';
import { readAlgorithm } from '../../cube/notation.ts';
import type { Solve } from '../../state/history.ts';
import { caseName } from '../../state/recordings.ts';
import { changeSolve, deleteSolve } from '../../state/solves.ts';
import { formatResult, formatTime } from '../../timer/averages.ts';
import { ReviewContext } from './replay/review.ts';
import { ScrambleTiles } from './ScramblePanel.tsx';

const WIDTH = 330;
/** Between the window and the edges of the app. The title bar needs more. */
const BELOW = 14;
const ABOVE = 40;

export const dateText = (at: number) => (at <= 0 ? 'No date' : new Date(at).toLocaleString('en-CA', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }));

/** Like "X-Cross, inspected for 9.40". */
const crossName = ({ type, inspection }: Solve) => type && type + (inspection === undefined ? '' : `, inspected for ${formatTime(inspection)}`);

/** From csTimer it can also be empty, or something else than moves. */
function SavedScramble({ text }: { text: string }) {
  const { moves, unreadable } = readAlgorithm(text);
  if (unreadable === undefined && moves.length) return <ScrambleTiles moves={text.trim().split(/\s+/)} />;
  return <p className="scramble-text">{text.trim() || 'Not recorded'}</p>;
}

/** One solve: when it was, its scramble, a penalty and a note. */
export function SolveDetails({ solve, number, row, onClose, onReview }: { solve: Solve; number: number; row: DOMRect; onClose: () => void; onReview: () => void }) {
  const { clientWidth, clientHeight } = document.documentElement;
  const { open } = useContext(ReviewContext);
  const popup = useRef<HTMLDivElement>(null);
  const [top, setTop] = useState(ABOVE);
  // Next to its row, but always completely in sight.
  useLayoutEffect(() => {
    setTop(Math.max(ABOVE, Math.min(clientHeight - popup.current!.offsetHeight - BELOW, row.top - 70)));
  }, [clientHeight, row]);
  return (
    <Popup ref={popup} className="solve-details" label={`Solve ${number}`} style={{ width: WIDTH, right: clientWidth - row.left + 22, top }} onClose={onClose}>
      <div className="result"><span>{formatResult(solve)}</span><span>Solve {number}</span></div>
      <p className="when">{dateText(solve.at)}{solve.penalty === 'dnf' && `, stopped at ${formatTime(solve.time)}`}</p>
      <b className="label">{(solve.spot && caseName(solve.spot)) || crossName(solve) || 'Scramble'}</b>
      <SavedScramble text={solve.scramble} />
      {solve.isLate && <p className="when">Your cube’s last turn came in late, so this time may be a little too long.</p>}
      <Segments value={solve.penalty} onChange={(penalty) => changeSolve(solve, { penalty })} options={[['', 'OK'], ['+2', '+2'], ['dnf', 'DNF']]} />
      <input className="search" aria-label="Note" placeholder="Add a note" maxLength={300} value={solve.note} onChange={(e) => changeSolve(solve, { note: e.target.value })} />
      {solve.recording && <button className="button small review" onClick={() => { onReview(); onClose(); open(solve, number); }}>Breakdown and replay</button>}
      <div className="ends">
        <button className="button small quiet delete" onClick={() => { deleteSolve(solve); onClose(); }}>Delete solve</button>
        <button className="button small" onClick={onClose}>Done</button>
      </div>
    </Popup>
  );
}
