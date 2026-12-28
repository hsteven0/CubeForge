// Looking at the scramble before a cross. Times are in ms, cut off after hundredths like every other time.

import type { Penalty } from './averages.ts';

const LIMIT = 15_000;
const TOO_LATE = 17_000;
const WARNINGS = [8_000, 12_000] as const;

/** Only with competition rules, and like the official ones: +2 from exactly 15 seconds and a DNF from exactly 17. */
export const inspectionPenalty = (time: number, competition: boolean): Penalty =>
  !competition || time < LIMIT ? '' : time < TOO_LATE ? '+2' : 'dnf';

/** How the number looks: it turns red at 15 seconds, and warns earlier with competition rules. */
export const inspectionColor = (time: number, competition: boolean): 'calm' | 'soon' | 'late' =>
  time >= LIMIT || (competition && time > WARNINGS[1]) ? 'late' : competition && time > WARNINGS[0] ? 'soon' : 'calm';
