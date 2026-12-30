import { parseAlgorithm } from '../../cube/notation.ts';
import { has, setUp } from '../pieces.ts';
import { type Film, isCenter, isEdge, type Pieces, withYellow } from './film.ts';
import { GoingIn } from './goingIn.ts';

const setup = parseAlgorithm("D L D' L2 U' L D2 L D2 R L2 F2 R' F F U L2 B2 U' L U L' U2 F U F' U2 F' U' F U B U B'");
const isBelow: Pieces = (p) => !isCenter(p) && has(p, 'White');
const isMiddle: Pieces = (p) => isEdge(p) && !has(p, 'White') && !withYellow(p);
const matters: Pieces = (p) => isBelow(p) || isMiddle(p) || isCenter(p);

export function middleLayer(): Film {
  const edges = new GoingIn(setUp('Green', setup), 2, [0, 405, 30, 1.06]);
  const line = edges.scene([0], 800, 'line');
  const look = edges.scene([0], 0, 'look');
  const first = edges.scene([0], 760, 'algorithm');
  const mirrored = edges.scene([1], 560);
  const stuck = edges.scene([2, 3], 460);
  const [, yaw] = edges.camera;
  return {
    setup,
    scenes: [
      { lasts: 7, title: 'Now the middle layer', text: 'The first layer is done. Four more edges go **between the corners**.', shows: (p) => isBelow(p) || isCenter(p), camera: [[0, 45, 30, 1], [3, 130, 8, 1.08], [7, 215, 10, 1.08]] },
      {
        lasts: 8, title: 'Look for edges without yellow', text: 'An edge **with yellow** belongs to the top, so those stay gray for now.', shows: matters, camera: [[0, 215, 10, 1.08], [4, 310, 30, 1.08], [8, 405, 30, 1.06]],
        lines: { from: 1.4, to: 7.4, pieces: isMiddle },
      },
      { ...line, title: 'First, match its side', text: 'Turn the top until the side of the edge meets the center in the **same color**.', shows: matters },
      { ...look, title: 'Which way does it go?', text: 'Look at the color **on top** of the edge. It goes to the side with that center, left or right.', shows: matters },
      { ...first, title: 'It goes in with its corner', text: 'The corner comes out, meets the edge, and both go back in **together**.', shows: matters },
      { ...mirrored, title: 'To the left, it’s the mirror image', text: 'The same turns, only with the other side.', shows: matters },
      { ...stuck, title: 'Stuck in the middle? Take it out first', text: 'Put any top edge in, and it comes out. Then it goes in like all the others.', shows: matters },
      {
        lasts: 8, title: 'Two layers are done', text: 'Only the top is left now. But first it’s your turn!', shows: matters, camera: [edges.camera, [2.8, yaw + 70, 25, 1.1], [8, yaw + 300, 25, 1.1]],
        glows: { from: 0.6, pieces: (p) => isMiddle(p) || (isCenter(p) && !has(p, 'White') && !withYellow(p)) },
      },
    ],
  };
}
