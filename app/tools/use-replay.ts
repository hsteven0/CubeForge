// The breakdown and the replay, with solves whose steps are known.
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { applyMoves, holdStraight, SOLVED, turnBack } from '../src/cube/cube.ts';
import { toPieces } from '../src/cube/pieces.ts';
import { fairPick, makeRoute } from '../src/scramble/makeScramble.ts';
import { breakDown } from '../src/smart/breakdown/breakdown.ts';
import { pack, type SavedRecording, unpack } from '../src/smart/recording.ts';
import { seededRandom } from '../test/fake-cube.ts';
import { type MadeUp, madeUpSolve, type Options } from '../test/made-up-solves.ts';
import { pretend, turn } from './pretend.ts';
import { steps } from './use-cross.ts';
import { openPage } from './use-own.ts';
import { cubePicture, waitFor } from './use-page.ts';
import { connect, followScramble, said } from './use-smart.ts';
import { ready, scrambleText } from './use-timer.ts';

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });
const side = (page: Page) => page.locator('.panel.side').innerText();
const cards = (page: Page) => page.locator('.step').evaluateAll((all) => all.map((s) => ({ head: s.querySelector('.step-head')!.childNodes[0].textContent! + (s.querySelector('.step-head')!.childNodes[1]?.nodeType === 3 ? s.querySelector('.step-head')!.childNodes[1].textContent : ''), time: s.querySelector('.step-head b')?.textContent ?? '', tiles: [...s.querySelectorAll('.tile')].map((t) => t.textContent!), lit: s.hasAttribute('aria-current') })));
const lit = async (page: Page) => (await cards(page)).findIndex((c) => c.lit);
const time = (page: Page) => page.locator('.replay-time').innerText().then(Number);
const position = (page: Page) => page.locator('.replay .position').innerText();
const lastSolve = async (page: Page) => { await openPage(page, 'Solve'); await button(page, 'Last solve').click(); };
const picture = cubePicture;

export function made(seed: number, options: Options = {}): MadeUp {
  const random = seededRandom(seed);
  for (;;) { const solve = madeUpSolve(random, options); if (solve) return solve; }
}
/** Without any sensor drift from before, because in the app the cube is centered right before. */
const performed = (seed: number, options: Options = {}) => made(seed, { ...options, hands: { drift: 0, tilt: 0, wobble: 4, peeks: false, ...options.hands } });

/** Does a made-up solve on the pretend cube, from its scramble to the last turn. */
export async function perform(page: Page, solve: MadeUp, pace = 1): Promise<void> {
  const moves = makeRoute(toPieces(SOLVED), toPieces(solve.recording.start), 'any', fairPick, 0);
  await page.evaluate((m) => { (window as any).__pretend.scramble = m; }, moves);
  await waitFor('its scramble', async () => { if ((await scrambleText(page)) === moves.join(' ')) return true; await page.keyboard.press('ArrowRight'); await page.waitForTimeout(80); return false; });
  await page.evaluate(() => { const p = (window as any).__pretend; p.scramble = null; p.hands({ w: 1, x: 0, y: 0, z: 0 }); });
  await followScramble(page);
  await page.evaluate(([m, h, speed]) => (window as any).__pretend.perform(m, h, speed), [solve.recording.moves.map((x) => [x.move, x.time]), solve.recording.held, pace] as const);
  await waitFor('Solved', async () => (await said(page)) === 'Solved');
}

