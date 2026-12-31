// Turns the cube with the keyboard on every page, solves with it, and changes the keys. Works in Chrome and in the real app.
import { reopen } from './chrome.ts';
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { applyMove, applyMoves, type CubeState, ROTATIONS, SOLVED, turnBack } from '../src/cube/cube.ts';
import { inverse, type Move } from '../src/cube/notation.ts';
import { DEFAULT_KEYS, isTurn, type KeyId, keyName, type Keys, type TurnKey } from '../src/keys/keys.ts';
import { crossGoal, GOALS } from '../src/smart/goals.ts';
import { seededRandom } from '../test/fake-cube.ts';
import { pretend, turn } from './pretend.ts';
import { connect, followScramble } from './use-smart.ts';
import { openCrossTab, steps } from './use-cross.ts';
import { openPage } from './use-own.ts';
import { cubePicture, position, waitFor } from './use-page.ts';
import { ready, trainer } from './use-timer.ts';

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });
const TURN_IDS = (Object.keys(DEFAULT_KEYS) as KeyId[]).filter(isTurn) as TurnKey[];
export const said = (page: Page) => page.locator('.timer .say').innerText();
export const count = (page: Page) => page.locator('.session-head span').innerText();
const session = (page: Page) => page.locator('.session-head .button').innerText();
const idle = (page: Page) => page.locator('.timer.idle').waitFor();
export const picture = cubePicture;
const looksLike = (page: Page, wanted: string, what: string) => waitFor(what, async () => (await picture(page)) === wanted, 1500);
export const scramble = async (page: Page): Promise<Move[]> => (await page.locator('.scramble .tiles').getAttribute('aria-label'))!.replace('Scramble: ', '').split(' ');
/** The button that opens the menu for the keyboard. In 2.0.0 it was called "Keyboard", since then "Controls", with the mouse in it too. */
export const controls = (page: Page) => page.locator('.stage-tools :is(.keyboard, .controls)');
export async function isOn(page: Page): Promise<boolean> {
  const name = (await controls(page).innerText()).trim();
  if (name !== 'Controls') return name === 'Keyboard on';
  if (await page.locator('.key-guide, .tiles.with-keys').count()) return true;
  // Nothing on the page says so, so the menu has to.
  if (!(await controls(page).evaluate((e) => e.closest('[inert]') === null))) return false;
  await controls(page).click(); const on = (await page.locator('.keyboard-menu [role=switch][aria-checked=true]', { hasText: 'keyboard' }).count()) > 0; await page.keyboard.press('Escape');
  return on;
}
export async function switchOn(page: Page, on = true): Promise<void> {
  await page.locator('h1').click();
  if ((await isOn(page)) !== on) await page.keyboard.press('Backquote');
  await waitFor('keyboard control', async () => (await isOn(page)) === on);
}

/** The same solution as someone types it: rotated, with wide moves and slices, one key at a time. Stops when the goal is reached. */
export function typedSolution(start: CubeState, solution: readonly Move[], isDone: (state: CubeState) => boolean, random: () => number): Move[] {
  const quarters = solution.flatMap((m) => (m.includes('2') ? [m[0], m[0]] : [m]));
  const typed: Move[] = [];
  let state = start;
  const type = (move: Move) => { typed.push(move); state = applyMove(state, move); };
  const pick = <T>(all: readonly T[]) => all[Math.floor(random() * all.length)];
  const rotate = () => pick(ROTATIONS).forEach((m) => (m.includes('2') ? [m[0], m[0]] : [m]).forEach(type));
  rotate();
  let wanted = turnBack(state);
  for (let i = 0; i < quarters.length; i++) {
    if (random() < 0.12) rotate();
    if (random() < 0.12) { const s = pick(['M', 'S']); type(s); if (isDone(turnBack(state))) return typed; type(`${s}'`); }
    // Two turns that are one slice, when that comes by.
    const two = i + 1 < quarters.length ? applyMoves(wanted, quarters.slice(i, i + 2)) : null;
    const slices = two && !isDone(applyMove(wanted, quarters[i])) ? TURN_IDS.filter((m) => 'MS'.includes(m[0]) && turnBack(applyMove(state, m)) === two) : [];
    const steps_ = slices.length ? 2 : 1;
    wanted = applyMoves(wanted, quarters.slice(i, i + steps_));
    // The same side, or everything else the other way.
    type(slices.length ? pick(slices) : pick(TURN_IDS.filter((m) => !'xyzMS'.includes(m[0]) && turnBack(applyMove(state, m)) === wanted)));
    i += steps_ - 1;
    if (isDone(turnBack(state))) return typed;
  }
  throw new Error('The solution does not reach the goal.');
}
export const typeAll = async (page: Page, moves: readonly Move[], keys: Keys = DEFAULT_KEYS) => { for (const m of moves) await page.keyboard.press(keys[m as KeyId]); };

