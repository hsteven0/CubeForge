// Turning the cube with the keyboard. One listener for the whole app hears the keys and passes turns to the page on screen.

import { useEffect, useEffectEvent, useSyncExternalStore } from 'react';
import type { Move } from '../cube/notation.ts';
import { changeSettings, getApp, useApp } from '../state/appStore.ts';
import { smartCube, useIsLive } from '../state/smartCube.ts';
import { idOf, isTurn, type KeyId } from './keys.ts';

interface Page {
  /** `at` is the time of the key itself. */
  turn(move: Move, at: number): void;
  undo(at: number): void;
  /** Keyboard control is about to be switched. Returns false to keep it as it is. */
  switching?(): boolean;
}
let page: Page | null = null;

/** What a solve in progress is done with. Until it ends, nothing else takes over. */
export type Hands = 'keyboard' | 'cube';
let solving: Hands | null = null;
let pressed: ReadonlySet<string> = new Set();
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
const changed = () => listeners.forEach((l) => l());

export function setSolving(next: Hands | null): void {
  if (solving === next) return;
  solving = next;
  changed();
}
/** While a replay is on screen, nothing can be turned. */
let replaying = false;
export function setReplaying(now: boolean): void {
  replaying = now;
  changed();
}
export const useReplaying = () => useSyncExternalStore(subscribe, () => replaying);

const press = (next: ReadonlySet<string>) => {
  pressed = next;
  changed();
};

/** Whether the keyboard turns the cube now. A smart cube goes first. */
export function useKeyboard(): boolean {
  const wanted = useApp((s) => s.settings.keyboard);
  const live = useIsLive();
  const now = useSyncExternalStore(subscribe, () => solving);
  return now ? now === 'keyboard' : wanted && !live;
}
const isLive = () => smartCube.status.phase === 'connected';
const isOn = () => (solving ? solving === 'keyboard' : getApp().settings.keyboard && !isLive());
export const usePressed = () => useSyncExternalStore(subscribe, () => pressed);

/** The page on screen gets the turns. */
export function useKeyboardTurns({ turn, undo, switching = () => true }: Page): void {
  const events: Page = { turn: useEffectEvent(turn), undo: useEffectEvent(undo), switching: useEffectEvent(switching) };
  useEffect(() => {
    const mine: Page = { turn: (m, at) => events.turn(m, at), undo: (at) => events.undo(at), switching: () => events.switching!() };
    page = mine;
    return () => { if (page === mine) page = null; };
  }, []);
}

/** On or off, unless a smart cube is in charge. It gives up a solve that is running. */
export function switchKeyboard(): void {
  if (isLive() || page?.switching?.() === false) return;
  const { keyboard, guide } = getApp().settings;
  changeSettings({ keyboard: !keyboard, guide: keyboard ? guide : { ...guide, shown: true } });
}

const isTyping = (target: EventTarget | null) => target instanceof Element && target.matches('input:not([type=range]):not([type=file]), textarea, [contenteditable]');

/** What a key means here, or nothing while someone types or uses a shortcut of the browser. */
export function readKey(e: KeyboardEvent): KeyId | undefined {
  return e.ctrlKey || e.metaKey || e.altKey || e.isComposing || isTyping(e.target) ? undefined : idOf(getApp().settings.keys, e.code);
}

/** Space and Enter press the button that has the focus. Then they do nothing else. */
export const isForButton = (e: KeyboardEvent) => (e.code === 'Space' || e.code === 'Enter') && e.target instanceof Element && e.target.closest('button') !== null;

/** Turning goes on while the keyboard menu is open. It closes by itself. */
export const KEYBOARD_MENU = 'keyboard-menu';
const isBlocked = () => document.querySelector(`.popup:not(.${KEYBOARD_MENU})`) !== null;

/** Hears turns, undo and the switch, unless something else takes the whole window. The other keys belong to the pages. */
export function useKeyboardListener(active: boolean): void {
  useEffect(() => {
    if (!active) return;
    const down = new Map<string, KeyboardEvent>();
    const onDown = (e: KeyboardEvent) => {
      down.set(e.code, e);
      const id = readKey(e);
      if (!id) return;
      if (isTurn(id)) {
        if (!pressed.has(e.code)) press(new Set(pressed).add(e.code));
        if (!isOn() || !page || isBlocked()) return;
        e.preventDefault();
        if (!e.repeat) page.turn(id, e.timeStamp);
      } else if (id === 'undo' && isOn() && page && !isBlocked() && !isForButton(e)) {
        e.preventDefault();
        page.undo(e.timeStamp);
      } else if (id === 'keyboard' && !document.querySelector('.popup') && !isForButton(e)) {
        e.preventDefault();
        if (!e.repeat) switchKeyboard();
      }
    };
    const onUp = (e: KeyboardEvent) => {
      if (pressed.has(e.code)) press(new Set([...pressed].filter((c) => c !== e.code)));
      // A key that did something else must not press the button that has the focus as well.
      if (down.get(e.code)?.defaultPrevented) e.preventDefault();
      down.delete(e.code);
    };
    // The window can't hear that a key is let go while another one is in front.
    const onBlur = () => { down.clear(); if (pressed.size) press(new Set()); };
    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
      window.removeEventListener('blur', onBlur);
      onBlur();
    };
  }, [active]);
}
