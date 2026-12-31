import { useState } from 'react';
import { plural } from '../../algorithms/words.ts';
import { Icon } from '../../components/Icon.tsx';

interface Props {
  /** How many turns were made since the scramble. */
  turns: number;
  isOpen: boolean;
  /** It opened by itself. */
  isStuck: boolean;
  isLooking: boolean;
  problem: string | null;
  onOpen: (isOpen: boolean) => void;
  onBack: () => void;
  onSolve: () => void;
}

/** What someone tried, in the corner of the cube: a small pill that counts, and that stretches into a bar with two ways out. */
export function WaysOut({ turns, isOpen, isStuck, isLooking, problem, onOpen, onBack, onSolve }: Props) {
  // It only stretches when it opens now, and not when the page comes back.
  const [wasOpen, setWasOpen] = useState(isOpen);
  const [stretches, setStretches] = useState(false);
  if (wasOpen !== isOpen) {
    setWasOpen(isOpen);
    setStretches(isOpen);
  }
  const text = problem ? 'That didn’t work' : isLooking ? 'Working it out…' : isOpen && isStuck ? 'Stuck?' : plural(turns, 'turn');
  if (!isOpen) return <button className="ways-out" aria-expanded="false" onClick={() => onOpen(true)}><i />{text}</button>;
  return (
    <div className={`ways-out open ${stretches ? 'stretches' : ''}`} role="status">
      <b><i />{text}</b>
      <button className="way" disabled={isLooking} onClick={onBack}><Icon name="rewind" size={13} />Back to the scramble</button>
      <button className="way" disabled={isLooking} onClick={onSolve}><Icon name="forward" size={13} />Solve from here</button>
      <button className="close" aria-label="Close" onClick={() => onOpen(false)}>×</button>
    </div>
  );
}
