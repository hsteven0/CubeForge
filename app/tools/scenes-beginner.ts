// The states of beginner mode for visit-pages.ts: Solve with help, entering a cube, the turns, the seven steps, every film, and a smart cube.
import type { Page } from 'playwright-core';
import { cubeForStep } from '../src/beginner/stepCubes.ts';
import { positionOf } from '../src/playback/speed.ts';
import type { Scene } from './scenes.ts';
import { between, button, card, colorsOf, connectCube, enter, film, FILMS_SEEN, holdsIt, MIXED, realCube, side, solution, STEP_NAMES, tab, turnReal, watchAgain } from './use-beginner.ts';
import { seededRandom } from '../test/fake-cube.ts';
import { turn } from './pretend.ts';

type Extra = Pick<Scene, 'name' | 'app' | 'after'>;
export const FAST = positionOf(10);
export const records = FILMS_SEEN;
const escape = (p: Page) => p.keyboard.press('Escape');
const wait = (p: Page, ms: number) => p.waitForTimeout(ms);
const colors = colorsOf(MIXED);
/** Clicks through the pieces until this step is on. */
const toStep = async (p: Page, step: number) => { await p.locator('.guide-steps li button', { hasText: STEP_NAMES[step] }).first().click(); await wait(p, 900); };

export const guide: Extra[] = [
  { name: 'start', app: async (p) => { await side(p, 'Solve'); await p.locator('.start-cube:not(.waiting)').waitFor(); } },
  { name: 'method-window', app: (p) => p.locator('.sidebar .method').click(), after: escape },
  { name: 'example', app: async (p) => { await card(p, /example/); await wait(p, 1200); } },
  { name: 'why', app: (p) => button(p, 'Why?').click() , after: (p) => button(p, 'Close the explanation').click() },
  { name: 'view-menu', app: (p) => button(p, 'View').click(), after: escape },
  { name: 'controls-menu', app: (p) => button(p, 'Controls').click(), after: escape },
  { name: 'shortcuts', app: (p) => button(p, 'Shortcuts').click(), after: escape },
  { name: 'wrong-turn', app: async (p) => { await p.keyboard.press('Backquote'); await p.keyboard.press('KeyW'); await wait(p, 500); }, after: async (p) => { await p.keyboard.press('Backspace'); await p.keyboard.press('Backquote'); await wait(p, 300); } },
  ...STEP_NAMES.slice(1).map((name, i): Extra => ({ name: `at-${name.toLowerCase().replace(' ', '-')}`, app: (p) => toStep(p, i + 1) })),
  { name: 'part-done', app: async (p) => { await toStep(p, 3); await button(p, 'Previous step').click(); for (let i = 0; i < 20 && !(await button(p, 'Continue').count()); i++) { await button(p, 'Next turn').click({ timeout: 900 }).catch(() => {}); await wait(p, 260); } await wait(p, 1200); } },
  { name: 'solved', app: async (p) => { await toStep(p, 6); for (let i = 0; i < 80 && !(await p.locator('.case-title.solved').count()); i++) { await p.locator('.buttons .primary').click({ timeout: 700 }).catch(() => {}); await wait(p, 230); } await wait(p, 7600); } },
];
export const entering: Extra[] = [
  { name: 'enter-first', app: async (p) => { await side(p, 'Solve'); await card(p, /My own cube/); await wait(p, 300); } },
  { name: 'enter-half', app: async (p) => { await p.keyboard.press('Enter'); await wait(p, 200); for (const i of [18, 19, 20, 21, 23]) { await p.keyboard.press(colors[i][0].toLowerCase()); await wait(p, 80); } } },
  { name: 'enter-tips', app: (p) => button(p, 'Tips').click(), after: escape },
  { name: 'enter-turn-the-cube', app: async (p) => { await enter(p, colors, undefined, undefined, 0, 1); await wait(p, 100); } },
  { name: 'enter-filled-in', app: async (p) => { await enter(p, colors, undefined, undefined, 1, 4); await enter(p, colors, undefined, async (q) => { if (await q.locator('.faces-you').count()) await q.keyboard.press('Enter'); }, 4, 5); } },
  { name: 'enter-ready', app: async (p) => { await p.keyboard.press('Enter'); await wait(p, 200); await enter(p, colors, undefined, undefined, 5); await p.locator('.enter-panel h2', { hasText: 'ready' }).waitFor(); } },
  { name: 'own-cube', app: async (p) => { await button(p, 'Start solving').click(); await wait(p, 1200); } },
  { name: 'enter-wrong', app: async (p) => { await button(p, 'Change colors').click(); await wait(p, 300); await p.locator('.big-side button').nth(5).click(); await p.locator('.big-side button').nth(5).click(); await wait(p, 900); await button(p, 'Check my cube').click(); await p.locator('.enter-panel h2.bad').waitFor(); await wait(p, 300); }, after: (p) => button(p, 'Cancel').click() },
];
export const turns: Extra[] = [
  { name: 'turns', app: async (p) => { await side(p, 'The turns'); await wait(p, 300); } },
  { name: 'turns-done', app: async (p) => { await p.locator('.all-turns .tile').getByText("B'", { exact: true }).click(); await wait(p, 1700); } },
  { name: 'turns-practice', app: async (p) => { await tab(p, /Practice/); await wait(p, 1700); } },
  { name: 'turns-wrong-pick', app: async (p) => { await p.locator('.all-turns .tile').getByText('B2', { exact: true }).click(); } },
  { name: 'turns-right', app: async (p) => { for (const t of await p.locator('.all-turns .tile').all()) { if ((await p.locator('.turns-foot h2').innerText()).startsWith('Right')) break; await t.click(); } }, after: (p) => tab(p, /Learn/) },
];
/** Learn, the cases, and Practice in all its moments. */
export const steps: Extra[] = STEP_NAMES.flatMap((name, i): Extra[] => [
  { name: `step${i + 1}-learn`, app: async (p) => { await side(p, name); await wait(p, 1200); } },
  { name: `step${i + 1}-cases`, app: async (p) => { await p.getByRole('button', { name: /^Look at the \d cases/ }).click(); await wait(p, 700); } },
  { name: `step${i + 1}-practice`, app: async (p) => { await tab(p, /Practice/); await wait(p, 500); } },
  { name: `step${i + 1}-hint`, app: async (p) => { await p.locator('.buttons .button, .case-panel .button', { hasText: /hint|Show me/ }).first().click(); await wait(p, 500); } },
  { name: `step${i + 1}-moves`, app: async (p) => { await p.locator('.case-panel .button', { hasText: 'Show the moves' }).click(); await wait(p, 1100); }, after: (p) => tab(p, /Learn/) },
]);
const MOMENTS: [name: string, scene: number, seconds: number][] = [['The turns', 6, 5.4], ['White cross', 3, 1.9], ['White corners', 2, 2], ['Middle layer', 4, 3], ['Yellow cross', 3, 3], ['Yellow face', 6, 3], ['Last corners', 3, 2.4], ['Last edges', 3, 3]];
export const films: Extra[] = MOMENTS.map(([name, scene, seconds]) => ({ name: `film-${name.toLowerCase().replace(' ', '-')}`, app: async (p) => { await side(p, name); await watchAgain(p); await film(p, scene, seconds); await p.keyboard.press('Space'); await wait(p, 200); }, after: escape }));
export const smart: Extra[] = [
  { name: 'cube-start', app: async (p) => { await p.evaluate(() => { (window as any).__pretend.link.nearby = true; }); await connectCube(p); await side(p, 'Solve'); await wait(p, 400); } },
  { name: 'cube-mix-up', app: async (p) => { await card(p, /My GAN/); await wait(p, 500); } },
  { name: 'cube-mix-up-hold', app: async (p) => { await button(p, 'Recenter').click(); await wait(p, 400); }, after: (p) => button(p, 'Cancel').click() },
  { name: 'cube-guide-hold', app: async (p) => { await turn(p, "R U F' L D' B R' U U F L' D B' R"); await wait(p, 500); await button(p, 'Start solving').click(); await wait(p, 1500); } },
  { name: 'cube-guide', app: async (p) => { await holdsIt(p); await wait(p, 900); } },
  { name: 'cube-wrong-turn', app: async (p) => { const next = solution(await realCube(p))[0]; await turnReal(p, [next[0] === 'B' ? 'L' : 'B']); await wait(p, 600); } },
  { name: 'cube-lost', app: async (p) => { await p.evaluate(() => { const { link } = (window as any).__pretend; link.nearby = false; link.drop(); }); await wait(p, 500); }, after: async (p) => { await p.evaluate(() => { const { link } = (window as any).__pretend; link.nearby = true; link.advertise(); }); await wait(p, 900); } },
  { name: 'cube-learn', app: async (p) => { await side(p, 'White corners'); await wait(p, 900); } },
  { name: 'cube-practice-waits', app: async (p) => { await tab(p, /Practice/); await wait(p, 500); } },
  { name: 'cube-practice', app: async (p) => { await turn(p, between(await realCube(p), cubeForStep(1, seededRandom(4)).starts[0])); await p.waitForFunction(() => document.querySelector('.case-title h2')?.textContent === 'Your turn'); await wait(p, 300); }, after: (p) => tab(p, /Learn/) },
  { name: 'cube-turns', app: async (p) => { await side(p, 'The turns'); await tab(p, /Learn/); await turn(p, 'F'); await wait(p, 500); } },
];
export const known: Extra[] = [
  { name: 'all-steps-card', app: async (p) => { await side(p, 'Last edges'); await button(p, 'I know this step').click(); await wait(p, 5200); }, after: escape },
  { name: 'start-knows-all', app: async (p) => { await side(p, 'Solve'); await wait(p, 400); } },
];
export const knownRecords: [string, string, unknown][] = [...FILMS_SEEN, ...['turns', 'step1', 'step2', 'step3', 'step4', 'step5', 'step6'].map((id): [string, string, unknown] => ['known-step', id, true])];