export async function useLiveBreakdown(page: Page): Promise<string[]> {
  const { did, step } = steps(page);
  await step('no cube and nothing recorded: the mockup’s messages', async () => {
    await lastSolve(page); assert.match(await side(page), /See how your solve broke down/); await button(page, 'Connect a smart cube').click();
    await connect(page); await lastSolve(page); assert.match(await side(page), /No solve recorded yet\s+Do the scramble and solve\. Your breakdown appears here when the cube is solved\./);
  });
  const known = performed(41, { lastTopTurn: true });
  await step('a real-time solve on the cube is split into exactly its steps, with the names the hands used', async () => {
    await perform(page, known);
    await waitFor('the breakdown', async () => (await page.locator('.step').count()) === 7);
    const expected = breakDown(known.recording, known.total, null);
    const seen = await cards(page);
    assert.deepEqual(seen.map((c) => c.head), expected.cards.map((c) => c.name + (c.about ? `, ${c.about}` : '')));
    // A move made while the cube was turning can be named before or after the rotation. Both lead to the same position.
    let [a, b] = [known.recording.start, known.recording.start];
    seen.forEach((c, i) => {
      const items = expected.cards[i].items; a = applyMoves(a, c.tiles); b = applyMoves(b, items.map((x) => x.move));
      assert.equal(turnBack(a), turnBack(b), c.head); assert.equal(c.tiles.filter((t) => !/[xyz]/.test(t)).length, expected.cards[i].moves);
    });
    const rotations = (all: string[]) => all.filter((t) => /[xyz]/.test(t)); const [mine, theirs] = [rotations(seen.flatMap((c) => c.tiles)), rotations(expected.cards.flatMap((c) => c.items.map((i) => i.move)))];
    assert.ok(mine.length > 3 && Math.abs(mine.length - theirs.length) <= 1, `${mine} / ${theirs}`); assert.equal(holdStraight(a), SOLVED);
    seen.forEach((c, i) => assert.ok(Math.abs(Number(c.time) - (expected.cards[i].end - expected.cards[i].start) / 1000) < 0.02, `${c.head} took ${c.time}`));
    assert.match(await side(page), new RegExp(`Moves\\s+${expected.moves}\\s`)); assert.match(await side(page), /Every move was recorded, none had to be recovered\./);
    assert.equal(await page.locator('.bar button').count(), 4);
  });
  await step('Replay solve plays at once and in real time, with the step lit up and in sight', async () => {
    await button(page, 'Replay solve').click(); await page.locator('.replay').waitFor(); const start = Date.now(); assert.equal(await page.locator('.replay .tag').innerText(), 'REPLAY'); assert.equal(await page.locator('.replay .tag').getAttribute('title'), `Your ${(known.total / 1000).toFixed(2)}, exactly as you solved it`);
    await page.waitForTimeout(3000); const shown = await time(page), real = (Date.now() - start) / 1000; assert.ok(Math.abs(shown - real) < 0.25, `${shown} after ${real} s`);
    const at = await lit(page); assert.ok(at >= 1); assert.equal(await page.locator('.replay h2').innerText(), (await cards(page))[at].head.split(',')[0]);
    assert.ok(await page.locator('.step[aria-current]').evaluate((e) => { const a = e.getBoundingClientRect(), b = e.closest('.scroll')!.getBoundingClientRect(); return a.top >= b.top - 1 && a.bottom <= b.bottom + 1; }));
  });
  await step('turns of the real cube don’t change the replay or start the timer', async () => {
    await page.locator('.step').nth(2).click(); if (await button(page, 'Pause').count()) await button(page, 'Pause').click();
    const before = [await position(page), await time(page), await picture(page)] as const;
    await turn(page, "R U R' U' L D"); await page.waitForTimeout(250);
    assert.deepEqual([await position(page), await time(page), await picture(page)], before); assert.equal(await page.locator('.app.timing').count(), 0);
  });
  await step('Back to solving goes on with how the cube really is', async () => {
    await button(page, 'Back to solving').click(); assert.equal(await page.locator('.replay').count(), 0); assert.match(await side(page), /Replay solve/, 'still on Last solve');
    await waitFor('the way back', async () => /Wrong turn|highlighted move/.test(await said(page))); await turn(page, "D' L' U R U' R'"); await waitFor('the scramble again', async () => (await said(page)) === 'Turn the highlighted move on your cube');
    const goal = await scrambleText(page); await followScramble(page); assert.equal(await scrambleText(page), goal);
  });
  await step('a lost connection during a solve: only what is certain, and no replay', async () => {
    await page.keyboard.press('ArrowRight'); const solve = performed(44);
    const moves = makeRoute(toPieces(SOLVED), toPieces(solve.recording.start), 'any', fairPick, 0);
    await page.evaluate((m) => { const p = (window as any).__pretend; p.scramble = m; p.solved(); }, moves); await waitFor('it again', async () => { await pretend(page, (p) => p.link.advertise()); return (await page.locator('.tag').innerText()) === 'Live cube'; });
    await page.evaluate((m) => { (window as any).__pretend.scramble = m; }, moves); await waitFor('its scramble', async () => { if ((await scrambleText(page)) === moves.join(' ')) return true; await page.keyboard.press('ArrowRight'); await page.waitForTimeout(100); return false; }); await pretend(page, (p) => { p.scramble = null; });
    await followScramble(page); const all = solve.recording.moves.map((m) => m.move); const gap = solve.steps[2].to + 3;
    await turn(page, all.slice(0, gap).join(' ')); await page.waitForTimeout(200); await page.evaluate((m) => { const p = (window as any).__pretend; p.link.nearby = false; p.link.drop(); p.turn(m); p.link.nearby = true; }, all.slice(gap, gap + 6).join(' '));
    await waitFor('it again', async () => { await pretend(page, (p) => p.link.advertise()); return (await page.locator('.tag').innerText()) === 'Live cube'; }); await turn(page, all.slice(gap + 6).join(' ')); await waitFor('Solved', async () => (await said(page)) === 'Solved');
    await waitFor('the breakdown', async () => /Some turns never arrived/.test(await side(page))); assert.deepEqual((await cards(page)).map((c) => c.head.split(',')[0]), ['Cross', 'First pair', 'Second pair', 'The rest']); assert.equal(await button(page, 'Replay solve').count(), 0); assert.match(await side(page), /Moves\s+\d+\+/); assert.match(await page.locator('.step-head').last().innerText(), /^The rest, as far as it arrived\s+[\d.]+$/);
  });
  await step('after opening the app again, without a cube, it is still there', async () => {
    await page.reload(); await page.locator('.case-row').first().waitFor(); await lastSolve(page); await waitFor('the breakdown', async () => /Some turns never arrived/.test(await side(page))); assert.equal(await page.locator('.tag').count(), 0);
  });
  return did;
}

