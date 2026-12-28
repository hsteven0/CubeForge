// A second, independent cube model: 54 stickers with positions in space, turned
// by real 90 degree rotations. It shares nothing with cubie.ts, so it can check it.
// x = right, y = up, z = towards you.

type Vec = [number, number, number];
interface Sticker { pos: Vec; normal: Vec; letter: string }

const FACE_AXES: Record<string, { normal: Vec; right: Vec; down: Vec }> = {
  U: { normal: [0, 1, 0], right: [1, 0, 0], down: [0, 0, 1] },
  R: { normal: [1, 0, 0], right: [0, 0, -1], down: [0, -1, 0] },
  F: { normal: [0, 0, 1], right: [1, 0, 0], down: [0, -1, 0] },
  D: { normal: [0, -1, 0], right: [1, 0, 0], down: [0, 0, -1] },
  L: { normal: [-1, 0, 0], right: [0, 0, 1], down: [0, -1, 0] },
  B: { normal: [0, 0, -1], right: [-1, 0, 0], down: [0, -1, 0] },
};
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

function slots(): Sticker[] {
  return [...'URFDLB'].flatMap((letter) => {
    const { normal, right, down } = FACE_AXES[letter];
    return Array.from({ length: 9 }, (_, i) => {
      const c = (i % 3) - 1, r = Math.floor(i / 3) - 1;
      const pos = normal.map((n, k) => n + right[k] * c + down[k] * r) as Vec;
      return { pos, normal, letter };
    });
  });
}

/** Clockwise quarter turn as seen from outside: v -> (v.n)n - n x v for the part across n. */
function turn(v: Vec, n: Vec): Vec {
  const along = dot(v, n), c = cross(n, v);
  return n.map((x, k) => x * along - c[k]) as Vec;
}

export class StickerCube {
  private stickers = slots();

  move(name: string): this {
    const { normal } = FACE_AXES[name[0]];
    const times = name.endsWith('2') ? 2 : name.endsWith("'") ? 3 : 1;
    for (let i = 0; i < times; i++) {
      this.stickers = this.stickers.map((s) =>
        dot(s.pos, normal) === 1 ? { ...s, pos: turn(s.pos, normal), normal: turn(s.normal, normal) } : s);
    }
    return this;
  }

  apply(moves: string): this {
    moves.split(/\s+/).filter(Boolean).forEach((m) => this.move(m));
    return this;
  }

  /** The letter showing at a face, by the piece position and side it is on. */
  facelets(): string {
    return slots().map((slot) => this.stickers.find((s) =>
      s.pos.every((v, k) => v === slot.pos[k]) && s.normal.every((v, k) => v === slot.normal[k]))!.letter).join('');
  }

  /**
   * True when, on the face with centre `bottom`, all four edges are solved, and
   * likewise the corner and edge of every slot, given by its two side centres.
   */
  hasCrossAnd(bottom: string, slotSides: string[]): boolean {
    const now = this.facelets(), all = slots();
    const down = FACE_AXES[bottom].normal;
    const solvedAt = (wanted: Vec) => all.every((slot, i) =>
      !slot.pos.every((v, k) => v === wanted[k]) || now[i] === slot.letter);
    const sides = [...'URFDLB'].map((f) => FACE_AXES[f].normal).filter((n) => dot(n, down) === 0);
    const add = (...vs: Vec[]) => vs.reduce((a, b) => a.map((v, k) => v + b[k]) as Vec);
    return sides.every((n) => solvedAt(add(down, n))) && slotSides.every((pair) => {
      const edge = add(FACE_AXES[pair[0]].normal, FACE_AXES[pair[1]].normal);
      return solvedAt(edge) && solvedAt(add(edge, down));
    });
  }
}
