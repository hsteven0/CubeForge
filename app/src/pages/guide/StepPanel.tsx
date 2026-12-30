import type { ReactNode } from 'react';
import type { GuideStatus } from '../../beginner/Guide.ts';
import { isPartDone } from '../../beginner/Guide.ts';
import { type Chunk, STEPS } from '../../beginner/chunk.ts';
import { countTurns } from '../../beginner/plan.ts';
import { colorsOf, YELLOW_WAY, yellowWay } from '../../beginner/show.ts';
import { plural } from '../../algorithms/words.ts';
import { colorVariable } from '../../cube3d/look.ts';
import { inWords } from '../../cube/colorNames.ts';
import type { Color } from '../../cube/colors.ts';
import { useColorWords } from '../../state/appearance.ts';

export const Check = () => (
  <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2 7.5l3.4 3.4L12 3.8" /></svg>
);

export interface Listed { chunk: Chunk; at: number }
interface Props { status: GuideStatus; title: string; onGoTo: (at: number) => void; footer: ReactNode;
  /** A real cube is followed, so nobody can go somewhere else. */
  isFixed?: boolean }

/** The seven steps, with the pieces of the one it's at. */
export function StepPanel({ status, title, onGoTo, footer, isFixed = false }: Props) {
  const { plan: { chunks }, at, step } = status;
  const chunk = chunks[at] as Chunk | undefined;
  const now = chunk?.step ?? STEPS.length;
  const left = chunks.slice(at).reduce((sum, c) => sum + countTurns(c.moves), 0) - countTurns(chunk?.moves.slice(0, step) ?? []);
  const isDone = isPartDone(status);
  const classFor = (i: number) => (i < at || (i === at && isDone) ? 'done' : i === at ? 'now' : '');
  return (
    <div className="panel guide-steps">
      <header><b>{title}</b><span>{left ? `About ${plural(left, 'turn')} left` : 'Solved'}</span></header>
      <div className="scroll" inert={isFixed}>
        <ol>
          {STEPS.map((name, i) => {
            const list = chunks.flatMap((c, k): Listed[] => (c.step === i ? [{ chunk: c, at: k }] : []));
            const state = i < now ? 'done' : i === now ? 'now' : '';
            const note = i < now ? (list.length ? '' : 'Was done') : i === now ? '' : list.length ? plural(list.reduce((sum, l) => sum + countTurns(l.chunk.moves), 0), 'turn') : 'Done already';
            return (
              <li key={name} className={state} aria-current={i === now ? 'step' : undefined}>
                <button disabled={!list.length} onClick={() => onGoTo(list[0].at)}><span>{i < now ? <Check /> : i + 1}</span><b>{name}</b><small>{note}</small></button>
                {i === now && <StepInside step={i} status={status} list={list} classFor={classFor} onGoTo={onGoTo} />}
              </li>
            );
          })}
        </ol>
      </div>
      <footer>{footer}</footer>
    </div>
  );
}

/** The pieces, the pictures or the things to do of one step. One that `classFor` calls hidden only shows that it's there. */
export function StepInside({ step, status, list, classFor, onGoTo }: { step: number; status: GuideStatus; list: readonly Listed[]; classFor: (at: number) => string; onGoTo: (at: number) => void }) {
  const words = useColorWords();
  const titleOf = (chunk: Chunk) => inWords(chunk.title, words);
  const chips = (name: string, some: readonly Listed[]) => some.length > 0 && (
    <div className="pieces">
      {name && <small>{name}</small>}
      <div>
        {some.map(({ chunk, at }) => (
          <button key={at} className={classFor(at)} disabled={classFor(at) === 'hidden'} title={classFor(at) === 'hidden' ? undefined : titleOf(chunk)} aria-label={classFor(at) === 'hidden' ? 'Another piece' : `${titleOf(chunk)}${classFor(at) === 'done' ? ', done' : ''}`} onClick={() => onGoTo(at)}>
            {colorsOf(chunk.pieces[0]).map((c) => <i key={c} style={{ background: `var(${colorVariable(c as Color)})` }} />)}
          </button>
        ))}
      </div>
    </div>
  );
  if (step === 0) return <>{chips('Daisy', list.filter((l) => l.chunk.part !== 'cross'))}{chips('Cross', list.filter((l) => l.chunk.part === 'cross'))}</>;
  if (step < 3) return chips('', list);
  if (step < 5) return status.plan.chunks[status.at] ? <div className="yellow-way"><YellowWay status={status} /><p>{YELLOW_WAY[step as 3 | 4]}</p></div> : null;
  return <div className="things">{list.map(({ chunk, at }) => <button key={at} className={classFor(at)} onClick={() => onGoTo(at)}>{titleOf(chunk)}</button>)}</div>;
}

/** Every picture on the way through the yellow cross or the yellow face, with the one it is now. */
export function YellowWay({ status, size }: { status: GuideStatus; size?: number }) {
  const way = yellowWay(status);
  return way && (
    <div className="way">
      {way.pictures.map(({ shape, name }, i) => (
        <span key={name} className={i === way.now ? 'now' : ''}>{i > 0 && <i />}<span><YellowPicture shape={shape} size={size} /><small>{name}</small></span></span>
      ))}
    </div>
  );
}

/** Lies like the top of the cube on screen, so the front is at the lower left. */
export function YellowPicture({ shape, size = 43 }: { shape: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="-19 -19 38 38" aria-hidden="true">
      <g transform="rotate(45)">{[...shape].map((c, i) => <rect key={i} x={(i % 3) * 9 - 13} y={Math.floor(i / 3) * 9 - 13} width="8" height="8" rx="1.6" className={c === '1' ? 'yellow' : ''} />)}</g>
    </svg>
  );
}
