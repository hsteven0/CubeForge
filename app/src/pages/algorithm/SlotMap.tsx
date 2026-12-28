import { type Slot, SLOT_NAMES } from '../../cases/cases.ts';

const LAYOUT: (Slot | null)[] = ['BL', null, 'BR', null, null, null, 'FL', null, 'FR'];

interface GridProps {
  label: string;
  chosen: readonly Slot[];
  /** Slots that were picked at random. They get an outline. */
  random?: readonly Slot[];
  onPick: (slot: Slot) => void;
}

/** The four slots seen from above, with the front of the cube at the bottom. */
export function SlotGrid({ label, chosen, random = [], onPick }: GridProps) {
  return (
    <div className="slots" role="group" aria-label={label}>
      {LAYOUT.map((s, i) => (s
        ? <button key={s} className={random.includes(s) ? 'random' : undefined} aria-pressed={chosen.includes(s)} aria-label={SLOT_NAMES[s]} title={SLOT_NAMES[s]}
            onClick={() => onPick(s)}>{s}</button>
        : <i key={i} />))}
    </div>
  );
}

/** On top of the cube, with a title. */
export function SlotMap({ title, about, chosen, onPick }: { title: string; about: string; chosen: readonly Slot[]; onPick: (slot: Slot) => void }) {
  return (
    <div className="slot-map">
      <b>{title}</b>
      <p>{about}</p>
      <SlotGrid label={title} chosen={chosen} onPick={onPick} />
    </div>
  );
}
