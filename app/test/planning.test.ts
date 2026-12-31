// The Planner without its page: a simulated smart cube, or turns on screen, through every way someone can go with a scramble. After every step the
// cube on screen has to be the real one, without a jump, and the tiles have to lead somewhere.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, test } from 'node:test';
import { findList, solveFromHere } from '../src/cross/find.ts';
import { asUsual, TURN_TO } from '../src/cross/holding.ts';
import { CROSS_TYPES } from '../src/cross/options.ts';
import { CrossSolver } from '../src/cross/solver.ts';
import { type Color, sideColors } from '../src/cube/colors.ts';
import { applyMove, applyMoves, type CubeState, SOLVED, turnBack } from '../src/cube/cube.ts';
import type { Move } from '../src/cube/notation.ts';
import { FACE_TURNS, toPieces } from '../src/cube/pieces.ts';
import { newPlan, type Outside, type Plan, Planning, STUCK, tilesOf } from '../src/pages/cross/Planning.ts';
import type { PausingTurner } from '../src/playback/Player.ts';
import { fairPick, makeRoute, makeScramble } from '../src/scramble/makeScramble.ts';
import { prepareSolver } from '../src/scramble/solver.ts';
import type { Scramble } from '../src/scramble/ScrambleLine.ts';
import { crossGoal } from '../src/smart/goals.ts';
import { holdFor } from '../src/smart/hold.ts';
import { SmartCube } from '../src/smart/SmartCube.ts';
import { tidy, Trail } from '../src/smart/Trail.ts';
import { turnedBy } from '../src/smart/WholeTurns.ts';
import { FakeLink, seededRandom } from './fake-cube.ts';

const random = seededRandom(Number(process.env.SEED ?? 5));
const pick = <T>(from: readonly T[]): T => from[Math.floor(random() * from.length)];
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const until = async (what: string, check: () => boolean) => { for (let i = 0; !check(); i++) { if (i > 1500) throw new Error(`Never: ${what}`); await tick(2); } };
const load = (name: string) => new Uint8Array(readFileSync(`tables/${name}.tbl`));
const tables = { cross: load('cross'), xcross: load('xcross') };
const solver = new CrossSolver(tables);
prepareSolver();

async function scrambleFor(count: number, front?: number): Promise<Scramble> {
  for (;;) {
    const { position, slots, list } = (await findList(tables, solver, { pairs: [], count, lengths: count === 2 ? [[1, 9]] : null, see: 'Any' }, fairPick))!;
    if (front !== undefined && list.solutions[0].front !== front) continue;
    const wanted = { set: 'cross' as const, position, slots, shortest: list.shortest };
    const moves = makeScramble(wanted, fairPick, 0);
    return { moves, state: applyMoves(SOLVED, moves), spot: null, wanted, cross: { type: CROSS_TYPES[count], pairs: slots, list } };
  }
}

/** What is on screen. A real cube may never see it jump. */
class Screen implements PausingTurner {
  state: CubeState = SOLVED;
  jumps = 0;
  private running: { move: Move; done: () => void } | null = null;
  get goal() { return this.running ? applyMove(this.state, this.running.move) : this.state; }
  setState(state: CubeState) { if (state !== this.goal) this.jumps++; this.running = null; this.state = state; }
  turn(move: Move, duration: number, done: () => void) { this.finish(); this.running = { move, done }; if (duration <= 0) this.finish(); else setTimeout(() => { if (this.running?.done === done) this.finish(); }, 0); }
  finish() { const r = this.running; this.running = null; if (r) { this.state = applyMove(this.state, r.move); r.done(); } }
  hold() { return false; }
  resume() {}
  reverse() {}
}

const cubes: SmartCube[] = [];
const all: Planning[] = [];
after(() => { all.forEach((p) => p.stop()); cubes.forEach((c) => c.disconnect()); });