/** What is saved before the app opens. */
export interface Seed { records: Record<string, { kind: string; id: string; value: unknown }>; recordings: Record<string, unknown> }
export function seed(): Seed {
  const all: Seed = { records: {}, recordings: {} };
  const put = (kind: string, id: string, value: unknown) => { all.records[`${kind} ${id}`] = { kind, id, value }; };
  const start = Date.UTC(2026, 10, 1);
  put('session', 's', { page: 'solve', input: 'cube', name: 'Session 1', at: start });
  put('session', 'x', { page: 'x-cross', input: 'cube', name: 'X-Cross', at: start });
  put('session', 'o', { page: 'oll', input: 'cube', name: 'Session 1', at: start });
  const add = (id: string, session: string, at: number, time: number, recording: SavedRecording | string | null, more = {}) => {
    put('solve', id, { session, at, time, penalty: '', note: '', scramble: "R U R' U'", ...(recording && { recording: 'complete' }), ...more }); if (recording) all.recordings[id] = recording;
  };
  for (let i = 0; i < 300; i++) add(`n${String(i).padStart(3, '0')}`, 's', start + i * 60_000, 15_000 + (i % 7) * 100, null);
  const later = start + 400 * 60_000;
  const plain = made(51), lost = made(52), skipped = made(53, { inCross: 1, skipOll: true, skipPll: true, lastTopTurn: true }), old = made(54);
  add('a-old', 's', start + 40 * 60_000 + 1, old.total, pack(old.recording));
  for (const i of [6, 7, 25]) lost.recording.moves[i] = { ...lost.recording.moves[i], time: null, recovered: true };
  add('b-lost', 's', later + 1, lost.total, pack(lost.recording)); add('c-damaged', 's', later + 2, 9000, { ...pack(plain.recording), start: 'nonsense' }); add('d-gone', 's', later + 3, 9000, null, { recording: 'complete' });
  add('e-skipped', 's', later + 4, skipped.total, pack(skipped.recording)); add('f-plain', 's', later + 5, plain.total, pack(plain.recording)); add('g-newer', 's', later + 6, 20_000, null);
  const oll = made(55); const s = oll.steps.find((x) => x.name === 'OLL')!; const zero = oll.recording.moves[s.from].time!;
  add('h-oll', 'o', later, oll.recording.moves[s.to - 1].time! - zero, pack({ ...oll.recording, start: applyMoves(oll.recording.start, oll.recording.moves.slice(0, s.from).map((m) => m.move)), moves: oll.recording.moves.slice(s.from, s.to).map((m) => ({ ...m, time: m.time! - zero })), held: oll.recording.held.filter((h) => h.time >= zero).map((h) => ({ ...h, time: h.time - zero })) }), { spot: 'oll:21' });
  const both = made(56, { inCross: 1 }); const last = both.steps[0].to;
  add('i-cross', 'x', later, both.recording.moves[last - 1].time!, pack({ ...both.recording, moves: both.recording.moves.slice(0, last) }), { type: 'X-Cross', pairs: ['BR'], inspection: 4000 });
  return all;
}