/** Types a whole solve, and checks that only the last turn stops the timer. */
export async function solveTyped(page: Page, isDone: (state: CubeState) => boolean, random: () => number, keys: Keys = DEFAULT_KEYS): Promise<Move[]> {
  const moves = await scramble(page);
  const typed = typedSolution(applyMoves(SOLVED, moves), inverse(moves), isDone, random);
  const first = typed.findIndex((m) => !'xyz'.includes(m[0]));
  const phase = () => page.locator('.timer').getAttribute('class');
  await typeAll(page, typed.slice(0, first), keys);
  assert.doesNotMatch((await phase())!, /running/, 'rotating first is only looking');
  await typeAll(page, typed.slice(first, -1), keys);
  if (typed.length - first > 1) assert.match((await phase())!, /running/);
  await typeAll(page, typed.slice(-1), keys);
  assert.match((await phase())!, /idle/, `the last of ${typed.join(' ')}`);
  return typed;
}
const goalOfCross = async (page: Page) => {
  const text = await page.locator('.stage-goal').innerText();
  return crossGoal((Object.entries({ 'front right': 'FR', 'front left': 'FL', 'back left': 'BL', 'back right': 'BR' }) as [string, 'FR'][]).filter(([w]) => text.includes(w)).map(([, s]) => s));
};

