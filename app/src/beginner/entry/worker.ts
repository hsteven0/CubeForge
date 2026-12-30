// Works out what is certain about a cube, away from the window, so that typing never has to wait.
import { certain, check, type Colors } from './checking.ts';

export interface EntryRequest { id: number; what: 'certain' | 'check'; colors: Colors }

addEventListener('message', ({ data: { id, what, colors } }: MessageEvent<EntryRequest>) => {
  postMessage({ id, answer: what === 'check' ? check(colors) : certain(colors) });
});
