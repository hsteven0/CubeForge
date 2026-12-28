import './replay.css';
import { type ReactNode, useContext, useEffect, useRef } from 'react';
import { plural } from '../../../algorithms/words.ts';
import type { Breakdown, Card } from '../../../smart/breakdown/breakdown.ts';
import type { Group } from '../../../smart/breakdown/split.ts';
import type { Solve } from '../../../state/history.ts';
import { useRecording } from '../../../state/recordings.ts';
import { formatTime, toHundredths } from '../../../timer/averages.ts';
import { MoveItems } from './MoveItems.tsx';
import { ReviewContext } from './review.ts';

const GROUPS: [Group, string][] = [['cross', 'Cross'], ['f2l', 'F2L'], ['oll', 'OLL'], ['pll', 'PLL']];
/** A part of the bar is never narrower than this many seconds, so its time fits. */
const NARROWEST = 2.9;

const lengthOf = ({ start, end }: Pick<Card, 'start' | 'end'>) => end - start;
const speedOf = (moves: number, ms: number, digits: number) => (ms > 0 && moves ? (moves / (ms / 1000)).toFixed(digits) : '–');

/** How a solve broke down: its times, its steps and their moves. */
export function BreakdownPanel({ solve, about }: { solve: Solve; about?: ReactNode }) {
  const loaded = useRecording(solve);
  return (
    <div className="scroll breakdown">
      {about}
      {loaded.state === 'ready' && <Steps solve={solve} recording={loaded.recording} breakdown={loaded.breakdown} />}
      {loaded.state === 'missing' && <Message title="No recording">There is no recording of this solve any more. Its time and scramble are still there.</Message>}
      {loaded.state === 'damaged' && <Message title="The recording is damaged">So it can’t be shown. The solve itself, with its time and scramble, is fine.</Message>}
    </div>
  );
}

export const Message = ({ title, children }: { title: string; children: ReactNode }) => <div className="no-times"><b>{title}</b>{children}</div>;

function whyText({ why, cards }: Breakdown): string | null {
  switch (why) {
    case 'other-method': return 'This solve doesn’t follow Cross, F2L, OLL and PLL, so it isn’t split into steps.';
    case 'not-solved': return 'The timer was stopped before the cube was solved, so this solve isn’t split into steps.';
    case 'incomplete': return `Some turns never arrived, because the connection dropped or they got lost on the way. ${
      cards.length > 1 ? 'Only the steps before that are certain' : 'So nobody can say which steps these moves belong to'}, and it can’t be replayed.`;
    default: return null;
  }
}

function lastLine({ why, recovered }: Breakdown): string | null {
  if (recovered) return `${plural(recovered, 'move')} got lost on the way and had to be recovered. ${recovered === 1 ? 'Its exact time isn’t' : 'Their exact times aren’t'} known.`;
  return why === 'incomplete' ? null : 'Every move was recorded, none had to be recovered.';
}

function Steps({ solve, recording, breakdown }: { solve: Solve } & Pick<Parameters<typeof useReplayOf>[0], 'recording' | 'breakdown'>) {
  const { cards, moves, why } = breakdown;
  const { canReplay, lit, go, play } = useReplayOf({ solve, recording, breakdown });
  const reason = whyText(breakdown);
  const last = lastLine(breakdown);
  const groups = GROUPS.flatMap(([group, name]) => {
    const here = cards.filter((c) => c.group === group);
    return here.length ? [{ name, first: cards.indexOf(here[0]), cards: here, time: here.reduce((sum, c) => sum + lengthOf(c), 0), isSkipped: here.every((c) => !c.moves) }] : [];
  });
  return (
    <>
      <div className="totals">
        <span>Time<b>{formatTime(solve.time)}</b></span>
        <span>Moves<b>{moves}{why === 'incomplete' && '+'}</b></span>
        <span>Turns/sec<b>{why === 'incomplete' ? '–' : speedOf(moves, solve.time, 2)}</b></span>
      </div>
      {groups.length > 1 && (
        <div className="bar">
          {groups.map(({ name, first, cards: here, time, isSkipped }) => (
            <button key={name} title={`Go to the start of ${name}`} disabled={!canReplay || isSkipped} aria-current={(lit !== null && here.includes(cards[lit])) || undefined}
              style={{ flex: Math.max(time / 1000, NARROWEST) }} onClick={() => go(first)}>
              {name}<b>{isSkipped ? 'skipped' : formatTime(toHundredths(time))}</b>
            </button>
          ))}
        </div>
      )}
      {canReplay && <p className="replay-button"><button className="button primary" onClick={play}>Replay solve</button></p>}
      {reason && <p className="why">{reason}</p>}
      {cards.map((card, i) => <StepCard key={i} card={card} hasAll={why !== 'incomplete' || i < cards.length - 1} isLit={i === lit} onClick={canReplay && card.moves ? () => go(i) : undefined} />)}
      {last && <div className="last-line">{last}</div>}
    </>
  );
}

/** Without all of its turns nobody knows how fast it was. */
function StepCard({ card, hasAll, isLit, onClick }: { card: Card; hasAll: boolean; isLit: boolean; onClick?: () => void }) {
  const { name, about, items, moves, isAbout, skipped } = card;
  const time = lengthOf(card);
  const box = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (isLit) box.current?.scrollIntoView({ block: 'nearest' });
  }, [isLit]);
  return (
    <button ref={box} className="step" disabled={!onClick} aria-current={isLit || undefined} title={onClick && 'Go to the start of this step'} onClick={onClick}>
      <span className="step-head">
        {name}{about && `, ${about}`}
        {(moves > 0 || !skipped) && <span><b>{isAbout && '≈'}{formatTime(toHundredths(time))}</b>{hasAll && `, ${speedOf(moves, time, 1)} TPS`}</span>}
      </span>
      {items.length > 0 && <MoveItems items={items} />}
    </button>
  );
}

function useReplayOf({ solve, recording, breakdown }: { solve: Solve } & Pick<NonNullable<React.ContextType<typeof ReviewContext>['shown']>, 'recording' | 'breakdown'>) {
  const { shown, lit, replay } = useContext(ReviewContext);
  return {
    // Without every turn the stickers would soon be wrong.
    canReplay: breakdown.why !== 'incomplete',
    lit: shown?.solve.id === solve.id ? lit : null,
    go: (card: number) => replay({ solve, recording, breakdown, card, play: false }),
    play: () => replay({ solve, recording, breakdown, card: 0, play: true }),
  };
}
