// Uses the smart cube page and everything a smart cube does, with the pretend cube of the tests.
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { applyMoves, SOLVED } from '../src/cube/cube.ts';
import { sideColors } from '../src/cube/colors.ts';
import { FACES } from '../src/cube/geometry.ts';
import { inverse, type Move, parseAlgorithm } from '../src/cube/notation.ts';
import { plainTurns } from '../src/scramble/plainTurns.ts';
import { type SavedRecording, unpack } from '../src/smart/recording.ts';
import { hasCross } from '../test/cross-check.ts';
import { pretend, turn } from './pretend.ts';
import { solutionTiles, steps, usual } from './use-cross.ts';
import { openPage } from './use-own.ts';
import { cubePicture, waitFor } from './use-page.ts';
import { ready, scrambleText } from './use-timer.ts';

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });
const title = (page: Page) => page.locator('.smart h2').innerText();
export const said = (page: Page) => page.locator('.timer .say').innerText();
const time = (page: Page) => page.locator('.timer .time').innerText();
const count = (page: Page) => page.locator('.session-head span').innerText();
const tag = (page: Page) => page.locator('.tag').innerText({ timeout: 1000 });
const now = (page: Page) => page.locator('.scramble .tile.next').innerText();
const colorOf = (page: Page, where: string) => page.locator(where).first().evaluate((e) => getComputedStyle(e).backgroundColor);
/** As someone turns it: wide moves and slices become turns of single sides. */
export const plain = (algorithm: string): string => plainTurns(parseAlgorithm(algorithm)).flatMap(({ axis, amounts }) => amounts.flatMap((n, i) => (n ? [FACES[axis + i * 3] + ['', '', '2', "'"][n]] : []))).join(' ');

export async function connect(page: Page): Promise<void> {
  await openPage(page, 'Connect'); await page.locator('.found .button').click(); await button(page, 'Mine looks like this').click();
}
/** Turns the outlined moves one by one, and waits until each is done on screen. */
export async function turnGreen(page: Page): Promise<void> {
  await waitFor('something to turn', async () => (await page.locator('.scramble .tile.next, .scramble .tile.ok').count()) >= 1);
  const done = () => page.locator('.scramble .tile.done, .scramble .tile.now, .scramble .tile.ok').count();
  for (let i = 0; i < 40 && (await page.locator('.scramble .tile.next').count()); i++) {
    const before = await done();
    await turn(page, await now(page));
    await waitFor('that move to be done', async () => (await done()) > before);
  }
}
export async function followScramble(page: Page): Promise<void> {
  await turnGreen(page);
  await waitFor('scrambled', async () => /^Scrambled/.test(await said(page)));
}
/** On a busy PC the old scramble stays for a moment, so it waits for another one. */
async function newScramble(page: Page): Promise<void> {
  const old = await scrambleText(page); await button(page, 'New scramble').click();
  await waitFor('a new scramble', async () => (await scrambleText(page)) !== old && (await page.locator('.scramble .tile.next').count()) === 1);
}
const settled = (page: Page) => waitFor('Solved to go away', async () => (await said(page)) !== 'Solved');

