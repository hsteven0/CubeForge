import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { CASES, type Slot, SLOTS, spotOf, spotState } from '../src/cases/cases.ts';
import { undoesGoal } from '../src/cross/goal.ts';
import { applyMove, applyMoves, type CubeState, SOLVED, startOf } from '../src/cube/cube.ts';
import { type Color, COLORS, isSideOf, sideColors } from '../src/cube/colors.ts';
import { inverse, type Move, parseAlgorithm } from '../src/cube/notation.ts';
import { combine, FACE_TURNS, inverseOf, toPieces, toState } from '../src/cube/pieces.ts';
import { times, toMatrix } from '../src/cube3d/camera.ts';
import { fairPick, makeRoute, makeScramble, randomPosition, type Wanted } from '../src/scramble/makeScramble.ts';
import { prepareSolver } from '../src/scramble/solver.ts';
import { CubeClock, SolveClock } from '../src/smart/clock.ts';
import { type Finish, Following, type Target } from '../src/smart/Following.ts';
import { crossGoal, GOALS } from '../src/smart/goals.ts';
import { holdFor } from '../src/smart/hold.ts';
import { HoldFinder } from '../src/smart/HoldFinder.ts';
import { LinkProblem } from '../src/smart/link.ts';
import { pack, type Recording, unpack } from '../src/smart/recording.ts';
import { countMoves, ScrambleGuide } from '../src/smart/ScrambleGuide.ts';
import { type CubeJump, niceName, SmartCube } from '../src/smart/SmartCube.ts';
import { FakeLink, seededRandom } from './fake-cube.ts';
import { StickerCube } from './sticker-cube.ts';

/** GitHub's computers are shared, so times can't be exact there. */
const SLACK = process.env.CI ? 10 : 1;

before(() => prepareSolver());
const people: Person[] = [];
after(() => people.forEach((p) => p.cube.disconnect()));
const WAYS = COLORS.flatMap((top) => COLORS.filter((front) => isSideOf(top, front)).map((front) => [top, front] as const));
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const until = async (what: string, check: () => boolean, ms = 3000) => {
  for (const start = performance.now(); !check();) { if (performance.now() - start > ms) throw new Error(`Never: ${what}`); await tick(2); }
};
const WAITS = { nothingFound: 40, firstReport: 60, retry: 5, battery: 50 };

/** A cube with someone who turns it, by the names the moves have for them. */
class Person {
  readonly link = new FakeLink();
  readonly saved = new Map<string, CubeState>();
  readonly cube: SmartCube;
  readonly jumps: CubeJump[] = [];
  readonly random: () => number;
  constructor(seed = 1, top: Color = 'White', front: Color = 'Green') {
    this.random = seededRandom(seed);
    this.cube = new SmartCube(this.link, { load: (a) => this.saved.get(a) ?? null, save: (a, c) => { if (c) this.saved.set(a, c); } }, WAITS);
    this.cube.setHold(top, front);
    this.cube.on('jump', (j) => this.jumps.push(j));
    people.push(this);
  }
  async connect(): Promise<void> {
    await this.cube.look(); await until('found', () => this.cube.status.found.length > 0);
    await this.cube.connect(this.cube.status.found[0]);
    assert.equal(this.cube.status.phase, 'connected');
  }
  own(name: Move): Move {
    const move = name.replace("2'", '2');
    const hold = holdFor(this.cube.colors.top, this.cube.colors.front);
    return FACE_TURNS.find((t) => hold.move(t) === move)!;
  }
  /** Half turns go either way, and opposite sides next to each other sometimes the other way round. */
  turn(moves: readonly Move[], time?: number): void {
    for (const move of moves) {
      const own = this.own(move);
      if (own.endsWith('2')) { const way = this.random() < 0.5 ? own[0] : `${own[0]}'`; this.link.turn(way, time); this.link.turn(way, time); }
      else this.link.turn(own, time);
    }
  }
}

