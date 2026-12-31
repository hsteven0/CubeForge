/** Puts text on the clipboard. It throws when that didn't work. */
export async function copyToClipboard(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
  } catch (error) {
    // Some browsers only have the older way, or allow only that.
    const box = document.createElement('textarea');
    box.value = text;
    box.style.position = 'fixed';
    box.style.opacity = '0';
    const before = document.activeElement;
    document.body.append(box);
    box.select();
    const worked = document.execCommand('copy');
    box.remove();
    if (before instanceof HTMLElement) before.focus({ preventScroll: true });
    if (!worked) throw error;
  }
}
