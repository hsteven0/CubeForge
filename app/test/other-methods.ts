// Made-up solves by people who build blocks first, without a cross and pairs. The solution is put together from the kinds of turns each
// step of that method uses, and the scramble is whatever it solves.
import { CASES } from '../src/cases/cases.ts';
import { applyMove, SOLVED } from '../src/cube/cube.ts';
import { FACES } from '../src/cube/geometry.ts';
import { type Move, parseAlgorithm } from '../src/cube/notation.ts';
import { plainStep } from '../src/scramble/plainTurns.ts';

type Random = () => number;
export const METHODS = ['Petrus', 'ZZ', 'Roux'] as const;

export function blocksFirst(method: (typeof METHODS)[number], random: Random): Move[] {
  const pick = <T>(all: readonly T[]) => all[Math.floor(random() * all.length)];
  const turns = (sides: string, count: number) => {
    const all: Move[] = [];
    while (all.length < count) { const side = pick([...sides]); if (side !== all.at(-1)?.[0]) all.push(side + pick(['', "'", '2'])); }
    return all;
  };
  const some = (least: number, most: number) => least + Math.floor(random() * (most - least + 1));
  const lastPair = () => [...parseAlgorithm(pick(["U R U' R'", "R U R'", "U2 R U R'", "R U' R'", "U' R U2 R'", "R U2 R' U' R U R'"]))];
  // Its edges are the right way around already, so only corners are left to turn and then everything to its place.
  const lastLayer = () => [...parseAlgorithm(pick(["R U R' U R U2 R'", "R U2 R' U' R U' R'", "R U2 R2 U' R2 U' R2 U2 R", "R2 D R' U2 R D' R' U2 R'"])), ...parseAlgorithm(pick(['', 'U', "U'", 'U2'])), ...parseAlgorithm(pick(pick(CASES.pll).algorithms as string[]))];
  let hands: Move[];
  if (method === 'Petrus') {
    // 2x2x3 on the left, then the edges, then the right side with only two sides turning.
    hands = [...turns('URFDLB', some(12, 16)), ...parseAlgorithm(pick(["F U F'", "F R U R' F'", "U F R F'", "F' U' F", "B' U B"])), ...turns('RU', some(6, 10)), ...lastPair(), ...lastLayer()];
  } else if (method === 'ZZ') {
    // The edges and a line, then a block on each side.
    hands = [...turns('URFDLB', some(6, 9)), ...turns('LU', some(6, 9)), ...parseAlgorithm(pick(["U L' U L", "L' U' L", "L' U L"])), ...turns('RU', some(6, 10)), ...lastPair(), ...lastLayer()];
  } else {
    // A block on each side, the corners on top, and the last six edges.
    const six = Array.from({ length: some(5, 7) }, () => [`M${pick(['', "'", '2'])}`, `U${pick(['', "'", '2'])}`]).flat();
    hands = [...turns('URFDLB', some(7, 10)), ...turns('RU', some(7, 10)), ...lastPair(), ...parseAlgorithm(pick(["R U R' U R U2 R'", "R U2 R' U' R U' R'", "R U R' U' R' F R F'"])), ...six];
  }
  // As the cube reports it: single sides, a quarter at a time.
  let centers = SOLVED;
  return hands.flatMap((move) => {
    const { axis, amounts } = plainStep(centers, move);
    centers = applyMove(centers, move);
    return amounts.flatMap((n, i) => Array.from({ length: n === 2 ? 2 : n ? 1 : 0 }, () => FACES[axis + i * 3] + (n === 3 ? "'" : '')));
  });
}