/** Someone with the Planner in front of them. */
class Someone {
  readonly link = new FakeLink();
  readonly cube = new SmartCube(this.link, { load: () => null, save: () => {} }, { nothingFound: 40, firstReport: 60, retry: 3, battery: 5000 });
  readonly trail = new Trail(this.cube);
  screen = new Screen();
  time = 0;
  /** Solving from here waits for this. */
  slow = async () => {};
  planning!: Planning;
  readonly top: Color;
  readonly front: Color;

  constructor(top: Color = 'White', front: Color = 'Green') {
    this.top = top;
    this.front = front;
    this.cube.setHold(top, front);
    cubes.push(this.cube);
  }
  async connect() { await this.cube.connect({ address: FakeLink.ADDRESS, name: 'GAN i4' }); }
  open(plan: Plan) {
    const outside: Outside = {
      view: this.screen, cube: this.cube, trail: this.trail, turnTime: () => 5, wantsLessMotion: () => false, isInFront: () => true, changed: () => {}, now: () => this.time,
      findRoute: async (from, target) => makeRoute(from, toPieces(target.state), 'any', fairPick, 0),
      solveHere: async (position, slots, names) => { await this.slow(); return solveFromHere(tables, solver, position, slots, names); },
    };
    this.planning = new Planning(outside, plan);
    all.push(this.planning);
  }
  get status() { return this.planning.status; }
  get plan() { return this.status.plan; }
  /** By the names the turns have as it's held, the way the settings say. */
  turn(moves: readonly Move[]) {
    const hold = holdFor(this.top, this.front);
    for (const move of moves) {
      const own = FACE_TURNS.find((t) => hold.move(t) === move)!;
      this.link.turn(own.endsWith('2') && random() < 0.5 ? `${own[0]}' ${own[0]}'` : own);
    }
  }
  /** Turns the scramble, with whatever is asked for. */
  async scramble() {
    await until('a scramble', () => this.status.follow!.mode !== 'making');
    for (let i = 0; this.status.follow!.mode === 'scramble'; i++) {
      assert.ok(i < 80);
      const { moves, tiles, back } = this.status.follow!;
      if (back.length) this.turn([back[0]]);
      else {
        const now = tiles.findIndex((t) => t === 'now' || t === 'half');
        this.turn([tiles[now] === 'half' ? moves[now][0] : moves[now]]);
      }
      this.check();
    }
    assert.equal(this.status.follow!.mode, 'ready');
    assert.equal(this.cube.position, this.plan.scramble!.state);
  }
  /** The tiles as they are, by the names of the usual hold. */
  get path(): Move[] {
    const { way, stage, here } = this.plan;
    const solution = this.planning.solution!;
    return stage === 'back' ? [...way] : [...way, ...(here ? here.usual : asUsual(solution.moves, solution.front))];
  }
  /**
   * A cube can send a double turn as two quarter turns. When the first one was all that was missing, it's back at the scramble, and the second one
   * is a new turn of one's own. Then the way back is asked for again. Anything else than that one turn would be a mistake.
   */
  backAgain(): boolean {
    const { state } = this.plan.scramble!;
    if (this.plan.stage !== 'plan' || this.cube.position === state) return false;
    assert.equal(this.trail.since(state)?.length, 1, 'only the second half of a double turn');
    this.planning.back();
    this.check();
    return true;
  }
  /** Follows what is asked for, to the end. */
  follow() {
    const isBack = this.plan.stage === 'back';
    for (let i = 0; ; i++) {
      assert.ok(i < 60, 'it leads somewhere');
      const { player: { step, back, length, half }, plan } = this.status;
      if (isBack && plan.stage !== 'back') {
        if (!this.backAgain()) break;
        continue;
      }
      if (back.length) this.turn([back[0]]);
      else if (step >= length) break;
      else {
        const rotations = plan.stage === 'solution' && !plan.here && this.planning.solution!.front ? 1 : 0;
        // Its own name, however the tile calls it.
        const at = step - (step > plan.way.length ? rotations : 0);
        const move = this.path[at];
        // One of its two turns is done, in either direction.
        const goal = applyMoves(plan.from, [...plan.way, ...(plan.stage === 'back' ? [] : tilesOf(this.planning.solution!))].slice(0, step + 1));
        this.turn(half ? [[move[0], `${move[0]}'`].find((m) => applyMove(this.cube.position!, m) === turnBack(goal))!] : [move]);
      }
      this.check();
    }
    if (isBack) assert.equal(this.cube.position, this.plan.scramble!.state, 'back at the scramble');
    else assert.ok(crossGoal(this.plan.scramble!.cross!.pairs)(this.cube.position!), 'solved');
  }
  jumpsBefore = 0;
  check(mayJump = false) {
    if (this.cube.position) assert.equal(this.screen.goal, this.cube.position, 'the cube on screen is the real one');
    if (!mayJump) assert.equal(this.screen.jumps, this.jumpsBefore, 'no jump');
    this.jumpsBefore = this.screen.jumps;
  }
  /** Turns that don't cancel out. */
  own(count: number): Move[] {
    const moves: Move[] = [];
    while (tidy(moves).length < count) moves.push(pick(FACE_TURNS.filter((t) => t[0] !== moves.at(-1)?.[0])));
    this.turn(moves);
    return moves;
  }
}
const HOLDS: [Color, Color][] = [['White', 'Green'], ['Yellow', 'Red'], ['Blue', 'White'], ['Red', 'Yellow']];
async function live(count: number, [top, front] = pick(HOLDS), wanted?: number) {
  const s = new Someone(top, front);
  await s.connect();
  s.open(newPlan(await scrambleFor(count, wanted)));
  s.check(true);
  return s;
}

