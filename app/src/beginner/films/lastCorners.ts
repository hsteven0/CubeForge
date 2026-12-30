import { parseAlgorithm } from '../../cube/notation.ts';
import { SIDES } from '../pieces.ts';
import { evenly, type Film, isCorner, isYellow, type Pieces, still, type Stickers, withYellow } from './film.ts';

const setup = parseAlgorithm("D' R2 L2 D' L2 F' U2 B2 U' F2 U B R2 F2 L2 U2 B2 L2 U F2 U2 R U R' U' F U F' U2 B' U' B U2 U L U' L' U' B' U B U' F' U F U R U' R' U' L' U L U F U' F' U R U R' U R U2 R' R U R' U R U2 R'");
const FOURTEEN = parseAlgorithm("R U R' U' R' F R2 U' R' U' R U R' F'");
const isTopCorner: Pieces = (p) => isCorner(p) && withYellow(p);
const shows: Stickers = (p, s) => !withYellow(p) || isCorner(p) || isYellow(s);
const sides: Stickers = (_, s) => !isYellow(s);

export const lastCorners = (): Film => ({
  setup,
  list: { moves: FOURTEEN, label: 'Remember these turns' },
  scenes: [
    { lasts: 7, title: 'The top is yellow, now the sides', text: 'The top layer only has to be put in order. First the **four corners**.', shows, camera: [[0, 495, 66, 1.12], [7, 315, 27, 1.08]], glows: { from: 2.2, pieces: isTopCorner } },
    {
      lasts: 10.6, title: 'Look for two that match', text: 'Go around the cube until one side has two corners in the **same color**. Here they’re green.', shows,
      camera: [[0, -45, 27, 1.08], [0.8, -45, 27, 1.08], [9, 405, 27, 1.08], [10.6, 405, 30, 1.08]], lines: { from: 0.6, to: 10.4, pieces: isTopCorner, stickers: (_, s) => s.color === 'Green' },
    },
    {
      lasts: 7, title: 'Put them above their center', text: 'Turn the top until both are right above the **green center**.', shows, camera: still(7, 405, 30, 1.08), turns: [[2.6, 'U', 900]],
      frame: { from: 0.6, to: 6.8, fits: 3.5, side: SIDES.F, places: [[-1, 1, 1], [1, 1, 1]] },
    },
    {
      lasts: 7.6, title: 'Then hold them on the left', text: 'Turn the **whole cube** for that. The next turns leave the two corners on the left alone.', shows, camera: [[0, 405, 30, 1.08], [1.9, 322, 28, 1.08], [7.6, 322, 28, 1.08]], turns: [[3, 'y', 1600]],
      frame: { from: 1.6, to: 7.4, fits: 4.6, side: SIDES.L, places: [], whole: { center: 'Green', name: 'Left' } },
    },
    {
      lasts: 14.6, title: 'These turns swap the other two', text: '**Remember these turns.** They’re the only ones you need for the last corners.', shows, listFrom: 0.3, camera: [[0, 322, 28, 1.08], [1.2, 405, 34, 1.08], [14.6, 405, 34, 1.08]],
      turns: evenly(FOURTEEN, 1.3, 720, 1.6), lines: { from: 12.5, to: 14.5, pieces: isTopCorner, stickers: sides },
    },
    {
      lasts: 9.6, title: 'Now every corner is home', text: 'On **every side**, both corners match the center. Only the edges are left.', shows, listFrom: 0, camera: [[0, 45, 34, 1.08], [0.6, 45, 27, 1.08], [9.6, 405, 27, 1.08]],
      lines: { from: 0.3, to: 9.4, pieces: isTopCorner, stickers: sides },
    },
    {
      lasts: 8.5, title: 'The last corners are done', text: 'No two match on your cube? Do the same turns once from any side, then two will. Now it’s your turn!', shows, listFrom: 0, camera: [[0, 405, 27, 1.08], [8.5, 495, 40, 1.12]],
      glows: { from: 0.5, pieces: isTopCorner },
    },
  ],
});
