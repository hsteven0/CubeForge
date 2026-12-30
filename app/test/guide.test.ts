import assert from 'node:assert/strict';
import { test } from 'node:test';
import { caseStart, EXAMPLES } from '../src/beginner/cases.ts';
import { Guide, type GuideStatus, type Kind } from '../src/beginner/Guide.ts';
import { casePlan, DONE, endsGroup, groupOf, GROUPS, HELD, NEXT, type Plan, placesIn, planFor, sayMove } from '../src/beginner/plan.ts';
import { cornersOf, edgesOf, has, isHome, isSame, isSolved, nameOf, type Pieces, piecesOf, SIDES, stickerOf } from '../src/beginner/pieces.ts';
import { applyMove, applyMoves, type CubeState, SOLVED } from '../src/cube/cube.ts';
import { type Move, parseAlgorithm, wayBack } from '../src/cube/notation.ts';
import { cubeForCase, cubeForStep } from '../src/beginner/stepCubes.ts';
import { afterPart } from '../src/beginner/show.ts';
import { inWords, wordsFor } from '../src/cube/colorNames.ts';
import { seededRandom } from './fake-cube.ts';
import type { PausingTurner } from '../src/playback/Player.ts';

let seed = 20;
const random = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const pick = <T>(from: readonly T[]): T => from[Math.floor(random() * from.length)];
const scrambled = () => applyMoves(SOLVED, Array.from({ length: 25 }, (_, i) => 'URFDLB'[(i * 7 + Math.floor(random() * 5)) % 6] + pick(['', "'", '2'])));

/** Turns end only when the test says so. */
class SlowCube implements PausingTurner {
  state = '';
  turned: Move[] = [];
  private running: { move: Move; done: () => void } | null = null;
  setState(state: CubeState) { this.running = null; this.state = state; }
  turn(move: Move, time: number, done: () => void) { assert.ok(time > 0); this.finish(); this.turned.push(move); this.running = { move, done }; }
  finish() { const r = this.running; this.running = null; if (r) { this.state = applyMove(this.state, r.move); r.done(); } }
  hold() { return this.running !== null; }
  resume() {}
  reverse(done: () => void) { this.state = applyMove(this.state, this.running!.move); this.running = { move: wayBack(this.running!.move), done }; }
  get turning() { return this.running?.move; }
}

function setup(plan: Plan, time = 1000, options: { kind?: Kind } = {}) {
  const cube = new SlowCube();
  let later: (() => void) | null = null;
  let status!: GuideStatus;
  const guide = new Guide(plan, { cube, turnTime: () => time, changed: (s) => { status = s; }, later: (_, work) => { later = work; return () => { later = null; }; } }, options);
  return {
    cube, guide, get status() { return status; },
    settle: () => { cube.finish(); assert.equal(cube.state, guide.position); },
    get isWaiting() { return later !== null; },
    /** What was put off happens now. */
    pass: () => { const work = later; later = null; work?.(); },
  };
}

/** Whether a part of the solve is really done on this cube. */
function isRight(group: string, pieces: Pieces): boolean {
  const home = (list: Pieces) => list.every((p) => isHome(pieces, p));
  const [edges, corners] = [edgesOf(pieces), cornersOf(pieces)];
  const isUp = (p: Pieces[number], color: 'White' | 'Yellow') => isSame(stickerOf(p, color)!.side, SIDES.U);
  const [whiteEdges, whiteCorners] = [edges, corners].map((list) => list.filter((p) => has(p, 'White')));
  const middle = edges.filter((p) => !has(p, 'White') && !has(p, 'Yellow'));
  const [yellowEdges, yellowCorners] = [edges, corners].map((list) => list.filter((p) => has(p, 'Yellow')));
  switch (group) {
    case 'daisy': return whiteEdges.every((p) => isUp(p, 'White') || isHome(pieces, p));
    case 'cross': return home(whiteEdges);
    case 'corners': return home(whiteEdges) && home(whiteCorners);
  }
  if (!home(whiteEdges) || !home(whiteCorners) || !home(middle)) return false;
  switch (group) {
    case 'middle': return true;
    case 'yellow cross': return yellowEdges.every((p) => isUp(p, 'Yellow'));
    case 'yellow face': return [...yellowEdges, ...yellowCorners].every((p) => isUp(p, 'Yellow'));
    case 'last corners': return home(yellowCorners);
    default: return isSolved(pieces);
  }
}

