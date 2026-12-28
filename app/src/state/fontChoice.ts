/** `id` is only there for a font from a file, which the app keeps under that name. */
export interface FontChoice { name: string; id?: string }

export const LONGEST_NAME = 200;
export function readFont(saved: unknown): FontChoice | null {
  if (typeof saved !== 'object' || !saved) return null;
  const { name, id } = saved as { name?: unknown; id?: unknown };
  if (typeof name !== 'string' || !name.trim() || name.length > LONGEST_NAME) return null;
  if (id === undefined) return { name };
  return typeof id === 'string' && /^[0-9a-f]{32}$/.test(id) ? { name, id } : null;
}
