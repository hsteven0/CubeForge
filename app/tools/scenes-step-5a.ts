import type { Page } from 'playwright-core';
import { CASES } from '../src/cases/cases.ts';
import { FACES } from '../src/cube/geometry.ts';
import { inverse, parseAlgorithm } from '../src/cube/notation.ts';
import { injectPretend, pretend, turn } from './pretend.ts';
import { act, type Scene } from './scenes.ts';
import { records as crossRecords } from './scenes-step-4.ts';
import { records as solveRecords } from './scenes-step-3.ts';
import { openPage } from './use-own.ts';
import { waitFor } from './use-page.ts';
import { followScramble, said, turnGreen } from './use-smart.ts';
import { ready, scrambleText } from './use-timer.ts';

export const records = () => [...solveRecords(), ...crossRecords()];
/** Before the first scene, in the app. */
export const prepare = injectPretend;

const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true });
const title = (p: Page, text: string) => waitFor(text, async () => (await p.locator('.smart h2').innerText()) === text, 25_000);
const smart = (p: Page) => openPage(p, 'Connect');
const problem = (p: Page, kind: string) => p.evaluate((k) => { (window as any).__pretend.link.problem = k ? Object.assign(new Error('x'), { kind: k }) : null; }, kind);
const mockSmart = async (p: Page, cube: string) => { await act(p, 'go', 'smart'); await act(p, 'cube', cube); };

/** The scramble and position of the app on a page of the mockup, with a cube connected. */
async function mockWith(p: Page, app: Page, page: 'solve' | 'cross' | 'oll', guide: string, turned: string[]): Promise<void> {
  const label = await app.locator('.scramble .tiles').getAttribute('aria-label') ?? '';
  const all = /^Scramble: (.*)$/.exec(label)?.[1].split(' ') ?? turned;
  const name = await app.locator('.stage-hint b').innerText({ timeout: 200 }).catch(() => '');
  const number = CASES.oll.find((c) => c.name === name)?.number ?? 1;
  await p.evaluate(([where, moves, n, back]) => {
    const { S } = (window as any).__m;
    if (where === 'cross') { Object.assign(S.x, { type: 'X-Cross', slots: ['BR'], res: ['BR'], scr: moves.join(' '), sol: ['R'], all: [{ m: 'R', k: 0, v: 1, g: 0, e: 1, b: 0, s: [0, 0], x: [] }], least: 1, pick: 0, pre: [], own: [], hs: {}, ap: true, rev: false, step: 0, hint: 0 }); S.cross.seq = [{ s: moves, scr: moves.join(' '), sol: ['R'], res: ['BR'], y: 'X-Cross' }]; } else S[where].seq = [where === 'solve' ? moves.join(' ') : { n, h: back.join(' '), s: moves, sl: 'FR' }];
    S[where].ti = 0;
  }, [page, all, number, inverse(turned)] as const);
  await act(p, 'cube', 'on'); await act(p, 'go', page); if (page !== 'solve') await act(p, 'mode', 'train'); await act(p, 'guide', guide);
  // It always shows the whole scramble. The app shows what is really on the cube.
  if (page !== 'oll') await p.evaluate((moves) => { const { main } = (window as any).__m; main.reset(); main.now(moves); }, turned);
}
const oneFrameLater = (p: Page) => p.waitForTimeout(150);
let done: string[] = [];
const solvedAgain = async (p: Page) => { await pretend(p, (x) => x.solved()); await waitFor('it again', async () => { await pretend(p, (x) => x.link.advertise()); return (await p.locator('.tag').innerText()) === 'Live cube'; }); };

