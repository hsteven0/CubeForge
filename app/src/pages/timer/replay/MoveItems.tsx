import type { Item } from '../../../smart/breakdown/breakdown.ts';

interface Props {
  items: readonly Item[];
  /** Like in a player: the class and what a click does. Without it they are only to look at. */
  tileFor?: (number: number) => { className: string; title: string; onClick: () => void };
}

const TURNED = 'Turned the whole cube. Not counted as a move';
const RECOVERED = 'This one got lost on the way and was recovered';

/** Moves the way the hands saw them. Rotations are only outlined. */
export function MoveItems({ items, tileFor }: Props) {
  return (
    <div className="tiles">
      {items.map((item, i) => {
        if (item.kind === 'rotation') return <span key={i} className="tile rotation" title={TURNED}>{item.move}</span>;
        const recovered = item.recovered ? 'recovered' : '';
        if (!tileFor) return <span key={i} className={`tile ${recovered}`} title={item.recovered ? RECOVERED : undefined}>{item.move}</span>;
        const { className, title, onClick } = tileFor(item.number);
        return <button key={i} className={`tile ${className} ${recovered}`} title={item.recovered ? `${title}. ${RECOVERED}` : title} onClick={onClick}>{item.move}</button>;
      })}
    </div>
  );
}