test('200 random cubes are solved turn by turn, and every step ends right', () => {
  for (let n = 0; n < 200; n++) {
    const plan = planFor(scrambled());
    const it = setup(plan);
    plan.chunks.forEach((chunk, at) => {
      const places = placesIn(plan, at);
      assert.equal(it.status.at, at);
      for (const [i, move] of chunk.moves.entries()) {
        const quarters = move.includes('2') ? 2 : 1;
        for (let q = 1; q <= quarters; q++) {
          it.guide.next();
          assert.equal(it.cube.turning, move.replace('2', ''));
          it.settle();
          assert.deepEqual([it.status.step, it.status.half !== null], q === quarters ? [i + 1, false] : [i, true]);
        }
        assert.equal(it.cube.state, places[i + 1]);
      }
      if (endsGroup(plan, at) || at === plan.chunks.length - 1) {
        const group = groupOf(chunk);
        assert.ok(isRight(group, piecesOf(it.cube.state, HELD)), group);
        assert.equal(it.guide.isPartDone, at < plan.chunks.length - 1);
        if (group !== 'last edges') assert.ok(DONE[group][0]);
        if (at + 1 < plan.chunks.length) assert.ok(NEXT[groupOf(plan.chunks[at + 1]) as keyof typeof NEXT]);
      } else assert.equal(it.guide.isPartDone, false);
      // The end comes by itself.
      if (at === plan.chunks.length - 1) it.pass();
      else it.guide.next();
    });
    assert.ok(it.guide.isOver);
    assert.ok(isSolved(piecesOf(it.cube.state, HELD)));
  }
});

test('50 cubes with wrong turns by hand: going back and going on from there both end in a solved cube', () => {
  const ways = { back: 0, on: 0, undone: 0, kept: 0 };
  for (let n = 0; n < 50; n++) {
    const it = setup(planFor(scrambled()));
    let mistakes = 0;
    for (let turns = 0; !it.guide.isOver; turns++) {
      assert.ok(turns < 700, 'it goes on');
      const { plan, at, step, half } = it.status;
      const { moves } = plan.chunks[at];
      if (step >= moves.length) {
        // The end of a part shows for a while, unless someone goes on turning.
        if (it.isWaiting && (at === plan.chunks.length - 1 || random() < 0.6)) it.pass();
        else if (endsGroup(plan, at)) { it.guide.turn(plan.chunks[at + 1].moves[0].replace('2', '')); it.settle(); ways.kept++; }
        else it.guide.next();
        continue;
      }
      if (mistakes < 4 && random() < 0.05) {
        mistakes++;
        const wrong = Array.from({ length: 1 + Math.floor(random() * 3) }, () => pick([..."UDLRFBy"]) + pick(['', "'"]));
        for (const move of wrong) it.guide.turn(move);
        it.settle();
        const way = pick(['back', 'on', 'undone'] as const);
        if (!it.status.back.length) continue;
        ways[way]++;
        if (way === 'on') {
          const before = it.cube.state;
          it.guide.replan();
          assert.equal(it.cube.state, before, 'the cube stays where it is');
          assert.deepEqual([it.status.at, it.status.step, it.status.back], [0, 0, []]);
        } else {
          for (let i = 0; it.status.back.length; i++) {
            assert.ok(i < 8);
            if (way === 'undone') it.guide.undo();
            else for (const q of it.status.back[0].includes('2') ? [0, 1] : [0]) { void q; it.guide.turn(it.status.back[0].replace('2', '')); if (!it.status.back.length) break; }
            it.settle();
          }
          assert.ok(it.status.step <= it.status.plan.chunks[it.status.at].moves.length);
        }
        continue;
      }
      // Double turns go either way, but both quarters the same.
      const move = moves[step];
      it.guide.turn(half ?? (move.includes('2') ? move[0] + pick(['', "'"]) : move));
      it.settle();
      assert.deepEqual(it.status.back, []);
    }
    assert.ok(isSolved(piecesOf(it.cube.state, HELD)));
  }
  for (const [way, count] of Object.entries(ways)) assert.ok(count > 5, `${way}: ${count}`);
});

