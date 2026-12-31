// The one smart cube of the whole app. It stays connected on every page.

import { useSyncExternalStore } from 'react';
import type { Held } from '../smart/HoldFinder.ts';
import type { CubeLink } from '../smart/link.ts';
import { type CubeStatus, SmartCube } from '../smart/SmartCube.ts';
import { Trail } from '../smart/Trail.ts';
import { getApp, setCubeCorrection, subscribe } from './appStore.ts';

export let smartCube: SmartCube;
/** What was turned on it, also while another page was open. */
export let trail: Trail;
/** Opens the Bluetooth page of Windows. */
export let openBluetoothSettings: () => void = () => {};
/** Whether this version of CubeForge can connect at all. */
export let canConnect = false;
export const ONLY_WINDOWS = 'This only works in the Windows app for now.';

export function startSmartCube(link: CubeLink | null): void {
  smartCube = new SmartCube(link, { load: (address) => getApp().cubeCorrections.get(address) ?? null, save: setCubeCorrection });
  trail = new Trail(smartCube);
  canConnect = link !== null;
  openBluetoothSettings = () => void link?.openSettings().catch(() => {});
  subscribe(asChosen);
  asChosen();
}

/** While a scramble may be turned in any hold, the turns say how the cube is held, and not the chosen colors. */
let isFree = false;
let lastFree: Held | null = null;
function asChosen(): void {
  if (isFree) return;
  const { top, front } = getApp().settings;
  smartCube.setHold(top, front);
}
/** From now on the hold follows the turns. It starts with the last one that was found. Returns how to stop. */
export function holdFreely(): () => void {
  isFree = true;
  if (lastFree) smartCube.setHold(lastFree.top, lastFree.front);
  return () => {
    lastFree = smartCube.colors;
    isFree = false;
    asChosen();
  };
}
/** The colors on top and in front of the real cube. */
export const useHeld = (): Held => useSyncExternalStore(smartCube.subscribe, () => smartCube.colors);

export const useSmartCube = (): CubeStatus => useSyncExternalStore(smartCube.subscribe, () => smartCube.status);
export const useIsLive = (): boolean => useSyncExternalStore(smartCube.subscribe, () => smartCube.status.phase === 'connected');
