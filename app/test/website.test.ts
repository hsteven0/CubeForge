import assert from 'node:assert/strict';
import { test } from 'node:test';
import { onlyTab } from '../src/platform/website/onlyTab.ts';
import { filesIn, isNew } from '../src/platform/website/newVersion.ts';
import { download } from '../src/platform/website/download.ts';
import { OWN } from '../src/platform/website/names.ts';
import { ScrambleLine } from '../src/scramble/ScrambleLine.ts';

/** The browser's locks, as far as they are used: one holder, others wait, and one can take it by force. */
class Locks {
  private holder: { lose: (e: Error) => void } | null = null;
  private readonly queue: (() => void)[] = [];
  request(_: string, { signal, steal }: LockOptions, work: () => Promise<void>): Promise<void> {
    return new Promise((done, failed) => {
      const take = () => {
        const me = { lose: failed };
        this.holder = me;
        void work().then(() => { done(); if (this.holder === me) { this.holder = null; this.queue.shift()?.(); } });
      };
      if (steal) { this.holder?.lose(new Error('stolen')); return take(); }
      if (!this.holder) return take();
      this.queue.push(take);
      signal?.addEventListener('abort', () => { const i = this.queue.indexOf(take); if (i >= 0) { this.queue.splice(i, 1); failed(new Error('aborted')); } });
    });
  }
}
const tabs = (n: number, patience = 60) => {
  const locks = new Locks() as unknown as LockManager;
  const channels = Array.from({ length: n }, () => new BroadcastChannel(`test ${n} ${patience}`));
  return { all: channels.map((c) => onlyTab(locks, c, patience)), close: () => channels.forEach((c) => c.close()) };
};

test('only one tab gets the data, and gives it away after saving', async () => {
  const { all: [one, two], close } = tabs(2, 1000);
  const log: string[] = [];
  assert.equal(await one.enter(), true);
  one.whenAsked(async () => { log.push('saved'); return true; });
  assert.equal(await two.enter(), false);
  assert.equal(await two.takeOver(), 'mine');
  assert.deepEqual(log, ['saved']);
  assert.equal(await one.enter(), false);
  close();
});

test('it is not given away during a solve', async () => {
  const { all: [one, two], close } = tabs(2, 1001);
  let solving = true;
  await one.enter();
  one.whenAsked(async () => !solving);
  assert.equal(await two.takeOver(), 'solving');
  solving = false;
  assert.equal(await two.takeOver(), 'mine');
  close();
});

test('a tab that does not answer loses it, and is told', async () => {
  const { all: [one, two], close } = tabs(2, 50);
  let lost = 0;
  await one.enter();
  one.whenLost(() => { lost++; });
  one.whenAsked(() => new Promise(() => {}));
  assert.equal(await two.takeOver(), 'mine');
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(lost, 1);
  close();
});

test('without locks every tab simply starts', async () => {
  const channel = new BroadcastChannel('none');
  assert.equal(await onlyTab(null as unknown as LockManager, channel).enter(), true);
  channel.close();
});

test('a new version has other file names', () => {
  const page = (js: string) => `<script src="./assets/${js}"></script><link href="./assets/index-B.css"><script src="./assets/${js}"></script>`;
  assert.deepEqual(filesIn(page('index-A.js')), ['assets/index-A.js', 'assets/index-B.css']);
  assert.equal(isNew(filesIn(page('index-C.js')), filesIn(page('index-A.js'))), true);
  // The running page has more of our files than the start page online.
  assert.equal(isNew(filesIn(page('index-A.js')), filesIn(`${page('index-A.js')}<link rel="modulepreload" href="./assets/browser-D.js">`)), false);
  assert.equal(isNew(filesIn('<h1>Please log in to the hotel Wi-Fi</h1>'), filesIn(page('index-A.js'))), false);
});

test('a download has to be complete, and exactly as long as it should be', async () => {
  const real = globalThis.fetch;
  const reply = (r: Response) => { globalThis.fetch = async () => r; };
  try {
    const parts: number[] = [];
    reply(new Response(new Uint8Array([1, 2, 3, 4])));
    assert.deepEqual([...new Uint8Array(await download('x', 4, (p) => parts.push(p)))], [1, 2, 3, 4]);
    assert.equal(parts.at(-1), 1);
    for (const r of [new Response(new Uint8Array(3)), new Response(new Uint8Array(5)), new Response('gone', { status: 404 })]) { reply(r); await assert.rejects(download('x', 4, () => {})); }
  } finally { globalThis.fetch = real; }
});

test('the name in front of the saved data never changes', () => assert.equal(OWN, 'io.github.hsteven0.cubeforge'));

test('trying a scramble again takes the old problem away at once', async () => {
  let works = false;
  const line = new ScrambleLine(() => new Promise((done, failed) => setTimeout(() => (works ? done({ moves: ['R'], spot: null, wanted: 'any' }) : failed(new Error('no'))), 5)));
  line.start();
  await new Promise((r) => setTimeout(r, 15));
  assert.equal(line.status.problem, 'no');
  works = true;
  line.newest();
  assert.equal(line.status.problem, null);
  await new Promise((r) => setTimeout(r, 15));
  assert.deepEqual(line.status.current?.moves, ['R']);
});