const SAMPLE = planFor(applyMoves(SOLVED, parseAlgorithm("R2 B2 F2 D L2 U' L2 U B2 D' F2 R2 U' F R' D L' B2 U F'")));
const DOUBLE = SAMPLE.chunks.findIndex((c) => c.moves.length > 1 && c.moves.at(-1)!.includes('2'));

test('pause stops in the middle of a double turn, and undo goes back the way it came', () => {
  const it = setup(SAMPLE);
  const { moves } = SAMPLE.chunks[DOUBLE];
  const side = moves.at(-1)![0];
  it.guide.goTo(DOUBLE);
  it.guide.togglePlay();
  while (it.status.step < moves.length - 1 || !it.status.half) { it.settle(); it.pass(); }
  assert.deepEqual([it.cube.turning, it.status.fill], [side, { tile: moves.length, from: 0, to: 50 }]);
  it.guide.togglePlay();
  assert.deepEqual([it.status.isHeld, it.cube.turning], [true, side]);
  it.guide.togglePlay();
  it.settle(); it.pass();
  assert.deepEqual([it.cube.turning, it.status.step, it.status.fill?.to], [side, moves.length, 100]);
  it.guide.togglePlay();
  it.guide.stepBack();
  assert.deepEqual([it.cube.turning, it.status.step, it.status.half], [`${side}'`, moves.length - 1, side]);
  it.settle();
  it.guide.stepBack();
  assert.equal(it.cube.turning, `${side}'`);
  it.settle();
  assert.deepEqual([it.status.step, it.status.half, it.status.isPlaying], [moves.length - 1, null, false]);
  assert.equal(it.cube.state, placesIn(SAMPLE, DOUBLE)[moves.length - 1]);
});

test('buttons after a wrong turn, clicking a turn, and what is said', () => {
  const it = setup(SAMPLE);
  const at = SAMPLE.chunks.findIndex((c) => c.step === 3);
  it.guide.goTo(at);
  it.guide.turn('D');
  it.settle();
  assert.deepEqual(it.status.back, ["D'"]);
  it.guide.next();
  it.settle();
  assert.deepEqual([it.status.step, it.status.back], [1, []], 'the next turn starts from the plan');
  it.guide.clickTurn(4);
  assert.equal(it.status.goal, 4);
  for (let i = 0; i < 3; i++) it.cube.finish();
  assert.deepEqual([it.status.step, it.status.goal, it.cube.state], [4, null, placesIn(SAMPLE, at)[4]]);
  it.guide.clickTurn(4);
  it.settle();
  assert.equal(it.status.step, 3);
  assert.deepEqual(['F2', "y'", 'R', 'M'].slice(0, 3).map(sayMove), ['Turn the front twice', 'Turn the whole cube to the right', 'Turn the right side up']);
  it.guide.turn('M');
  assert.equal(it.status.step, 3, 'slices do nothing here');
});

const read = (state: CubeState) => piecesOf(state, HELD);
/** The start of the page of a step: everything before it is done, and the step itself isn't. */
function startsRight(plan: Plan, step: number): void {
  if (step) assert.ok(isRight(GROUPS[step - 1], read(plan.starts[0])), `before ${GROUPS[step]}`);
  assert.ok(plan.chunks.length > 0 && !isRight(GROUPS[step], read(plan.starts[0])), GROUPS[step]);
  assert.ok(plan.chunks.every((c) => c.step === step));
}

