import type { Case } from '../../cases/cases.ts';
import type { Filter } from './pageState.ts';

/** Searches names, numbers and both the original and the changed group name. */
export function findCases(
  cases: readonly Case[], search: string, filter: Filter, isKnown: (c: Case) => boolean, nameOf: (group: string) => string,
): Case[] {
  const wanted = search.trim().toLowerCase();
  return cases.filter((c) =>
    (!wanted || `${c.name} ${c.group} ${nameOf(c.group)}`.toLowerCase().includes(wanted))
    && (filter === 'all' || (filter === 'known') === isKnown(c)));
}
