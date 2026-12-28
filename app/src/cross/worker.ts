// Everything heavy for the Cross page, away from the window: checking, building and using the tables.
import { fairPick } from '../scramble/makeScramble.ts';
import { findPosition, type FoundCross, type WantedCross } from './findPosition.ts';
import { CrossSolver } from './solver.ts';
import type { TableName, Tables } from './tableInfo.ts';
import { buildCross, buildXCross, isIntact } from './tables.ts';

export type CrossRequest =
  | { type: 'use'; id: number; name: TableName; table: ArrayBuffer }
  | { type: 'build'; id: number; name: TableName }
  | { type: 'find'; id: number; wanted: WantedCross };
export type CrossReply =
  | { type: 'progress'; id: number; part: number }
  /** `value` is whether the table was fine, the table that was built, or the position that was found. */
  | { type: 'done'; id: number; value: boolean | ArrayBuffer | FoundCross }
  | { type: 'failed'; id: number; problem: string };

const tables: Partial<Tables> = {};
let solver: CrossSolver | null = null;
const reply = (message: CrossReply, move: Transferable[] = []) => postMessage(message, { transfer: move });

function keep(name: TableName, table: Uint8Array<ArrayBuffer>): void {
  tables[name] = table;
  const { cross, xcross } = tables;
  if (cross && xcross) solver = new CrossSolver({ cross, xcross });
}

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
  } else {
    if (!solver) throw new Error('The tables are not ready.');
    reply({ type: 'done', id, value: findPosition(solver, request.wanted, fairPick) });
  }
}

addEventListener('message', ({ data }: MessageEvent<CrossRequest>) => {
  work(data).catch((error: unknown) => reply({ type: 'failed', id: data.id, problem: error instanceof Error ? error.message : String(error) }));
});