/** A page with a timer, without the page. */
class Page {
  readonly person: Person;
  readonly following: Following;
  onTurn = true;
  inspecting = false;
  startedAt: number | null = null;
  finishes: Finish[] = [];
  recordings: Recording[] = [];
  screen: CubeState = SOLVED;
  constructor(person: Person, wanted: Wanted = 'any') {
    this.person = person;
    this.following = new Following(person.cube, async (from, target) => makeRoute(from, toPieces(target.state), wanted, fairPick, 0), {
      changed: () => {},
      mayStart: () => this.onTurn || this.inspecting,
      started: (at) => { this.startedAt = at; },
      finished: (f) => { this.finishes.push(f); this.recordings.push(this.following.takeRecording()!); },
      show: (state, move) => { if (move && this.following.status.mode !== 'off') assert.equal(applyMove(this.screen, move), state, 'the turn on screen fits'); this.screen = state; },
    });
  }
  async aim(target: Target, skip = false): Promise<void> {
    this.following.aim(target, skip);
    await until('a scramble', () => this.following.status.mode !== 'making');
  }
  /** Turns whatever is asked for. */
  async scramble(): Promise<void> {
    for (let i = 0; this.following.status.mode === 'scramble'; i++) {
      assert.ok(i < 60);
      const { moves, tiles } = this.following.status;
      const now = tiles.findIndex((t) => t === 'now' || t === 'half');
      assert.equal(tiles.filter((t) => t === 'now' || t === 'half').length, 1);
      this.person.turn([moves[now]]);
      await tick();
    }
    assert.equal(this.following.status.mode, 'ready');
  }
}
const targetOf = (moves: readonly Move[], isDone: Target['isDone']): Target => ({ moves, state: applyMoves(SOLVED, moves), isDone });

test('names of cubes', () => {
  assert.deepEqual(['GANi4_A26E', 'GAN12uiFP_1234', 'GAN-a7f2c'].map(niceName), ['GAN i4', 'GAN 12uiFP', 'GAN a7f2c']);
});

test('all 24 ways to hold it: a turn of a color is called what it is on screen', () => {
  assert.equal(WAYS.length, 24);
  const own: Record<string, Color> = { U: 'White', R: 'Red', F: 'Green', D: 'Yellow', L: 'Orange', B: 'Blue' };
  for (const [top, front] of WAYS) {
    const hold = holdFor(top, front);
    const colors = sideColors(top, front);
    let state = SOLVED, held = SOLVED;
    for (let i = 0; i < 25; i++) {
      const move = FACE_TURNS[fairPick(18)];
      assert.equal(colors[hold.move(move)[0] as 'U'], own[move[0]]);
      state = applyMove(state, move);
      held = applyMove(held, hold.move(move));
      assert.equal(hold.state(state), held, `${top} ${front}`);
      assert.equal(hold.back(held), state);
    }
  }
});

test('the proof with a real cube: red, white and green clockwise are R U F with white on top and green in front', async () => {
  const p = new Person();
  await p.connect();
  const seen: string[] = [];
  p.cube.on('turn', (t) => seen.push(t.move));
  p.link.turn('R U F');
  assert.deepEqual(seen, ['R', 'U', 'F']);
});

test('how it is held: turning the whole cube turns the picture the same way, and other colors only change the names', async () => {
  const s = Math.SQRT1_2;
  // The sensor's axes are red, blue and white. These turn the cube around the white side, clockwise from above, and
  // around the red side, clockwise from the right. The cube starts out lying in some odd way in the room.
  const mul = (a: any, b: any) => ({ w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z, x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y, y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x, z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w });
  const room = { w: 0.5, x: -0.5, y: 0.5, z: 0.5 };
  const near = (a: readonly number[], b: readonly number[]) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 0.01, `${a} is not ${b}`));
  const p = new Person();
  await p.connect();
  p.link.hold(room);
  near(times(toMatrix(p.cube.rotation(1e12)!), [0, 0, 1]), [0, 0, 1]);
  p.link.hold(mul(room, { w: s, x: 0, y: 0, z: -s }));
  near(times(toMatrix(p.cube.rotation(1e12)!), [0, 0, 1]), [-1, 0, 0]); // Green went from the front to the left, like y.
  p.link.hold(mul(room, { w: s, x: -s, y: 0, z: 0 }));
  near(times(toMatrix(p.cube.rotation(1e12)!), [0, 0, 1]), [0, 1, 0]); // And from the front to the top, like x.
  // With yellow on top, the same real cube must look the same. White is D now, and was on top.
  p.link.hold(room);
  p.cube.setHold('Yellow', 'Green');
  near(times(toMatrix(p.cube.rotation(1e12)!), [0, -1, 0]), [0, 1, 0]);
  p.cube.recenter();
  near(times(toMatrix(p.cube.rotation(1e12)!), [0, 1, 0]), [0, 1, 0]);
});

test('the two clocks: late packets don\'t shift the time', () => {
  const clock = new CubeClock();
  const random = seededRandom(4);
  for (let i = 0; i < 40; i++) clock.add(1000 + i * 150, 91_000 + i * 150 + (i % 5 ? 12 + random() * 400 : 12));
  assert.equal(clock.toLocal(5000), 95_012);
});

