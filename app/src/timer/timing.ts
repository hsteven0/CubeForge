import { useSyncExternalStore } from 'react';

/** What the timer is doing, so that everything else can step back. */
export type Timing = 'inspecting' | 'running' | null;
let timing: Timing = null;
const listeners = new Set<() => void>();

export function setTiming(next: Timing): void {
  if (timing === next) return;
  timing = next;
  listeners.forEach((l) => l());
}

export const getTiming = () => timing;

export const whenTimingChanges = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
export const useTimingKind = () => useSyncExternalStore(whenTimingChanges, () => timing);
export const useTiming = () => useTimingKind() !== null;