test('Learn: 50 cubes for each step start right and end with the step done', () => {
  const counts = GROUPS.map((group, step) => {
    let count = 0;
    for (let n = 0; n < 50; n++) {
      const plan = cubeForStep(step, random);
      startsRight(plan, step);
      count += plan.chunks.length;
      const it = setup(plan);
      for (let i = 0; !it.guide.isOver; i++) {
        assert.ok(i < 300);
        it.guide.next();
        it.settle();
        if (it.isWaiting) it.pass();
      }
      assert.ok(isRight(group, read(it.cube.state)), group);
    }
    return count / 50;
  });
  // Enough to do, and not mostly there by luck.
  [7, 4, 4, 1.8, 1.9, 1.8, 1.6].forEach((least, step) => assert.ok(counts[step] >= least, `${GROUPS[step]}: ${counts[step]}`));
});

test('Practice: 50 cubes for each step, and pieces that go in another way than the solver’s count too', () => {
  let others = 0;
  GROUPS.forEach((group, step) => {
    for (let n = 0; n < 50; n++) {
      const plan = cubeForStep(step, random);
      startsRight(plan, step);
      const it = setup(plan, 1000, { kind: 'practice' });
      const make = (move: Move) => { for (const m of move.includes('2') ? [move[0], move[0]] : [move]) { it.guide.turn(m); it.settle(); assert.deepEqual(it.status.back, [], 'nothing is wrong'); } };
      let hinted = '';
      for (let i = 0; !it.guide.isOver; i++) {
        assert.ok(i < 80, `${group} goes on`);
        const chunk = it.status.plan.chunks[it.status.at];
        // Only a piece that had to come out first still has its hint.
        if (it.status.help) assert.equal(chunk.pieces[0], hinted);
        if (n % 3 === 1) { it.guide.showHelp(1); hinted = chunk.pieces[0]; }
        // The same thing with the cube held in another way, which is never what the plan says.
        const isOther = n % 2 === 0;
        if (isOther) others++;
        const held = isOther ? pick(['y', "y'", 'y2']) : '';
        const quarters = held === 'y' ? 1 : held === "y'" ? 3 : held ? 2 : 0;
        const ring = 'FRBL';
        const moves = chunk.moves;
        if (held) make(held);
        let turned = 0;
        for (const move of moves) {
          if (move[0] === 'y') { turned += move.includes('2') ? 2 : move.endsWith("'") ? 3 : 1; if (!isOther) make(move); continue; }
          // Without turning the cube, the side has another name.
          const at = ring.indexOf(move[0]);
          make(!isOther || at < 0 ? move : ring[(((at + turned - quarters) % 4) + 4) % 4] + move.slice(1));
          if (it.guide.isOver) break;
        }
        if (it.isWaiting) it.pass();
        const now = read(it.cube.state);
        const piece = now.find((p) => nameOf(p) === chunk.pieces[0])!;
        if (step < 3 && chunk.part !== 'out') assert.ok(isHome(now, piece) || (chunk.part !== 'cross' && step === 0 && isSame(stickerOf(piece, 'White')!.side, SIDES.U)), `${group}, ${chunk.part}`);
      }
      assert.ok(isRight(group, read(it.cube.state)), group);
    }
  });
  assert.ok(others > 200);
});

