import type { Front } from '../../cross/holding.ts';
import { colorVariable } from '../../cube3d/look.ts';
import { type Colors, frontColor, inFront } from './words.ts';

/** The color in front, as a small square and in words. */
export function Hold({ colors, front, small = false }: { colors: Colors; front: Front; /** In a sentence, without a capital. */ small?: boolean }) {
  const text = inFront(colors, front);
  return <span className="hold"><i style={{ background: `var(${colorVariable(frontColor(colors, front))})` }} />{small ? text[0].toLowerCase() + text.slice(1) : text}</span>;
}
