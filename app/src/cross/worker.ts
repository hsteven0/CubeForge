// Everything heavy for the Cross page, away from the window: checking, building and using the tables.
import { fairPick } from '../scramble/makeScramble.ts';
import type { Slot } from '../cases/cases.ts';
import type { Pieces } from '../cube/pieces.ts';
import { findList, type FoundList, solveFromHere, type WantedList } from './find.ts';
import type { Solution } from './list.ts';
import { CrossSolver } from './solver.ts';
import type { TableName, Tables } from './tableInfo.ts';
import { buildCross, buildXCross, isIntact } from './tables.ts';

export type CrossRequest =
  | { type: 'use'; id: number; name: TableName; table: ArrayBuffer }
  | { type: 'build'; id: number; name: TableName }
  | { type: 'find'; id: number; wanted: WantedList }
  | { type: 'here'; id: number; position: Pieces; slots: readonly Slot[]; names: string }
  /** Nobody waits for this one any more. */
  | { type: 'drop'; id: number; which: number };
export type CrossReply =
  | { type: 'progress'; id: number; part: number }
  /** `value` is whether the table was fine, the table that was built, or what was found. */
  | { type: 'done'; id: number; value: boolean | ArrayBuffer | FoundList | Solution | null }
  | { type: 'failed'; id: number; problem: string };

const tables: Partial<Tables> = {};
let solver: CrossSolver | null = null;
const reply = (message: CrossReply, move: Transferable[] = []) => postMessage(message, { transfer: move });

function keep(name: TableName, table: Uint8Array<ArrayBuffer>): void {
  tables[name] = table;
  const { cross, xcross } = tables;
  if (cross && xcross) solver = new CrossSolver({ cross, xcross });
}

const dropped = new Set<number>();
/** Lets messages in, so a question about the cube on screen or other options don't have to wait for the next scramble. */
const pause = () => new Promise<void>((done) => {
  const { port1, port2 } = new MessageChannel();
  port1.onmessage = () => { port1.close(); done(); };
  port2.postMessage(null);
});

async function work(request: CrossRequest): Promise<void> {
  const { id } = request;
  if (request.type === 'use') {
    const intact = await isIntact(request.name, request.table);
    if (intact) keep(request.name, new Uint8Array(request.table));
    reply({ type: 'done', id, value: intact });
  } else if (request.type === 'build') {
    const table = request.name === 'cross' ? buildCross() : buildXCross((part) => reply({ type: 'progress', id, part }));
    if (!(await isIntact(request.name, table))) throw new Error('The new table came out wrong.');
    keep(request.name, table);
    const copy = table.slice().buffer;
    reply({ type: 'done', id, value: copy }, [copy]);
  } else if (request.type === 'drop') dropped.add(request.which);
  else {
    if (!solver) throw new Error('The tables are not ready.');
    const both = tables as Tables;
    if (request.type === 'here') return reply({ type: 'done', id, value: solveFromHere(both, solver, request.position, request.slots, request.names) });
    // Several can be on their way when someone clicks through the options quickly.
    await pause();
    const goOn = async () => { await pause(); return !dropped.has(id); };
    const found = dropped.has(id) ? null : await findList(both, solver, request.wanted, fairPick, goOn);
    dropped.delete(id);
    if (!found) throw new Error('Nobody waits for it any more.');
    reply({ type: 'done', id, value: found });
  }
}

addEventListener('message', ({ data }: MessageEvent<CrossRequest>) => {
  work(data).catch((error: unknown) => reply({ type: 'failed', id: data.id, problem: error instanceof Error ? error.message : String(error) }));
});
