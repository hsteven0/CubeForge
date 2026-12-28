import { type RefObject, useEffect, useRef } from 'react';

/**
 * When a step is over, the button that was pressed is gone, and whoever only uses the keyboard would have to start at the top of the page
 * again. So the keyboard goes on with the last button marked as `data-next`, or with the first one. With `alsoFirst` that counts for the first
 * step too, when something else on the page led to it.
 */
export function useFocusAfter<T extends HTMLElement>(step: unknown, alsoFirst = false): RefObject<T | null> {
  const box = useRef<T>(null);
  const isFirst = useRef(!alsoFirst);
  useEffect(() => {
    if (isFirst.current) {
      isFirst.current = false;
      return;
    }
    if (document.activeElement !== document.body) return;
    const next = [...box.current?.querySelectorAll<HTMLElement>('[data-next]:not(:disabled)') ?? []].at(-1) ?? box.current?.querySelector<HTMLElement>('button:not(:disabled)');
    next?.focus({ preventScroll: true });
  }, [step]);
  return box;
}