export async function useSavedBreakdowns(page: Page): Promise<string[]> {
  const { did, step } = steps(page);
  const plain = made(51), known = breakDown(unpack(JSON.parse(JSON.stringify(pack(plain.recording)))), plain.total, null);
  const open = async (number: number) => { await page.locator('button.solve-row', { has: page.locator(`span:text-is("${number}")`) }).first().click(); await button(page, 'Breakdown and replay').click(); };
  await step('without a cube: the last recorded solve, also when a newer one has no recording', async () => {
    await lastSolve(page); await page.locator('.step').first().waitFor(); assert.match(await side(page), /Your last solve with a smart cube, from /); assert.equal((await cards(page)).length, known.cards.length);
  });
  await step('clicking a card or the bar goes there and stands still, also while it plays', async () => {
    const ends = known.cards.map((c) => c.end / 1000);
    await page.locator('.step').nth(3).click(); await page.locator('.replay').waitFor(); assert.ok(Math.abs((await time(page)) - ends[2]) < 0.02); assert.equal(await lit(page), 3); assert.equal(await button(page, 'Play').count(), 1); await page.waitForTimeout(250); assert.ok(Math.abs((await time(page)) - ends[2]) < 0.02, 'paused');
    await page.locator('.bar button').nth(3).click(); assert.equal(await lit(page), 6); assert.equal(await page.locator('.bar [aria-current]').innerText().then((t) => t.split('\n')[0]), 'PLL'); assert.ok(await page.locator('.step').nth(6).evaluate((e) => e.getBoundingClientRect().bottom <= e.closest('.scroll')!.getBoundingClientRect().bottom + 1), 'and it is in sight');
    await button(page, 'Play').click(); await page.locator('.step').nth(1).click(); assert.equal(await button(page, 'Play').count(), 1); assert.equal(await lit(page), 1); await page.waitForTimeout(300); assert.ok(Math.abs((await time(page)) - ends[0]) < 0.02);
  });
  await step('keys: play, step, start over and back', async () => {
    await page.locator('h1').click(); await page.keyboard.press('Enter'); assert.equal(await position(page), `Move 0 of ${known.moves}`); assert.equal(await time(page), 0);
    await page.keyboard.press('ArrowRight'); await waitFor('one', async () => (await position(page)).startsWith('Move 1 ')); await waitFor('it to stop', async () => (await button(page, 'Play').count()) === 1); await page.keyboard.press('ArrowLeft'); await waitFor('none', async () => (await position(page)).startsWith('Move 0 '));
    await waitFor('it to stop', async () => (await button(page, 'Play').count()) === 1); await page.keyboard.press('Space'); await page.waitForTimeout(400); assert.equal(await button(page, 'Pause').count(), 1); await page.keyboard.press('Space'); assert.equal(await page.locator('.timer').count(), 0, 'and no timer');
  });
  await step('to the end: solved, the whole time, no step lit, and Play again', async () => {
    await page.locator('.speed input').fill('9'); await button(page, 'Play').click(); await waitFor('the end', async () => (await button(page, 'Play again').count()) === 1, 40000); assert.equal(await time(page), Math.floor(plain.total / 10) / 100); assert.equal(await lit(page), -1);
  });
  await step('the key guide steps aside for a replay, and typing changes nothing', async () => {
    await page.locator('h1').click(); const before = [await position(page), await picture(page)]; await page.keyboard.press('Backquote'); assert.equal(await page.locator('.key-guide').count(), 0); await page.keyboard.press('KeyI'); await page.waitForTimeout(150); assert.deepEqual([await position(page), await picture(page)], before); assert.equal(await page.locator('.replay').count(), 1); await page.keyboard.press('Backquote');
  });
  await step('Session shows while it plays, and Escape goes back', async () => {
    await button(page, 'Session').click(); assert.equal(await page.locator('.replay').count(), 1); assert.match(await side(page), /307 solves|30\d solves/); await page.locator('h1').click(); await page.keyboard.press('Escape'); assert.equal(await page.locator('.replay').count(), 0); await page.locator('.timer').waitFor();
  });
  await step('details open the breakdown and replay of any recorded solve, and back is the same place in the list', async () => {
    await button(page, /^Show all/).click(); const box = page.locator('.session'); await box.evaluate((b) => { b.scrollTop = b.scrollHeight - 1700; }); await page.waitForTimeout(150); const top = await box.evaluate((b) => b.scrollTop);
    await open(42); await page.locator('.replay').waitFor(); assert.match(await side(page), /^Solve 42\s/); assert.equal(await button(page, 'Play').count(), 1); assert.equal(await time(page), 0); assert.equal(await page.locator('.step').count(), 7);
    await button(page, 'Back to solving').click(); assert.equal(await box.evaluate((b) => b.scrollTop), top); assert.ok(await page.locator('button.solve-row span:text-is("42")').isVisible());
    await page.locator('button.solve-row').first().click(); assert.equal(await button(page, 'Breakdown and replay').count(), 0, 'only with a recording'); await button(page, 'Done').click(); await box.evaluate((b) => { b.scrollTop = 0; }); await page.waitForTimeout(100);
  });
  await step('skipped steps, and an X-Cross', async () => {
    await open(305); await page.locator('.replay').waitFor(); const seen = await cards(page); assert.match(seen[0].head, /^X-Cross, /); assert.deepEqual(seen.map((c) => c.head.split(',')[0]).slice(1), ['Second pair', 'Third pair', 'Fourth pair', 'OLL', 'PLL']);
    assert.deepEqual([seen[4].head, seen[4].tiles.length, seen[5].head, seen[5].tiles.filter((t) => t[0] !== 'y').length], ['OLL, skipped', 0, 'PLL, skipped', 1]); assert.equal(await page.locator('.bar button').nth(2).isDisabled(), true); await button(page, 'Back to solving').click();
  });
  await step('lost turns are marked and counted, and they are played too', async () => {
    await open(302); await page.locator('.replay').waitFor(); assert.match(await side(page), /[23] moves got lost on the way and had to be recovered\. Their exact times aren’t known\./); const n = await page.locator('.step .tile.recovered').count(); assert.ok(n === 2 || n === 3, `${n}`); await button(page, 'Back to solving').click();
  });
  await step('a damaged recording and a missing one say so, and the solve is fine', async () => {
    for (const [number, words] of [[303, /The recording is damaged/], [304, /No recording/]] as const) { await open(number); await waitFor('the message', async () => words.test(await side(page))); assert.equal(await page.locator('.replay').count(), 0); assert.equal(await page.locator('.timer').count(), 1); await button(page, 'Back').click(); assert.match(await side(page), /30\d solves/); }
  });
  await step('a Trainer solve is one step, with its own name', async () => {
    await openPage(page, 'OLL'); await page.getByRole('tab', { name: 'Trainer' }).click(); await ready(page); await open(1); await page.locator('.replay').waitFor(); const seen = await cards(page); assert.deepEqual([seen.length, seen[0].head], [1, 'OLL 21']); assert.equal(await page.locator('.bar').count(), 0);
    await button(page, 'Play').click(); await page.waitForTimeout(300); await openPage(page, 'PLL'); await openPage(page, 'OLL'); assert.equal(await page.locator('.replay').count(), 0); assert.equal(await page.locator('.timer').count(), 1);
  });
  await step('and so is one of the Cross Trainer', async () => {
    await openPage(page, 'Cross'); await page.getByRole('tab', { name: 'Trainer' }).click(); await ready(page); await page.locator('.session-head .button').waitFor();
    if (!(await page.locator('button.solve-row').count())) await page.locator('.panel.side, .cross-options').getByRole('button', { name: 'X-Cross', exact: true }).first().click();
    await open(1); await page.locator('.replay').waitFor(); const seen = await cards(page); assert.equal(seen.length, 1); assert.match(seen[0].head, /^X-Cross/); await button(page, 'Back to solving').click(); assert.equal(await page.locator('.timer').count(), 1);
  });
  return did;
}