export async function useKeyboardEverywhere(page: Page): Promise<string[]> {
  const { did, step } = steps(page);
  await step('off at first: the menu explains it, and keys don’t turn anything', async () => {
    await openPage(page, 'OLL'); assert.equal(await isOn(page), false); await page.keyboard.press('KeyI'); assert.equal(await position(page), 'Move 0 of 11');
    await controls(page).click(); const menu = page.locator('.keyboard-menu');
    assert.match(await menu.innerText(), /Turn the cube with my keyboard\s+Type the algorithm and the tiles follow along\.[^]*Based on csTimer’s virtual cube keys\./); assert.equal(await menu.locator('.cap').count(), 32);
    await menu.locator('.toggle', { hasText: 'keyboard' }).click(); assert.equal(await isOn(page), true); assert.equal(await menu.count(), 0); assert.equal(await page.locator('.key-guide').count(), 1);
  });
  await step('Algorithm tab: every one of the 32 keys turns what it says, and Backspace takes it back', async () => {
    for (const id of TURN_IDS) {
      await page.keyboard.press(DEFAULT_KEYS[id]);
      const [back] = inverse([id]);
      assert.equal(await position(page), id === 'R' ? 'Move 1 of 11' : `Undo ${back}`, id);
      await page.keyboard.press('Backspace'); assert.equal(await position(page), 'Move 0 of 11', id);
    }
  });
  await step('held down it turns once, and several at once all count', async () => {
    await page.keyboard.down('KeyI'); for (let i = 0; i < 6; i++) await page.keyboard.down('KeyI'); assert.equal(await position(page), 'Move 1 of 11');
    await page.keyboard.down('KeyJ'); await page.keyboard.down('KeyD'); await page.keyboard.down('KeyH'); assert.equal(await position(page), "Undo F' L' …"); assert.equal(await page.locator('.key-guide .cap.hit').count(), 4);
    for (const k of ['KeyI', 'KeyJ', 'KeyD', 'KeyH']) await page.keyboard.up(k); assert.equal(await page.locator('.cap.hit').count(), 0);
    await page.keyboard.press('Enter'); assert.equal(await position(page), 'Move 0 of 11');
  });
  await step('the tiles follow an algorithm typed fast, say which key comes, and it works from memory', async () => {
    assert.deepEqual((await page.locator('.tiles .tile small').allInnerTexts()).slice(0, 4), ['I', 'FF', 'KK', 'H']);
    await page.keyboard.press('ArrowUp'); assert.ok(await page.locator('.tile.hidden').count() > 5);
    const moves = (await page.locator('.tiles .tile').evaluateAll((all) => all.map((t) => t.firstChild!.textContent!)));
    await typeAll(page, moves.flatMap((m) => (m.includes('2') ? [m.replace('2', ''), m.replace('2', '')] : [m]))); assert.equal(await position(page), 'You got it!');
    await page.keyboard.press('ArrowUp'); assert.equal(await page.locator('.tile.hidden').count(), 0);
  });
  await step('playing and typing go together', async () => {
    await page.keyboard.press('Space'); await waitFor('it to play', async () => (await button(page, 'Pause').count()) === 1); await page.keyboard.press('Space'); await page.keyboard.press('Enter');
    await page.keyboard.press('KeyI'); await page.keyboard.press('ArrowRight'); await waitFor('move 2', async () => (await position(page)) === 'Move 2 of 11'); await page.keyboard.press('KeyL'); await page.keyboard.press('ArrowLeft'); await waitFor('move 1', async () => (await position(page)) === 'Move 1 of 11');
  });
  await step('typing in a text box never turns the cube', async () => {
    await page.keyboard.press('Enter'); await page.locator('.search').click(); await page.keyboard.type('ij kdf`'); assert.equal(await page.locator('.search').inputValue(), 'ij kdf`'); await page.fill('.search', ''); assert.equal(await position(page), 'Move 0 of 11'); assert.ok(await isOn(page)); await page.locator('h1').click();
    await button(page, /Add/).first().click(); await page.locator('.text-box').first().fill(''); await page.keyboard.type("RUR'"); await page.keyboard.press('Escape'); assert.equal(await position(page), 'Move 0 of 11');
  });
  await step('a key never also presses the button that has the focus', async () => {
    await button(page, 'Next move').focus(); await page.keyboard.press('KeyI'); assert.equal(await position(page), 'Move 1 of 11'); await page.locator('h1').click(); await page.keyboard.press('Enter');
  });
  await step('Planner: free turning, your own solution counts, and the shown one is followed', async () => {
    await openCrossTab(page, 'Planner'); await button(page, 'New scramble').click(); await page.locator('.planner .scramble .tile').first().waitFor(); await waitFor('the hint', async () => /Then try it with your keyboard/.test(await page.locator('.plan').innerText()));
    const clean = await picture(page);
    for (const id of TURN_IDS) { const before = await picture(page); await page.keyboard.press(DEFAULT_KEYS[id]); await page.waitForTimeout(130); assert.notEqual(await picture(page), before, id); await page.keyboard.press('Backspace'); await looksLike(page, before, `${id} and back`); }
    await page.keyboard.press('KeyI'); await page.keyboard.press('Enter'); await looksLike(page, clean, 'Enter to start over');
    const moves = await scramble(page); const goal = await page.locator('.cross-options [aria-pressed=true]').first().innerText(); assert.ok(goal);
    const typed = typedSolution(applyMoves(SOLVED, moves), inverse(moves), (s) => s === SOLVED, seededRandom(5)); await typeAll(page, typed);
    await waitFor('Solved in', async () => /^Solved in \d+ moves?$/.test(await page.locator('.plan h2').innerText()));
    await page.keyboard.press('Enter'); await waitFor('it to go back by itself', async () => (await page.locator('.plan h2').innerText()) === 'Plan it in your head');
    await button(page, 'Show solution').click(); const solution = await page.locator('.plan .tile').evaluateAll((all) => all.map((t) => t.firstChild!.textContent!));
    await typeAll(page, solution.flatMap((m) => (m.includes('2') ? [m[0], m[0]] : [m]))); const n = solution.filter((m) => m[0] !== 'y').length; assert.equal(await position(page), `Move ${n} of ${n}`);
  });
  return did;
}

