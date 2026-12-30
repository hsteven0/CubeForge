import { parseAlgorithm } from '../../cube/notation.ts';
import { has, setUp } from '../pieces.ts';
import { type Film, isCenter, isCorner, isWhiteEdge, isYellow, type Pieces } from './film.ts';
import { GoingIn } from './goingIn.ts';

const setup = parseAlgorithm("F2 B2 U R2 D L' F2 L2 F U B' R' U' B' R' R F' L' R F' R B2 U L2 U2 F2");
const isWhiteCorner: Pieces = (p) => isCorner(p) && has(p, 'White');
const matters: Pieces = (p) => isWhiteEdge(p) || isCenter(p) || isWhiteCorner(p);

export function whiteCorners(): Film {
  const corners = new GoingIn(setUp('Green', setup), 1, [0, 405, 32, 1.06]);
  const line = corners.scene([0], 800, 'line');
  const first = corners.scene([0], 900, 'algorithm');
  const others = corners.scene([1, 2], 560);
  const stuck = corners.scene([3, 4], 600);
  const [, yaw] = corners.camera;
  return {
    setup,
    scenes: [
      { lasts: 7, title: 'Now the corners', text: 'The white cross is done. The four **white corners** go in between.', shows: (p) => isWhiteEdge(p) || isCenter(p), camera: [[0, 45, 30, 1], [3.2, 120, -38, 1.08], [7, 170, -36, 1.08]] },
      {
        lasts: 8, title: 'A corner has three colors', text: 'White and two more. Those two tell you **where it goes**.', shows: matters, camera: [[0, 170, -36, 1.08], [3, 285, 20, 1.08], [8, 405, 32, 1.06]],
        lines: { from: 1.4, to: 7.4, pieces: isWhiteCorner },
      },
      { ...line, title: 'It goes between its two colors', text: 'Turn the top until the corner is **right above its place**.', shows: matters },
      { ...first, title: 'Then the side picks it up', text: 'White looks to the right, so the right side comes up, picks the corner up, and takes it down.', shows: matters },
      { ...others, title: 'White can also look to the front, or up', text: 'Then the turns are a little different, but the idea is the same.', shows: matters },
      { ...stuck, title: 'Stuck at the bottom? Take it out first', text: 'Bring it up to the top. After that, it goes in like all the others.', shows: matters },
      {
        lasts: 8, title: 'That’s the whole first layer', text: 'All white at the bottom, and the colors match all the way around. Now it’s your turn!', shows: matters,
        camera: [corners.camera, [2.6, yaw + 50, -44, 1.1], [8, yaw + 185, -40, 1.1]], glows: { from: 0.6, pieces: (p) => matters(p) && !(isCenter(p) && isYellow(p.stickers[0])) },
      },
    ],
  };
}
