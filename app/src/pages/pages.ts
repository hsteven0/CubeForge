import { STEPS } from '../beginner/chunk.ts';

/** How someone solves. The sidebar shows the pages of that method. */
export const METHODS = ['beginner', 'cfop'] as const;
export type Method = (typeof METHODS)[number];

export const STEP_IDS = ['step1', 'step2', 'step3', 'step4', 'step5', 'step6', 'step7'] as const;
export type StepId = (typeof STEP_IDS)[number];
export type PageId = 'help' | 'turns' | StepId | 'solve' | 'cross' | 'f2l' | 'oll' | 'pll' | 'smart' | 'settings';

const STEP_ABOUT = [
  'Four white edges around the white center', 'The first layer, all the way around', 'Four edges, one short algorithm for each side', 'Only look at the yellow edges on top',
  'Turn the corners until the top is all yellow', 'Swap the top corners into place', 'Move the last edges around, and it’s solved',
];
const stepPages = Object.fromEntries(STEP_IDS.map((id, i) => [id, { title: STEPS[i], about: STEP_ABOUT[i] }])) as Record<StepId, { title: string; about: string }>;

export const PAGES: Record<PageId, { title: string; about: string }> = {
  help: { title: 'Solve', about: 'Any cube, step by step' },
  turns: { title: 'The turns', about: 'What the letters mean' },
  ...stepPages,
  solve: { title: 'Solve', about: 'Full solves, timed' },
  cross: { title: 'Cross', about: 'Plan your first four edges' },
  f2l: { title: 'F2L', about: 'Pair and insert, 41 cases' },
  oll: { title: 'OLL', about: 'Orient the last layer, 57 cases' },
  pll: { title: 'PLL', about: 'Permute the last layer, 21 cases' },
  smart: { title: 'Smart cube', about: '' },
  settings: { title: 'Settings', about: '' },
};

/** The pages of each method. Solve is the same page in both, where it's called Timer for beginners. The other two belong to no method. */
export const PAGES_OF: Record<Method, readonly PageId[]> = {
  beginner: ['help', 'solve', 'turns', ...STEP_IDS],
  cfop: ['solve', 'cross', 'f2l', 'oll', 'pll'],
};
export const isStep = (page: PageId): page is StepId => (STEP_IDS as readonly string[]).includes(page);
/** The method that has to be on for this page. It changes only when the page isn't one of its own. */
export const methodFor = (page: PageId, now: Method): Method => METHODS.find((m) => m !== now && PAGES_OF[m].includes(page) && !PAGES_OF[now].includes(page)) ?? now;
