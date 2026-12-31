import { plural } from '../../algorithms/words.ts';
import { Icon } from '../../components/Icon.tsx';
import { TURN_TO } from '../../cross/holding.ts';
import type { Solution, SolutionList } from '../../cross/list.ts';
import { Hold } from './Hold.tsx';
import type { Here } from './Planning.ts';
import { alsoText, type Colors, easeOf, frontAfter, reasonsFor, shortestOf, thumbText } from './words.ts';

/** More moves than this get less space in between, so that they stay on one line. */
const MANY = 12;

interface Props { list: SolutionList; pick: number; /** Another one is only for where the cube was. */ here: Here | null; colors: Colors; onPick: (number: number) => void }

/** The solutions of this scramble, the nicest to turn first. */
export function SolutionCards({ list, pick, here, colors, onPick }: Props) {
  const { solutions, shortest, easiest, level } = list;
  if (here) {
    const front = frontAfter(here.turn);
    return (
      <div className="scroll solutions">
        <div className="from-here"><b>From where your cube was</b><p>These turns undo what doesn’t help and finish from there.</p></div>
        <div className="solution-card chosen">
          <span className="top"><span className="about">{plural(here.solution.moves.length, 'move')}{front > 0 && <Hold colors={colors} front={front} />}</span></span>
          <Moves solution={here.solution} />
        </div>
      </div>
    );
  }
  const marked = shortestOf(solutions, shortest);
  return (
    <div className="scroll solutions">
      <p className="order"><span>Nicest to turn first</span><span className="level"><Icon name="eye" size={14} />{level} to see</span></p>
      {solutions.map((solution, i) => {
        const ease = easeOf(solution, solutions[0]);
        return (
          <button key={i} className={`solution-card ${i === pick ? 'chosen' : ''}`} aria-pressed={i === pick} onClick={() => onPick(i)}>
            <span className="top">
              <span className="about">{plural(solution.moves.length, 'move')}{solution.front > 0 && <Hold colors={colors} front={solution.front} />}</span>
              {i === 0 ? <em>Nicest</em> : i === marked && <em className="quiet">Shortest</em>}
              <span className="ease" role="img" aria-label={`Easy to turn: ${ease} of 5`} title="How easy it is to turn, compared with the others here">{[1, 2, 3, 4, 5].map((n) => <i key={n} className={n <= ease ? 'on' : ''} />)}</span>
            </span>
            <Moves solution={solution} />
            <Hands solution={solution} />
            <span className="reasons">{reasonsFor(solution).map(({ isGood, text }) => <span key={text} className={isGood ? 'plus' : ''}><Sign isGood={isGood} />{text}</span>)}</span>
            {i > 0 && i === easiest && <small><Icon name="eye" size={13} />The easiest one to see</small>}
            {solution.also.map((slot) => <small key={slot}>{alsoText(colors, slot)}</small>)}
          </button>
        );
      })}
    </div>
  );
}

const Moves = ({ solution: { moves, front } }: { solution: Solution }) => (
  <span className={`moves ${moves.length > MANY ? 'many' : ''}`}>{front > 0 && <><i>{TURN_TO[front]}</i> </>}{moves.join(' ')}</span>
);

/** How the hands start, and whether they end in home grip. */
function Hands({ solution }: { solution: Solution }) {
  const thumb = thumbText(solution);
  return (
    <span className="hands">
      <Icon name="thumb" size={12} /><b>{thumb ?? 'Home grip'}</b>{solution.endsHome && <span>, {thumb ? 'ends in home grip' : 'start and end'}</span>}
    </span>
  );
}

/** A check or a dash. */
const Sign = ({ isGood }: { isGood: boolean }) => (
  <svg width="11" height="11" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={isGood ? 'M2 6.5 4.8 9.3 10 3.2' : 'M2.5 6h7'} />
  </svg>
);
