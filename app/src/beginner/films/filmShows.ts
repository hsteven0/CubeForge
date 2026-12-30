// What a film shows at a moment: the marks on the cube, what glows, and which stickers have their color.

import { rotate, type Vec } from '../../cube/geometry.ts';
import { dot } from '../../cube3d/camera.ts';
import { type Marks, NO_MARKS } from '../../cube3d/marks/marks.ts';
import { nameOf } from '../../cube3d/painter.ts';
import { letterOf, lettersOf } from '../plan.ts';
import { nameOf as nameOfPiece, type Piece } from '../pieces.ts';
import type { FilmPlayer } from './FilmPlayer.ts';

const within = (v: number) => Math.max(0, Math.min(1, v));
/** How far a side has to be turned to someone before it glows or gets its name. What's at the back would shine through and confuse. */
const IN_SIGHT = 0.16;

const goingNow = ({ scene: { goes = [] }, time }: FilmPlayer) => goes.find(({ from, to }) => time >= from && time < to);

export function filmMarks(player: FilmPlayer): Marks {
  const { scene, time, turning, made, now } = player;
  const { lines, frame, hasNames = false, hasFront, listFrom, turns = [], arrow, pointer, lasts } = scene;
  const going = goingNow(player);
  const glass = player.arrowFor;
  const isFramed = frame !== undefined && time >= frame.from && time < frame.to;
  const marks: Marks = {
    ...NO_MARKS,
    names: hasNames,
    // With a frame or an algorithm, it has to be clear how the cube is held.
    isFrontNamed: hasFront === true || isFramed || (listFrom !== undefined && turns.length > 0 && turns.length === player.film.list?.moves.length),
    arrow: glass && { move: glass.move, badge: '', isGoing: glass.isGoing, once: null, drawn: glass.drawn },
  };
  if (going?.place) Object.assign(marks, { block: going.place, blockStrength: Math.min(1, (time - going.from) / 0.3, (going.to - time) / 0.2) });
  if (lines) {
    const passed = time - lines.from;
    const strength = within(Math.min(passed / 0.6, (lines.to - time) / 0.6)) * (1 - (lines.stays ? 0.15 : 0.62) * within(passed - 1.8));
    if (strength) {
      marks.rings = now.filter(lines.pieces).flatMap((p) => p.stickers.filter((s) => lines.stickers?.(p, s) ?? true).map(({ side }) => ({ cubie: p.at, side })));
      marks.ringStrength = strength;
    }
  }
  if (isFramed) {
    const { side, places, whole } = frame;
    const fits = time >= frame.fits && !turning;
    if (whole) marks.sides = [...(fits ? [] : [{ kind: 'finished' as const, center: letterOf(whole.center), name: whole.center }]), { kind: 'place', side, name: whole.name, fits }];
    else marks.frames = [{ side, places, fits }];
  }
  if (typeof arrow === 'object' && time >= arrow.from) {
    const passed = time - arrow.from;
    marks.round = {
      move: turns[0][1], drawn: 0.5 - 0.5 * Math.cos(Math.PI * within((passed - 0.3) / arrow.draws)), strength: within(Math.min(passed / 0.35, (lasts - time) / 0.35)), isDone: made > 0 && !turning,
    };
  }
  if (pointer && time > pointer.from && time < pointer.to) {
    const isDone = time > pointer.goes && !turning;
    const arrived = 0.5 - 0.5 * Math.cos(Math.PI * within((time - pointer.from) / 0.8));
    marks.pointer = {
      at: isDone ? rotate(pointer.at, 1, -Math.PI / 2) : pointer.at, strength: within(Math.min((time - pointer.from) / 0.35, (pointer.to - time) / 0.35)), away: 1 - arrived, holds: time > pointer.goes - 0.25 && !isDone,
    };
  }
  return marks;
}

/** The names of the pieces that glow, for someone who looks from there. */
export function filmGlow(player: FilmPlayer, towards: Vec): string[] {
  const { scene: { glows }, time, now } = player;
  const going = goingNow(player);
  if (going) return [going.piece, ...going.with].map(lettersOf);
  if (!glows || time < glows.from) return [];
  return now.filter((p) => glows.pieces(p) && p.stickers.some((s) => dot(s.side, towards) > IN_SIGHT)).map((p) => lettersOf(nameOfPiece(p)));
}

/** When the gray changes, it goes over the cube like a wave. In seconds. */
const WAVE = { waits: 0.15, takes: 0.8 };
/** Which stickers have their color. It always looks at the moment the film is at, so it can stay the same function. */
export function filmColors(player: () => FilmPlayer | null): (sticker: string, piece: string) => boolean {
  let pieces: { of: readonly Piece[]; byName: Map<string, Piece> } | null = null;
  return (sticker, letters) => {
    const film = player();
    if (!film) return true;
    const { now, time, status: { scene }, film: { scenes } } = film;
    if (pieces?.of !== now) pieces = { of: now, byName: new Map(now.map((p) => [lettersOf(nameOfPiece(p)), p])) };
    const piece = pieces.byName.get(nameOf(letters))!;
    const own = piece.stickers.find((s) => letterOf(s.color) === sticker)!;
    const [x, y, z] = piece.at;
    const isBefore = scene > 0 && film.part < 1 && time < WAVE.waits + ((x * 0.5 + y + z * 0.5 + 2) / 4) * WAVE.takes;
    return scenes[isBefore ? scene - 1 : scene].shows(piece, own);
  };
}