test('which move was done last: the one before the next, also with opposite sides, and after taking one back', () => {
  const lastOf = (text: string, turned: string) => { const g = new ScrambleGuide(parseAlgorithm(text)); turned.split(' ').filter(Boolean).forEach((m) => g.turn(m)); return g.status.last; };
  const text = "R2 U D' F B2 L";
  for (const [turned, last] of [['', -1], ['R', -1], ["R R", 0], ["R' R' U", 1], ["R R D'", 2], ["R R D' U", 1], ["R R U D'", 2], ["R R U D' B", 2], ["R R U D' B B", 4], ["R R U D' B B F", 3], ["R R U U'", 0], ["R R U R", 1], ["R R U R R'", 1]] as const) {
    assert.equal(lastOf(text, turned), last, turned);
    // The same while the hold is still being found, also in other holds.
    for (const [top, front] of WAYS) {
      const finder = new HoldFinder(parseAlgorithm(text), { top: 'White', front: 'Green' });
      const hold = holdFor(top, front);
      for (const m of turned.split(' ').filter(Boolean)) finder.turn(FACE_TURNS.find((t) => hold.move(t) === m)!);
      // Several holds can fit, and they are the same moves for all of them.
      if (!finder.guide.status.back.length) assert.equal(finder.guide.status.last, last, `${top} ${front}: ${turned}`);
    }
  }
});

test('following a scramble: half turns either way, opposite sides in either order, wrong turns and the way back', () => {
  const guide = (text: string, turned: string) => { const g = new ScrambleGuide(parseAlgorithm(text)); turned.split(' ').filter(Boolean).forEach((m) => g.turn(m)); return g.status; };
  const tiles = (s: { tiles: readonly string[] }) => s.tiles.map((t) => (t === 'done' ? 'd' : t === 'now' ? 'n' : t === 'half' ? 'h' : '-')).join('');
  assert.equal(tiles(guide("R U2 F'", '')), 'n--');
  assert.equal(tiles(guide("R U2 F'", 'R')), 'dn-');
  for (const way of ['U', "U'"]) { assert.equal(tiles(guide("R U2 F'", `R ${way}`)), 'dh-'); assert.deepEqual(guide("R U2 F'", `R ${way}`).back, []); assert.equal(tiles(guide("R U2 F'", `R ${way} ${way}`)), 'ddn'); }
  assert.equal(tiles(guide("R L2 U", 'L')), 'nh-'); assert.equal(tiles(guide("R L2 U", 'L L')), 'nd-'); assert.equal(tiles(guide("R L2 U", 'L R L')), 'ddn'); assert.deepEqual(guide('R L2 U', 'L R').back, []);
  assert.deepEqual(guide("R U2 F'", "R'").back, ['R'], 'back to where it was');
  assert.deepEqual(guide("R U2 F'", 'R R').back, ["R'"], 'too far');
  assert.deepEqual(guide("R U2 F'", 'R F D').back, ["D'", "F'"]);
  assert.deepEqual(guide("R U2 F'", 'R U F').back, ["F'"], 'half of the half turn stays');
  assert.deepEqual(guide("R U2 F'", "R U F D D F' F").back, ['D2', "F'"].slice(0, 2));
  assert.deepEqual(guide("R U2 F'", "R U F D D D' D' F'").back, []);
  assert.deepEqual(guide("R U2 F'", "R U U F'").finished, true);
  assert.deepEqual(guide("R U2 F'", "R U U F' D").back, ["D'"], 'a turn too many at the end');
  assert.equal(countMoves(['R', 'R', 'U', "U'", 'F', 'L', "R'"]), 4);
});

test('a scramble from an unsolved cube ends in the same position, and never gives the answer away', () => {
  const wanted: Wanted[] = ['any', ...(['f2l', 'oll', 'pll'] as const).flatMap((set) => CASES[set].slice(0, 6).map((c): Wanted => {
    const spot = spotOf(set, c, 'BL');
    return { set, slot: spot.slot, state: spotState(spot), algorithms: Array.isArray(c.algorithms) ? c.algorithms : c.algorithms.BL };
  }))];
  for (const w of wanted) for (let i = 0; i < 6; i++) {
    const to = toPieces(applyMoves(SOLVED, makeScramble(w, fairPick, 0)));
    // As left behind by the last case: only the top is mixed. Or anything at all.
    const from = i % 2 ? randomPosition('any', fairPick) : toPieces(applyMoves(SOLVED, parseAlgorithm("R U2 R' U' R U R' U2 R U R' U R U' R'")));
    const route = makeRoute(from, to, w, fairPick, 0);
    assert.equal(new StickerCube().apply(makeRoute(toPieces(SOLVED), from, 'any', fairPick, 0).join(' ')).apply(route.join(' ')).facelets(), toState(to));
    if (w !== 'any' && w.set !== 'cross') for (const a of w.algorithms) assert.ok(!route.join(' ').endsWith(inverse(parseAlgorithm(a)).join(' ')));
  }
  const position = randomPosition('any', fairPick), from = randomPosition('any', fairPick);
  const route = makeRoute(from, position, { set: 'cross', position, slots: ['BR'], shortest: 7 }, fairPick, 0);
  assert.ok(!undoesGoal(from, route, ['BR'], 7));
});