export const scenes: Scene[] = [
  { name: 'smart-looking', app: async (p) => { await pretend(p, (x) => { x.link.nearby = false; }); await smart(p); }, mockup: async (p) => { await mockSmart(p, 'off'); await p.addStyleTag({ content: '.dv{display:none!important}' }); } },
  { name: 'smart-none-found', app: (p) => title(p, 'No cubes found'), mockup: async (p) => { await mockSmart(p, 'off'); await act(p, 'near', 'none'); } },
  { name: 'smart-bluetooth-off', app: async (p) => { await problem(p, 'off'); await button(p, 'Look again').click(); await title(p, 'Bluetooth is off'); }, mockup: async (p) => { await mockSmart(p, 'off'); await act(p, 'near', 'bt'); } },
  { name: 'smart-found', app: async (p) => { await problem(p, ''); await pretend(p, (x) => { x.link.nearby = true; }); await button(p, 'Look again').click(); await p.locator('.found').waitFor(); }, mockup: (p) => mockSmart(p, 'off') },
  { name: 'smart-connecting', app: async (p) => { await pretend(p, (x) => { x.link.silent = true; }); await p.locator('.found .button').click(); await title(p, 'Connecting to your GAN i4'); }, mockup: (p) => mockSmart(p, 'wait') },
  { name: 'smart-will-not-connect', app: (p) => title(p, "Couldn't connect"), mockup: async (p) => { await mockSmart(p, 'off'); await act(p, 'near', 'fail'); } },
  { name: 'smart-hold-like-this', app: async (p) => { await pretend(p, (x) => { x.link.silent = false; }); await button(p, 'Try again').click(); await title(p, 'Hold your cube like this'); }, mockup: async (p) => { await mockSmart(p, 'on'); await act(p, 'mtgo'); } },
  { name: 'smart-connected', app: async (p) => { await button(p, 'Mine looks like this').click(); await title(p, 'GAN i4'); }, mockup: (p) => mockSmart(p, 'on') },
  { name: 'smart-reset-question', app: (p) => button(p, 'Reset to solved').click(), mockup: async (p) => { await mockSmart(p, 'on'); await act(p, 'rsq'); }, after: (p) => button(p, 'No').click() },
  { name: 'smart-skip-and-next-case', app: async (p) => { await button(p, 'Skip it').click(); await button(p, 'After each solve').click(); }, mockup: async (p) => { await mockSmart(p, 'on'); await act(p, 'opt', 'direct'); await act(p, 'opt', 'rec'); }, after: async (p) => { await button(p, 'I scramble it').click(); await p.locator('.choice').last().getByRole('button', { name: 'Manually' }).click(); } },
  { name: 'smart-lost', app: (p) => pretend(p, (x) => { x.link.nearby = false; x.link.drop(); }), mockup: (p) => mockSmart(p, 'lost') },
  { name: 'tag-lost', app: async (p) => { await openPage(p, 'OLL'); await p.getByRole('tab', { name: 'Algorithm' }).click(); }, mockup: async (p) => { await act(p, 'cube', 'lost'); await act(p, 'go', 'oll'); } },
  { name: 'tag-live', app: async (p) => { await pretend(p, (x) => { x.link.nearby = true; }); await waitFor('it again', async () => { await pretend(p, (x) => x.link.advertise()); return (await p.locator('.tag').innerText()) === 'Live cube'; }); }, mockup: async (p) => { await act(p, 'cube', 'on'); await act(p, 'go', 'oll'); } },
  {
    name: 'scramble-next-move-is-green',
    app: async (p) => { await openPage(p, 'Solve'); await ready(p); await waitFor('green', async () => (await p.locator('.tile.next').count()) === 1); const moves = (await scrambleText(p)).split(' '); done = moves.slice(0, 3); await turn(p, done.join(' ')); await oneFrameLater(p); },
    mockup: (p, a) => mockWith(p, a, 'solve', 'next', done),
  },
  {
    name: 'scramble-wrong-turn',
    app: async (p) => { const next = parseAlgorithm(await p.locator('.tile.next').innerText())[0]; const wrong = FACES.indexOf(next[0]) % 3 === 1 ? "F' D" : "R' D"; await turn(p, wrong); done = [...done, ...wrong.split(' ')]; await oneFrameLater(p); },
    mockup: (p, a) => mockWith(p, a, 'solve', 'wrong', done),
    after: async (p) => { await turn(p, (await p.locator('.scramble .tile').allInnerTexts()).join(' ')); done = done.slice(0, 3); },
  },
  { name: 'scrambled', app: async (p) => { await followScramble(p); done = (await scrambleText(p)).split(' '); }, mockup: (p, a) => mockWith(p, a, 'solve', 'done', done) },
  {
    name: 'solving-with-the-cube',
    app: async (p) => { const first = inverse(done)[0]; await turn(p, first); done = [...done, first]; await p.waitForTimeout(900); },
    mockup: async (p, a) => { await mockWith(p, a, 'solve', 'done', done); await p.keyboard.down('Space'); await p.waitForTimeout(650); await p.keyboard.up('Space'); await p.waitForTimeout(900); },
    after: async (p) => { await p.keyboard.press('Escape'); await p.locator('.timer.idle').waitFor(); await solvedAgain(p); },
  },
  {
    name: 'skipped-scramble',
    app: async (p) => {
      // The scramble it skips, so the mockup can show the same case.
      await openPage(p, 'OLL'); await p.getByRole('tab', { name: 'Trainer' }).click(); await ready(p); await waitFor('green', async () => (await p.locator('.scramble .tile.next').count()) === 1); done = (await scrambleText(p)).split(' ');
      await openPage(p, 'GAN i4'); await button(p, 'Skip it').click(); await openPage(p, 'OLL'); await waitFor('the case', async () => /on screen/.test(await said(p)));
    },
    mockup: async (p, a) => { await mockWith(p, a, 'oll', 'virt', done); }, after: async (p) => { await openPage(p, 'GAN i4'); await button(p, 'I scramble it').click(); },
  },
  {
    name: 'cross-trainer-scrambled',
    app: async (p) => { await openPage(p, 'Cross'); await p.getByRole('tab', { name: 'Trainer' }).click(); await ready(p); await turnGreen(p); await waitFor('scrambled', async () => /^Scrambled/.test(await said(p))); done = (await scrambleText(p)).split(' '); },
    mockup: (p, a) => mockWith(p, a, 'cross', 'done', done),
  },
  {
    name: 'cross-trainer-inspecting',
    app: async (p) => { await p.keyboard.down('Space'); await p.locator('.timer.ready').waitFor(); await p.keyboard.up('Space'); },
    mockup: async (p, a) => { await mockWith(p, a, 'cross', 'done', done); await p.keyboard.down('Space'); await p.waitForTimeout(650); await p.keyboard.up('Space'); }, shows: '1',
  },
  {
    name: 'cross-trainer-solving',
    app: async (p) => { await turn(p, 'U'); done = [...done, 'U']; await p.waitForTimeout(700); },
    mockup: async (p, a) => { await mockWith(p, a, 'cross', 'done', done); await p.keyboard.down('Space'); await p.waitForTimeout(650); await p.keyboard.up('Space'); await p.waitForTimeout(200); await act(p, 'xturn'); await p.waitForTimeout(700); },
    after: async (p) => { await p.keyboard.press('Escape'); await openPage(p, 'GAN i4'); await button(p, 'Disconnect').click(); },
  },
];
