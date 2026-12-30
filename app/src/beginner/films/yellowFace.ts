import type { Vec } from '../../cube/geometry.ts';
import { parseAlgorithm } from '../../cube/notation.ts';
import { SIDES } from '../pieces.ts';
import { evenly, type Film, isCorner, isUp, isYellow, isYellowUp, type Look, type Pieces, still, type Stickers, withYellow } from './film.ts';

const setup = parseAlgorithm("U2 F2 B2 R' U' L2 U B D2 B D F F' B2 R' R2 B2 F2 U' F U F' U R' U' R U2 U' F' U F U R U' R' U U' R' U R U B U' B' U F U' F' U' L' U L U2 U F U' F' U' L' U L");
const SEVEN = parseAlgorithm("R U R' U R U2 R'");
const shows: Stickers = (p, s) => !withYellow(p) || isYellow(s);
const isYellowCorner: Pieces = (p) => isCorner(p) && withYellow(p);
const yellowOnTop: Stickers = (_, s) => isYellow(s) && isUp(s);
const IN_FRONT: Vec[] = [[-1, 1, 1], [0, 1, 1], [1, 1, 1]];
const ONE_UP: Vec[] = [SIDES.U, [-1, 1, 0], [1, 1, 0], [0, 1, -1], [0, 1, 1], [-1, 1, 1]];
const ABOVE: Look = [0, 405, 50, 1.08];

export const yellowFace = (): Film => ({
  setup,
  list: { moves: SEVEN, label: 'Remember these\nseven turns' },
  pictures: [{ shape: '010111010', name: 'None up' }, { shape: '010111110', name: 'One up' }, { shape: '111111111', name: 'All up' }],
  scenes: [
    { lasts: 6.5, title: 'The cross is there', text: 'Now the four corners, until the **whole top is yellow**.', shows, camera: [[0, 495, 66, 1.12], [6.5, 315, 50, 1.08]], glows: { from: 0.5, pieces: (p) => isYellowUp(p) && !isYellowCorner(p) } },
    {
      lasts: 10.6, title: 'Every corner has yellow somewhere', text: 'It’s on top or on a side. Whether the **sides match** doesn’t matter yet.', shows,
      camera: [[0, -45, 50, 1.08], [1.3, -45, 27, 1.08], [9.3, 405, 27, 1.08], [10.6, 405, 50, 1.08]], lines: { from: 0.9, to: 10.4, pieces: isYellowCorner, stickers: (_, s) => isYellow(s) },
    },
    {
      lasts: 6.8, title: 'How many corners are yellow on top?', text: 'This cube has **none**, only the cross. It can also be one or two.', shows, camera: still(6.8, 405, 50, 1.08),
      pictures: [[0.3, 0]], lines: { from: 0.5, to: 6.7, pieces: isYellowUp, stickers: yellowOnTop },
    },
    {
      lasts: 6.8, title: 'With none, look at the front', text: 'Turn the top until there’s **no yellow in front**.', shows, camera: [ABOVE, [2, 405, 34, 1.08], [6.8, 405, 34, 1.08]], turns: [[2.6, "U'", 900]],
      pictures: [[0, 0]], frame: { from: 0.6, to: 6.7, fits: 3.5, side: SIDES.F, places: IN_FRONT },
    },
    {
      lasts: 9.8, title: 'Seven turns, and one corner is up', text: '**Remember these turns.** They’re the only ones you need for the yellow face.', shows, listFrom: 0.3, camera: [[0, 405, 34, 1.08], [1.2, 405, 50, 1.08], [9.8, 405, 50, 1.08]],
      turns: evenly(SEVEN, 1.2, 800, 1.7), pictures: [[0, 0], [7.5, 1]], lines: { from: 7.5, to: 9.7, pieces: (p) => isCorner(p) && isYellowUp(p), stickers: yellowOnTop },
    },
    {
      lasts: 6.8, title: 'Line it up before you go on', text: 'The yellow corner has to be **in front on the left**.', shows, listFrom: 0, camera: still(6.8, 405, 50, 1.08), turns: [[2.4, 'U', 900]],
      pictures: [[0, 1]], frame: { from: 0.4, to: 6.7, fits: 3.35, side: SIDES.U, places: ONE_UP },
    },
    {
      lasts: 7.4, title: 'One more round, or two?', text: 'Look at the corner next to it. **Yellow in front**, like here, means one more round. Otherwise it takes two.', shows, listFrom: 0, hasFront: true,
      camera: [ABOVE, [1.4, 405, 36, 1.12], [5.9, 405, 36, 1.12], [7.4, 405, 50, 1.08]], pictures: [[0, 1]],
      lines: { from: 0.8, to: 7, pieces: (p) => p.at.every((v) => v === 1), stickers: (_, s) => isYellow(s), stays: true },
    },
    {
      lasts: 8.6, title: 'Now the same seven turns again', text: 'This is the last round, so now the **whole top** turns yellow.', shows, listFrom: 0, camera: [ABOVE, [6, 405, 50, 1.08], [8.6, 405, 74, 1.14]], turns: evenly(SEVEN, 0.5, 640, 1.7),
      pictures: [[0, 1], [5.6, 2]], lines: { from: 5.7, to: 8.6, pieces: isYellowUp, stickers: yellowOnTop },
    },
    {
      lasts: 7.5, title: 'The whole top is yellow', text: 'Count the corners, line it up, then the same seven turns. Now it’s your turn!', shows, listFrom: 0, camera: [[0, 405, 74, 1.14], [7.5, 495, 62, 1.12]],
      pictures: [[0, 2]], glows: { from: 0.5, pieces: isYellowUp },
    },
  ],
});