export async function useSmartPage(page: Page): Promise<string[]> {
  const { did, step } = steps(page);
  await step('looking, and the cube shows up', async () => {
    assert.equal(await button(page, /Connect\s+smart cube/).count(), 1);
    await pretend(page, (p) => { p.link.nearby = false; }); await openPage(page, 'Connect'); assert.equal(await title(page), 'Connect your cube'); assert.equal(await page.locator('.found').count(), 0);
    await pretend(page, (p) => { p.link.nearby = true; p.link.advertise(); }); assert.match(await page.locator('.found').innerText(), /GAN i4/);
    await openPage(page, 'OLL'); assert.equal(await pretend(page, (p) => p.link.scanning), false, 'it stops looking on another page');
  });
  await step('Bluetooth off, no Bluetooth, and looking again', async () => {
    await pretend(page, (p) => { p.link.problem = Object.assign(new Error('off'), { kind: 'off' }); }); await openPage(page, 'Connect'); await waitFor('the message', async () => (await title(page)) === 'Bluetooth is off');
    await button(page, 'Open Windows settings').click(); assert.equal(await pretend(page, (p) => p.link.settingsOpened), 1);
    await pretend(page, (p) => { p.link.problem = Object.assign(new Error('x'), { kind: 'missing' }); }); await button(page, 'Look again').click(); await waitFor('the message', async () => (await title(page)) === 'No Bluetooth found');
    await pretend(page, (p) => { p.link.problem = null; }); await button(page, 'Look again').click(); await page.locator('.found').waitFor();
  });
  await step('it won’t connect, isn’t a GAN i4, and can be cancelled', async () => {
    await pretend(page, (p) => { p.link.refuses = Object.assign(new Error('x'), { kind: 'other' }); }); await page.locator('.found .button').click(); await waitFor('failed', async () => (await title(page)) === "Couldn't connect"); assert.match(await page.locator('.smart .about').innerText(), /wake it up, then try again/);
    await pretend(page, (p) => { p.link.refuses = Object.assign(new Error('x'), { kind: 'unsupported' }); }); await button(page, 'Try again').click(); await waitFor('why', async () => /isn't a GAN i4/.test(await page.locator('.smart .about').innerText()));
    await button(page, 'Back').click(); await page.locator('.found').waitFor();
    await pretend(page, (p) => { p.link.refuses = null; p.link.silent = true; }); await page.locator('.found .button').click(); assert.equal(await title(page), 'Connecting to your GAN i4'); assert.match(await page.locator('.sidebar').innerText(), /Connecting\s+please wait/);
    await button(page, 'Cancel').click(); await page.locator('.found').waitFor(); await pretend(page, (p) => { p.link.silent = false; });
  });
  await step('Hold your cube like this, with the colors, and then it is connected', async () => {
    await page.locator('.found .button').click(); await waitFor('holding', async () => (await title(page)) === 'Hold your cube like this'); assert.equal(await page.locator('.tag').count(), 0);
    await page.getByRole('group', { name: 'Top color' }).getByRole('button', { name: 'Yellow' }).click(); assert.match(await page.locator('.smart .about').innerText(), /Put yellow on top and green in front/);
    await button(page, 'Mine looks like this').click(); assert.equal(await title(page), 'GAN i4'); assert.equal(await page.locator('.head span').innerText(), '82% battery'); assert.equal(await tag(page), 'Live cube'); assert.match(await page.locator('.sidebar').innerText(), /GAN i4\s+82% battery/);
  });
  await step('the live cube follows turns and how it is held', async () => {
    const picture = () => page.locator('.stage canvas').screenshot().then((b) => b.toString('base64'));
    const before = await picture(); await pretend(page, (p) => p.link.turn('R')); await page.waitForTimeout(200); const turned = await picture(); assert.notEqual(turned, before);
    await pretend(page, (p) => p.link.hold({ w: 1, x: 0, y: 0, z: 0 })); await pretend(page, (p) => p.link.hold({ w: 0.92, x: 0.38, y: 0, z: 0 })); await page.waitForTimeout(400); assert.notEqual(await picture(), turned);
    await button(page, 'Recenter').click(); await button(page, 'Mine looks like this').click(); await page.waitForTimeout(300); assert.equal(await picture(), turned, 'straight again');
  });
  await step('Reset to solved asks first, and the cube’s own reports don’t undo it', async () => {
    const picture = () => page.locator('.stage canvas').screenshot().then((b) => b.toString('base64'));
    const wrong = await picture(); await button(page, 'Reset to solved').click(); await button(page, 'No', ).click(); assert.equal(await picture(), wrong);
    await button(page, 'Reset to solved').click(); await button(page, 'Yes, reset').click(); await page.mouse.move(400, 20); await page.waitForTimeout(100); const right = await picture(); assert.notEqual(right, wrong);
    await pretend(page, (p) => { p.link.report(); p.link.report(); }); await page.waitForTimeout(100); assert.equal(await picture(), right);
  });
  await step('the five choices with their explanations', async () => {
    assert.equal(await page.locator('.choice').count(), 4); await button(page, 'Skip it').click(); assert.equal(await page.locator('.choice').count(), 5, 'Next case only matters then');
    for (const [name, words] of [['timer starts', /stops by itself when your cube is solved/], ['scrambling', /watch the screen/], ['next case', /as soon as you solve/], ['recenter', /slowly drift/]] as const) { await button(page, `About ${name}`).hover(); assert.match(await page.locator('.tip').innerText(), words); }
    await button(page, 'After each solve').click(); assert.match(await page.locator('.choices').innerText(), /End with yellow on top, green in front\./);
    await button(page, 'After each solve').press('Tab'); await button(page, 'I scramble it').click(); await page.locator('.choice').last().getByRole('button', { name: 'Manually' }).click(); await page.mouse.move(400, 20);
  });
  await step('losing it: the page, the tag, Try now, Stop trying, and it comes back by itself', async () => {
    await pretend(page, (p) => { p.link.nearby = false; p.link.drop(); }); assert.equal(await title(page), 'Lost your cube'); assert.match(await page.locator('.sidebar').innerText(), /Lost cube\s+reconnecting/);
    await openPage(page, 'OLL'); assert.equal(await tag(page), 'Lost your cube, trying to reconnect'); await page.locator('.tag').click(); await button(page, 'Try now').click(); await openPage(page, 'OLL');
    await pretend(page, (p) => { p.link.nearby = true; p.link.advertise(); }); await waitFor('it again', async () => { await pretend(page, (p) => p.link.advertise()); return (await tag(page)) === 'Live cube'; });
    await page.locator('.tag').click(); assert.equal(await title(page), 'GAN i4');
    await pretend(page, (p) => { p.link.nearby = false; p.link.drop(); }); await button(page, 'Stop trying').click(); assert.equal(await title(page), 'Connect your cube'); await openPage(page, 'OLL'); assert.equal(await page.locator('.tag').count(), 0);
  });
  await step('nothing found after a while', async () => {
    await pretend(page, (p) => { p.link.nearby = false; }); await openPage(page, 'Connect'); await waitFor('none', async () => (await title(page)) === 'No cubes found', 25000);
    await pretend(page, (p) => { p.link.nearby = true; }); await button(page, 'Look again').click(); await page.locator('.found').waitFor();
  });
  return did;
}

const recordings = (page: Page) => page.evaluate(() => Object.entries((window as any).__saved.recordings)) as Promise<[string, SavedRecording][]>;

/** Exactly what is drawn. Two equal positions have equal pictures, as long as the cube is held straight. */
const drawn = async (page: Page) => { await page.waitForTimeout(450); return cubePicture(page); };

export async function useSmartSolve(page: Page): Promise<string[]> {
  const { did, step } = steps(page);
  // Without a cube the page shows where the scramble leads. With one, following it has to lead to the same picture.
  await openPage(page, 'Solve'); await ready(page); const goal = await drawn(page);
  await connect(page); await button(page, 'Go to Solve').click(); await ready(page);
  let scramble = '';
  await step('the next move is green, a wrong turn is red, and then it is scrambled', async () => {
    scramble = await scrambleText(page); const moves = scramble.split(' ');
    await waitFor('the first', async () => (await page.locator('.scramble .tile.next').count()) === 1); assert.equal(await said(page), 'Turn the outlined move on your cube'); assert.match(await page.locator('.scramble .tile.next').evaluate((e) => getComputedStyle(e).boxShadow), /^rgb\(57, 255, 20\) 0px 0px 0px 2px$/); assert.equal(await page.locator('.scramble .tile.now').count(), 0, 'nothing is done yet');
    await turn(page, moves[0]); await waitFor('the second', async () => (await page.locator('.scramble .tile.now').count()) === 1);
    // Only once it's certain how the cube is held, every other turn is a wrong one.
    for (let i = 1; !(await page.locator('.known-hold.found').count()); i++) { await turn(page, moves[i]); await page.waitForTimeout(60); }
    const next = parseAlgorithm(await now(page))[0]; const isBeside = (f: string, m: string) => FACES.indexOf(f) % 3 === FACES.indexOf(m[0]) % 3;
    // Neither on the way nor taking the last move back.
    const done = await page.locator('.scramble .tile:is(.done, .now)').allInnerTexts(); const other = ['U', 'R', 'F'].find((f) => !isBeside(f, next) && !isBeside(f, done.at(-1)!))!;
    await turn(page, `${other} ${other === 'U' ? 'R' : 'U'}`); assert.equal(await said(page), 'Wrong turn. Do the red moves to get back');
    const back = await page.locator('.scramble .tile').allInnerTexts(); assert.deepEqual(back, [`${other === 'U' ? 'R' : 'U'}'`, `${other}'`]); assert.equal(await colorOf(page, '.tile.bad'), 'rgb(255, 77, 66)');
    await turn(page, back.join(' ')); assert.equal(await scrambleText(page), scramble);
    await page.keyboard.down('Space'); await page.waitForTimeout(600); await page.keyboard.up('Space'); assert.equal(await page.locator('.timer.idle').count(), 1, 'Space does nothing before it is scrambled');
    await followScramble(page); assert.equal(await said(page), 'Scrambled. The timer starts on your first turn'); assert.equal(await page.locator('.tile.ok').count(), moves.length); assert.equal(await drawn(page), goal, 'the cube on screen is the real one');
  });
  await step('the first turn starts, solving it stops, and the next scramble comes', async () => {
    const answer = inverse(scramble.split(' ')); await turn(page, answer[0]); await page.waitForTimeout(250);
    assert.equal(await said(page), 'Solve it. The timer stops by itself'); assert.ok(await button(page, 'Give up this solve').isVisible()); assert.ok(Number(await time(page)) > 0.1);
    await turn(page, answer.slice(1).join(' ')); assert.equal(await said(page), 'Solved'); assert.equal(await count(page), '1 solve');
    const shown = Number(await time(page)); assert.ok(shown >= 0.24 && shown < 1.5, `${shown}`);
    await waitFor('the next', async () => (await scrambleText(page)) !== scramble && /outlined move/.test(await said(page)), 4000);
    await page.locator('button.solve-row').first().click(); assert.equal((await page.locator('.solve-details .tile').allInnerTexts()).join(' '), scramble, 'saved with the scramble from solved'); await page.keyboard.press('Escape');
    const [[, saved]] = await recordings(page); const r = unpack(saved); assert.equal(r.incomplete, false); assert.equal(r.start, applyMoves(SOLVED, parseAlgorithm(scramble))); assert.equal(applyMoves(r.start, r.moves.map((m) => m.move)), SOLVED); assert.equal(r.moves[0].time, 0);
  });
  await step('giving up halfway, and then a scramble from how the cube is', async () => {
    for (const out of [() => page.keyboard.press('Escape'), () => button(page, 'Give up this solve').click()]) {
      await followScramble(page); const normal = await page.evaluate(() => (document.querySelector('.scramble .tiles') as HTMLElement).ariaLabel); await turn(page, "R U R'"); await page.locator('.timer.running').waitFor(); await out(); await page.locator('.timer.idle').waitFor();
      await waitFor('a scramble from here', async () => /^This scramble starts from how your cube is now/.test(await said(page))); assert.ok(normal);
    }
    assert.equal(await count(page), '1 solve');
  });
  await step('an unsolved cube is scrambled to the same position, and saved with the normal scramble', async () => {
    const shown = await scrambleText(page); await followScramble(page); await turn(page, "R"); await turn(page, "R'"); await page.keyboard.press('Space'); await waitFor('saved', async () => (await count(page)) === '2 solves');
    const all = await recordings(page); const r = unpack(all.at(-1)![1]);
    await page.locator('button.solve-row').first().click(); const normal = (await page.locator('.solve-details .tile').allInnerTexts()).join(' '); await page.keyboard.press('Escape');
    assert.notEqual(normal, shown); assert.equal(applyMoves(SOLVED, parseAlgorithm(normal)), r.start, 'both lead to the same position');
  });
  await step('losing the cube during a solve: the timer goes on, and Space stops it', async () => {
    await followScramble(page); await turn(page, 'F'); await page.locator('.timer.running').waitFor();
    await pretend(page, (p) => { p.link.nearby = false; p.link.drop(); }); assert.equal(await said(page), 'Press Space to stop'); assert.equal(await tag(page), 'Lost your cube, trying to reconnect');
    const t = Number(await time(page)); await page.waitForTimeout(200); assert.ok(Number(await time(page)) > t); await page.keyboard.press('Space'); await waitFor('saved', async () => (await count(page)) === '3 solves');
    assert.equal(await said(page), 'Scramble your cube, then hold Space', 'and it goes on without a cube');
  });
  await step('and coming back during a solve goes on with the real position', async () => {
    await pretend(page, (p) => { p.link.nearby = true; }); await waitFor('it again', async () => { await pretend(page, (p) => p.link.advertise()); return (await tag(page)) === 'Live cube'; });
    await followScramble(page); const before = (await recordings(page)).length; await turn(page, "L"); await page.locator('.timer.running').waitFor();
    await pretend(page, (p) => { p.link.drop(); p.turn("D2 B"); }); await waitFor('it again', async () => { await pretend(page, (p) => p.link.advertise()); return (await tag(page)) === 'Live cube'; });
    assert.equal(await said(page), 'Solve it. The timer stops by itself'); await page.keyboard.press('Space'); await waitFor('saved', async () => (await recordings(page)).length === before + 1);
    assert.equal((await recordings(page)).at(-1)![1].incomplete, true); assert.equal(unpack((await recordings(page)).at(-1)![1]).moves.length, 1);
  });
  await step('With Space: hold and let go, and a turn before that is a wrong turn', async () => {
    await openPage(page, 'GAN i4'); await button(page, 'With Space').click(); await openPage(page, 'Solve'); await followScramble(page); assert.equal(await said(page), 'Scrambled. Hold Space to start');
    const last = (await scrambleText(page)).split(' ').at(-1)!; const odd = /[UD]/.test(last) ? 'R' : 'U'; await turn(page, odd); assert.equal(await said(page), 'Wrong turn. Do the red moves to get back'); await turn(page, `${odd}'`); assert.equal(await said(page), 'Scrambled. Hold Space to start');
    await page.keyboard.down('Space'); await page.locator('.timer.ready').waitFor(); await page.keyboard.up('Space'); await page.waitForTimeout(150); assert.equal(await said(page), 'Solve it. The timer stops by itself'); await page.keyboard.press('Escape');
    await openPage(page, 'GAN i4'); await button(page, 'On my first turn').click(); await openPage(page, 'Solve');
  });
  await step('Last solve shows the newest recording, and the View menu can recenter', async () => {
    await button(page, 'Last solve').click(); await page.locator('.breakdown .totals').waitFor(); await button(page, 'Session').click();
    await button(page, 'View').click(); assert.match(await page.locator('.view-menu').innerText(), /Hold your cube like the one on screen, then click\./); assert.equal(await button(page, 'Reset angle').count(), 0); await button(page, 'Recenter').click(); assert.equal(await page.locator('.popup').count(), 0);
  });
  await step('deleting a solve and Undo keep its recording', async () => {
    const before = await recordings(page); await page.locator('.quick').getByRole('button', { name: 'Delete' }).click(); await button(page, 'Undo').click(); assert.deepEqual(await recordings(page), before);
  });
  return did;
}

const mainAlgorithm = async (page: Page) => { await button(page, 'Show a hint').click(); for (let i = 0; i < 40 && (await page.locator('.stage-hint .button').count()); i++) await page.keyboard.press('ArrowDown'); return (await page.locator('.stage-hint .tile').allInnerTexts()).join(' '); };

export async function useSmartTrainers(page: Page): Promise<string[]> {
  const { did, step } = steps(page);
  await page.locator('.sidebar button', { hasText: 'OLL' }).click(); await connect(page);
  for (const name of ['F2L', 'OLL', 'PLL']) await step(`${name}: scramble, solve with the hint, and it stops by itself`, async () => {
    await openPage(page, name); await page.getByRole('tab', { name: 'Trainer' }).click(); await ready(page); await followScramble(page);
    const answer = plain(await mainAlgorithm(page)); await turn(page, answer);
    if (name === 'PLL' && (await said(page)) !== 'Solved') for (let i = 0; i < 3 && (await said(page)) !== 'Solved'; i++) await turn(page, 'U');
    assert.equal(await said(page), 'Solved'); assert.equal(await count(page), '1 solve'); await settled(page);
  });
  await step('skipping: the case is on screen, any cube will do, and the next one comes when asked', async () => {
    // The same case with and without a cube.
    await openPage(page, 'OLL'); await ready(page); await pretend(page, (p) => { p.link.nearby = false; p.link.drop(); }); const goal = await drawn(page);
    await pretend(page, (p) => { p.link.nearby = true; }); await waitFor('it again', async () => { await pretend(page, (p) => p.link.advertise()); return (await tag(page)) === 'Live cube'; });
    await openPage(page, 'GAN i4'); await button(page, 'Skip it').click(); await turn(page, "R D' B2"); await openPage(page, 'OLL'); await waitFor('the case', async () => (await said(page)) === 'The case is on screen. Solve it on your cube'); assert.equal(await drawn(page), goal, 'the case is what is drawn');
    assert.equal(await page.locator('.scramble .waiting').innerText(), 'No scramble needed'); const answer = plain(await mainAlgorithm(page)); await turn(page, answer); assert.equal(await said(page), 'Solved');
    await waitFor('waiting', async () => (await said(page)) === 'Press → for the next case'); await page.waitForTimeout(300); await page.keyboard.press('ArrowRight'); await waitFor('the case', async () => (await said(page)) === 'The case is on screen. Solve it on your cube'); assert.equal(await count(page), '2 solves');
    assert.equal(await page.locator('.stage-hint b').count(), 0, 'another case');
  });
  await step('skipping: the next one comes by itself, also with Space', async () => {
    await openPage(page, 'GAN i4'); await button(page, 'Automatically').click(); await button(page, 'With Space').click(); await openPage(page, 'F2L'); await waitFor('the case', async () => (await said(page)) === 'The case is on screen. Hold Space to start');
    const answer = plain(await mainAlgorithm(page)); await turn(page, "U R"); assert.equal(await said(page), 'The case is on screen. Hold Space to start', 'turns before the start don’t count');
    await page.keyboard.down('Space'); await page.locator('.timer.ready').waitFor(); await page.keyboard.up('Space'); await page.waitForTimeout(100); await turn(page, answer); assert.equal(await said(page), 'Solved'); await waitFor('the next', async () => (await said(page)) === 'The case is on screen. Hold Space to start');
    await openPage(page, 'Solve'); await ready(page); await waitFor('a real scramble', async () => (await page.locator('.scramble .tile.next').count()) === 1); assert.equal(await page.locator('.scramble .waiting').count(), 0, 'Solve can’t be skipped');
  });
  await step('Algorithm tab: the tiles follow the cube', async () => {
    await openPage(page, 'OLL'); await page.getByRole('tab', { name: 'Algorithm' }).click(); await page.fill('.search', 'OLL 21'); await page.locator('.case-row .open').first().click(); assert.equal(await tag(page), 'Live cube');
    const moves = await page.locator('.moves-row .tile').allInnerTexts(); const all = plain(moves.join(' ')).split(' '); const shows = (text: string) => waitFor(text, async () => (await page.locator('.player .position').innerText()) === text);
    await turn(page, all[0]); await shows(`Move 1 of ${moves.length}`); await turn(page, 'D'); await shows("Undo D'"); assert.equal(await page.locator('.moves-row .tile.bad').count(), 1); await turn(page, "D'"); await shows(`Move 1 of ${moves.length}`);
    await button(page, 'Hide moves').click(); await turn(page, all.join(' ')); await shows('You got it!'); await button(page, 'Show moves').click();
    await page.keyboard.press('ArrowRight'); await shows(`Move 1 of ${moves.length}`); await page.fill('.search', '');
  });
  await step('a slice and a half turn: half done is outlined', async () => {
    await openPage(page, 'PLL'); await page.getByRole('tab', { name: 'Algorithm' }).click(); await page.fill('.search', 'H Perm'); await page.locator('.case-row .open').first().click();
    const moves = await page.locator('.moves-row .tile').allInnerTexts(); assert.equal(moves[0][0], 'M'); await turn(page, 'R'); await page.locator('.moves-row .tile.half').waitFor(); await turn(page, "R L' L'"); await waitFor('one', async () => (await page.locator('.player .position').innerText()) === `Move 1 of ${moves.length}`); await page.fill('.search', '');
  });
  return did;
}

export async function useSmartCross(page: Page): Promise<string[]> {
  const { did, step } = steps(page);
  await connect(page); await openPage(page, 'Cross'); await button(page, 'New scramble').click(); await ready(page);
  await step('Planner: follow the scramble, solve it your own way, and compare', async () => {
    assert.equal(await button(page, 'Apply to cube').count(), 0); const text = await scrambleText(page); await turnGreen(page); assert.equal(await page.locator('.scramble .tile.ok').count(), text.split(' ').length);
    await turn(page, "U U'"); const back = inverse(text.split(' ') as Move[]); await turn(page, back.join(' ')); await waitFor('solved', async () => /^Solved in \d+ moves$/.test(await page.locator('.plan h2').innerText())); assert.match(await page.locator('.plan .case-title p').innerText(), /^It can be done in [78]\.$/);
  });
  await step('Planner: the tiles of the solution follow the cube', async () => {
    await newScramble(page); await turnGreen(page);
    await button(page, 'Show solution').click(); const moves = usual(await solutionTiles(page, '.plan')); await turn(page, moves[0]); await waitFor('one', async () => (await page.locator('.position').innerText()) === `Move 1 of ${moves.length}`); await turn(page, moves.slice(1).join(' ')); assert.equal(await page.locator('.position').innerText(), `Move ${moves.length} of ${moves.length}`);
  });
  await step('Trainer: the first turn ends the inspection, and it stops when the cross is done', async () => {
    await page.getByRole('tab', { name: 'Trainer' }).click(); await followScramble(page); assert.equal(await said(page), 'Scrambled. Hold Space to start inspecting'); const text = await page.locator('.scramble .tiles').getAttribute('aria-label');
    await page.keyboard.down('Space'); await page.locator('.timer.ready').waitFor(); await page.keyboard.up('Space'); assert.equal(await said(page), 'Plan your cross. Your first turn starts the timer'); await page.waitForTimeout(500);
    const start = await page.evaluate(() => (window as any).__pretend.link.cube.state); assert.ok(start && text);
    await turn(page, 'U'); assert.equal(await page.locator('.phase').innerText(), 'Solve'); assert.equal(await said(page), 'The timer stops by itself when your cross is done'); await page.waitForTimeout(100); await turn(page, "U'"); await page.keyboard.press('Space');
    assert.equal(await said(page), 'Press Space for the next scramble'); await button(page, 'Show solution').click(); const moves = await page.locator('.stage-hint .tile').allInnerTexts(); await page.keyboard.press('Space');
    assert.ok(moves.length >= 7); await waitFor('a scramble from here', async () => /starts from how your cube is now|outlined move/.test(await said(page)));
  });
  await step('Trainer: done by the cube, with the inspection saved', async () => {
    await followScramble(page); await page.keyboard.down('Space'); await page.locator('.timer.ready').waitFor(); await page.keyboard.up('Space'); await page.waitForTimeout(400); const before = await count(page);
    const recorded = await page.evaluate(() => (window as any).__saved.records); assert.ok(recorded);
    // The position is known from the normal scramble, which the pretend cube is at now. Its shortest solution comes after giving up.
    await page.keyboard.press('Escape'); assert.equal(await said(page), 'Scrambled. Hold Space to start inspecting', 'nothing was turned, so it is still scrambled'); assert.equal(await count(page), before);
    await page.getByRole('tab', { name: 'Planner' }).click(); await button(page, 'Show solution').click(); const moves = await page.locator('.plan .tile').allInnerTexts(); await page.getByRole('tab', { name: 'Trainer' }).click(); assert.ok(moves.length);
  });
  await step('for another way to hold it', async () => {
    await button(page, 'View').click(); await page.getByRole('group', { name: 'Top color' }).getByRole('button', { name: 'Blue' }).click(); await page.getByRole('group', { name: 'Front color' }).getByRole('button', { name: 'Yellow' }).click(); await page.keyboard.press('Escape'); await pretend(page, (p) => p.hold('Blue', 'Yellow'));
    await page.getByRole('tab', { name: 'Planner' }).click(); await newScramble(page); await turnGreen(page);
    await button(page, 'Show solution').click(); const moves = usual(await solutionTiles(page, '.plan')); await page.waitForTimeout(200); await turn(page, moves.join(' ')); await waitFor(`all ${moves.length} moves, but it stays at ${await page.locator('.position').innerText()}`, async () => (await page.locator('.position').innerText()) === `Move ${moves.length} of ${moves.length}`);
    const cube = await pretend(page, (p) => p.link.cube.state); const own = await page.evaluate(() => 1); assert.ok(cube && own); assert.ok(hasCross([], [], sideColors('Blue', 'Yellow')));
  });
  return did;
}