test('scramble, own turns, back to the scramble, and then the solution', async () => {
  for (let n = 0; n < 12; n++) {
    const s = await live(n % 3);
    await s.scramble();
    assert.equal(s.status.turns, 0);
    const own = s.own(1 + (n % 5));
    s.check();
    if (s.plan.won !== null) continue;
    assert.equal(s.status.turns, tidy(own).length);
    s.planning.back();
    s.check();
    assert.equal(s.plan.stage, 'back');
    assert.equal(s.plan.way.length, tidy(own).length);
    // A wrong turn in the middle is only a wrong turn.
    s.turn([pick(FACE_TURNS)]);
    s.backAgain();
    // Or it was the only one that was missing.
    if (s.plan.stage === 'back') s.follow();
    assert.deepEqual([s.plan.stage, s.status.turns, s.status.follow!.mode], ['plan', 0, 'ready']);
    s.planning.show();
    s.check();
    assert.deepEqual([s.plan.stage, s.plan.way.length], ['solution', 0]);
    s.follow();
  }
});

test('"Show solution" after own turns asks for the way back first, and any turn can be taken back', async () => {
  for (let n = 0; n < 12; n++) {
    const s = await live(n % 3);
    await s.scramble();
    s.own(2 + (n % 3));
    s.planning.show();
    s.check();
    assert.ok(s.plan.way.length > 0);
    assert.equal(s.status.player.step, 0);
    // The mistake of 2.1: from here every turn was wrong, also taking one back.
    const first = s.plan.way[0];
    s.turn([first]);
    assert.equal(s.status.player.back.length, 0);
    if (s.plan.way.length > 1) assert.equal(s.status.player.step, 1);
    s.turn([first.endsWith('2') ? first : first.endsWith("'") ? first[0] : `${first}'`]);
    assert.equal(s.status.player.back.length, 0);
    // The solution may begin with the same turn. Then it's as good as being there already.
    assert.ok(s.status.player.step === 0 || turnBack(applyMoves(s.plan.from, [...s.plan.way, ...tilesOf(s.planning.solution!)].slice(0, s.status.player.step))) === s.plan.from);
    s.follow();
    // Another one from the list, from wherever it is now.
    const { solutions } = s.plan.scramble!.cross!.list;
    for (const [i] of solutions.entries()) {
      s.planning.choose(i);
      s.check();
      assert.equal(s.plan.pick, i);
      s.follow();
      if (i === 1) s.own(2);
    }
    s.planning.tryAgain();
    s.check();
    assert.deepEqual([s.plan.stage, s.plan.hints.length, s.plan.pick], ['back', 0, 0]);
    s.follow();
    assert.equal(s.plan.stage, 'plan');
  }
});

