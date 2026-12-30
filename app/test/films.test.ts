import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import type { Film } from '../src/beginner/films/film.ts';
import { type FilmId, FILMS } from '../src/beginner/films/films.ts';
import { FilmPlayer, type FilmStatus } from '../src/beginner/films/FilmPlayer.ts';
import { filmGlow, filmMarks } from '../src/beginner/films/filmShows.ts';
import { HELD, lettersOf } from '../src/beginner/plan.ts';
import { isSolved, piecesOf } from '../src/beginner/pieces.ts';
import { solve } from '../src/beginner/solver.ts';
import { applyMove, applyMoves, type CubeState, SOLVED } from '../src/cube/cube.ts';
import type { Move } from '../src/cube/notation.ts';
import type { PausingTurner } from '../src/playback/Player.ts';

/** A cube whose turns take their time, by the clock of the film. */
class TimedCube implements PausingTurner {
  state = '';
  running: { move: Move; left: number; done: () => void } | null = null;
  isHeld = false;
  setState(state: CubeState) { this.running = null; this.isHeld = false; this.state = state; }
  turn(move: Move, time: number, done: () => void) { assert.equal(this.running, null, 'the turn before is over'); assert.ok(time > 0); this.running = { move, left: time / 1000, done }; }
  finish() { const r = this.running; this.running = null; if (r) { this.state = applyMove(this.state, r.move); r.done(); } }
  hold() { this.isHeld = this.running !== null; return this.isHeld; }
  resume() { this.isHeld = false; }
  reverse() {}
  pass(seconds: number) { if (this.running && !this.isHeld && (this.running.left -= seconds) <= 0) this.finish(); }
}
const STEP = 1 / 60;
const IDS = Object.keys(FILMS) as FilmId[];
function start(id: FilmId, isStill = false) {
  const cube = new TimedCube();
  const seen: FilmStatus[] = [];
  const player = new FilmPlayer(FILMS[id](), { cube, isStill, changed: (s) => seen.push(s), ended: () => {} });
  return { cube, player, seen, tick: () => { cube.pass(STEP); player.tick(STEP); } };
}
/** Up to the end of its step, everything is done. For the turns and the last edges that's the whole cube. */
function isDone(id: FilmId, state: CubeState): boolean {
  if (id === 'turns' || id === 'step7') return isSolved(piecesOf(state, HELD));
  const step = IDS.indexOf(id) - 1;
  return solve(piecesOf(state, HELD)).every((c) => c.step > step);
}

test('every film from start to end: each scene begins with its own cube, and at the end the step is done', () => {
  for (const id of IDS) {
    const { cube, player, tick } = start(id);
    const { film: { scenes }, starts } = player;
    assert.equal(isDone(id, cube.state), id === 'turns', `${id} begins with something to do`);
    let scene = -1;
    for (let i = 0; !player.status.isOver; i++) {
      assert.ok(i < 60 * 120, 'it ends');
      if (player.status.scene !== scene) {
        assert.equal(player.status.scene, scene + 1);
        scene++;
        assert.equal(cube.state, starts[scene], `${id}, scene ${scene}`);
        assert.equal(cube.running, null);
      }
      const [, yaw, pitch, size] = player.look;
      assert.ok([yaw, pitch, size].every(Number.isFinite) && Math.abs(pitch) < 85);
      filmMarks(player);
      filmGlow(player, [0.5, 0.6, 0.6]);
      tick();
    }
    assert.equal(scene, scenes.length - 1);
    assert.equal(cube.state, starts.at(-1));
    assert.ok(isDone(id, cube.state), `${id} ends with its step done`);
    // And once more.
    player.go(0);
    assert.equal(cube.state, starts[0]);
    assert.equal(player.status.isOver, false);
  }
});

test('jumping to any scene, also in the middle of a turn, shows the cube it starts with. From there it goes on right', () => {
  for (const id of IDS) {
    const { cube, player, tick } = start(id);
    const { film: { scenes }, starts } = player;
    for (const from of scenes.keys()) for (const to of [from + 1, from - 1, (from * 5 + 3) % scenes.length]) {
      player.go(from);
      const [at = 0.5] = scenes[from].turns?.[0] ?? [];
      for (let t = 0; t < at + 0.2; t += STEP) tick();
      if (!scenes[to]) continue;
      player.go(to);
      assert.equal(cube.state, starts[to]);
      while (player.status.scene === to && !player.status.isOver) tick();
      assert.equal(cube.state, starts[to + 1], `${id}: ${from} to ${to}`);
    }
    player.go(-1);
    player.go(scenes.length);
    assert.ok(player.status.scene >= 0 && player.status.scene < scenes.length);
  }
});

