import type { Vec } from '../../cube/geometry.ts';
import { parseAlgorithm } from '../../cube/notation.ts';
import { SIDES } from '../pieces.ts';
import { evenly, type Film, isCenter, isCorner, isEdge, isYellow, isYellowUp, type Look, type Pieces, still, type Stickers, withYellow } from './film.ts';

const setup = parseAlgorithm("L U' D R2 D' F' L2 B2 R2 L' D' F2 F2 R2 L2 B2 L U2 L' U' L U L' B U B' R U R' U U' F' U F U R U' R' U' U L U' L' U' B' U B");
const SIX = parseAlgorithm("F R U R' U' F'");
const shows: Stickers = (p, s) => !withYellow(p) || isCenter(p) || (isEdge(p) && isYellow(s));
const cross: Pieces = (p) => withYellow(p) && !isCorner(p) && isYellowUp(p);
const yellow: Stickers = (_, s) => isYellow(s);
const TOP = SIDES.U;
const L_SHAPE: Vec[] = [TOP, [0, 1, -1], [-1, 1, 0]];
const LINE: Vec[] = [[-1, 1, 0], TOP, [1, 1, 0]];
/** Right on the top. */
const ABOVE: Look = [0, 405, 50, 1.08];

export const yellowCross = (): Film => ({
  setup,
  list: { moves: SIX, label: 'Remember these\nsix turns' },
  pictures: [{ shape: '000010000', name: 'Dot' }, { shape: '010110000', name: 'L' }, { shape: '000111000', name: 'Line' }, { shape: '010111010', name: 'Cross' }],
  scenes: [
    { lasts: 7, title: 'Now the top', text: 'Two layers are done. The first thing on top is a **yellow cross**.', shows: (p) => !withYellow(p) || isCenter(p), camera: [[0, 45, 26, 1], [3.5, 180, 30, 1.04], [7, 315, 52, 1.08]] },
    {
      lasts: 10.6, title: 'Only look at the yellow edges', text: 'Forget the corners. What counts is which edges are **yellow on top**.', shows,
      camera: [[0, -45, 52, 1.08], [1.3, -45, 27, 1.08], [9.3, 405, 27, 1.08], [10.6, 405, 50, 1.08]], lines: { from: 0.9, to: 10.4, pieces: (p) => isEdge(p) && withYellow(p), stickers: yellow },
    },
    {
      lasts: 6.5, title: 'It’s always one of these four pictures', text: 'You go from one to the next. This cube starts with the **dot**: no edge is yellow on top.', shows, camera: still(6.5, 405, 50, 1.08),
      pictures: [[0.3, 0]], lines: { from: 0.5, to: 6.4, pieces: isCenter, stickers: yellow },
    },
    {
      lasts: 8.6, title: 'Six turns, and you’re one picture further', text: '**Remember these turns.** They’re the only ones you need for the yellow cross.', shows, listFrom: 0.3, camera: still(8.6, 405, 50, 1.08), turns: evenly(SIX, 0.8, 800),
      pictures: [[0, 0], [5.7, 1]], lines: { from: 5.8, to: 8.5, pieces: cross, stickers: yellow },
    },
    {
      lasts: 6.8, title: 'Line it up before you go on', text: 'An L has to be **at the back and on the left**. Only then do the turns work.', shows, listFrom: 0, camera: still(6.8, 405, 50, 1.08), turns: [[2.4, 'U2', 1100]],
      pictures: [[0, 1]], frame: { from: 0.4, to: 6.7, fits: 3.55, side: TOP, places: L_SHAPE },
    },
    {
      lasts: 7.6, title: 'Now the same six turns again', text: 'The L becomes a **line**. A line has to go from left to right, and here it already does.', shows, listFrom: 0, camera: still(7.6, 405, 50, 1.08), turns: evenly(SIX, 0.5, 640),
      pictures: [[0, 1], [4.4, 2]], frame: { from: 4.6, to: 7.5, fits: 0, side: TOP, places: LINE },
    },
    {
      lasts: 6.8, title: 'And once more', text: 'Always the same turns. The line becomes the **cross**.', shows, listFrom: 0, camera: [ABOVE, [4.6, 405, 50, 1.08], [6.8, 405, 74, 1.14]], turns: evenly(SIX, 0.5, 640),
      pictures: [[0, 2], [4.4, 3]], lines: { from: 4.6, to: 6.8, pieces: cross, stickers: yellow },
    },
    {
      lasts: 7.5, title: 'That’s the yellow cross', text: 'Look which picture you have, line it up, then the same six turns. Now it’s your turn!', shows, listFrom: 0, camera: [[0, 405, 74, 1.14], [7.5, 495, 66, 1.12]],
      pictures: [[0, 3]], glows: { from: 0.5, pieces: cross },
    },
  ],
});