test('"Solve from here" goes on from where the cube is, also when it was turned in the meantime', async () => {
  for (let n = 0; n < 12; n++) {
    const s = await live(n % 3);
    await s.scramble();
    s.own(1 + (n % 6));
    if (s.plan.won !== null) continue;
    if (n % 2) s.slow = async () => { s.slow = async () => {}; s.own(1); s.check(); };
    await s.planning.solveFromHere();
    if (!s.status.turns && s.plan.stage === 'plan') continue;
    s.check();
    assert.ok(s.plan.here);
    assert.deepEqual([s.status.player.step, s.plan.way.length, s.plan.here.solution.front], [0, 0, 0]);
    // What gets copied leads to the same cube.
    const { scramble, own, here } = s.plan;
    assert.ok(crossGoal(scramble!.cross!.pairs)(turnBack(applyMoves(scramble!.state, [...own, ...(here.turn ? [here.turn] : []), ...here.solution.moves]))));
    s.follow();
    s.planning.show();
    s.check();
    assert.equal(s.plan.here, null);
    s.follow();
  }
});

test('the tile that turns the whole cube is done when the sensor sees it, or with the first turn after it, and is never wrong', async () => {
  for (const [top, front] of HOLDS) for (const wanted of [1, 2, 3]) for (const seen of [true, false]) {
    const s = await live(1, [top, front], wanted);
    let sensor = { w: 1, x: 0, y: 0, z: 0 };
    s.link.hold(sensor);
    await s.scramble();
    s.link.hold(sensor);
    if (wanted === 2) s.own(2);
    s.planning.show();
    const at = s.plan.way.length;
    s.turn(s.plan.way);
    assert.equal(s.status.player.step, at);
    s.link.hold(sensor);
    const turn = TURN_TO[wanted] as 'y';
    // The wrong way says nothing.
    if (wanted !== 2) { s.link.hold(turnedBy(sensor, (wanted === 1 ? 'y' : "y'") as 'y', 1, top)); s.link.hold(sensor); }
    assert.equal(s.status.player.step, at);
    if (seen) {
      for (const part of [0.3, 0.6, 1]) s.link.hold(turnedBy(sensor, turn, part, top));
      sensor = turnedBy(sensor, turn, 1, top);
      assert.equal(s.status.player.step, at + 1, `${top} ${turn}`);
    }
    s.check();
    const [first] = asUsual(s.planning.solution!.moves, s.planning.solution!.front);
    s.turn([first]);
    assert.deepEqual([s.status.player.step, s.status.player.back.length], [at + 2, 0]);
    s.follow();
  }
});

test('held with another side in front, "Solve from here" uses the names that fit', async () => {
  for (const [top, front] of HOLDS) for (const [k, letter] of (['F', 'L', 'B', 'R'] as const).entries()) {
    const s = await live(1, [top, front]);
    const straight = { w: 1, x: 0, y: 0, z: 0 };
    s.link.hold(straight);
    s.cube.recenter();
    await s.scramble();
    s.own(3);
    if (s.plan.won !== null) continue;
    if (k) s.link.hold(turnedBy(straight, TURN_TO[k] as 'y', 1, top));
    assert.deepEqual(s.cube.seenHold, { top, front: sideColors(top, front)[letter] });
    await s.planning.solveFromHere();
    const { here } = s.plan;
    assert.equal(here!.turn, TURN_TO[k]);
    assert.deepEqual(asUsual(here!.solution.moves, k as 0), here!.usual);
    s.check();
    s.follow();
  }
});

