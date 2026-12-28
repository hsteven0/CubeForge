// Names for files. Sessions can be called anything, and Windows doesn't allow everything.

/** So that the whole path stays short enough for Windows. */
const LONGEST = 100;

/** Without the ending. Signs that are not allowed, and invisible ones that could turn the name around, are left out. */
export function fileName(name: string): string {
  const clean = name.toWellFormed().replace(/[\\/:*?"<>|\p{Cc}\u200e\u200f\u202a-\u202e\u2066-\u2069]/gu, '').replace(/\s+/g, ' ');
  let short = '';
  // Whole letters and emoji, never half of one.
  for (const { segment } of new Intl.Segmenter('en').segment(clean)) {
    if (short.length + segment.length > LONGEST) break;
    short += segment;
  }
  // Windows would leave these out by itself.
  return short.replace(/[. ]+$/, '');
}
