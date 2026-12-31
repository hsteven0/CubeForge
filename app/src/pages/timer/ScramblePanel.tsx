import { Fragment } from 'react';
import { Icon } from '../../components/Icon.tsx';
import type { FollowStatus } from '../../smart/Following.ts';
import type { Scramble } from '../../scramble/ScrambleLine.ts';

interface Props { scramble: Scramble | null; hasPrevious: boolean; problem: string | null; onPrevious: () => void; onNext: () => void; busy: boolean;
  /** Under the cube, in the same panel. */
  below: boolean; waiting?: string | null;
  /** What a smart cube is doing with it. */
  follow?: FollowStatus | null;
  /** The next one was asked for and is still being made. */
  isComing?: boolean }

export function ScramblePanel({ scramble, below, hasPrevious, problem, onPrevious, onNext, busy, waiting, follow, isComing = false }: Props) {
  return (
    <div className={`${below ? 'scramble below' : 'panel scramble'} ${isComing ? 'coming' : ''}`} aria-busy={isComing} inert={busy}>
      <button className="icon-button" aria-label="Previous scramble" title="Previous scramble" disabled={!hasPrevious} onClick={onPrevious}><Icon name="back" /></button>
      {scramble && follow
        ? <FollowedTiles follow={follow} />
        : scramble
        ? <ScrambleTiles moves={scramble.moves} />
        : <div className="tiles small"><span className="waiting">{problem ? `Couldn't make a scramble. ${problem}` : waiting ?? 'Making a scramble…'}</span></div>}
      <button className="icon-button" aria-label="Next scramble" title="Next scramble" onClick={onNext}><Icon name="forward" /></button>
    </div>
  );
}

/** The tiles while a smart cube follows them: a ring around the next move, the last one that is done in the accent color, and the red ones lead back. */
export function FollowedTiles({ follow: { mode, moves, tiles, last, back, skipped } }: { follow: FollowStatus }) {
  if (skipped) return <div className="tiles small"><span className="waiting">No scramble needed</span></div>;
  if (mode === 'making') return <div className="tiles small"><span className="waiting">Making a scramble…</span></div>;
  if (back.length) {
    return <div className="tiles small" aria-label={`To get back: ${back.join(' ')}`}>{back.map((m, i) => <span key={i} className={`tile ${i ? 'bad-later' : 'bad'}`}>{m}</span>)}</div>;
  }
  if (mode !== 'scramble') return <ScrambleTiles moves={moves} states={moves.map(() => 'ok')} />;
  const next = tiles.findIndex((t) => t === 'now' || t === 'half');
  return <ScrambleTiles moves={moves} states={tiles.map((t, i) => `${i === last ? 'now' : t === 'now' ? '' : t} ${i === next ? 'next' : ''}`)} />;
}

/** Long scrambles get two even lines in a narrow window. */
export function ScrambleTiles({ moves, states }: { moves: readonly string[]; states?: readonly string[] }) {
  const size = moves.length > 16 ? 'two-lines' : moves.length > 14 ? 'tight' : '';
  return (
    <div className={`tiles small ${size}`} aria-label={`Scramble: ${moves.join(' ')}`}>
      {moves.map((move, i) => (
        <Fragment key={i}>
          {size === 'two-lines' && i === Math.ceil(moves.length / 2) && <i className="line-break" />}
          <span className={`tile ${states?.[i] ?? ''}`}>{move}</span>
        </Fragment>
      ))}
    </div>
  );
}
