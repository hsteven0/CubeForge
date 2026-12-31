// What a person does in beginner mode, for the tools: solving on screen or with the pretend smart cube, entering a cube, and films.
import type { Page } from 'playwright-core';
import { planFor } from '../src/beginner/plan.ts'; import { HELD } from '../src/beginner/plan.ts'; import { SIDES } from '../src/beginner/entry/ColorEntry.ts';
import type { Color } from '../src/cube/colors.ts'; import { applyMove, applyMoves, type CubeState, SOLVED } from '../src/cube/cube.ts'; import { type Move, parseAlgorithm, wayBack } from '../src/cube/notation.ts'; import { toState } from '../src/cube/pieces.ts';
import { camera, DEFAULT_ANGLE } from '../src/cube3d/camera.ts'; import type { Vec } from '../src/cube/geometry.ts'; import { colorTurn } from '../src/smart/beginner.ts'; import { holdFor } from '../src/smart/hold.ts'; import { pretend, turn } from './pretend.ts';

export const STEP_NAMES = ['White cross', 'White corners', 'Middle layer', 'Yellow cross', 'Yellow face', 'Last corners', 'Last edges'];
/** Films don't open by themselves. */
export const FILMS_SEEN: [string, string, unknown][] = ['turns', 'step1', 'step2', 'step3', 'step4', 'step5', 'step6', 'step7'].map((id) => ['seen-once', `film-${id}`, true]);
export const button = (p: Page, name: string | RegExp) => p.getByRole('button', { name, exact: typeof name === 'string' }).first();
export const side = (p: Page, name: string) => p.locator('.sidebar button', { hasText: name }).first().click();
export const card = (p: Page, name: RegExp) => p.locator('.choose button', { hasText: name }).click();
export const tab = (p: Page, name: RegExp) => p.getByRole('tab', { name }).click();
export const title = (p: Page) => p.locator('.case-title h2').innerText();
export const isOver = async (p: Page) => (await p.locator('.case-title.solved h2', { hasText: /(: done|You solved it)!$/ }).count()) > 0;

// ---------------------------------------------------------------- cubes
export const mixed = (moves: string): CubeState => applyMoves(SOLVED, parseAlgorithm(moves));
export const MIXED = mixed("R2 B2 F2 D L2 U' L2 U B2 D' F2 R2 U' F R' D L' B2 U F'");
export const colorsOf = (state: CubeState) => [...state].map((l) => HELD[l as keyof typeof HELD]) as Color[];
const CENTERS = [4, 13, 22, 31, 40, 49];
const OWN = ['U', 'R', 'F', 'D', 'L', 'B'].flatMap((f) => [f, `${f}'`]);
/** The smart cube's own name for a turn that has this one with yellow on top and green in front. */
export const ownName = (move: Move) => OWN.find((o) => colorTurn(o) === move)!;
/** All quarter turns that solve a cube the way the guide does it, by the colors of the sides. */
export function solution(start: CubeState, only?: number): Move[] {
  const plan = planFor(start, only); const out: Move[] = [];
  plan.chunks.forEach((c, k) => { let s = plan.starts[k]; for (const m of c.moves) { if (m[0] !== 'y') { const color = s[CENTERS['URFDLB'.indexOf(m[0])]]; out.push(...(m.includes('2') ? [color, color] : [color + m.slice(1)])); } s = applyMove(s, m); } });
  return out;
}
/** Turns of the smart cube from one position to another. */
export const between = (from: CubeState, to: CubeState) => [...solution(from), ...solution(to).toReversed().map(wayBack)].map(ownName).join(' ');
export const realCube = async (p: Page): Promise<CubeState> => holdFor('Yellow', 'Green').state(toState((await pretend(p, (x: any) => x.link.cube.state)) as never));
export const connectCube = async (p: Page) => { await side(p, 'Connect'); await p.locator('.found .button').click(); await button(p, 'Mine looks like this').click(); };
/** The steps begin with the smart cube. The pretend one has no sensor most of the time, so someone says that they hold it as shown. */
export const holdsIt = async (p: Page) => { await p.waitForTimeout(400); const it = button(p, /^(Mine looks like this|Yellow is on top)$/); if (await it.count()) { await it.click(); await p.waitForTimeout(500); } };
export const turnReal = (p: Page, moves: readonly Move[]) => turn(p, moves.map(ownName).join(' '));

