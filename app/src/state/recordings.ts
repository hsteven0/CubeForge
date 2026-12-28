// Loading the recording of one solve, and everything that is worked out from it. Only the last one is kept.

import { useEffect, useState } from 'react';
import { CASES, type CaseSetId, SLOT_NAMES, type Slot } from '../cases/cases.ts';
import { type Breakdown, breakDown, type Practiced } from '../smart/breakdown/breakdown.ts';
import { type Recording, readRecording } from '../smart/recording.ts';
import { readSavedRecording } from './appStore.ts';
import type { History, Solve } from './history.ts';

export type Loaded = { state: 'loading' } | { state: 'missing' } | { state: 'damaged' } | { state: 'ready'; recording: Recording; breakdown: Breakdown };
const LOADING: Loaded = { state: 'loading' };

/** Like "F2L 4, back left", for a solve of a case. */
export function caseName(spot: string): string | undefined {
  const [set, number, slot] = spot.split(':');
  const name = CASES[set as CaseSetId]?.find((c) => c.number === Number(number))?.name;
  return name && name + (slot ? `, ${SLOT_NAMES[slot as Slot].toLowerCase()}` : '');
}

/** Null for a whole solve. */
function practicedIn({ spot, type }: Solve): Practiced {
  if (type) return { group: 'cross', name: type, bottom: 'D' };
  const set = spot?.split(':')[0] as CaseSetId | undefined;
  return set && spot ? { group: set, name: caseName(spot) ?? set.toUpperCase() } : null;
}

/** After going back to a backup, a solve can have another recording than before. */
export const forgetRecordings = () => { last = null; };

let last: { id: string; loaded: Promise<Loaded> } | null = null;

export function loadRecording(solve: Solve): Promise<Loaded> {
  if (last?.id === solve.id) return last.loaded;
  const loaded = readSavedRecording(solve.id).then((saved): Loaded => {
    if (saved === null || saved === undefined) return { state: 'missing' };
    const recording = readRecording(saved);
    return recording ? { state: 'ready', recording, breakdown: breakDown(recording, solve.time, practicedIn(solve)) } : { state: 'damaged' };
  }).catch((): Loaded => ({ state: 'damaged' }));
  last = { id: solve.id, loaded };
  return loaded;
}

export function useRecording(solve: Solve | null): Loaded {
  const [found, setFound] = useState<{ id: string; loaded: Loaded } | null>(null);
  const id = solve?.id;
  useEffect(() => {
    if (!solve) return;
    let isWanted = true;
    void loadRecording(solve).then((loaded) => { if (isWanted) setFound({ id: solve.id, loaded }); });
    return () => { isWanted = false; };
  }, [id]);
  return found && found.id === id ? found.loaded : LOADING;
}

/** The newest solve on the Solve page that has a recording, from any session. */
export function lastRecorded({ sessions, solves }: History): { solve: Solve; isNewest: boolean } | null {
  let newest: Solve | null = null;
  let recorded: Solve | null = null;
  for (const { id, page, input } of sessions.values()) {
    if (page !== 'solve' || input !== 'cube') continue;
    const here = solves.get(id) ?? [];
    const lastHere = here.at(-1);
    if (lastHere && lastHere.at > (newest?.at ?? 0)) newest = lastHere;
    const lastWith = here.findLast((s) => s.recording);
    if (lastWith && lastWith.at > (recorded?.at ?? 0)) recorded = lastWith;
  }
  return recorded && { solve: recorded, isNewest: recorded === newest };
}
