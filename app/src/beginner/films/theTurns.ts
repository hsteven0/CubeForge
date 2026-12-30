import { parseAlgorithm } from '../../cube/notation.ts';
import { type Film, type Look, still } from './film.ts';

const shows = () => true;
const USUAL: Look = [0, 405, 30, 1.08];

export const theTurns = (): Film => ({
  setup: [],
  list: { moves: parseAlgorithm("R U R' U'"), label: 'From left to right' },
  scenes: [
    {
      lasts: 11, hasNames: true, title: 'Six sides, six letters', text: '**R**ight, **L**eft, **U**p, **D**own, **F**ront and **B**ack. Every turn starts with one of them.', shows,
      camera: [USUAL, [1.2, 405, 30, 1.08], [5.2, 225, 30, 1.08], [7.2, 225, -34, 1.08], [8.9, 405, -34, 1.08], [10.6, 405, 30, 1.08]],
    },
    {
      lasts: 7.6, hasNames: true, title: 'A letter alone: clockwise', text: 'Look **straight at that side**. It turns the way a clock does.', shows, camera: [USUAL, [1.5, 447, 13, 1.08], [7.6, 447, 13, 1.08]],
      arrow: { from: 1.4, draws: 1.3 }, turns: [[3.6, 'R', 2000]], big: [{ from: 0.8, show: 'R', words: 'The right side,\nclockwise' }],
    },
    {
      lasts: 6.4, hasNames: true, title: 'With a small line: the other way', text: 'The same side turns back, **against the clock**.', shows, camera: still(6.4, 447, 13, 1.08),
      arrow: { from: 0.2, draws: 1.3 }, turns: [[2.4, "R'", 2000]], big: [{ from: 0.3, show: "R'", words: 'The right side,\ncounterclockwise' }],
    },
    {
      lasts: 10.4, hasNames: true, arrow: 'glass', title: 'With a 2: twice', text: 'The direction doesn’t matter then. It’s **half a turn** either way.', shows, camera: [[0, 447, 13, 1.08], [1.2, 405, 30, 1.08], [10.4, 405, 30, 1.08]],
      turns: [[2.2, 'U', 900], [4, 'U', 900], [6.8, "U'", 900], [8.6, "U'", 900]], big: [{ from: 0.3, show: 'U2', words: 'The top,\ntwice' }, { from: 5.6, show: 'U2', words: 'The other way:\nthe same' }],
    },
    {
      lasts: 8.4, hasNames: true, arrow: 'glass', title: 'A small y: the whole cube', text: 'No side turns. You only hold the cube **another way**, so a new side is in front.', shows, camera: still(8.4, 405, 30, 1.08),
      turns: [[2, 'y', 1600], [5.6, "y'", 1600]], big: [{ from: 0.3, show: 'y', words: 'The whole cube,\nclockwise from above' }, { from: 4.5, show: "y'", words: 'And back' }],
    },
    {
      lasts: 9.4, arrow: 'glass', title: 'Several turns are an algorithm', text: 'You read it **from left to right**, one turn after the other.', shows, listFrom: 0, camera: still(9.4, 405, 30, 1.08),
      turns: [[1.5, 'R', 900], [3.4, 'U', 900], [5.3, "R'", 900], [7.2, "U'", 900]],
    },
    {
      lasts: 10.6, hasNames: true, title: 'Three ways to turn it yourself', text: 'Mouse and keyboard are under **Controls**, the smart cube is under **Connect**.', shows, camera: still(10.6, 405, 30, 1.08),
      pointer: { at: [1.4, 0.909, -0.909], from: 0.7, goes: 1.9, to: 3.7 }, turns: [[1.9, 'U', 1300], [5.3, 'R', 600], [7.9, "U'", 800], [9.1, "R'", 800]],
      big: [{ from: 0.3, show: { picture: 'mouse' }, words: 'Drag a layer\nwith your mouse' }, { from: 4, show: { picture: 'key' }, words: 'Press a key,\nthis one is R' }, { from: 6.7, show: { picture: 'smart cube' }, words: 'Turn a smart cube,\nand this one follows' }],
    },
    { lasts: 5.4, hasNames: true, title: 'That’s all there is to it', text: 'Now click any turn, or drag the cube, and see what happens.', shows, camera: [USUAL, [5.4, 765, 30, 1.08]] },
  ],
});
