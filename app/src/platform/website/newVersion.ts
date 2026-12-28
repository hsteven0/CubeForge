// Notices when a newer version of the website is online. It compares the names of the files the start page asks for: they change
// with every change in the code.

/** How often to look while the page is open, and how soon again after coming back to it, in ms. */
const EVERY = 30 * 60_000;
const NOT_SOONER = 5 * 60_000;

export const filesIn = (page: string): string[] => [...new Set(page.match(/assets\/[\w.-]+/g) ?? [])].sort();
/** The browser adds more of our own files to the page while it runs, so only a file that isn't here yet means something new. */
export const isNew = (online: string[], mine: string[]) => online.some((file) => !mine.includes(file));

export function watchForNewVersion(found: () => void): void {
  const mine = filesIn(document.documentElement.outerHTML);
  let last = Date.now();
  let isFound = false;
  async function look(): Promise<void> {
    if (isFound || document.visibilityState !== 'visible') return;
    last = Date.now();
    try {
      const reply = await fetch('./', { cache: 'no-store' });
      const online = reply.ok ? filesIn(await reply.text()) : [];
      // Anything else than our own start page, like a login page of a hotel, doesn't count.
      if (!isNew(online, mine)) return;
      isFound = true;
      found();
    } catch { /* No internet. It works without. */ }
  }
  // While developing the files have no such names.
  if (!mine.length) return;
  setInterval(() => void look(), EVERY);
  document.addEventListener('visibilitychange', () => { if (Date.now() - last > NOT_SOONER) void look(); });
  // For the checks, which can't wait that long.
  window.addEventListener('cubeforge-look', () => void look());
}
