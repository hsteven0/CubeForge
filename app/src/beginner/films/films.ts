// Which page has which film. A film is only worked out when somebody watches it.

import type { StepId } from '../../pages/pages.ts';
import type { Film } from './film.ts';
import { lastCorners } from './lastCorners.ts';
import { lastEdges } from './lastEdges.ts';
import { middleLayer } from './middleLayer.ts';
import { theTurns } from './theTurns.ts';
import { whiteCorners } from './whiteCorners.ts';
import { whiteCross } from './whiteCross.ts';
import { yellowCross } from './yellowCross.ts';
import { yellowFace } from './yellowFace.ts';

export type FilmId = 'turns' | StepId;
export const FILMS: Record<FilmId, () => Film> = {
  turns: theTurns, step1: whiteCross, step2: whiteCorners, step3: middleLayer, step4: yellowCross, step5: yellowFace, step6: lastCorners, step7: lastEdges,
};
