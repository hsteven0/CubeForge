import type { Color } from '../cube/colors.ts';
import type { FollowStatus } from './Following.ts';

/** Like "white on top and green in front". */
export const howHeld = ({ top, front }: { top: Color; front: Color }) => `${top.toLowerCase()} on top and ${front.toLowerCase()} in front`;

/** What is known about how the cube is held while a scramble is followed, or null when there is nothing to say. */
export function holdText(follow: FollowStatus | null): string | null {
  if (follow?.mode !== 'scramble' || !follow.hold) return null;
  const { hold, held } = follow;
  return hold === 'new' ? 'Hold your cube any way you like' : held ? `${held.top} on top, ${held.front.toLowerCase()} in front` : 'Finding out how you hold it…';
}
