import { Fragment, type ReactNode, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Big, Film } from '../../beginner/films/film.ts';
import { type FilmId, FILMS } from '../../beginner/films/films.ts';
import { FilmPlayer, type FilmStatus } from '../../beginner/films/FilmPlayer.ts';
import { filmColors, filmGlow, filmMarks } from '../../beginner/films/filmShows.ts';
import { GuideStage } from '../../components/GuideStage.tsx';
import { CubeIcon, Icon } from '../../components/Icon.tsx';
import { isPopupOpen } from '../../components/Popup.tsx';
import { inWords } from '../../cube/colorNames.ts';
import { DEFAULT_ANGLE, viewOf } from '../../cube3d/camera.ts';
import type { CubeView } from '../../cube3d/CubeView.ts';
import type { MarksLayer } from '../../cube3d/marks/MarksLayer.ts';
import { setReplaying } from '../../keys/keyboard.ts';
import { keyName } from '../../keys/keys.ts';
import { colorWords, useColorWords } from '../../state/appearance.ts';
import { getApp, markSeen, useApp } from '../../state/appStore.ts';
import { celebrate } from '../../state/celebrate.ts';
import { YellowPicture } from './StepPanel.tsx';

const lessMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
/** The first time a page is opened its film comes first, unless someone knows it already or wants no animations. */
export const isFilmFirst = (id: FilmId) => !lessMotion() && !getApp().seenOnce.has(`film-${id}`) && !getApp().knownSteps.has(id);

/** A film on the cube of the page. `onClose` gets whether it was at its end. */
export function FilmView({ id, onClose }: { id: FilmId; onClose: (isAtEnd: boolean) => void }) {
  const view = useRef<CubeView>(null);
  const marks = useRef<MarksLayer>(null);
  const player = useRef<FilmPlayer>(null);
  const bar = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const film = useMemo(() => FILMS[id](), [id]);
  const [isStill] = useState(lessMotion);
  const [status, setStatus] = useState<FilmStatus | null>(null);
  const [shows] = useState(() => filmColors(() => player.current));
  const words = useColorWords();
  /** Draws this very moment. It's called for every picture, so a film never waits for anything else to draw the cube. */
  const [draw] = useState(() => () => {
    const [cube, now] = [view.current, player.current];
    if (!cube || !now) return;
    const [, yaw, pitch, size] = now.look;
    const angle = { yaw, pitch, distance: DEFAULT_ANGLE.distance, size };
    const found = filmMarks(now);
    const names = colorWords();
    marks.current?.show({ ...found, sides: found.sides.map((s) => ({ ...s, name: inWords(s.name, names) })) });
    cube.setGlow(filmGlow(now, viewOf(angle, 1, 1).towards), true);
    cube.follow(angle);
    const piece = bar.current?.children[now.status.scene]?.firstElementChild;
    if (piece instanceof HTMLElement) piece.style.width = `${now.part * 100}%`;
  });

  // Nothing can be turned here.
  useLayoutEffect(() => {
    setReplaying(true);
    return () => setReplaying(false);
  }, []);
  useEffect(() => markSeen(`film-${id}`), [id]);
  useLayoutEffect(() => {
    player.current = new FilmPlayer(film, { cube: view.current!, changed: setStatus, ended: draw, isStill });
    setStatus(player.current.status);
    return () => { player.current = null; };
  }, [film, isStill, draw]);

  const { scene = 0, isHeld = false, isOver = false } = status ?? {};
  const isMoving = !isHeld && !isOver && !isStill;
  // The bar and the cube of another scene, before anyone sees it.
  useLayoutEffect(draw, [draw, scene, isHeld, isOver]);
  useEffect(() => {
    if (!isMoving) return;
    let last = performance.now();
    let frame = requestAnimationFrame(function next(now) {
      player.current?.tick(Math.max(0, now - last) / 1000);
      last = now;
      draw();
      frame = requestAnimationFrame(next);
    });
    return () => cancelAnimationFrame(frame);
  }, [draw, isMoving]);

  const { title: name, text, celebrates } = film.scenes[scene];
  useEffect(() => {
    const { settings } = getApp();
    if (celebrates && settings.celebrate && title.current) celebrate(settings.celebration, title.current);
  }, [celebrates]);

  const isLast = scene === film.scenes.length - 1;
  const go = (to: number) => player.current?.go(to);
  const play = () => (isOver ? go(0) : player.current?.togglePlay());
  const onKey = useEffectEvent((e: KeyboardEvent) => {
    if (isPopupOpen() || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
    const act = { ' ': play, ArrowRight: () => go(scene + 1), ArrowLeft: () => go(scene - 1), Escape: () => onClose(isLast) }[e.key];
    if (!act) return;
    e.preventDefault();
    if (!e.repeat) act();
  });
  useEffect(() => {
    // A button that has the focus lets go of Space only when the key comes up.
    const onUp = (e: KeyboardEvent) => { if (e.key === ' ' && !isPopupOpen()) e.preventDefault(); };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onUp);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onUp);
    };
  }, []);

  return (
    <div className={`panel guide film ${isHeld ? 'held' : ''}`}>
      <GuideStage cube={view} marks={marks} shows={shows} gray="always">
        {film.pictures && <Pictures pictures={film.pictures} now={status?.picture ?? null} />}
        {status && <Turns film={film} status={status} />}
      </GuideStage>
      <div className="film-foot">
        <div ref={bar} className="film-bar" aria-hidden="true">
          {film.scenes.map((s, i) => <button key={s.title} tabIndex={-1} onClick={() => go(i)}><i style={{ width: i < scene ? '100%' : i > scene ? '0%' : undefined }} /></button>)}
        </div>
        <div className="film-text" aria-live="polite"><h2 ref={title}>{inWords(name, words)}</h2><p>{bold(inWords(text, words))}</p></div>
        <div className="film-buttons">
          <button className="button" disabled={!scene} onClick={() => go(scene - 1)}><Icon name="back" size={13} />Back</button>
          <button className="button" disabled={isStill && !isOver} onClick={play}>{isOver ? <><Icon name="again" />Again</> : isHeld || isStill ? <><Icon name="play" />Play</> : <><Icon name="pause" />Pause</>}</button>
          <button className="button" disabled={isLast} onClick={() => go(scene + 1)}>Next<Icon name="forward" size={13} /></button>
          <button className={`button ${isLast ? 'primary' : ''}`} onClick={() => onClose(isLast)}>{isLast ? 'Try it yourself' : 'Skip'}</button>
        </div>
      </div>
    </div>
  );
}