test('a pause stops in the middle of a turn, and time stands still', () => {
  const { cube, player, tick } = start('step4');
  player.go(3);
  while (!cube.running) tick();
  for (let i = 0; i < 10; i++) tick();
  player.togglePlay();
  const { time } = player;
  const left = cube.running!.left;
  for (let i = 0; i < 300; i++) tick();
  assert.deepEqual([player.time, cube.running!.left, player.status.isHeld, cube.isHeld], [time, left, true, true]);
  player.togglePlay();
  while (player.status.scene === 3) tick();
  assert.equal(cube.state, player.starts[4]);
});

test('the turns to remember light up one after another, along with the cube', () => {
  for (const id of ['step4', 'step5', 'step6', 'step7', 'turns'] as const) {
    const { cube, player, tick } = start(id);
    const { film } = player;
    const scene = film.scenes.findIndex((s) => s.listFrom !== undefined && s.turns?.length === film.list!.moves.length);
    assert.ok(scene >= 0);
    player.go(scene);
    const lit: Move[] = [];
    while (player.status.scene === scene) {
      if (cube.running) {
        assert.ok(player.status.isNow);
        assert.equal(film.list!.moves[player.status.done], cube.running.move);
        if (lit.length === player.status.done) lit.push(cube.running.move);
      }
      tick();
    }
    assert.deepEqual(lit, film.list!.moves);
  }
});

test('without animations every scene shows how it ends, and nothing goes on by itself', () => {
  for (const id of IDS) {
    const { cube, player, tick } = start(id, true);
    player.film.scenes.forEach(({ camera, lines, frame }, i) => {
      player.go(i);
      assert.equal(cube.state, player.starts[i + 1]);
      assert.deepEqual(player.look, camera.at(-1));
      const marks = filmMarks(player);
      if (lines) assert.ok(marks.rings && marks.ringStrength! > 0.2);
      if (frame) assert.ok([...marks.frames, ...marks.sides].every((f) => !('fits' in f) || f.fits));
      for (let k = 0; k < 100; k++) tick();
      assert.equal(player.status.scene, i);
    });
    assert.ok(player.status.isOver && isDone(id, cube.state));
  }
});

/** What the turns do to the pieces is right: a place that is shown is where the piece ends up. */
test('a piece really goes to the place that is shown for it', () => {
  for (const id of ['step1', 'step2', 'step3'] as const) {
    const { film, starts } = start(id).player;
    film.scenes.forEach((scene, i) => {
      for (const { piece, place, to } of scene.goes ?? []) {
        if (!place) continue;
        const made = (scene.turns ?? []).filter(([at]) => at < to).map(([, move]) => move);
        // The film of the middle layer looks at the place before the turns come.
        if (!made.length) continue;
        const now = piecesOf(applyMoves(starts[i], made), HELD).find((p) => lettersOf(p.stickers.map((s) => s.color).join()) === lettersOf(piece))!;
        const isLater = scene.goes!.some((g) => g.piece === piece && g.to > to);
        if (!isLater || made.length === 1) assert.equal(now.at.join(), place.join(), `${id}, scene ${i}: ${piece}`);
      }
    });
  }
});