// ---------------------------------------------------------------- whole solves

interface Kind { name: string; wanted: Wanted; answer: Move[]; isDone: Target['isDone']; canSkip: boolean; inspects: boolean }
/** Something to solve on each page, with moves that do. */
function kinds(n: number): Kind[] {
  const caseOf = (set: 'f2l' | 'oll' | 'pll', slot: Slot): Kind => {
    // Only algorithms without rotations, slices and wide moves can be turned by names on this simple person.
    const options = CASES[set].flatMap((c) => { const spot = spotOf(set, c, slot); const list = Array.isArray(c.algorithms) ? c.algorithms : c.algorithms[slot]; return list.filter((a) => /^[URFDLB2' ]+$/.test(a) && a === list[0]).map((a) => ({ spot, a, list })); });
    const { spot, a, list } = options[n % options.length];
    return { name: set, wanted: { set, slot: spot.slot, state: spotState(spot), algorithms: list }, answer: parseAlgorithm(a), isDone: GOALS[set], canSkip: true, inspects: false };
  };
  const slots = ([[], [SLOTS[n % 4]], [SLOTS[n % 4], SLOTS[(n + 1) % 4]]] as Slot[][])[n % 3];
  const crossWay = parseAlgorithm("D R' F D2 L' B R");
  const position = combine(randomRest(slots), toPieces(applyMoves(SOLVED, inverse(crossWay))));
  return [
    { name: 'solve', wanted: 'any', answer: [], isDone: GOALS.solve, canSkip: false, inspects: false },
    caseOf('f2l', SLOTS[n % 4]), caseOf('oll', 'FR'), caseOf('pll', 'FR'),
    { name: `cross ${slots}`, wanted: { set: 'cross', position, slots, shortest: 7 }, answer: crossWay, isDone: crossGoal(slots), canSkip: false, inspects: true },
  ];
}
/** The cross and these pairs are done, and something else isn't. */
const randomRest = (slots: readonly Slot[]) => {
  for (;;) { const p = toPieces(applyMoves(SOLVED, Array.from({ length: 3 }, () => ["U R U R' U R U2 R'", "U' L' U' L", "U F' U2 F", "B U B' U2"][fairPick(4)]).join(' U ').split(' '))); if (crossGoal(slots)(toState(p))) return p; }
};

async function solveOnce(page: Page, kind: Kind, options: { onTurn: boolean; skip: boolean; wait?: () => Promise<unknown> }): Promise<void> {
  const { person, following } = page;
  const skip = options.skip && kind.canSkip;
  const position = kind.wanted === 'any' ? randomPosition('any', fairPick) : kind.wanted.set === 'cross' ? kind.wanted.position : randomPosition(kind.wanted, fairPick);
  const moves = makeRoute(toPieces(SOLVED), position, 'any', fairPick, 0);
  const target = targetOf(moves, kind.isDone);
  const answer = kind.answer.length ? kind.answer : inverse(moves);
  page.onTurn = options.onTurn && !kind.inspects;
  const count = page.finishes.length;
  await page.aim(target, skip);
  if (skip) assert.equal(following.status.skipped, true); else await page.scramble();
  assert.equal(following.shown, target.state, `${kind.name}: the case is on screen`);
  if (kind.inspects) page.inspecting = true;
  else if (!options.onTurn) following.begin(performance.now());
  const start = person.link.clock();
  for (const [i, m] of answer.entries()) { person.turn([m], start + i * 150); await options.wait?.(); }
  await until(`${kind.name} is done`, () => page.finishes.length === count + 1, 6000);
  page.inspecting = false;
  assert.equal(following.status.mode, 'over');
  const finish = page.finishes.at(-1)!, recording = page.recordings.at(-1)!;
  if (options.onTurn || kind.inspects) assert.equal(finish.time, (answer.length - 1) * 150, `${kind.name}: the time by the cube's own clock`);
  assert.equal(recording.start, target.state);
  assert.equal(applyMoves(recording.start, recording.moves.map((m) => m.move)), following.shown, 'the recording leads to where the cube is now');
  assert.ok(kind.isDone(following.shown!) && !recording.incomplete);
  assert.equal(countMoves(recording.moves.map((m) => m.move)), countMoves(answer.flatMap((m) => (m.includes('2') ? [m[0], m[0]] : [m]))));
}

test('full solves on every page, for all 24 ways to hold the cube, both ways to start, and with skipped scrambles', async () => {
  let solves = 0;
  await Promise.all(WAYS.map(async ([top, front], n) => {
    const person = new Person(n, top, front);
    await person.connect();
    for (const kind of kinds(n)) for (const onTurn of [true, false]) for (const skip of kind.canSkip ? [false, true] : [false]) {
      const page = new Page(person, kind.wanted);
      await solveOnce(page, kind, { onTurn, skip });
      assert.deepEqual([page.recordings[0].top, page.recordings[0].front], [top, front]);
      page.following.stop();
      solves++;
    }
  }));
  assert.equal(solves, 24 * 16);
});

test('lost, late and repeated packets: the same solves, and every turn is there', async () => {
  let recovered = 0;
  await Promise.all(WAYS.slice(0, 8).map(async ([top, front], n) => {
    const person = new Person(100 + n, top, front);
    await person.connect();
    const { link, random } = person;
    const reports = setInterval(() => link.report(), 40);
    const plain = link.deliver.bind(link);
    // Every tenth packet comes twice.
    link.deliver = (packet, kind) => { plain(packet, kind); if (random() < 0.1) plain(packet, kind); };
    for (const kind of kinds(n).slice(0, 4)) {
      const page = new Page(person, kind.wanted);
      const position = kind.wanted === 'any' ? randomPosition('any', fairPick) : randomPosition(kind.wanted as never, fairPick);
      const moves = makeRoute(toPieces(SOLVED), position, 'any', fairPick, 0);
      link.weather = () => 0;
      await page.aim(targetOf(moves, kind.isDone));
      await page.scramble();
      const answer = kind.answer.length ? kind.answer : inverse(moves);
      // The last turn has to arrive for an exact time. Everything else may get lost.
      let left = answer.reduce((all, m) => all + (m.includes('2') ? 2 : 1), 0);
      link.weather = (what) => (what === 'move' ? (--left > 0 && random() < 0.2 ? null : 0) : what === 'history' ? (random() < 0.2 ? null : random() < 0.3 ? 5 : 0) : 0);
      const start = link.clock();
      for (const [i, m] of answer.entries()) { person.turn([m], start + i * 90); await tick(random() < 0.3 ? 4 : 0); }
      await until(`${kind.name} is done`, () => page.finishes.length === 1, 6000);
      const [recording] = page.recordings;
      assert.equal(recording.incomplete, false);
      const wanted = answer.flatMap((m) => (m.includes('2') ? [m[0], m[0]] : [m]));
      assert.equal(recording.moves.length, wanted.length);
      assert.equal(applyMoves(recording.start, recording.moves.map((m) => m.move)), page.following.shown);
      recovered += recording.moves.filter((m) => m.recovered).length;
      for (const m of recording.moves) assert.equal(m.time === null, m.recovered, 'a recovered turn has no made-up time');
      page.following.stop();
    }
    clearInterval(reports);
  }));
  assert.ok(recovered > 30, `${recovered} were recovered`);
});

test('the time is right when packets are late, also with Space', async () => {
  const person = new Person(5);
  await person.connect();
  const page = new Page(person);
  // Everything is between 20 and 260 ms late, except now and then.
  let n = 0;
  const { link } = person;
  await page.aim(targetOf(parseAlgorithm("R U R' F2 L D' B U2 R"), GOALS.solve)); await page.scramble();
  const answer = parseAlgorithm("R' U2 B' D L' F2 R U' R'");
  link.weather = (kind) => (kind === 'move' ? (n++ % 4 ? 20 + ((n * 53) % 240) : 1) : 0);
  page.onTurn = false;
  const start = performance.now();
  page.following.begin(start);
  for (const m of answer) { person.turn([m]); await tick(40); }
  const end = performance.now() - 40;
  await until('done', () => page.finishes.length === 1);
  const seen = page.finishes[0].at - start, real = end - start;
  assert.ok(Math.abs(seen - real) < 25 * SLACK, `${seen} instead of ${real}`);
});

test('very fast turning: 40 turns in one go, on screen as well', async () => {
  const person = new Person(9);
  await person.connect();
  const page = new Page(person);
  await page.aim(targetOf(parseAlgorithm('R'), GOALS.solve)); await page.scramble();
  const burst = Array.from({ length: 40 }, () => FACE_TURNS[fairPick(6) * 3]);
  person.turn(burst); person.turn(inverse(burst)); person.turn(["R'"]);
  assert.equal(page.finishes.length, 1);
  assert.equal(page.recordings[0].moves.length, 81);
});

// ---------------------------------------------------------------- finding, connecting, losing

test('looking: found, nothing found, Bluetooth off, no Bluetooth', async () => {
  const p = new Person();
  await p.cube.look();
  assert.equal(p.cube.status.phase, 'looking');
  await until('found', () => p.cube.status.found.length > 0);
  assert.deepEqual(p.cube.status.found, [{ address: FakeLink.ADDRESS, name: 'GAN i4' }], 'only cubes are listed');
  await tick(60); assert.equal(p.cube.status.phase, 'looking', 'it stays on the list');
  p.cube.stopLooking(); assert.deepEqual([p.cube.status.phase, p.link.scanning], ['off', false]);
  p.link.nearby = false; await p.cube.look(); await until('none', () => p.cube.status.phase === 'none'); assert.equal(p.link.scanning, false);
  p.link.problem = new LinkProblem('off', ''); await p.cube.look(); assert.equal(p.cube.status.phase, 'bluetooth-off');
  p.link.problem = new LinkProblem('missing', ''); await p.cube.look(); assert.equal(p.cube.status.phase, 'no-bluetooth');
});

test('connecting: works, fails, is not a GAN i4, says nothing, and can be cancelled', async () => {
  const p = new Person();
  const cube = { address: FakeLink.ADDRESS, name: 'GAN i4' };
  p.link.refuses = new LinkProblem('other', 'no'); await p.cube.connect(cube); assert.deepEqual([p.cube.status.phase, p.cube.status.problem], ['failed', null]);
  p.link.refuses = new LinkProblem('unsupported', 'no'); await p.cube.connect(cube); assert.deepEqual([p.cube.status.phase, p.cube.status.problem], ['failed', 'unsupported']);
  p.link.refuses = null; p.link.silent = true; await p.cube.connect(cube); assert.equal(p.cube.status.phase, 'failed'); assert.equal(p.link.connected, false);
  p.link.silent = false;
  const going = p.cube.connect(cube); assert.equal(p.cube.status.phase, 'connecting'); p.cube.disconnect(); await going; await tick(10);
  assert.deepEqual([p.cube.status.phase, p.cube.position], ['off', null]);
  await p.cube.connect(cube); assert.equal(p.cube.status.phase, 'connected'); assert.equal(p.cube.position, SOLVED);
  await until('battery', () => p.cube.status.battery === 82);
  p.cube.disconnect(); assert.deepEqual([p.cube.status.phase, p.cube.position], ['off', null]);
});

test('a scrambled cube connects, turns before that are included, and the scramble starts from there', async () => {
  const p = new Person(3);
  p.link.turn("R U F2 D' L");
  const cube = { address: FakeLink.ADDRESS, name: 'GAN i4' };
  const page = new Page(p);
  const target = targetOf(parseAlgorithm("F R' D2 B U L2"), GOALS.solve);
  page.following.aim(target, false);
  assert.equal(page.following.status.mode, 'off');
  const going = p.cube.connect(cube); p.link.turn('B'); await going;
  assert.equal(p.cube.position, applyMoves(SOLVED, parseAlgorithm("R U F2 D' L B")));
  await until('a scramble from here', () => page.following.status.mode === 'scramble');
  assert.equal(page.following.status.isRoute, true);
  await page.scramble();
  assert.equal(p.cube.position, target.state);
});

test('wrong turns while scrambling: back again, or a new scramble when it gets too much', async () => {
  const p = new Person(4);
  await p.connect();
  const page = new Page(p);
  await page.aim(targetOf(parseAlgorithm("R U2 F' L D B2"), GOALS.solve));
  p.turn(['R', "D'", 'L']);
  assert.deepEqual(page.following.status.back, ["L'", 'D']);
  p.turn(["L'", 'D']);
  assert.deepEqual([page.following.status.back, page.following.status.tiles.indexOf('now')], [[], 1]);
  p.turn(parseAlgorithm("F L F L F L F L F L"));
  await until('a new one from here', () => page.following.status.mode === 'scramble' && page.following.status.isRoute);
  await page.scramble();
  // One turn too many at the end is wrong too, as long as it doesn't start the timer.
  page.onTurn = false;
  p.turn(['R']); assert.deepEqual([page.following.status.mode, page.following.status.back], ['scramble', ["R'"]]);
  p.turn(["R'"]); assert.equal(page.following.status.mode, 'ready');
});

test('losing the connection in every phase, and going on with the real position', async () => {
  const again = async (p: Person, meanwhile: string) => {
    p.link.nearby = false; p.link.drop();
    assert.equal(p.cube.status.phase, 'lost'); assert.equal(p.cube.position, null);
    await tick(20); p.link.turn(meanwhile); p.link.nearby = true;
    await until('connected again', () => { p.link.advertise(); return p.cube.status.phase === 'connected'; });
  };
  const target = targetOf(parseAlgorithm("R U2 F' L"), GOALS.solve);
  for (const meanwhile of ['', 'D']) {
    // While scrambling and when scrambled.
    const p = new Person(6); await p.connect();
    const page = new Page(p);
    await page.aim(target); p.turn(['R']);
    await again(p, meanwhile);
    await until('a scramble again', () => page.following.status.mode === 'scramble');
    await page.scramble();
    await again(p, meanwhile);
    await until('something', () => ['ready', 'scramble'].includes(page.following.status.mode));
    assert.equal(page.following.status.mode, meanwhile ? 'scramble' : 'ready');
    await page.scramble();
    // During the solve.
    p.turn(["L'"]); assert.equal(page.following.status.mode, 'solving');
    p.turn(['F']);
    await again(p, meanwhile);
    assert.equal(page.following.status.mode, 'solving', 'the timer goes on');
    p.turn(meanwhile ? ["D'", 'U2', "R'"] : ['U2', "R'"]);
    assert.equal(page.finishes.length, 1);
    assert.equal(page.recordings[0].incomplete, meanwhile !== '');
    assert.equal(page.recordings[0].moves.length, meanwhile ? 6 : 5, 'nothing is made up');
  }
});

test('solved while the connection was gone: the timer stops when it is back, and the recording says it is incomplete', async () => {
  const p = new Person(7); await p.connect();
  const page = new Page(p);
  await page.aim(targetOf(parseAlgorithm('R U'), GOALS.solve)); await page.scramble();
  p.turn(["U'"]); p.link.drop(); p.turn(["R'"]);
  await until('done', () => { p.link.advertise(); return page.finishes.length === 1; });
  assert.deepEqual([page.finishes[0].isLate, page.finishes[0].time, page.recordings[0].incomplete], [true, null, true]);
});

test('a case on screen keeps going after the connection was lost', async () => {
  const p = new Person(8); p.link.turn('B D'); await p.connect();
  const page = new Page(p);
  await page.aim(targetOf(parseAlgorithm("R U F'"), GOALS.solve), true);
  p.turn(['F']); p.link.drop(); p.turn(["U'"]);
  await until('connected again', () => { p.link.advertise(); return p.cube.status.phase === 'connected'; });
  assert.equal(page.following.shown, applyMoves(SOLVED, ['R']));
  p.turn(["R'"]); assert.equal(page.finishes.length, 1); assert.equal(page.recordings[0].incomplete, true);
});

test('stop trying, and trying now', async () => {
  const p = new Person(); await p.connect();
  p.link.nearby = false; p.link.drop(); await tick(15); p.cube.disconnect(); p.link.nearby = true;
  for (let i = 0; i < 10; i++) { p.link.advertise(); await tick(3); }
  assert.deepEqual([p.cube.status.phase, p.link.connected], ['off', false]);
});

test('Reset to solved: the cube\'s own reports never bring the wrong stickers back, also after connecting again', async () => {
  const p = new Person(11, 'Yellow', 'Red');
  p.link.turn("R U2 F' B D"); // The real cube is solved, but it thinks it isn't.
  await p.connect();
  assert.notEqual(p.cube.position, SOLVED);
  p.cube.resetToSolved(); assert.equal(p.cube.position, SOLVED); assert.equal(p.jumps.at(-1)!.reason, 'reset');
  p.link.report(); p.link.report(); assert.equal(p.cube.position, SOLVED);
  p.turn(['R', "U'"]); p.link.report(); assert.equal(p.cube.position, applyMoves(SOLVED, ['R', "U'"]));
  p.link.drop(); await until('again', () => { p.link.advertise(); return p.cube.status.phase === 'connected'; });
  assert.equal(p.cube.position, applyMoves(SOLVED, ['R', "U'"]));
  assert.equal(p.jumps.at(-1)!.lostTurns, false);
  // And in the app of tomorrow.
  const next = new SmartCube(p.link, { load: (a) => p.saved.get(a) ?? null, save: () => {} }, WAITS); next.setHold('Yellow', 'Red');
  p.cube.disconnect(); await next.connect({ address: FakeLink.ADDRESS, name: 'GAN i4' });
  assert.equal(next.position, applyMoves(SOLVED, ['R', "U'"]));
  next.disconnect();
});

test('when turns are lost for good, the recording says so and the cube is still right', async () => {
  const p = new Person(12); await p.connect();
  const page = new Page(p);
  await page.aim(targetOf(parseAlgorithm('R U F L'), GOALS.solve)); await page.scramble();
  p.turn(["L'"]);
  // The history never answers either. After 3 seconds the cube's own report counts.
  p.link.weather = (kind) => (kind === 'other' ? 0 : null);
  p.turn(["F'"]);
  p.link.report(); await tick(3100); p.link.report();
  p.link.weather = () => 0; p.turn(["U'", "R'"]);
  await until('done', () => page.finishes.length === 1);
  assert.equal(page.recordings[0].incomplete, true); assert.equal(page.recordings[0].moves.length, 3); assert.equal(page.finishes[0].isLate, false);
});

test('recordings are small, and come back the same', () => {
  const random = seededRandom(3);
  const recording: Recording = {
    top: 'Yellow', front: 'Orange', start: startOf(parseAlgorithm("R U R'")), incomplete: true,
    moves: Array.from({ length: 60 }, (_, i) => ({ move: FACE_TURNS[Math.floor(random() * 18)], time: i % 9 ? i * 250 : null, recovered: i % 9 === 0 })),
    held: Array.from({ length: 210 }, (_, i) => ({ time: i * 95, w: 1, x: 0, y: 0, z: 0 })),
  };
  const saved = JSON.stringify(pack(recording));
  assert.ok(saved.length < 2700, `${saved.length} bytes for 20 seconds`);
  assert.deepEqual(unpack(JSON.parse(saved)), recording);
  assert.deepEqual(unpack(pack({ ...recording, moves: [], held: [] })).moves, []);
  assert.equal(toState(inverseOf(inverseOf(toPieces(recording.start)))), recording.start);
});

test('cancelled at any moment of connecting, the cube ends up disconnected and shows up again', async () => {
  const cube = { address: FakeLink.ADDRESS, name: 'GAN i4' };
  await Promise.all(Array.from({ length: 30 }, async (_, moment) => {
    // Cancel while connecting, and Stop trying while connecting again.
    for (const again of [false, true]) {
      const p = new Person();
      p.link.step = 6;
      if (again) {
        await p.cube.connect(cube);
        p.link.drop();
      } else void p.cube.connect(cube);
      await tick(moment);
      p.cube.disconnect();
      await tick(40);
      const what = `${again ? 'connecting again' : 'connecting'}, cancelled after ${moment} ms`;
      assert.deepEqual([p.cube.status.phase, p.link.connected, p.cube.position], ['off', false, null], what);
      await p.cube.look();
      await until(`it shows up, ${what}`, () => p.cube.status.found.length === 1);
      await p.cube.connect(p.cube.status.found[0]);
      assert.equal(p.cube.status.phase, 'connected', what);
      p.cube.disconnect();
    }
  }));
});

test('another cube, or the same one twice: only the last request counts', async () => {
  const p = new Person();
  p.link.step = 5;
  const cube = { address: FakeLink.ADDRESS, name: 'GAN i4' };
  void p.cube.connect(cube);
  await tick(8);
  await p.cube.connect(cube);
  assert.deepEqual([p.cube.status.phase, p.link.connected], ['connected', true]);
});

test('the clock of a solve: the cube counts, unless it clearly disagrees with the PC', () => {
  const usual = new SolveClock(1000, 500_000);
  assert.deepEqual([usual.since(500_000, 1000), usual.since(502_345, 3600), usual.since(509_999, 11_400)], [0, 2345, 9999], 'late packets don\'t matter');
  const over = new SolveClock(1000, 500_000);
  assert.deepEqual([over.since(504_000, 5010), over.since(120, 9000), over.since(1620, 10_900)], [4000, 8000, 9500], 'it started over, and counts on from there');
  const ahead = new SolveClock(0, 1000);
  assert.deepEqual([ahead.since(900_000_000, 3000), ahead.since(900_000_500, 3600)], [3000, 3500]);
  const end = new SolveClock(0, 2 ** 32 - 1000);
  assert.equal(end.since(500, 1500), 1500, 'counting past the end is no jump');
  const space = new SolveClock(1000, null);
  assert.equal(space.since(77, 1250), 250);
});

test('a cube whose clock starts over during a solve: the time is right, for the solve and the recording', async () => {
  for (const lost of [false, true]) {
    const p = new Person(21); await p.connect();
    const page = new Page(p);
    await page.aim(targetOf(parseAlgorithm("R U F' L D B2"), GOALS.solve)); await page.scramble();
    const answer = parseAlgorithm("B2 D' L' F U' R'");
    const start = performance.now();
    for (const [i, m] of answer.entries()) {
      if (i === 3) {
        const begin = performance.now();
        p.link.clock = () => performance.now() - begin + 40;
        if (lost) { p.link.drop(); await until('again', () => { p.link.advertise(); return p.cube.status.phase === 'connected'; }); }
      }
      p.turn([m]); await tick(30);
    }
    const real = performance.now() - start - 30;
    await until('done', () => page.finishes.length === 1);
    const { time, at } = page.finishes[0];
    assert.ok(Math.abs((time ?? at - page.startedAt!) - real) < 40 * SLACK, `${time} instead of ${real}`);
    const times = page.recordings[0].moves.map((m) => m.time!);
    assert.ok(times.every((t, i) => t >= (times[i - 1] ?? 0) && t < real + 40 * SLACK), `${times}`);
  }
});
