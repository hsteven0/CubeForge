// What makes one solution nicer than another. Every number of our own is in here, to be adjusted after using it. Lower is better.
// Added to these is algSpeed's rating, whose numbers are in algSpeed.ts and stay as they are.

export const COSTS = {
  /** Picking the cube up with one thumb on top or at the bottom instead of in front. */
  thumbOnTop: 0.8,
  thumbAtBottom: 0.8,
  /** Only for an R2 or L2 as the first turn, which then ends in home grip. */
  thumbOnBack: 1.1,
  /** For each regrip, on top of the time that algSpeed counts for it. */
  regrip: 1.5,
  /** For each B, B' and B2. The first turn is free when it's a B or B' with a thumb on top or at the bottom, because it's a normal flick there. */
  backTurn: 0.7,
  /** For each F2 and B2 after the first one. */
  moreHalfTurns: 0.8,
  /** Another side has to be in front than now. */
  otherFront: 0.9,
  /** At the end the hands aren't in home grip. */
  notHomeAtEnd: 0.7,
  /** For each pair that ends up in front and not in the back. */
  pairInFront: 0.8,
};

/** The list next to the cube. */
export const LIST = {
  most: 4,
  /** In at least so many turns two of them have to differ. */
  apart: 3,
  /** So much worse than the nicest one takes one of the five bars away. */
  forEachBar: 0.7,
};
