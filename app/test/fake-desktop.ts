// Runs inside a page, for tests only: a pretend smart cube behind the Windows side. In a normal browser it also
// pretends to be the rest of the Windows side, so the whole desktop version can be tested there.
import type { Color } from '../src/cube/colors.ts';
import { SOLVED } from '../src/cube/cube.ts';
import { FACE_TURNS, toPieces } from '../src/cube/pieces.ts';
import type { Rotation } from '../src/cube3d/camera.ts';
import { holdFor, multiply, opposite } from '../src/smart/hold.ts';
import { FakeLink } from './fake-cube.ts';

const link = new FakeLink();
let top: Color = 'White';
let front: Color = 'Green';

export type Pretend = typeof pretend;
const pretend = {
  link,
  /** The colors on top and in front, for the names of the moves below. */
  hold(t: Color, f: Color): void { [top, front] = [t, f]; },
  /** Turns by the names they have on screen. Half turns are two quarters. */
  turn(moves: string): void {
    const hold = holdFor(top, front);
    for (const move of moves.split(' ').filter(Boolean)) link.turn(FACE_TURNS.find((t) => hold.move(t) === move.replace("2'", '2'))!);
  },
  /** Someone solved it while it was away, and it comes back. */
  solved(): void { link.cube.state = toPieces(SOLVED); link.drop(); setTimeout(() => link.advertise(), 50); },
  /** Starts tumbling slowly, 10 times a second, like a cube in someone's hands. Returns how to stop. */
  tumble(): () => void {
    let n = 0;
    const timer = setInterval(() => { const a = Math.sin(n++ / 15) * 0.35; link.hold({ w: Math.cos(a), x: Math.sin(a) * 0.8, y: Math.sin(a) * 0.6, z: 0 }); if (n % 10 === 0) link.report(); }, 95);
    return () => clearInterval(timer);
  },
  /** Does a whole solve in real time: turns and what the sensor says, both at their recorded times. `pace` 2 is twice as fast. */
  async perform(moves: [move: string, time: number][], held: (Rotation & { time: number })[], pace = 1): Promise<void> {
    const all = [...moves.map(([move, time]) => ({ time, run: () => pretend.turn(move) })), ...held.map((h) => ({ time: h.time, run: () => pretend.hands(h) }))].sort((a, b) => a.time - b.time);
    const start = performance.now();
    const clock = link.clock;
    for (const { time, run } of all) {
      const wait = start + time / pace - performance.now();
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      // The cube's own clock says exactly when.
      link.clock = () => 5_000_000 + start + time / pace;
      run();
    }
    link.clock = clock;
  },
  /** The sensor says it is held like this, seen from the front. It has to be centered while held straight. */
  hands(rotation: Rotation): void {
    const { axes } = holdFor(top, front);
    link.hold(multiply(multiply(opposite(axes), rotation), axes));
  },
  /** The next scramble for a whole solve, instead of a random one. */
  scramble: null as string[] | null,
  calls: [] as string[],
};

const commands: Record<string, (args: any) => unknown> = {
  cube_scan: ({ onDevice }) => link.scan((d) => onDevice.onmessage(d)),
  cube_stop_scan: () => link.stopScan(),
  cube_connect: ({ address, service, command, state, onEvent }) => link.connect(address, { service, command, state }, (p) => onEvent.onmessage({ type: 'packet', data: Array.from(p) }), () => onEvent.onmessage({ type: 'disconnected' })),
  cube_send: ({ data }) => link.send(Uint8Array.from(data)),
  cube_disconnect: () => link.disconnect(),
  open_bluetooth_settings: () => link.openSettings(),
};

const tables: Record<string, Promise<ArrayBuffer>> = {};
const STORE = 'pretend-desktop';
const saved: { records: Record<string, { kind: string; id: string; value: unknown }>; recordings: Record<string, unknown>; settings: Record<string, unknown>; backup: string | null } =
  JSON.parse(sessionStorage.getItem(STORE) ?? '{"records":{},"recordings":{},"settings":{},"backup":null}');