/** What's between ** is bold. */
const bold = (text: string): ReactNode => text.split('**').map((part, i) => (i % 2 ? <b key={i}>{part}</b> : <Fragment key={i}>{part}</Fragment>));

function Pictures({ pictures, now }: { pictures: NonNullable<Film['pictures']>; now: number | null }) {
  return (
    <div className={`film-pictures ${now === null ? '' : 'on'}`} aria-hidden="true">
      {pictures.map(({ shape, name }, i) => (
        <Fragment key={name}>
          {i > 0 && <i />}
          <span className={i === now ? 'now' : ''}><YellowPicture shape={shape} size={44} /><small>{name}</small></span>
        </Fragment>
      ))}
    </div>
  );
}

/** On the right: the turns to remember, always in the same place, or one turn at a time, large. */
function Turns({ film: { list, scenes }, status: { scene, hasList, done, isNow, big } }: { film: Film; status: FilmStatus }) {
  const all = scenes[scene].big;
  if (all) return <div className={`film-turns ${big === null ? '' : 'on'}`} aria-hidden="true">{big !== null && <><span className="film-big"><BigPicture show={all[big].show} /></span><b>{all[big].words}</b></>}</div>;
  if (!list) return null;
  return (
    <div className={`film-turns ${hasList ? 'on' : ''}`} aria-hidden="true">
      <small>{list.label}</small>
      <div className={list.moves.length === 6 ? 'six' : list.moves.length > 7 ? 'many' : ''}>{list.moves.map((move, i) => <span key={i} className={`tile ${isNow && i === done ? 'now' : isNow && i < done ? 'done' : ''}`}>{move}</span>)}</div>
    </div>
  );
}

function BigPicture({ show }: { show: Big['show'] }) {
  const keys = useApp((s) => s.settings.keys);
  if (typeof show === 'string') return show;
  if (show.picture === 'key') return <i className="key">{keyName(keys.R)}</i>;
  return show.picture === 'smart cube' ? <CubeIcon large />
    : <svg width="50" height="62" viewBox="0 0 50 62" fill="none" stroke="currentColor" strokeWidth="4.5"><rect x="5" y="4" width="40" height="54" rx="20" /><path d="M25 5v19M5 25h40" /></svg>;
}

/** In the box with the goal of a page. */
export const WatchFilm = ({ onClick }: { onClick: () => void }) => <button className="button small watch-film" onClick={onClick}><Icon name="play" />Watch how it goes</button>;