test('solving it by yourself, comparing, and going on turning', async () => {
  for (let n = 0; n < 8; n++) {
    const s = await live(n % 3);
    await s.scramble();
    const solution = s.plan.scramble!.cross!.list.solutions.at(-1)!;
    s.turn(asUsual(solution.moves, solution.front));
    assert.equal(s.plan.won, solution.moves.length);
    s.own(n % 2);
    s.planning.show();
    s.check();
    assert.deepEqual([s.plan.won, s.plan.stage], [null, 'solution']);
    s.follow();
    s.planning.tryAgain();
    s.follow();
    s.turn(asUsual(solution.moves, solution.front));
    assert.equal(s.plan.won, solution.moves.length, 'and it counts again');
  }
});

test('a lost connection: with and without turns nobody heard of', async () => {
  for (const stage of ['plan', 'back', 'solution', 'here'] as const) for (const lost of [false, true]) for (const scrambled of [true, false]) {
    const s = await live(1);
    if (scrambled) {
      await s.scramble();
      s.own(3);
      if (s.plan.won !== null) continue;
      if (stage === 'back') s.planning.back();
      if (stage === 'here') await s.planning.solveFromHere();
    } else await until('a scramble', () => s.status.follow!.mode !== 'making');
    if (stage === 'solution') s.planning.show();
    const [own, was] = [s.status.turns, s.cube.position!];
    s.link.nearby = false;
    s.link.drop();
    await until('lost', () => s.cube.position === null);
    if (scrambled) assert.equal(s.screen.goal, was, 'the cube on screen stays');
    if (lost) s.link.cube.turn(0, 0);
    s.link.nearby = true;
    const again = setInterval(() => s.link.advertise(), 2);
    await until('back', () => s.cube.position !== null);
    clearInterval(again);
    s.check(true);
    if (!lost && scrambled) {
      assert.equal(s.status.turns, stage === 'back' ? s.status.turns : own);
      assert.equal(s.plan.here !== null, stage === 'here');
    } else await s.scramble();
    if (s.plan.stage === 'plan') {
      if (s.plan.won === null) s.planning.show();
    }
    s.follow();
  }
});

test('leaving the page and coming back, also after turning somewhere else', async () => {
  for (const stage of ['plan', 'back', 'solution', 'here'] as const) for (const elsewhere of [0, 2]) {
    const s = await live(2);
    await s.scramble();
    s.own(3);
    if (stage === 'back') s.planning.back();
    if (stage === 'solution') { s.planning.show(); s.turn(s.plan.way.slice(0, 1)); }
    if (stage === 'here') await s.planning.solveFromHere();
    const kept = s.planning.stop();
    if (elsewhere) s.own(elsewhere);
    s.screen = new Screen();
    s.open(kept);
    s.check(true);
    assert.equal(s.cube.position, s.screen.goal);
    if (s.plan.stage === 'plan') { assert.ok(s.status.turns > 0); s.planning.show(); }
    s.follow();
  }
});

test('another scramble, other colors, and no scramble at all', async () => {
  const s = await live(1);
  await s.scramble();
  s.own(2);
  s.planning.show();
  s.planning.open(await scrambleFor(2));
  s.check();
  assert.equal(s.plan.stage, 'plan');
  await s.scramble();
  s.own(1);
  // The sides have other names from now on, so it's scrambled again from here.
  s.cube.setHold('Orange', 'Blue');
  s.check(true);
  Object.assign(s, { top: 'Orange', front: 'Blue' });
  await s.scramble();
  s.planning.show();
  s.follow();
  s.planning.open(null);
  s.own(3);
  s.check();
});

