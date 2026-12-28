import { createContext } from 'react';
import type { Breakdown } from '../../../smart/breakdown/breakdown.ts';
import type { Recording } from '../../../smart/recording.ts';
import type { Solve } from '../../../state/history.ts';

/** A replay that is on screen. */
export interface Shown {
  solve: Solve;
  recording: Recording;
  breakdown: Breakdown;
  /** Counts up with every "Replay solve" or card that is clicked, so the same one can be clicked again. */
  request: number;
  /** The card to start at, and whether to play right away. */
  card: number;
  play: boolean;
}

interface Review {
  shown: Shown | null;
  /** The card that is lit, while a replay is on screen. */
  lit: number | null;
  replay: (what: Omit<Shown, 'request'>) => void;
  /** Opens the breakdown and replay of any solve, from its details. */
  open: (solve: Solve, number: number) => void;
}

export const ReviewContext = createContext<Review>({ shown: null, lit: null, replay: () => {}, open: () => {} });