const keep = () => sessionStorage.setItem(STORE, JSON.stringify(saved));
const desktop: Record<string, (args: any, headers?: any) => unknown> = {
  read_all: () => ({ records: Object.values(saved.records), settings: saved.settings }),
  write_records: ({ changes }) => {
    for (const c of changes) {
      if (c.kind === 'recording') saved.recordings[c.id] = c.value;
      else if (c.value === null) delete saved.records[`${c.kind} ${c.id}`];
      else saved.records[`${c.kind} ${c.id}`] = c;
    }
    keep();
  },
  write_settings: ({ settings }) => { saved.settings = settings; keep(); },
  read_recording: ({ id }) => saved.recordings[id] ?? null,
  tidy_recordings: () => { for (const id of Object.keys(saved.recordings)) if (!saved.records[`solve ${id}`]) delete saved.recordings[id]; keep(); },
  last_backup: () => saved.backup,
  // Only the day of the daily one matters here, and the list never changes. Backups are checked in the real app and on the website.
  back_up: ({ name }) => { if (name.length === 10) saved.backup = name; keep(); },
  list_backups: () => [[0, 56, 9, 12], [1, 42, 19, 40], [2, 31, 20, 5]].map(([days, solves, hour, minute]) => {
    const at = new Date(); at.setDate(at.getDate() - days); at.setHours(hour, minute, 0, 0);
    return { name: [at.getFullYear(), at.getMonth() + 1, at.getDate()].map((n) => String(n).padStart(2, '0')).join('-'), at: at.getTime(), solves };
  }),
  read_backup: () => ({ records: Object.values(saved.records), settings: saved.settings }),
  restore_backup: () => ({ missing: 0 }),
  read_recordings: ({ ids }) => new TextEncoder().encode(ids.map((id: string) => `${saved.recordings[id] ? JSON.stringify(saved.recordings[id]) : ''}\n`).join('')).buffer,
  // Files go nowhere here. What was written can be looked at.
  choose_place: ({ name }) => { page.__file = { name, pieces: [] }; return !page.__cancels; },
  write_file: (piece, headers) => { page.__file.pieces.push(piece); return headers.last === 'yes' ? { name: page.__file.name, folder: 'Downloads', number: 0 } : null; },
  read_table: async ({ name, at }) => (await (tables[name] ??= fetch(`./tables/${name}.tbl`).then((r) => r.arrayBuffer()))).slice(at, at + (1 << 20)),
  write_table: () => {},
  'plugin:window|is_maximized': () => false,
};

// The scramble maker answers with a scramble of the test, when there is one.
const send = Worker.prototype.postMessage as (...all: unknown[]) => void;
Worker.prototype.postMessage = function (this: Worker, ...all: unknown[]) {
  const request = all[0] as { id: number; wanted?: unknown; route?: unknown };
  if (request?.wanted === 'any' && !request.route && pretend.scramble) {
    const moves = pretend.scramble;
    setTimeout(() => this.onmessage?.({ data: { id: request.id, moves } } as MessageEvent));
  } else send.apply(this, all);
};

const page = window as any;
page.__pretend = pretend;
page.__saved = saved;
page.__pretendReady = true;

async function run(command: string, args: any): Promise<unknown> {
  pretend.calls.push(command);
  try {
    return await commands[command](args) ?? null;
  } catch (error) {
    const { kind = 'other', message = String(error) } = error as { kind?: string; message?: string };
    throw { kind, message };
  }
}

if (page.__TAURI_INTERNALS__) {
  // The real app. Its bridge is locked, so this answers the requests it sends to the Rust side about the cube.
  const real = window.fetch;
  window.fetch = async (input, options) => {
    const command = decodeURIComponent(String(input).split('/').pop()!);
    if (!String(input).startsWith('http://ipc.localhost/') || !commands[command]) return real(input, options);
    const args = JSON.parse(typeof options!.body === 'string' ? options!.body : new TextDecoder().decode(options!.body as ArrayBuffer));
    for (const [name, value] of Object.entries(args)) {
      const [, id] = /^__CHANNEL__:(\d+)$/.exec(String(value)) ?? [];
      let index = 0;
      if (id) args[name] = { onmessage: (message: unknown) => page.__TAURI_INTERNALS__.runCallback(Number(id), { message: JSON.parse(JSON.stringify(message)), index: index++ }) };
    }
    const reply = (value: unknown, how: string) => new Response(JSON.stringify(value), { headers: { 'content-type': 'application/json', 'Tauri-Response': how } });
    return run(command, args).then((v) => reply(v, 'ok'), (e) => reply(e, 'error'));
  };
} else {
  let next = 0;
  page.isTauri = true;
  page.__TAURI_INTERNALS__ = {
    metadata: { currentWindow: { label: 'main' }, currentWebview: { windowLabel: 'main', label: 'main' } },
    transformCallback: (callback: unknown) => { const id = ++next; page[`_${id}`] = callback; return id; },
    unregisterCallback: () => {},
    invoke: async (command: string, args: any, options?: { headers?: object }) => (commands[command] ? run(command, args) : await desktop[command]?.(args, options?.headers) ?? null),
  };
}
