// Writing the file that csTimer saves itself, so that it can import it. See csTimer.ts for the format.

import type { Session, Solve } from '../state/history.ts';

/** csTimer keeps names the way they are written in a web page. */
export const toPageText = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('\u00a0', '&nbsp;');

/** What csTimer lists next to a session: how many solves, how many of those DNF, and the mean of the rest in ms. */
function about(solves: readonly Solve[]): [number, number, number] {
  const finished = solves.filter((s) => s.penalty !== 'dnf').map((s) => s.time + (s.penalty === '+2' ? 2000 : 0));
  return [solves.length, solves.length - finished.length, finished.length ? Math.round(finished.reduce((a, b) => a + b, 0) / finished.length) : -1];
}

export function toCsTimer(sessions: readonly { session: Pick<Session, 'name'>; solves: readonly Solve[] }[]): string {
  const lists = sessions.map(({ solves }, i) => [`session${i + 1}`, solves.map(({ time, penalty, scramble, note, at }) =>
    // In seconds. csTimer's own are whole ones, and it takes others just as well, so nothing gets lost on the way there and back.
    [[penalty === 'dnf' ? -1 : penalty === '+2' ? 2000 : 0, time], scramble, note, at / 1000])] as const);
  const data = sessions.map(({ session, solves }, i) => [i + 1, {
    name: toPageText(session.name), opt: {}, rank: i + 1, stat: about(solves), date: [solves[0]?.at, solves.at(-1)?.at].map((at) => (at ?? 0) / 1000),
  }] as const);
  // Without the number of sessions csTimer only takes the first 15.
  return JSON.stringify({ ...Object.fromEntries(lists), properties: { session: 1, sessionN: sessions.length, sessionData: JSON.stringify(Object.fromEntries(data)) } });
}
