/**
 * What someone typed in an add window and hasn't added yet. It stays when the window is closed by a click
 * outside or Escape, and is only gone after adding, Cancel or closing the app.
 */
const drafts = new Map<string, string>();

export const readDraft = (name: string) => drafts.get(name);

export function keepDraft(name: string, text: string | null): void {
  if (text) drafts.set(name, text);
  else drafts.delete(name);
}