// ---------------------------------------------------------------- turning with the mouse
/** A sticker, and where it goes in a quarter turn. */
const [Z, E, G] = [1.37, 0.9, 1.5];
const WAYS: Record<string, [Vec, Vec]> = { R: [[E, 0, Z], [E, G, Z]], L: [[-E, 0, Z], [-E, -G, Z]], U: [[0, E, Z], [-G, E, Z]], D: [[0, -E, Z], [G, -E, Z]], F: [[Z, 0, E], [Z, -G, E]], B: [[Z, 0, -E], [Z, G, -E]], y: [[0, 0, Z], [-G, 0, Z]] };
export async function onScreen(p: Page, v: Vec, angle = DEFAULT_ANGLE): Promise<[number, number]> { const r = (await p.locator('.stage > .cube').boundingBox())!; const [x, y] = camera(angle, r.width, r.height).project(v); return [r.x + x, r.y + y]; }
/** `part` is how much of the way, and with `hold` the button stays down. */
export async function drag(p: Page, move: Move, { part = 1, hold = false, angle = DEFAULT_ANGLE } = {}): Promise<void> {
  const [a, b] = WAYS[move[0]]; const way = move.endsWith("'") ? -part : part; const end = a.map((v, i) => v + (b[i] - v) * way) as unknown as Vec;
  const [[x, y], [X, Y]] = [await onScreen(p, a, angle), await onScreen(p, end, angle)]; await p.mouse.move(x, y); await p.mouse.down();
  for (let i = 1; i <= 5; i++) { await p.mouse.move(x + ((X - x) * i) / 5, y + ((Y - y) * i) / 5); await p.waitForTimeout(8); }
  if (!hold) await p.mouse.up();
}

// ---------------------------------------------------------------- entering a cube
/** One cube, side after side. `fill` puts a color on the pulsing square. With `real` it says when squares were filled in differently. */
export async function enter(p: Page, colors: readonly Color[], fill: (p: Page, color: Color) => Promise<void> = (q, color) => q.keyboard.press(color[0].toLowerCase()), next: (p: Page) => Promise<void> = (q) => q.keyboard.press('Enter'), from = 0, to = 6): Promise<void> {
  for (const s of SIDES.slice(from, to)) {
    if (await p.locator('.faces-you').count()) { await next(p); await p.locator('.big-side').waitFor(); }
    for (let i = 0; i < 24; i++) {
      await p.waitForTimeout(70);
      const now = await p.locator('.big-side button').evaluateAll((l) => l.map((x) => ({ color: x.getAttribute('aria-label')!.split(': ')[1] ?? null, isNext: x.classList.contains('next') })));
      const at = now.findIndex((x) => x.isNext);
      // On a busy PC the page needs longer than the wait above.
      if (at >= 0) { await fill(p, colors[s.face * 9 + at]); await p.waitForFunction((k) => { const l = [...document.querySelectorAll('.big-side button')]; return !l.length || l.findIndex((x) => x.classList.contains('next')) !== k; }, at, { timeout: 3000 }).catch(() => {}); continue; }
      const isOther = now.some((x, k) => x.color && x.color !== colors[s.face * 9 + k].toLowerCase());
      if (!isOther || !(await button(p, 'It doesn’t match').count())) break;
      await button(p, 'It doesn’t match').click();
    }
    await p.waitForTimeout(80); await next(p); await p.waitForTimeout(180);
  }
}
export const withMouse = async (p: Page, color: Color) => p.locator('.palette button', { hasText: color }).click();
export const nextWithMouse = async (p: Page) => p.locator('.go-on .primary').click();

// ---------------------------------------------------------------- films
export const film = async (p: Page, scene: number, seconds: number) => { await p.locator('.film-bar button').nth(scene).click(); await p.waitForTimeout(seconds * 1000); };
export const watchAgain = async (p: Page) => { if (!(await p.locator('.film').count())) await button(p, 'Watch how it goes').click(); await p.locator('.film').waitFor(); };
