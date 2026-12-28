import type { CaseSetId, Slot } from '../../cases/cases.ts';

export type Filter = 'all' | 'learning' | 'known';

/** What someone was doing on the F2L, OLL or PLL page. It is kept while they visit other pages. */
export interface AlgorithmPageState {
  set: CaseSetId;
  tab: 'algorithm' | 'trainer';
  /** Number of the case on the cube. */
  shown: number;
  /** Only used for F2L. */
  slot: Slot;
  /** How far its algorithm was played. */
  step: number;
  search: string;
  filter: Filter;
  /** Original names of the groups that are folded up. */
  folded: ReadonlySet<string>;
  /** Algorithms picked from the menu that aren't the main one. Keys come from spotKey. */
  picked: ReadonlyMap<string, string>;
  movesHidden: boolean;
  /** Goes up when the shown case should be scrolled into view. */
  reveal: number;
}

export const newPageState = (set: CaseSetId): AlgorithmPageState => ({
  set, tab: 'algorithm', shown: 1, slot: 'FR', step: 0, search: '', filter: 'all', folded: new Set(), picked: new Map(), movesHidden: false, reveal: 0,
});

export type ChangePage = (change: Partial<AlgorithmPageState>) => void;
