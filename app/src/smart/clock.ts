/** No packet is this late without the connection dropping, in ms. More means that the clocks disagree. */
export const CLEARLY = 5_000;
/** How long to look back for the fastest packet, in ms. */
const WINDOW = 30_000;

/**
 * The time since a solve started. The cube's own clock is the most exact, so that one counts. But it can start over,
 * for example after a lost connection. When it clearly disagrees with the PC's clock, the PC is right, and the cube's
 * clock counts on from there.
 */
export class SolveClock {
  private readonly startedAt: number;
  /** What the cube's clock said at the start, or would have said. */
  private zero: number | null;
  private last = 0;

  /** `at` is on the PC's clock. `cubeTime` is null when it didn't start with a turn. */
  constructor(at: number, cubeTime: number | null) {
    this.startedAt = at;
    this.zero = cubeTime;
  }

  /** In ms. `at` is when it happened by the PC's clock, as far as that is known. */
  since(cubeTime: number, at: number): number {
    const byPc = Math.max(0, at - this.startedAt);
    // Whole numbers of 32 bits, so counting past the end is no jump.
    const byCube = this.zero === null ? null : (cubeTime - this.zero) | 0;
    if (byCube === null || Math.abs(byCube - byPc) > CLEARLY) {
      if (this.zero !== null) this.zero = Math.round(cubeTime - byPc);
      return this.last = Math.max(this.last, byPc);
    }
    return this.last = Math.max(this.last, byCube);
  }
}

/**
 * Puts the cube's own clock on this PC's clock. Packets can come late but never early, so the fastest one of the
 * last while tells best how far the two clocks are apart. That also follows clocks that slowly drift.
 */
export class CubeClock {
  private seen: { arrived: number; ahead: number }[] = [];

  add(cubeTime: number, arrived: number): void {
    const ahead = arrived - cubeTime;
    this.seen = this.seen.filter((s) => s.arrived > arrived - WINDOW);
    // The cube's clock started over or jumped. What was known about it means nothing any more.
    if (this.seen.some((s) => Math.abs(s.ahead - ahead) > CLEARLY)) this.seen = [];
    this.seen.push({ arrived, ahead });
  }

  /** A time of the cube, as performance.now() would have said it. Null before the first turn. */
  toLocal(cubeTime: number): number | null {
    return this.seen.length ? cubeTime + Math.min(...this.seen.map((s) => s.ahead)) : null;
  }
}