test('the bar opens by itself once, and never in the middle of turning', async () => {
  for (const count of [0, 1]) {
    const s = await live(count);
    await s.scramble();
    const wait = count ? STUCK.withPairs : STUCK.cross;
    s.time = 5e6;
    await tick(450);
    assert.equal(s.plan.bar, 'closed', 'it only counts from the first turn on');
    s.own(3);
    s.planning.setBar(true);
    s.planning.setBar(false);
    s.time += wait - 1;
    await tick(450);
    assert.equal(s.plan.bar, 'closed');
    s.own(1);
    s.time += STUCK.quiet - 1;
    await tick(450);
    assert.equal(s.plan.bar, 'closed', 'not right after a turn');
    if (!s.status.turns || s.plan.won !== null) continue;
    s.time += 1;
    await tick(450);
    assert.deepEqual([s.plan.bar, s.plan.isStuck], ['open', true]);
    s.planning.setBar(false);
    s.time += wait * 3;
    await tick(450);
    assert.equal(s.plan.bar, 'closed');
  }
});

test('the same on screen: everything goes back by itself', async () => {
  const TYPED = ['R', "U'", 'F', "D'", 'x', "y'", 'r', 'M', 'L', "B'"];
  for (let n = 0; n < 24; n++) {
    const s = new Someone();
    s.open(newPlan(await scrambleFor(n % 3)));
    const { scramble } = s.plan;
    const goal = crossGoal(scramble!.cross!.pairs);
    assert.equal(s.screen.goal, scramble!.state);
    for (let i = 0; i < 4; i++) s.planning.turn(pick(TYPED));
    if (!s.status.turns || s.plan.won !== null) continue;
    if (n % 4 === 0) {
      s.planning.back();
      await until('back', () => !s.status.busy);
      assert.deepEqual([s.screen.goal, s.status.turns], [scramble!.state, 0]);
      continue;
    }
    if (n % 4 === 1) {
      const from = s.screen.goal;
      await s.planning.solveFromHere();
      assert.equal(s.screen.goal, from, 'it starts where it is');
      const { own, here } = s.plan;
      assert.equal(applyMoves(scramble!.state, own), from);
      assert.ok(goal(turnBack(applyMoves(from, here!.solution.moves))), 'the text leads to the same cube');
    } else {
      s.planning.show();
      // Someone doesn't wait.
      if (n % 4 === 2) s.planning.grab();
      await until('there', () => !s.status.busy);
      assert.equal(s.screen.goal, scramble!.state);
    }
    s.planning.play((p) => p.togglePlay());
    await until('played', () => !s.status.player.playing);
    assert.ok(goal(turnBack(s.screen.goal)));
    s.planning.turn('U');
    s.planning.turn('R');
    if (!s.plan.here && scramble!.cross!.list.solutions.length > 1) {
      s.planning.choose(1);
      await until('there', () => !s.status.busy);
      // By hand it takes the very same turns, with the turn of the whole cube.
      for (const move of tilesOf(s.planning.solution!)) s.planning.turn(move);
      assert.deepEqual([s.status.player.step, s.status.player.back.length], [s.status.player.length, 0]);
      assert.ok(goal(turnBack(s.screen.goal)));
    }
    s.planning.tryAgain();
    await until('back', () => !s.status.busy);
    assert.deepEqual([s.screen.goal, s.plan.stage, s.status.turns], [scramble!.state, 'plan', 0]);
  }
});

test('whatever someone does in whatever order, with a real cube', async () => {
  for (let n = 0; n < 25; n++) {
    const s = await live(n % 3);
    await s.scramble();
    for (let i = 0; i < 30; i++) {
      const { solutions } = s.plan.scramble!.cross!.list;
      const what = Math.floor(random() * 9);
      if (what < 3) s.own(1 + what);
      else if (what === 3) s.planning.show();
      else if (what === 4) s.planning.back();
      else if (what === 5) await s.planning.solveFromHere();
      else if (what === 6) s.planning.choose(Math.floor(random() * solutions.length));
      else if (what === 7) s.planning.tryAgain();
      else if (s.plan.stage !== 'plan') s.follow();
      s.check();
      assert.equal(s.status.follow !== null, true);
    }
    if (s.plan.stage === 'plan') s.planning.show();
    s.follow();
  }
});
