// Only one tab uses the data at a time, like the Windows app only opens once. Two of them would each have their own idea of what is
// saved, and overwrite each other's changes.

import { OWN } from './names.ts';

/** How long the other tab may take to save and answer, in ms. A browser can put a tab to sleep, and then it never answers. */
const PATIENCE = 4000;

type Message = { type: 'give' } | { type: 'solving' };

export interface OnlyTab {
  /** True when no other tab has the data. From then on it's this one's. */
  enter(): Promise<boolean>;
  /** Asks the other tab for the data. It says no while a solve is running there. */
  takeOver(): Promise<'mine' | 'solving'>;
  /** `finish` saves everything and stops using the data. It returns false when that isn't possible now. */
  whenAsked(finish: () => Promise<boolean>): void;
  /** The data was taken away, because this tab didn't answer. Nothing may be saved any more. */
  whenLost(stop: () => void): void;
}

export function onlyTab(locks: LockManager | undefined = navigator.locks, channel = new BroadcastChannel(OWN), patience = PATIENCE): OnlyTab {
  let finish: (() => Promise<boolean>) | null = null;
  let stop: (() => void) | null = null;
  let give: (() => void) | null = null;

  /** Resolves once the data is this tab's, and fails when it doesn't get it in time. */
  const claim = (options: LockOptions) => new Promise<boolean>((resolve, reject) => {
    // Without this the browser is so old that two tabs simply have to be avoided by hand.
    if (!locks) return resolve(true);
    locks.request(OWN, options, () => {
      resolve(true);
      // It stays this tab's until it gives the data away or closes.
      return new Promise<void>((done) => { give = done; });
    }).catch((error: unknown) => {
      // Either it was never this tab's, or another one took it.
      if (give) stop?.();
      give = null;
      reject(error as Error);
    });
  });

  channel.addEventListener('message', async ({ data }: MessageEvent<Message>) => {
    if (data.type !== 'give' || !give) return;
    if (finish && !(await finish())) return channel.postMessage({ type: 'solving' } satisfies Message);
    give();
    give = null;
  });

  return {
    // Reloading the page takes a moment to let go of it.
    enter: () => claim({ signal: AbortSignal.timeout(500) }).catch(() => false),
    async takeOver() {
      const waiting = new AbortController();
      let isSolving = false;
      const listen = ({ data }: MessageEvent<Message>) => {
        if (data.type !== 'solving') return;
        isSolving = true;
        waiting.abort();
      };
      channel.addEventListener('message', listen);
      const timer = setTimeout(() => waiting.abort(), patience);
      try {
        const mine = claim({ signal: waiting.signal });
        channel.postMessage({ type: 'give' } satisfies Message);
        await mine;
        return 'mine';
      } catch {
        if (isSolving) return 'solving';
        await claim({ steal: true });
        return 'mine';
      } finally {
        clearTimeout(timer);
        channel.removeEventListener('message', listen);
      }
    },
    whenAsked: (next) => { finish = next; },
    whenLost: (next) => { stop = next; },
  };
}
