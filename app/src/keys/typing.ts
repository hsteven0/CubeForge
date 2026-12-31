// What happens to a cube that is turned with the keyboard. Unlike a smart cube it can also be rotated.

import { applyMove, type CubeState, SOLVED, turnBack } from '../cube/cube.ts';
import { inverse, join, type Move } from '../cube/notation.ts';

export const isRotation = (move: Move) => 'xyz'.includes(move[0]);

export class TypedCube {
  private readonly from: CubeState;
  private readonly moves: Move[] = [];
  state: CubeState;

  constructor(state: CubeState = SOLVED) {
    this.from = this.state = state;
  }

  turn(move: Move): void {
    this.moves.push(move);
    this.state = applyMove(this.state, move);
  }

  /** Every turn, with the ones of the same layer in a row as one. */
  get turns(): Move[] {
    return this.moves.reduce<Move[]>((all, move) => join(all, [move]), []);
  }

  /** Takes the last turn back, and returns how. */
  undo(): Move | null {
    const last = this.moves.pop();
    if (!last) return null;
    const [back] = inverse([last]);
    this.state = applyMove(this.state, back);
    return back;
  }

  /** With the rotations taken out, like a smart cube sees itself. */
  get straight(): CubeState {
    return turnBack(this.state);
  }

  get isUntouched(): boolean {
    return this.state === this.from;
  }

  /** Turns of the same layer in a row count as one, and rotations don't count. */
  get count(): number {
    const merged: { layer: string; quarters: number }[] = [];
    for (const move of this.moves) {
      const quarters = move.endsWith("'") ? 3 : 1;
      const last = merged.at(-1);
      if (last?.layer !== move[0]) merged.push({ layer: move[0], quarters });
      else if ((last.quarters + quarters) % 4) last.quarters += quarters;
      else merged.pop();
    }
    return merged.filter((m) => !isRotation(m.layer)).length;
  }
}
