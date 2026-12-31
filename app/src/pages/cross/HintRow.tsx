import { type ReactNode, type Ref, useImperativeHandle, useRef, useState } from 'react';
import { TURN_TO } from '../../cross/holding.ts';
import type { SolutionList } from '../../cross/list.ts';
import { colorVariable } from '../../cube3d/look.ts';
import type { PieceName } from '../../smart/breakdown/goesIn.ts';
import { Hold } from './Hold.tsx';
import { type Colors, colorOf, movesText } from './words.ts';

/** The one that lets the pieces to start with glow. */
export const WHERE_TO_START = 1;

/** Without the ring, because someone may have used the key for a hint. */
const QUIETLY = { preventScroll: true, focusVisible: false } as FocusOptions;

interface Props {
  list: SolutionList;
  /** The pieces to start with. */
  first: readonly PieceName[];
  colors: Colors;
  open: readonly boolean[];
  onOpen: (number: number, isOpen: boolean) => void;
  onShow: () => void;
  ref: Ref<{ next: () => void }>;
}

/** From a small hint to the whole solution, on one line. Each one opens by itself, so nobody sees more than they asked for. */
export function HintRow({ list, first, colors, open, onOpen, onShow, ref }: Props) {
  const { moves, front } = list.solutions[0];
  const row = useRef<HTMLDivElement>(null);
  /** Only a hint that was opened just now lights up for a moment. */
  const [isNew, setIsNew] = useState<number | null>(null);
  const later = moves.slice(1, 3);
  const hints: { name: ReactNode; text: ReactNode }[] = [
    { name: 'Moves', text: movesText(list.shortest, moves.length) },
    { name: front && open[WHERE_TO_START] ? <Hold colors={colors} front={front} /> : 'Where to start', text: <Start pieces={first} colors={colors} /> },
    { name: 'First turn', text: <>{front > 0 && <i>{TURN_TO[front]}</i>} {moves[0]}</> },
    ...(later.length ? [{ name: later.length > 1 ? 'Turns 2 and 3' : 'Turn 2', text: later.join(' ') }] : []),
  ];
  const toggle = (number: number, isOpen: boolean) => {
    setIsNew(isOpen ? number : null);
    onOpen(number, isOpen);
    row.current?.querySelectorAll<HTMLElement>('button')[number].focus(QUIETLY);
  };
  useImperativeHandle(ref, () => ({
    next: () => {
      const closed = hints.findIndex((_, i) => !open[i]);
      if (closed >= 0) toggle(closed, true);
    },
  }));
  return (
    <div ref={row} className={`hint-row ${hints.length < 4 ? 'short' : ''}`}>
      {hints.map(({ name, text }, i) => (
        <button key={i} className={open[i] ? `open ${isNew === i ? 'new' : ''}` : ''} aria-expanded={Boolean(open[i])} onClick={() => toggle(i, !open[i])}>
          <small>{name}</small><b>{open[i] ? text : '?'}</b>
        </button>
      ))}
      <button className="everything" aria-label="Show solution" onClick={onShow}><small>Everything</small><b>Show solution</b></button>
    </div>
  );
}

/** A single piece has its colors here. The others only glow. */
function Start({ pieces, colors }: { pieces: readonly PieceName[]; colors: Colors }) {
  if (pieces.length !== 1) return 'Glowing now';
  const sides = [...pieces[0]].sort((a, b) => Number(b === 'D') - Number(a === 'D')).map((side) => colorOf(colors, side));
  return <><span className="piece" role="img" aria-label={sides.map((c) => colors.words[c].name.toLowerCase()).join(' and ')}>{sides.map((c) => <i key={c} style={{ background: `var(${colorVariable(c)})` }} />)}</span>glowing</>;
}
