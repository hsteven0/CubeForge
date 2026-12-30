import assert from 'node:assert/strict';
import { test } from 'node:test';
import { later, makeCube, picture } from './fake-page.ts';
import { type FilmId, FILMS } from '../src/beginner/films/films.ts';
import { FilmPlayer } from '../src/beginner/films/FilmPlayer.ts';
import { filmMarks } from '../src/beginner/films/filmShows.ts';
import { Guide, type GuideStatus } from '../src/beginner/Guide.ts';
import { planFor } from '../src/beginner/plan.ts';
import { marksFor } from '../src/beginner/show.ts';
import { applyMoves, SOLVED } from '../src/cube/cube.ts';
import type { Marks } from '../src/cube3d/marks/marks.ts';

/** A film like FilmView shows it. The film and the cube both wait for the next picture, and either can be first. */
function playFilm(id: FilmId, isCubeFirst: boolean) {
  /** What the marks have to be in this picture. */
  const right = { marks: null as unknown as Marks, hasArrow: false };
  const { cube, marks, seen, drawn } = makeCube(() => { right.marks = filmMarks(player); right.hasArrow = player.arrowFor !== null; });
  const player: FilmPlayer = new FilmPlayer(FILMS[id](), { cube, changed: () => {}, ended: () => draw() });
  function draw() {
    const [, yaw, pitch, size] = player.look;
    marks.show(filmMarks(player));
    cube.follow({ yaw, pitch, size, distance: 13.86 });
  }
  if (isCubeFirst) draw();
  requestAnimationFrame(function next() { player.tick(1 / 60); draw(); requestAnimationFrame(next); });
  if (!isCubeFirst) draw();
  return { player, seen, drawn, right };
}

test('films, picture by picture: the marks always belong to the turn on screen, and no arrow comes back after it', () => {
  const counts = { glass: 0, round: 0, whole: 0, ends: 0, begins: 0 };
  for (const isCubeFirst of [true, false]) for (const id of Object.keys(FILMS) as FilmId[]) {
    const { player, seen, drawn, right } = playFilm(id, isCubeFirst);
    let before = { isTurning: false, alpha: 0, scene: 0, round: null as { x: number; y: number } | null };
    for (let i = 0; !player.status.isOver; i++) {
      assert.ok(i < 60 * 120);
      picture();
      const { arrow, round, frames, sides, pointer } = seen.marks;
      const what = `${id}, scene ${player.status.scene}, ${player.time.toFixed(2)} s, ${isCubeFirst}`;
      const { images } = drawn();
      const alpha = images[0] ?? 0;
      const isSame = before.scene === player.status.scene;
      if (isSame && before.isTurning !== seen.isTurning) counts[seen.isTurning ? 'begins' : 'ends']++;
      // The same turn on the cube and in the marks.
      if (arrow?.isGoing) assert.ok(seen.isTurning, `${what}: an arrow goes along with nothing`);
      if (seen.isTurning) {
        assert.ok(!round?.isDone && !frames.some((f) => f.fits) && !sides.some((s) => s.kind === 'place' && s.fits), what);
        if (player.scene.arrow === 'glass') {
          assert.ok(arrow?.isGoing, what);
          counts.glass++;
          if (arrow.move[0] === 'y') counts.whole++;
          // It goes on with the arrow from before, and only gets weaker.
          if (isSame) assert.ok(alpha <= before.alpha + 1e-9 && (before.isTurning || alpha > 0.85), `${what}: ${before.alpha} ${alpha}`);
        }
      } else if (isSame && before.isTurning) {
        const fresh = right.marks;
        assert.deepEqual([arrow?.isGoing, round?.isDone, frames.map((f) => f.fits), sides.map((s) => s.kind), pointer?.holds, pointer?.at], [fresh.arrow?.isGoing, fresh.round?.isDone, fresh.frames.map((f) => f.fits), fresh.sides.map((s) => s.kind), fresh.pointer?.holds, fresh.pointer?.at], what);
        if (!right.hasArrow && player.scene.arrow === 'glass') assert.equal(images.length, 0, `${what}: it came back`);
      }
      // The round arrow never jumps. Its first line begins at its tail.
      const tail = round && round.strength > 0 && round.drawn > 0.2 ? drawn().starts.find((s) => Math.abs(s.alpha - round.strength) < 1e-9) ?? null : null;
      if (tail && before.round && isSame) { assert.ok(Math.hypot(tail.x - before.round.x, tail.y - before.round.y) < 9, `${what}: ${JSON.stringify([before.round, tail])}`); counts.round++; }
      before = { isTurning: seen.isTurning, alpha, scene: player.status.scene, round: tail };
    }
  }
  assert.ok(counts.glass > 500 && counts.whole > 100 && counts.round > 200 && counts.ends > 60 && counts.begins > 60, JSON.stringify(counts));
});

