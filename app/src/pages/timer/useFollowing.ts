import { type RefObject, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { type CubeState, SOLVED } from '../../cube/cube.ts';
import { toPieces } from '../../cube/pieces.ts';
import { type CubeView, LIVE_TURN } from '../../cube3d/CubeView.ts';
import type { Scramble } from '../../scramble/ScrambleLine.ts';
import { askForScramble } from '../../scramble/scrambler.ts';
import { type Finish, Following, type FollowStatus } from '../../smart/Following.ts';
import { holdFreely, smartCube } from '../../state/smartCube.ts';

interface Props {
  view: RefObject<CubeView | null>;
  scramble: Scramble | null;
  isDone: (state: CubeState) => boolean;
  /** The case just appears, and the real cube stays as it is. */
  skip?: boolean;
  /** The scramble can be turned however the cube is held. */
  anyHold?: boolean;
  /** Goes up to scramble the same thing again. */
  attempt?: number;
  /** Something else is on screen, so turns only count and aren't shown. */
  hidden?: boolean;
  /** While this is off, a new scramble isn't started yet. */
  wanted?: boolean;
  mayStart: () => boolean;
  onStart: (at: number) => void;
  onFinish: (finish: Finish) => void;
  /** Shows the page's own cube again, when there is no smart cube. */
  onOff?: () => void;
  /** Takes over showing a turn. Returns whether it did. */
  onShow?: (state: CubeState, move: string | null) => boolean;
}

/** Connects a page with a scramble to the smart cube, and shows its position on the cube of that page. */
export function useFollowing({ view, scramble, isDone, skip = false, anyHold = false, attempt = 0, hidden = false, wanted = true, mayStart, onStart, onFinish, onShow, onOff }: Props) {
  const following = useRef<Following>(null);
  const [status, setStatus] = useState<FollowStatus | null>(null);
  const events = {
    mayStart: useEffectEvent(mayStart),
    started: useEffectEvent(onStart),
    finished: useEffectEvent(onFinish),
    show: useEffectEvent((state: CubeState, move: string | null) => {
      if (hidden || onShow?.(state, move)) return;
      if (move) view.current?.turn(move, LIVE_TURN, () => {});
      else view.current?.setState(state);
    }),
  };
  const wantedFor = useEffectEvent(() => scramble!.wanted);
  // Declared first, so it exists when the next effects run.
  useLayoutEffect(() => {
    const made: Following = new Following(smartCube, (from, target) => askForScramble(wantedFor(), { from, to: toPieces(target.state) }), {
      changed: () => setStatus(made.status),
      mayStart: () => events.mayStart(),
      started: (at) => events.started(at),
      finished: (finish) => events.finished(finish),
      show: (state, move) => events.show(state, move),
    });
    following.current = made;
    setStatus(made.status);
    return () => made.stop();
  }, []);

  // Before the scramble starts, so it starts with the right names.
  useLayoutEffect(() => (anyHold ? holdFreely() : undefined), [anyHold]);
  const target = useMemo(() => scramble && { moves: scramble.moves, state: scramble.state, isDone }, [scramble]);
  useLayoutEffect(() => {
    if (wanted) following.current!.aim(target, skip, anyHold);
  }, [target, skip, anyHold, attempt, wanted]);

  // Without a cube the page shows where the scramble leads.
  const isOff = !status || status.mode === 'off';
  const showOwn = useEffectEvent(() => (onOff ? onOff() : view.current?.setState(scramble?.state ?? SOLVED)));
  const showReal = useEffectEvent(() => {
    const shown = following.current?.shown;
    if (shown) events.show(shown, null);
  });
  useLayoutEffect(() => {
    if (hidden) return;
    // Whichever cube takes over starts from its own position, not from what the other one left on screen.
    if (isOff) showOwn();
    else showReal();
  }, [isOff, scramble, hidden]);
  return { following, status: isOff ? null : status };
}
