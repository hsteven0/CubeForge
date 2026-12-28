// Your own algorithms as a text file that can be added again with "Add algorithms".

import { allSpots } from '../cases/cases.ts';
import { spotName } from '../algorithms/words.ts';
import { type AppState, spotKey } from '../state/appStore.ts';

export const countOwn = ({ ownAlgorithms }: Pick<AppState, 'ownAlgorithms'>) => [...ownAlgorithms.values()].reduce((sum, list) => sum + list.length, 0);

export function toAlgorithmsText({ ownAlgorithms }: Pick<AppState, 'ownAlgorithms'>): string {
  const lines = ['# Algorithms from CubeForge. One per line, with the case in front'];
  let set = '';
  for (const spot of allSpots()) {
    const own = ownAlgorithms.get(spotKey(spot));
    if (!own?.length) continue;
    if (set !== spot.set) lines.push('', `# ${(set = spot.set).toUpperCase()}`);
    // Everything up to the : is only a name.
    lines.push(...own.map((a) => `${spotName(spot)}: ${a}`));
  }
  return `${lines.join('\r\n')}\r\n`;
}
