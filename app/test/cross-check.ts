// Checks a cross by the colors of the stickers, on the separate sticker cube. It shares nothing with the solver.
import type { Slot } from '../src/cases/cases.ts';
import type { SideColors } from '../src/cube/colors.ts';
import { StickerCube } from './sticker-cube.ts';

/** Whether these moves, done on a solved cube held this way, leave the bottom cross and these pairs done. */
export function hasCross(moves: readonly string[], slots: readonly Slot[], colors: SideColors): boolean {
  const seen = [...new StickerCube().apply(moves.join(' ')).facelets()].map((letter) => colors[letter as keyof SideColors]);
  const side = (face: string) => 'URFDLB'.indexOf(face) * 9;
  const right = (face: string, at: number) => seen[side(face) + at] === colors[face as keyof SideColors];
  // Bottom: 1 is next to the front, 3 left, 5 right, 7 back.
  const cross = [1, 3, 5, 7].every((at) => right('D', at)) && ['F', 'R', 'B', 'L'].every((f) => right(f, 7) && right(f, 4)) && right('D', 4);
  const PAIR: Record<Slot, [string, number][]> = {
    FR: [['F', 5], ['F', 8], ['R', 3], ['R', 6], ['D', 2]], FL: [['F', 3], ['F', 6], ['L', 5], ['L', 8], ['D', 0]],
    BL: [['B', 5], ['B', 8], ['L', 3], ['L', 6], ['D', 6]], BR: [['B', 3], ['B', 6], ['R', 5], ['R', 8], ['D', 8]],
  };
  return cross && slots.every((s) => PAIR[s].every(([face, at]) => right(face, at)));
}
