import type { Ref } from 'react';
import type { Item } from '../../../smart/breakdown/breakdown.ts';

interface Props {
  items: readonly Item[];
  ref?: Ref<HTMLDivElement>;
  /** Like in a player: the class and what a click does. Without it they are only to look at. */
  tileFor?: (number: number) => { className: string; title: string; onClick: () => void };
}

const TURNED = 'Turned the whole cube. Not counted as a move';
const RECOVERED = 'This one got lost on the way and was recovered';

/** Moves the way the hands saw them. Rotations are only outlined. */
export function MoveItems({ items, ref, tileFor }: Props) {
  return (
    <div ref={ref} className="tiles">
      {items.map((item, i) => {
        if (item.kind === 'rotation') return <span key={i} className="tile rotation" title={TURNED}>{item.move}</span>;
        const recovered = item.recovered ? 'recovered' : '';
        if (!tileFor) return <span key={i} className={`tile ${recovered}`} title={item.recovered ? RECOVERED : undefined}>{item.move}</span>;
        const { className, title, onClick } = tileFor(item.number);
        return <button key={i} data-number={item.number} className={`tile ${className} ${recovered}`} title={item.recovered ? `${title}. ${RECOVERED}` : title} onClick={onClick}>{item.move}</button>;
      })}
    </div>
  );
}
