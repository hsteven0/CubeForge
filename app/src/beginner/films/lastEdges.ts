import { parseAlgorithm } from '../../cube/notation.ts';
import { SIDES } from '../pieces.ts';
import { evenly, type Film, isCenter, isEdge, isYellow, type Pieces, still } from './film.ts';

const setup = parseAlgorithm("B' L U2 F2 U2 L' F' L' U R D' R' L' L B' L U B2 F2 L' U' L L U L' U B U2 B' U' B U B' U U R U' R' U' F' U F U U F U' F' U' L' U L U' U' R' U R U B U' B' B L U L' U' B' U2 L U L' U L U2 L'");
const ELEVEN = parseAlgorithm("R U' R U R U R U' R' U' R2");
const isTopEdge: Pieces = (p) => isEdge(p) && p.at[1] === 1;
const shows = () => true;

export const lastEdges = (): Film => ({
  setup,
  list: { moves: ELEVEN, label: 'Remember these turns' },
  scenes: [
    { lasts: 7, title: 'Only the last edges are left', text: 'Three or four of them still have to **trade places**.', shows, camera: [[0, 495, 40, 1.1], [7, 315, 27, 1.08]], lines: { from: 1, to: 6.8, pieces: isTopEdge, stickers: (_, s) => !isYellow(s) } },
    {
      lasts: 10.6, title: 'Look for a finished side', text: 'Go around the cube until one side is **all one color**. Here it’s orange.', shows,
      camera: [[0, -45, 27, 1.08], [0.8, -45, 27, 1.08], [9, 405, 27, 1.08], [10.6, 405, 30, 1.08]], lines: { from: 0.6, to: 10.4, pieces: () => true, stickers: (_, s) => s.color === 'Orange' },
    },
    {
      lasts: 7.4, title: 'Hold it at the back', text: 'Turn the **whole cube** for that. The next turns leave the back alone.', shows, camera: still(7.4, 405, 30, 1.08), turns: [[2.6, "y'", 1600]],
      frame: { from: 0.5, to: 7.2, fits: 4.2, side: SIDES.B, places: [], whole: { center: 'Orange', name: 'Back' } },
    },
    {
      lasts: 8, title: 'One round, or two?', text: 'The edge in front is green, and green is **on the right**: one round. If it belongs on the left: two.', shows, hasFront: true,
      camera: [[0, 405, 30, 1.08], [1.4, 405, 24, 1.12], [6.6, 405, 24, 1.12], [8, 405, 30, 1.08]],
      lines: { from: 0.8, to: 7.6, pieces: (p) => (isTopEdge(p) && p.at[2] === 1) || isCenter(p), stickers: (_, s) => s.color === 'Green', stays: true },
    },
    {
      lasts: 12.4, title: 'These turns move the other three', text: '**Remember these turns.** They’re the only ones you need for the last edges.', shows, listFrom: 0.3, camera: still(12.4, 405, 30, 1.08), turns: evenly(ELEVEN, 1.3, 760, 1.6),
    },
    {
      lasts: 11, title: 'And the cube is solved!', text: 'No finished side on your cube? Do the same turns once from any side, then there is one. Now it’s your turn!', shows, listFrom: 0, celebrates: true,
      camera: [[0, 405, 30, 1.08], [3.6, 525, 8, 1.08], [7.4, 645, 45, 1.08], [11, 765, 30, 1.08]],
    },
  ],
});