export async function useKeyboardSolves(page: Page): Promise<string[]> {
  const { did, step } = steps(page);
  const random = seededRandom(77);
  await step('Solve: the first turn starts it, the last one stops it, and it lands in a session of its own', async () => {
    await openPage(page, 'Solve'); await ready(page); await switchOn(page); assert.equal(await said(page), 'Solve it with your keyboard. The timer starts on your first turn'); assert.equal(await session(page), 'Keyboard 1 ▾');
    assert.match(await page.locator('.session').innerText(), /Times on screen are kept apart from your real solves\./); assert.ok(!/csTimer/.test(await page.locator('.session').innerText()));
    await page.keyboard.press('Space'); await page.waitForTimeout(650); assert.equal(await page.locator('.timer.idle').count(), 1, 'Space does nothing here');
    for (let i = 1; i <= 4; i++) {
      const before = await scramble(page); await solveTyped(page, GOALS.solve, random); assert.equal(await said(page), 'Solved'); await page.keyboard.press('KeyI');
      await waitFor('the next scramble', async () => (await scramble(page)).join() !== before.join()); assert.equal(await count(page), i === 1 ? '1 solve' : `${i} solves`);
    }
  });
  for (const [name, goal] of [['F2L', GOALS.f2l], ['OLL', GOALS.oll], ['PLL', GOALS.pll]] as const) {
    await step(`${name} Trainer: 5 cases, however the cube is rotated`, async () => {
      await trainer(page, name); assert.equal(await session(page), 'Keyboard 1 ▾');
      for (let i = 1; i <= 5; i++) { const before = await scramble(page); await solveTyped(page, goal, random); await waitFor('the next case', async () => (await scramble(page)).join() !== before.join()); assert.match(await count(page), new RegExp(`^${i} `)); }
    });
  }
  for (const type of ['Cross', 'X-Cross', 'XX-Cross']) {
    await step(`${type}: with an inspection, which the first turn ends, and without one`, async () => {
      await openCrossTab(page, 'Trainer'); await ready(page); await page.locator('.practicing').click(); await page.locator('.cross-options').getByRole('button', { name: type, exact: true }).click(); await page.locator('.practicing').click(); await ready(page);
      await waitFor('the goal', async () => (await page.locator('.stage-goal').innerText()).includes('pair') === (type !== 'Cross')); assert.match(await said(page), /^Hold Space to start inspecting$/); assert.equal(await session(page), `${type} ▾`);
      for (const inspects of [true, false]) {
        if (inspects) {
          await page.keyboard.down('Space'); await page.locator('.timer.ready').waitFor(); await page.keyboard.up('Space'); await page.locator('.timer.inspecting').waitFor(); assert.equal(await said(page), 'Plan your cross. Your first turn starts the timer');
          await page.keyboard.press('Space'); assert.equal(await page.locator('.timer.inspecting').count(), 1, 'Space does not start it'); await page.waitForTimeout(300);
        }
        await solveTyped(page, await goalOfCross(page), random); assert.equal(await said(page), 'Press Space for the next scramble');
        const [first] = await page.locator('button.solve-row').evaluateAll((all) => all.map((r) => [...r.children].map((c) => c.textContent))); assert.equal(first[2] !== '–', inspects, `inspection ${first}`);
        await page.keyboard.press('KeyI'); assert.equal(await page.locator('.timer.idle').count(), 1, 'nothing turns when it is done');
        await button(page, 'Show solution').click(); assert.match(await page.locator('.stage-hint').innerText(), /Yours took \d+/); await page.keyboard.press('Space'); await page.locator('.stage-goal').waitFor(); await ready(page);
      }
    });
  }
  await step('undo, start over and giving up', async () => {
    await openPage(page, 'Solve'); await ready(page); await page.waitForTimeout(150); const clean = await picture(page), before = await scramble(page);
    await page.keyboard.press('KeyI'); await page.keyboard.press('Backspace'); await looksLike(page, clean, 'the turn to be back'); assert.equal(await page.locator('.timer.running').count(), 1);
    for (const out of [() => page.keyboard.press('Enter'), () => page.keyboard.press('Escape'), () => button(page, 'Give up this solve').click()]) {
      await page.keyboard.press('KeyS'); await page.keyboard.press('KeyY'); assert.equal(await page.locator('.timer.running').count(), 1); await out(); await idle(page); await looksLike(page, clean, 'the scramble again');
    }
    await page.keyboard.press('KeyY'); await page.waitForTimeout(140); assert.notEqual(await picture(page), clean); await page.keyboard.press('Enter'); await looksLike(page, clean, 'it straight again');
    assert.equal(await count(page), '4 solves'); assert.deepEqual(await scramble(page), before);
    await switchOn(page, false); await page.waitForTimeout(200); const own = await picture(page); await switchOn(page); await looksLike(page, clean, 'the keyboard’s cube');
    await page.keyboard.press('KeyI'); await page.keyboard.press('Backquote'); await idle(page); assert.equal(await isOn(page), false, 'switching off gives up too'); await looksLike(page, own, 'the scramble without the keyboard');
  });
  await step('in the case picker the keyboard rests', async () => {
    await switchOn(page); await trainer(page, 'OLL'); await page.locator('.practicing').click(); await button(page, 'Practice').waitFor(); assert.equal(await page.locator('.key-guide').count(), 0); await page.keyboard.press('Backquote'); await page.keyboard.press('KeyI'); await page.keyboard.press('Escape'); await ready(page); assert.ok(await isOn(page)); assert.equal(await page.locator('.timer.idle').count(), 1); await switchOn(page, false);
  });
  await step('nothing landed in the normal sessions, on any page', async () => {
    for (const name of ['Solve', 'F2L', 'OLL', 'PLL', 'Cross']) { await openPage(page, name); await waitFor('the session', async () => (await page.locator('.session-head span').count()) === 1); assert.equal(await isOn(page), false); assert.equal(await count(page), '0 solves', name); }
    await openPage(page, 'Solve'); assert.match(await said(page), /Scramble your cube, then hold Space/); await switchOn(page); assert.equal(await count(page), '4 solves');
  });
  await step('sessions of the keyboard: a new one, renamed, deleted', async () => {
    const menu = () => page.locator('.session-head .button').click(); await menu(); assert.equal(await page.locator('.session-menu', { hasText: 'csTimer' }).count(), 0); await button(page, 'New session').click(); assert.equal(await session(page), 'Keyboard 2 ▾');
    await menu(); await button(page, 'Rename').click(); await page.locator('.session-menu .search').fill('Typed i j k'); await page.keyboard.press('Enter'); assert.equal(await session(page), 'Typed i j k ▾');
    await switchOn(page, false); assert.equal(await session(page), 'Session 1 ▾'); await switchOn(page); assert.equal(await session(page), 'Typed i j k ▾');
    await menu(); await page.locator('.session-menu').getByRole('button', { name: 'Delete' }).click(); await button(page, 'Delete session').click(); assert.equal(await count(page), '4 solves');
  });
  return did;
}

