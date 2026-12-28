// Solves as a table for Excel or Google Sheets.

import { caseName } from '../state/recordings.ts';
import { type History, TIMER_PAGES, type TimerPageId } from '../state/history.ts';
import { resultOf } from '../timer/averages.ts';

const COLUMNS = ['Page', 'Session', 'With', 'Solve', 'Date', 'Result', 'Time', 'Penalty', 'Scramble', 'Case', 'Inspection', 'Moves', 'Note'] as const;
const PAGE_NAMES: Record<TimerPageId, string> = { solve: 'Solve', cross: 'Cross', 'x-cross': 'X-Cross', 'xx-cross': 'XX-Cross', f2l: 'F2L', oll: 'OLL', pll: 'PLL' };

/**
 * Text that starts like a formula would run as one, so it gets a ' in front, the usual way to say "this is text".
 * Text that starts with a ' itself gets one more, so that taking one away always gives the original.
 */
export const asText = (text: string) => (/^[\s\p{Cf}]*[=+\-@＝＋－＠]|^['\t\r\n]/u.test(text) ? `'${text}` : text);
const cell = (value: string | number) => {
  const text = typeof value === 'number' ? String(value) : asText(value);
  return /[",;\t\r\n]|^\s|\s$/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};

const two = (n: number) => String(n).padStart(2, '0');
/** The same in every country, and both programs see that it is a date. */
function dateText(at: number): string {
  if (at <= 0) return '';
  const d = new Date(at);
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`;
}
const seconds = (ms: number) => Math.round(ms) / 1000;

/** Of all sessions, or only of the ones with these ids. */
export function toCsv({ sessions, solves }: Pick<History, 'sessions' | 'solves'>, only?: ReadonlySet<string>): string {
  const rows: (string | number)[][] = [[...COLUMNS]];
  const sorted = [...sessions.values()].sort((a, b) => TIMER_PAGES.indexOf(a.page) - TIMER_PAGES.indexOf(b.page) || a.input.localeCompare(b.input) || a.at - b.at);
  for (const { id, page, name, input } of sorted) {
    if (only && !only.has(id)) continue;
    (solves.get(id) ?? []).forEach((s, i) => {
      const result = resultOf(s);
      rows.push([
        PAGE_NAMES[page], name, input === 'keyboard' ? 'Keyboard' : 'Cube', i + 1, dateText(s.at), result < Infinity ? seconds(result) : 'DNF', seconds(s.time),
        // "+2" alone would become the number 2.
        s.penalty === '+2' ? '2 seconds' : s.penalty === 'dnf' ? 'DNF' : '', s.scramble, (s.spot && caseName(s.spot)) || '',
        s.inspection === undefined ? '' : seconds(s.inspection), s.moves ?? '', s.note,
      ]);
    });
  }
  // The mark at the start tells Excel that it is UTF-8. Without it, other alphabets turn into nonsense.
  return `\uFEFF${rows.map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`;
}
