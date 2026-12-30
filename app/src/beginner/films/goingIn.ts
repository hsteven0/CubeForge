// What the films of the white corners and the middle layer have in common: one piece after another goes into its place, with the turns of the
// solver. The cube itself is never turned there, the camera walks around it instead.

import type { Move } from '../../cube/notation.ts';
import { afterMoves, nameOf, pieceNamed, type Pieces as Position } from '../pieces.ts';
import { solve, withoutTurningCube } from '../solver.ts';
import { endOf, type FilmTurn, type Goes, type Look, type Scene, Walk, yawOf } from './film.ts';

interface Entry {
  piece: string;
  centers: readonly string[];
  /** It only comes out. */
  isOut: boolean;
  /** Turning the top until it's in line, and the algorithm. */
  line: readonly Move[];
  algorithm: readonly Move[];
  /** After so many turns of the algorithm it goes along with this corner. */
  pair?: { from: number; corner: string };
}
/** Everything the solver does in one step. */
function entriesFor(start: Position, step: number): Entry[] {
  let all: Move[] = [];
  return solve(start).filter((c) => c.step === step).map((c) => {
    const before = withoutTurningCube(all).length;
    all = [...all, ...c.moves];
    const moves = withoutTurningCube(all).slice(before);
    const lines = c.moves.slice(0, c.ready).filter((m) => m[0] === 'U').length;
    return { piece: c.pieces[0], centers: c.centers ?? [], isOut: c.part === 'out', line: moves.slice(0, lines), algorithm: moves.slice(lines), ...(c.pair && { pair: { from: c.pair.from - c.ready, corner: c.pair.corner } }) };
  });
}

/** Only one half of it, slowly: getting it in line, looking where it goes, or the algorithm. */
type Half = 'line' | 'look' | 'algorithm';
type Part = Pick<Scene, 'camera' | 'turns' | 'goes' | 'glows' | 'lasts'>;

export class GoingIn {
  private now: Position;
  private readonly entries: Entry[];
  private readonly walk = new Walk(405);
  private readonly isCorners: boolean;
  camera: Look;

  constructor(start: Position, step: 1 | 2, camera: Look) {
    this.now = start;
    this.entries = entriesFor(start, step);
    this.isCorners = step === 1;
    this.camera = camera;
  }

  /** The next scene, with these entries. `pace` is how long each turn of an algorithm takes with its pause, in ms. */
  scene(which: readonly number[], pace: number, half?: Half): Part {
    const { isCorners, walk } = this;
    const camera: Look[] = [this.camera];
    const turns: FilmTurn[] = [];
    const goes: Goes[] = [];
    let glows: Scene['glows'];
    let t = 0.2;
    for (const i of which) {
      const { piece, centers, isOut, line, algorithm, pair } = this.entries[i];
      const isInLine = half === 'look' || half === 'algorithm';
      const from = pieceNamed(this.now, piece).at;
      const inLine = afterMoves(this.now, isInLine ? [] : line);
      const end = afterMoves(inLine, algorithm);
      const place = isOut ? from : pieceNamed(end, piece).at;
      // The corners know their centers from where they are, the edges from the solver.
      const own = isCorners ? pieceNamed(this.now, piece).stickers.map((s) => s.color).filter((c) => c !== 'White') : centers;
      const yaw = walk.to(yawOf(place));
      camera.push([t + 0.9, yaw, 27, 1.1]);
      if (!isInLine && line.length) {
        goes.push({ from: t + 0.5, to: t + (half ? 3.1 : 1.9), piece, place: isCorners ? [place[0], 1, place[2]] : pieceNamed(inLine, piece).at, with: isCorners ? own : own.slice(0, 1) });
        turns.push([t + (half ? 2.2 : 1.05), line[0], 800]);
        t += half ? 3.1 : 1.95;
      } else t += isInLine ? 0.3 : 0.9;
      if (half === 'line') {
        const shown = [piece, ...(isCorners ? own : own.slice(0, 1))];
        glows = { from: t, pieces: (p) => shown.includes(nameOf(p)) };
        t += isCorners ? 1.5 : 1.6;
        this.now = inLine;
      } else if (half === 'look') {
        goes.push({ from: t + 0.3, to: t + 4.6, piece, place, with: own.slice(1, 2) });
        t += 4.7;
      } else {
        const long = (algorithm.length * pace) / 1000;
        const over = t + 0.7 + long;
        const meets = pair ? t + 0.5 + (pair.from * pace) / 1000 : Infinity;
        goes.push({ from: t, to: Math.min(meets, over), piece, place: isOut ? null : place, with: isCorners && !isOut ? own : [] });
        if (pair) goes.push({ from: meets, to: over, piece, place, with: [pair.corner] });
        algorithm.forEach((move, k) => turns.push([t + 0.5 + (k * pace) / 1000, move, pace - 40]));
        t += 1.1 + long;
        this.now = end;
      }
      camera.push([t - 0.1, yaw + 4, 27, 1.1]);
      walk.yaw = yaw + 4;
    }
    this.camera = endOf(camera);
    return { camera, turns, goes, ...(glows && { glows }), lasts: t + 0.3 };
  }
}
