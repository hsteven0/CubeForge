import { useEffect, useRef, useState } from 'react';
import { Icon } from '../../components/Icon.tsx';
import { copyToClipboard } from '../../platform/clipboard.ts';

/** How long it says what happened, in ms. */
const SAYS = { copied: 1800, failed: 5000 };

/** Copies a text and says whether that worked. */
export function CopyButton({ text }: { text: () => string }) {
  const [said, setSaid] = useState<keyof typeof SAYS | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const say = (what: keyof typeof SAYS) => {
    setSaid(what);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setSaid(null), SAYS[what]);
  };
  return (
    <button className={`copy ${said ?? ''}`} aria-live="polite" onClick={() => copyToClipboard(text()).then(() => say('copied'), () => say('failed'))}>
      <Icon name={said === 'copied' ? 'done' : 'copy'} size={13} />{said === 'copied' ? 'Copied' : said === 'failed' ? 'Copying didn’t work' : 'Copy'}
    </button>
  );
}
