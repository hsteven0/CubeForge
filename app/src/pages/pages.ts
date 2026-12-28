export type PageId = 'solve' | 'cross' | 'f2l' | 'oll' | 'pll' | 'smart' | 'settings';

export const PAGES: Record<PageId, { title: string; about: string }> = {
  solve: { title: 'Solve', about: 'Full solves, timed' },
  cross: { title: 'Cross', about: 'Plan your first four edges' },
  f2l: { title: 'F2L', about: 'Pair and insert, 41 cases' },
  oll: { title: 'OLL', about: 'Orient the last layer, 57 cases' },
  pll: { title: 'PLL', about: 'Permute the last layer, 21 cases' },
  smart: { title: 'Smart cube', about: '' },
  settings: { title: 'Settings', about: '' },
};