test('all 23 cases go on until their step is done, start again at the very end, and so do other examples', () => {
  for (const { step, part, setup: moves, front } of EXAMPLES) {
    for (const plan of [casePlan(caseStart(front, moves), step), cubeForCase(step, part, random)]) {
      assert.deepEqual([plan.chunks[0].step, plan.chunks[0].part], [step, part]);
      const it = setup(plan, 1000, { kind: 'case' });
      plan.chunks.forEach((chunk, at) => {
        assert.equal(it.status.at, at);
        while (it.status.step < chunk.moves.length) { it.guide.next(); it.settle(); }
        assert.equal(it.isWaiting, false, 'a case never goes on by itself');
        if (at < plan.chunks.length - 1) it.guide.next();
      });
      const end = read(it.cube.state);
      if (step > 2) assert.ok(isRight(GROUPS[step], end), `${step} ${part}`);
      else if (plan.chunks[0].goesTo) assert.ok(end.some((p) => isSame(p.at, plan.chunks[0].goesTo!)));
      it.guide.next();
      assert.deepEqual([it.status.at, it.status.step, it.cube.state], [0, 0, plan.starts[0]], 'start again');
    }
  }
});

test('Practice: hints, the moves, undo, and the next piece without help', () => {
  const it = setup(cubeForStep(1, random), 1000, { kind: 'practice' });
  const start = it.cube.state;
  it.guide.next();
  assert.equal(it.cube.turning, undefined, 'there is no button yet');
  it.guide.showHelp(1);
  for (const move of ['D', 'R', "F'"]) { it.guide.turn(move); it.settle(); }
  for (let i = 0; i < 3; i++) { it.guide.undo(); it.settle(); }
  assert.equal(it.cube.state, start);
  assert.equal(it.status.help, 1, 'still about the same thing');
  it.guide.showHelp(2);
  while (it.status.at === 0 && it.status.step < it.status.plan.chunks[0].moves.length) { it.guide.next(); it.settle(); }
  it.guide.next();
  assert.equal(it.status.help, 0);
});

test('the end of the daisy says how many edges are around yellow, and which ones are in the cross already', () => {
  const random = seededRandom(11);
  const words = ['One', 'Two', 'Three'];
  const seen = [0, 0, 0, 0];
  const pink = wordsFor({ White: '#ff7fc8', Yellow: '#ffd60a', Red: '#e21e24', Orange: '#8e44ff', Blue: '#145cf0', Green: '#0ea450' });
  for (let n = 0; n < 1500; n++) {
    // Short ones, so that some edges are still in their place.
    const state = applyMoves(SOLVED, Array.from({ length: 2 + (n % 9) }, () => 'URFDLB'[Math.floor(random() * 6)] + ['', "'", '2'][Math.floor(random() * 3)]));
    const plan = planFor(state);
    const at = plan.chunks.findIndex((c, i) => groupOf(c) === 'daisy' && plan.chunks[i + 1] && groupOf(plan.chunks[i + 1]) === 'cross');
    if (at < 0) continue;
    const text = afterPart({ plan, at } as GuideStatus);
    // The bottom and the sides next to it, only by their stickers.
    const now = plan.starts[at + 1];
    const home = [[28, 25], [30, 43], [32, 16], [34, 52]].filter(([down, side]) => now[down] === 'D' && now[side] === now[side - 3]).map(([, side]) => HELD[now[side] as keyof typeof HELD].toLowerCase());
    const up = [1, 3, 5, 7].filter((i) => now[i] === 'D').length;
    assert.equal(up + home.length, 4);
    seen[home.length]++;
    if (!home.length) { assert.ok(text.startsWith('All four white edges are around the yellow center.')); continue; }
    assert.ok(text.startsWith(`${words[up - 1]} white edge${up > 1 ? 's are' : ' is'} around the yellow center, and the `), text);
    const named = text.split('and the ')[1].split(home.length > 1 ? ' ones are already where they belong.' : ' one is already where it belongs.')[0].split(/, | and /);
    assert.deepEqual(named.toSorted(), home.toSorted(), text);
    assert.ok(inWords(text, pink).includes(' pink edge') && !/orange/.test(inWords(text, pink)));
  }
  assert.ok(seen.every((count) => count > 20), `${seen}`);
});
