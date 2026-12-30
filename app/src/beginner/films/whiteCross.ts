import type { Vec } from '../../cube/geometry.ts';
import { type Move, parseAlgorithm } from '../../cube/notation.ts';
import { afterMoves, has, isSame, nameOf, pieceNamed, type Pieces as Position, setUp, SIDES, stickerOf } from '../pieces.ts';
import { endOf, type Film, type FilmTurn, type Goes, isCenter, isWhiteEdge, isYellow, type Look, type Scene, Walk, yawOf } from './film.ts';

const setup = parseAlgorithm("U' R B' D' F R2 U' D2 F R2 D' F R2 U D2 F2 L2 F L' U' L U' F2 B2 R2 L2 U' B2 R2 U' F2 U' B' L' F' R'");
/** One turn brings each edge up, and then two bring each one down. */
const UP = ['R', 'F', 'L', 'B'];
const DOWN = [['U', 'F2'], ['U', 'R2'], ['B2'], ['U', 'L2']];
const matters = (piece: Parameters<typeof isCenter>[0]) => isWhiteEdge(piece) || isCenter(piece);

export function whiteCross(): Film {
  let now: Position = setUp('Green', setup);
  const walk = new Walk(425);
  const isAbove = (position: Position, name: string) => { const p = pieceNamed(position, name); return p.at[1] === 1 && isSame(stickerOf(p, 'White')!.side, SIDES.U); };

  const up = { camera: [[0, 425, 24, 1.06]] as Look[], turns: [] as FilmTurn[], goes: [] as Goes[] };
  let t = 0.3;
  UP.forEach((move, i) => {
    const next = afterMoves(now, [move]);
    const piece = nameOf(next.find((p) => isWhiteEdge(p) && isAbove(next, nameOf(p)) && !isAbove(now, nameOf(p)))!);
    const yaw = walk.to(yawOf(pieceNamed(now, piece).at));
    const long = [3.3, 2.7, 2.4, 2.4][i];
    up.camera.push([t + 0.9, yaw, 30, 1.1], [t + long - 0.2, yaw, 30, 1.1]);
    up.goes.push({ from: t + 0.5, to: t + long - 0.45, piece, place: pieceNamed(next, piece).at, with: [] });
    up.turns.push([t + long - 1.25, move]);
    t += long;
    now = next;
  });
  up.camera.push([t + 1.3, walk.to(walk.yaw - 20), 62, 1.14], [t + 3, walk.yaw + 6, 64, 1.15]);
  walk.yaw += 6;
  const daisy: Omit<Scene, 'title' | 'text' | 'shows'> = { ...up, lasts: t + 3, glows: { from: t + 0.5, pieces: (p) => isWhiteEdge(p) || (isCenter(p) && isYellow(p.stickers[0])) } };

  /** Each edge meets its center and goes down. The first one is slow, in two scenes. */
  const goDown = (list: readonly (readonly Move[])[], part: 'match' | 'down' | null, begin: Look) => {
    const camera: Look[] = [begin];
    const turns: FilmTurn[] = [];
    const goes: Goes[] = [];
    let glows: Scene['glows'];
    let at = 0.2;
    list.forEach((moves, i) => {
      const isMatch = part === 'match';
      const isOnlyDown = part === 'down' && i === 0;
      const side = SIDES[moves.at(-1)![0] as keyof typeof SIDES];
      const [above, below]: Vec[] = [[side[0], 1, side[2]], [side[0], -1, side[2]]];
      const met = afterMoves(now, isOnlyDown ? [] : moves.slice(0, -1));
      const piece = nameOf(met.find((p) => isSame(p.at, above))!);
      const from = pieceNamed(now, piece).at;
      const center = nameOf(now.find((p) => isCenter(p) && isSame(p.at, side))!);
      const between: Vec = [from[0] + side[0], 0, from[2] + side[2]];
      const far = (yaw: number) => Math.abs((((yaw - walk.yaw) % 360) + 540) % 360 - 180);
      const yaw = walk.to(between[0] && between[2] ? yawOf(between) : [45, -45].map((d) => yawOf(side) + d).toSorted((a, b) => far(a) - far(b))[0]);
      camera.push([at + 0.9, yaw, 20, 1.1]);
      if (!isOnlyDown && moves.length > 1) {
        goes.push({ from: at + 0.5, to: at + (isMatch ? 3 : 1.75), piece, place: above, with: [center] });
        turns.push([at + (isMatch ? 2.2 : 1), moves[0]]);
        at += isMatch ? 3 : 1.8;
      } else at += 0.9;
      if (isMatch) {
        now = met;
        glows = { from: at, pieces: (p) => [piece, center].includes(nameOf(p)) };
        at += 1.8;
        camera.push([at, yaw + 8, 20, 1.1]);
        walk.yaw = yaw + 8;
        return;
      }
      camera.push([at + 0.1, yaw, 20, 1.1], [at + 1, yaw, 6, 1.1]);
      goes.push({ from: at + 0.05, to: at + 1.45, piece, place: below, with: [center] });
      turns.push([at + 0.5, moves.at(-1)!]);
      at += 1.9;
      now = afterMoves(now, isOnlyDown ? moves.slice(-1) : moves);
      camera.push([at - 0.3, yaw, 6, 1.1]);
    });
    return { camera, turns, goes, glows, lasts: at + 0.3 };
  };
  const match = goDown([DOWN[0]], 'match', endOf(daisy.camera));
  const down = goDown(DOWN, 'down', endOf(match.camera));
  const [, yaw] = down.camera.at(-1)!;

  return {
    setup,
    scenes: [
      { lasts: 6, title: 'Don’t solve it all at once', text: 'You build a cube piece by piece. The first part is a **white cross**.', shows: () => true, camera: [[0, 20, 35, 0.96], [6, 95, 30, 1.04]] },
      {
        lasts: 8.5, title: 'The centers never move', text: 'However you turn, they stay where they are. So they show you where each color goes.', shows: isCenter, camera: [[0, 95, 30, 1.04], [8.5, 150, 24, 1.06]],
        turns: [[1.5, 'R'], [2.1, 'U'], [2.7, "F'"], [3.3, 'L'], [4.9, "L'"], [5.5, 'F'], [6.1, "U'"], [6.7, "R'"]],
      },
      {
        lasts: 8.5, title: 'These four edges make the cross', text: 'An **edge** is a piece with two colors, here white and one more. Forget the gray ones for now.', shows: matters,
        camera: [[0, 150, 24, 1.06], [4, 285, -16, 1.1], [8.5, 425, 24, 1.06]], lines: { from: 1, to: 8, pieces: isWhiteEdge },
      },
      { ...daisy, title: 'First, all four go up around yellow', text: 'Up there, any spot is fine. It looks like a **daisy**.', shows: matters },
      { ...match, title: 'Now the colors have to match', text: 'They won’t all fit at once. Take one edge and turn the top until it meets its **own color**.', shows: matters },
      { ...down, title: 'Two turns, and it’s down at white', text: 'Then the next one: match the color, two turns down, until all four are there.', shows: matters },
      {
        lasts: 7.5, title: 'That’s the white cross', text: 'Four white edges, and each one is next to its own color. Now it’s your turn!', shows: matters,
        camera: [endOf(down.camera), [2.6, yaw + 50, -44, 1.1], [7.5, yaw + 175, -40, 1.1]], glows: { from: 0.6, pieces: (p) => isWhiteEdge(p) || (isCenter(p) && !has(p, 'Yellow')) },
      },
    ],
  };
}