export async function useKeySettings(page: Page): Promise<string[]> {
  const { did, step } = steps(page);
  const settings = async (tab: string) => { await openPage(page, 'Settings'); await page.getByRole('tab', { name: tab }).click(); };
  const keyFor = (name: string) => page.getByRole('button', { name: new RegExp(`^Key for ${name.replace(/[()?]/g, '\\$&')}, now`) });
  const message = () => page.locator('.key-message').innerText();
  const change = async (name: string, code: string) => { await keyFor(name).click(); assert.equal(await keyFor(name).innerText(), 'Press a key'); await page.keyboard.press(code); };
  await step('General: the same settings as everywhere else', async () => {
    await settings('General'); await page.locator('.settings-list').getByRole('button', { name: 'Yellow' }).first().click(); await button(page, 'Rw').click(); await button(page, 'Below the cube').click(); await page.locator('.speed input').fill('640');
    assert.match(await page.locator('.settings-list').innerText(), /How two-layer turns are written: Rw U R' U' Rw'\./);
    await openPage(page, 'Solve'); await ready(page); assert.equal(await page.locator('.panel.solving .scramble.below').count(), 1); await button(page, 'View').click(); assert.equal(await page.locator('.view-menu [aria-label="Top color"] [aria-pressed=true]').getAttribute('title'), 'Yellow'); await page.keyboard.press('Escape');
    await trainer(page, 'OLL'); assert.equal(await page.locator('.scramble.below').count(), 1); await page.getByRole('tab', { name: 'Algorithm' }).click(); assert.equal(await page.locator('.speed b').innerText(), 'Instant');
    await openCrossTab(page, 'Planner'); await button(page, 'New scramble').click(); await page.locator('.planner .scramble.below .tile').first().waitFor(); await page.getByRole('tab', { name: 'Trainer' }).click(); assert.equal(await page.locator('.scramble.below').count(), 1);
    await settings('General'); await page.locator('.settings-list').getByRole('button', { name: 'White' }).first().click(); await button(page, 'r').click(); await button(page, 'Above the cube').click(); await page.locator('.speed input').fill('260');
  });
  await step('changing a key: a free one, a taken one that swaps, and ones that can’t be used', async () => {
    await settings('Keyboard'); await change('U', 'Digit1'); assert.equal(await message(), '1 is now U.'); assert.equal(await keyFor('U').innerText(), '1');
    await change('U', 'KeyI'); assert.equal(await message(), 'I is now U. It was taken, so R moved to 1.'); assert.equal(await keyFor('R').innerText(), '1');
    for (const code of ['Shift', 'Control', 'Alt', 'F5', 'CapsLock', 'Tab']) { await keyFor('F').click(); await page.keyboard.press(code); assert.equal(await message(), 'That key can’t be used. Try another one.', code); assert.equal(await keyFor('F').innerText(), 'Press a key'); await page.keyboard.press('Escape'); assert.equal(await keyFor('F').innerText(), 'H'); }
    await change('start and stop the timer, play and pause', 'KeyG'); assert.equal(await message(), "G is now start and stop the timer, play and pause. It was taken, so F' moved to Space.");
  });
  await step('a changed key shows everywhere, and works everywhere', async () => {
    await openPage(page, 'Solve'); await ready(page); await switchOn(page, false); assert.equal(await said(page), 'Scramble your cube, then hold G');
    await page.locator('[aria-label=Shortcuts]').click(); assert.match(await page.locator('.popup .shortcuts').innerText(), /^G\s+Start and stop the timer/); await page.keyboard.press('Escape'); await page.locator('h1').click();
    await page.keyboard.press('Space'); await page.waitForTimeout(60); assert.equal(await page.locator('.timer.idle').count(), 1);
    await page.keyboard.down('KeyG'); await page.locator('.timer.ready').waitFor(); await page.keyboard.up('KeyG'); await page.locator('.timer.running').waitFor(); assert.equal(await said(page), 'Press G to stop'); await page.keyboard.press('KeyG'); await idle(page); assert.equal(await count(page), '1 solve');
    const keys = { ...DEFAULT_KEYS, U: 'KeyI', R: 'Digit1', go: 'KeyG', "F'": 'Space' } as Keys; await switchOn(page); const many = parseInt(await count(page)); await solveTyped(page, GOALS.solve, seededRandom(9), keys); assert.equal(parseInt(await count(page)), many + 1);
    await waitFor('the next', async () => (await said(page)) !== 'Solved'); await button(page, 'Next scramble').focus(); const before = await scramble(page); await page.keyboard.press('Space'); assert.equal(await page.locator('.timer.running').count(), 1, "Space is F' now"); assert.deepEqual(await scramble(page), before, 'and does not press the button'); await page.keyboard.press('Escape');
    await openPage(page, 'OLL'); await page.getByRole('tab', { name: 'Algorithm' }).click(); assert.equal(await page.locator('.tiles .tile small').first().innerText(), '1'); await page.keyboard.press('Digit1'); assert.equal(await position(page), 'Move 1 of 11'); await page.keyboard.press('KeyF'); await page.keyboard.press('KeyD'); assert.equal(await position(page), "Undo L' U");
  });
  await step('all of it is still there after opening the app again', async () => {
    await reopen(page); assert.ok(await isOn(page)); assert.equal(await page.locator('.tiles .tile small').first().innerText(), '1');
    await settings('Keyboard'); assert.equal(await keyFor('U').innerText(), 'I'); await button(page, 'Reset all keys').click(); assert.equal(await message(), 'All keys are back to their defaults.');
    for (const id of TURN_IDS) assert.equal(await keyFor(id).innerText(), keyName(DEFAULT_KEYS[id]), id);
  });
  await step('every key changed, every one works, and nothing has two', async () => {
    const free = [...'0123456789'].map((n) => `Digit${n}`).concat([...'0123456789'].map((n) => `Numpad${n}`), ['Minus', 'Equal', 'BracketRight', 'Backslash', 'Home', 'End', 'PageUp', 'PageDown', 'Insert', 'Delete', 'NumpadAdd', 'NumpadSubtract']);
    const ids = TURN_IDS; const keys = { ...DEFAULT_KEYS } as Record<KeyId, string>;
    for (const [i, id] of ids.entries()) { await change(id, free[i]); keys[id] = free[i]; }
    const shown = await page.locator('.key-button').allInnerTexts(); assert.equal(new Set(shown).size, 40);
    await openPage(page, 'OLL'); for (const id of ids) { await page.keyboard.press(keys[id]); assert.equal(await position(page), id === 'R' ? 'Move 1 of 11' : `Undo ${inverse([id])[0]}`, id); await page.keyboard.press('Backspace'); }
    await page.keyboard.press('KeyI'); assert.equal(await position(page), 'Move 0 of 11'); await settings('Keyboard'); await button(page, 'Reset all keys').click();
  });
  return did;
}

export async function useKeyGuide(page: Page): Promise<string[]> {
  const { did, step } = steps(page);
  const guide = page.locator('.key-guide');
  const box = async () => (await guide.boundingBox())!;
  const size = page.viewportSize() ?? await page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
  const drag = async (x: number, y: number, toX: number, toY: number) => { await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move((x + toX) / 2, (y + toY) / 2); await page.mouse.move(toX, toY); await page.mouse.up(); };
  const inside = async (what: string) => { const b = await box(); assert.ok(b.x >= 3.5 && b.y >= 3.5 && b.x + b.width <= size.width - 3.5 && b.y + b.height <= size.height - 3.5, `${what}: ${JSON.stringify(b)}`); return b; };
  await step('it starts in the corner, on every page with a cube, and lights up the keys', async () => {
    await openPage(page, 'OLL'); await switchOn(page); const b = await box(); assert.deepEqual([Math.round(size.width - b.x - b.width), Math.round(size.height - b.y - b.height), Math.round(b.width)], [13, 13, 324]);
    for (const name of ['Solve', 'Cross', 'F2L', 'PLL']) { await openPage(page, name); assert.equal(await guide.count(), 1, name); } for (const name of ['Settings', 'Connect']) { await openPage(page, name); assert.equal(await guide.count(), 0, name); }
    await openPage(page, 'OLL'); await page.keyboard.down('KeyI'); assert.equal(await guide.locator('.cap.hit').innerText().then((t) => t.replace(/\s+/g, ' ')), 'I R'); await page.keyboard.up('KeyI'); await page.keyboard.press('Enter');
  });
  await step('dragging, also far outside, and it is still there after opening the app again', async () => {
    let b = await box(); await drag(b.x + 40, b.y + 18, 300, 200); b = await inside('dragged'); assert.ok(Math.abs(b.x - 260) < 3 && Math.abs(b.y - 182) < 3, JSON.stringify(b));
    for (const [x, y] of [[-500, -500], [3000, 3000], [-200, 3000], [3000, -50]]) { b = await box(); await drag(b.x + 40, b.y + 18, x, y); await inside(`to ${x}, ${y}`); }
    b = await box(); await drag(b.x + 40, b.y + 18, 340, 300); b = await box(); await reopen(page); const again = await box(); assert.ok(Math.abs(b.x - again.x) < 1.5 && Math.abs(b.y - again.y) < 1.5);
  });
  await step('pulling every edge and corner resizes it, and the other side stays', async () => {
    for (const [px, py, dx, dy] of [[1, 0.5, 60, 0], [0, 0.5, -50, 0], [0.5, 1, 0, 40], [0.5, 0, 0, -30], [1, 1, 50, 50], [0, 0, 40, 30], [1, 0, -40, 20], [0, 1, 30, -20]]) {
      const b = await box(); const [x, y] = [b.x + px * b.width + (px === 1 ? 1 : px === 0 ? -1 : 0), b.y + py * b.height + (py === 1 ? 1 : py === 0 ? -1 : 0)]; await drag(x, y, x + dx, y + dy); const a = await inside('resized');
      assert.ok(Math.abs(a.width / b.width - a.height / b.height) < 0.02, 'in proportion'); assert.ok(Math.abs(a.width - b.width) > 5, `${px},${py} changes the size`); if (px === 1) assert.ok(Math.abs(a.x - b.x) < 1.5); if (px === 0) assert.ok(Math.abs(a.x + a.width - b.x - b.width) < 1.5); if (py === 1) assert.ok(Math.abs(a.y - b.y) < 1.5); if (py === 0) assert.ok(Math.abs(a.y + a.height - b.y - b.height) < 1.5);
    }
    let b = await box(); await drag(b.x + b.width + 1, b.y + b.height + 1, 5000, 5000); b = await inside('as big as possible'); await drag(b.x + b.width + 1, b.y + b.height + 1, 0, 0); b = await inside('as small as possible'); assert.ok(Math.abs(b.width - 324 * 0.8) < 2);
  });
  await step('reset with the button and with a right click', async () => {
    await guide.getByRole('button', { name: 'Reset' }).click(); let b = await box(); assert.equal(Math.round(b.width), 324); assert.equal(Math.round(size.width - b.x - b.width), 13);
    await drag(b.x + 40, b.y + 18, 200, 200); await guide.locator('.cap').first().click({ button: 'right' }); b = await box(); assert.equal(Math.round(size.width - b.x - b.width), 13);
  });
  await step('hide it, show it with the Keyboard button, and switch off from it', async () => {
    await guide.getByRole('button', { name: 'Hide key guide' }).click(); assert.equal(await guide.count(), 0); assert.ok(await isOn(page)); const guideButton = async (name: string) => { await controls(page).click(); await page.locator('.keyboard-menu').getByRole('button', { name }).click(); await page.keyboard.press('Escape'); }; await guideButton('Show key guide'); assert.equal(await guide.count(), 1); await guideButton('Hide key guide'); assert.equal(await guide.count(), 0); await guideButton('Show key guide');
    await page.keyboard.press('Backquote'); await page.keyboard.press('Backquote'); assert.equal(await guide.count(), 1, 'switching on shows it'); await guide.getByRole('switch').click(); assert.equal(await isOn(page), false); assert.equal(await guide.count(), 0);
  });
  return did;
}

/** With the pretend smart cube of the tests. */
export async function useSmartAndKeyboard(page: Page): Promise<string[]> {
  const { did, step } = steps(page);
  const random = seededRandom(3);
  const tag = () => page.locator('.tag').innerText({ timeout: 1000 }).catch(() => '');
  const drop = async () => { await pretend(page, (p) => { p.link.nearby = false; p.link.drop(); }); await waitFor('it to be lost', async () => /Lost your cube/.test(await tag())); };
  const back = async () => { await pretend(page, (p) => { p.link.nearby = true; }); await waitFor('it again', async () => { await pretend(page, (p) => p.link.advertise()); return (await tag()) === 'Live cube'; }); };
  await step('with a smart cube the keyboard is off, and the menu says why', async () => {
    await openPage(page, 'Solve'); await ready(page); await switchOn(page); await connect(page); await openPage(page, 'Solve'); await waitFor('the live cube', async () => (await tag()) === 'Live cube');
    assert.equal(await isOn(page), false); assert.equal(await page.locator('.key-guide').count(), 0); assert.equal(await session(page), 'Session 1 ▾'); await page.waitForTimeout(150);
    const before = await picture(page); await page.keyboard.press('KeyI'); await page.keyboard.press('Backquote'); await page.waitForTimeout(150); assert.equal(await picture(page), before);
    await controls(page).click(); assert.match(await page.locator('.keyboard-menu').innerText(), /^Controls\s+Your smart cube is controlling the cube right now\. Disconnect it to use the mouse or the keyboard\.$/); await page.keyboard.press('Escape');
    await openPage(page, 'Settings'); await page.getByRole('tab', { name: 'Keyboard' }).click(); await openPage(page, 'Solve');
  });
  await step('the cube comes back in the middle of a keyboard solve: neither one disturbs the other', async () => {
    await drop(); assert.equal(await isOn(page), true); await ready(page); const moves = await scramble(page); const typed = typedSolution(applyMoves(SOLVED, moves), inverse(moves), GOALS.solve, random);
    await typeAll(page, typed.slice(0, 12)); assert.equal(await page.locator('.timer.running').count(), 1); await back(); assert.equal(await isOn(page), true); await page.waitForTimeout(150);
    const before = await picture(page); await turn(page, "R U F' D"); await page.waitForTimeout(150); assert.equal(await picture(page), before, 'turns of the cube change nothing'); assert.equal(await page.locator('.timer.running').count(), 1);
    await typeAll(page, typed.slice(12)); await waitFor('the end', async () => (await page.locator('.timer.idle').count()) === 1); assert.equal(await said(page), 'Solved');
    await waitFor('the smart cube to take over', async () => !(await isOn(page))); assert.equal(await session(page), 'Session 1 ▾'); assert.equal(await count(page), '0 solves');
  });
  await step('losing the cube in the middle of its own solve: the keyboard doesn’t take over', async () => {
    await turn(page, "D' F U' R'"); await waitFor('a scramble', async () => (await page.locator('.scramble .tile.next').count()) === 1); await followScramble(page); await turn(page, 'R'); await page.locator('.timer.running').waitFor(); await drop();
    assert.equal(await isOn(page), false); await page.waitForTimeout(500); const before = await picture(page); await page.keyboard.press('KeyI'); await page.waitForTimeout(150); assert.equal(await picture(page), before); assert.equal(await page.locator('.timer.running').count(), 1);
    await page.keyboard.press('Escape'); await waitFor('the keyboard', () => isOn(page)); assert.equal(await count(page), '1 solve', 'the one from before, typed');
  });
  await step('disconnecting gives the keyboard back, with a scrambled cube', async () => {
    await back(); assert.equal(await isOn(page), false); await openPage(page, 'GAN i4'); await button(page, 'Disconnect').click(); await openPage(page, 'Solve'); assert.equal(await isOn(page), true); await solveTyped(page, GOALS.solve, random); assert.equal(await count(page), '2 solves');
    await waitFor('the next', async () => (await said(page)) !== 'Solved'); await switchOn(page, false); assert.equal(await count(page), '0 solves');
  });
  await step('on the Algorithm tab the cube follows its own rules, and the keyboard its own', async () => {
    await openPage(page, 'OLL'); await switchOn(page); await page.keyboard.press('KeyI'); assert.equal(await position(page), 'Move 1 of 11'); await connect(page); await openPage(page, 'OLL'); await page.keyboard.press('KeyF'); assert.equal(await position(page), 'Move 1 of 11'); assert.equal(await page.locator('.tiles.with-keys').count(), 0);
    await turn(page, "U' U'"); await waitFor('move 2', async () => (await position(page)) === 'Move 2 of 11');
  });
  return did;
}