test('the guide, picture by picture: the next arrow begins small, also in a double turn, with y, with Play and by hand', () => {
  const seenMoves = new Set<string>();
  let ends = 0;
  for (const how of ['next', 'play', 'hand'] as const) for (const turnTime of [350, 700, 1400]) {
    const { cube, marks, seen, drawn } = makeCube();
    let status!: GuideStatus;
    const plan = planFor(applyMoves(SOLVED, "R2 B2 F2 D L2 U' L2 U B2 D' F2 R2 U' F R' D L' B2 U F'".split(' ')));
    const show = (now: GuideStatus) => { status = now; marks.show(marksFor(now, turnTime)); cube.redrawLayers(); };
    const guide = new Guide(plan, { cube, turnTime: () => turnTime, changed: show, later });
    let before = { isTurning: false, alpha: 0, drawn: 0 };
    let rests = 0;
    for (let i = 0; i < 1500 && !guide.isOver; i++) {
      picture();
      if (!seen.isTurning) rests++;
      const { arrow } = seen.marks;
      const alpha = drawn().images[0] ?? 0;
      const part = alpha ? seen.arrow : 0;
      const what = `${how} ${turnTime}: ${status.at} ${status.step} ${status.half}`;
      if (arrow?.isGoing) { assert.ok(seen.isTurning, what); seenMoves.add(arrow.move); }
      if (seen.isTurning && before.isTurning) assert.ok(alpha <= before.alpha + 1e-9, `${what}: only weaker`);
      if (!seen.isTurning && before.isTurning) { ends++; rests = 0; }
      // Without a turn it only grows from its beginning, or starts over.
      if (!seen.isTurning && arrow && !arrow.isGoing) assert.ok(part <= (before.isTurning ? 0.05 : before.drawn + 0.08), `${what}: ${before.drawn} ${part}`);
      before = { isTurning: seen.isTurning, alpha, drawn: part };
      if (how === 'play') { if (!status.isPlaying && !status.turning) { if (status.step >= status.plan.chunks[status.at].moves.length) guide.next(); guide.togglePlay(); } }
      else if (rests > 25 && !status.turning) {
        rests = 0;
        const move = status.half ?? status.plan.chunks[status.at].moves[status.step];
        if (how === 'next' || !move) guide.next(); else guide.turn(move);
      }
    }
    guide.dispose();
  }
  assert.ok(ends > 100, `${ends}`);
  assert.ok([...seenMoves].some((m) => m[0] === 'y') && [...seenMoves].some((m) => m.includes("'")), [...seenMoves].join());
});

test('an arrow that goes along with a turn draws nothing without one', () => {
  const { cube, marks, drawn } = makeCube();
  for (const [isGoing, count] of [[false, 2], [true, 0]] as const) {
    marks.show({ ...filmMarks(new FilmPlayer(FILMS.turns(), { cube, changed: () => {}, ended: () => {} })), arrow: { move: 'R', badge: '', isGoing, once: null, drawn: 1 }, id: String(isGoing) });
    cube.redrawLayers();
    picture();
    assert.equal(drawn().images.length, count);
  }
});