const PAGES = '../design/beginner/pages.js';
test('the films are the ones of the mockup: scenes, texts, times, camera and turns', { skip: !existsSync(PAGES) }, () => {
  const all = readFileSync(PAGES, 'utf8');
  const films = all.slice(all.indexOf('const FILMS='), all.indexOf('const fScn='));
  const helpers = all.slice(all.indexOf('const FW='), all.indexOf('const FILMS=')).split('\n')[0];
  const solver = readFileSync('../design/beginner/solver.js', 'utf8');
  const theirs = new Function(`${solver}\n${helpers}\nconst S={keys:{}},esc=x=>x,kn=x=>x;${films}\nreturn FILMS`)();
  const near = (a: number, b: number, what: string) => assert.ok(Math.abs(a - b) < 1e-6, `${what}: ${a} and ${b}`);
  const plain = (html: string) => html.replaceAll('<b>', '**').replaceAll('</b>', '**');
  IDS.forEach((id, k) => {
    const mine: Film = FILMS[id]();
    const their = theirs[k ? k - 1 : 't'];
    assert.equal(mine.setup.join(' '), their.base);
    assert.equal(mine.list?.moves.join(' '), their.six?.join(' '));
    assert.equal(mine.scenes.length, their.scenes.length);
    mine.scenes.forEach((a, i) => {
      const b = their.scenes[i];
      const what = `${id}, scene ${i}`;
      assert.equal(a.title, b.t);
      assert.equal(a.text, plain(b.p));
      near(a.lasts, b.d, what);
      assert.equal(a.camera.length, b.cam.length, what);
      a.camera.forEach((look, n) => look.forEach((v, j) => near(v, b.cam[n][j], `${what}, camera`)));
      assert.equal(a.turns?.length ?? 0, b.turns?.length ?? 0, what);
      a.turns?.forEach(([at, move, time], n) => { near(at, b.turns[n][0], what); assert.equal(move, b.turns[n][1]); if (time !== undefined || b.turns[n][2] !== undefined) near(time!, b.turns[n][2], what); });
      assert.equal(a.goes?.length ?? 0, b.jobs?.length ?? 0, what);
      a.goes?.forEach(({ from, to, piece, place, with: more }, n) => {
        const [f, t, name, p, ...others] = b.jobs[n];
        near(from, f, what);
        near(to, t, what);
        const letters = (list: string[]) => list.filter(Boolean).map(lettersOf).toSorted();
        assert.deepEqual([lettersOf(piece), place?.join(), letters([...more])], [lettersOf(name), p?.join(), letters(others)], what);
      });
      if (b.lit) near(a.glows!.from, b.lit[0], what); else assert.equal(a.glows, undefined);
      if (b.mark) assert.deepEqual([a.lines!.from, a.lines!.to, a.lines!.stays === true], [b.mark[0], b.mark[1], !!b.mark[4]]); else assert.equal(a.lines, undefined);
      if (b.box) {
        assert.deepEqual([a.frame!.from, a.frame!.to, a.frame!.fits, a.frame!.side], [b.box[0], b.box[1], b.box[3], b.box[2][0]]);
        assert.deepEqual(a.frame!.places, b.box[2].slice(1));
        assert.deepEqual([a.frame!.whole?.center, a.frame!.whole?.name], [b.box[4]?.face, b.box[4]?.thru]);
      } else assert.equal(a.frame, undefined);
      assert.deepEqual(a.pictures, b.way);
      assert.equal(a.listFrom, b.alg);
      assert.deepEqual([a.hasNames === true, a.hasFront === true, a.celebrates === true], [!!b.names, !!b.front, !!b.fest]);
      assert.deepEqual(a.big?.map((x) => [x.from, x.words.replaceAll('\n', '<br>')]), b.big?.map((x: unknown[]) => [x[0], x[2]]));
      // Which stickers have a color, which pieces glow and which get a line, on the cube at the beginning and at the end.
      for (const state of [applyMoves(SOLVED, mine.setup)].flatMap((s) => { const moves = mine.scenes.slice(0, i).flatMap((x) => x.turns?.map((q) => q[1]) ?? []); const from = applyMoves(s, moves); return [from, applyMoves(from, a.turns?.map((q) => q[1]) ?? [])]; })) {
        for (const piece of piecesOf(state, HELD)) {
          const cubie = { p: piece.at, s: piece.stickers.map((s) => ({ c: s.color, n: s.side })) };
          piece.stickers.forEach((s, n) => {
            assert.equal(!!a.shows(piece, s), !!b.see(cubie, cubie.s[n]), what);
            if (a.lines) assert.equal(!!(a.lines.pieces(piece) && (a.lines.stickers?.(piece, s) ?? true)), !!(b.mark[2](cubie) && (!b.mark[3] || b.mark[3](cubie.s[n]))), what);
          });
          if (a.glows) assert.equal(!!a.glows.pieces(piece), !!b.lit[1](cubie), what);
        }
      }
    });
  });
});
