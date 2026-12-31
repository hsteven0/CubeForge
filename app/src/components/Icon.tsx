const PATHS = {
  pen: 'M11.3 1.7a1.5 1.5 0 012.1 0l.9.9a1.5 1.5 0 010 2.1L13 6 10 3zM9 4l3 3-6.8 6.8L1.5 14.5l.7-3.7z',
  keyboard: 'M1 4h14v9H1zm2 2v1.5h1.5V6zm3 0v1.5h1.5V6zm3 0v1.5h1.5V6zm3 0v1.5h1V6zM4 9.5V11h8V9.5z',
  play: 'M4 2l10 6-10 6z',
  pause: 'M3 2h4v12H3zM9 2h4v12H9z',
  back: 'M12 2L4 8l8 6z',
  again: 'M8 1.2v2.1a5.3 5.3 0 1 1-5 3.5l1.7.6A3.5 3.5 0 1 0 8 5.1v2.1L3.9 4.2z',
  forward: 'M4 2l8 6-8 6z',
  rewind: 'M2 2h2.5v12H2zM14 2L6 8l8 6z',
  eye: 'M8 3C4 3 1.5 6 .8 8c.7 2 3.2 5 7.2 5s6.5-3 7.2-5C14.5 6 12 3 8 3zm0 8a3 3 0 110-6 3 3 0 010 6z',
  settings: 'M2 3h6v2H2zM11 3h3v2h-3zM8.5 1.5h2v5h-2zM2 7h2v2H2zM7 7h7v2H7zM4.5 5.5h2v5h-2zM2 11h7v2H2zM12 11h2v2h-2zM9.5 9.5h2v5h-2z',
  folder: 'M1 3.5A1.5 1.5 0 0 1 2.5 2h3.3l1.7 2h6A1.5 1.5 0 0 1 15 5.5v7a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 1 12.5z',
  copy: 'M6 1.5h6A2.5 2.5 0 0 1 14.5 4v6H13V4a1 1 0 0 0-1-1H6zM3.5 4.5h6A2 2 0 0 1 11.5 6.5v6a2 2 0 0 1-2 2h-6a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2zM3.5 6a.5.5 0 0 0-.5.5v6a.5.5 0 0 0 .5.5h6a.5.5 0 0 0 .5-.5v-6a.5.5 0 0 0-.5-.5z',
  done: 'M2.5 8.5 6.3 12.2 13.5 4.2',
  thumb: 'M6.4 7 8.2 2.2C8.4 1.5 9 1.2 9.6 1.4c.9.3 1.3 1.1 1.1 2L10.2 6h2.7c1 0 1.7.9 1.5 1.9l-1 4.7c-.2.8-.9 1.4-1.7 1.4H6.4zM1.5 7h3v7h-3z',
  question: 'M8 1a7 7 0 100 14A7 7 0 008 1zm1 11.5H7v-2h2zm.9-4.7c-.7.5-.9.8-.9 1.5H7c0-1.5.5-2.2 1.4-2.9.6-.4.8-.7.8-1.2 0-.6-.5-1-1.2-1s-1.2.5-1.3 1.2l-1.9-.3C5 3.4 6.2 2.5 8 2.5c1.9 0 3.2 1 3.2 2.6 0 1.2-.6 2-1.3 2.7z',
};

export function Icon({ name, size = 16 }: { name: keyof typeof PATHS; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      {name === 'done'
        ? <path d={PATHS.done} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        : <path d={PATHS[name]} fillRule={name === 'keyboard' ? 'evenodd' : undefined} />}
    </svg>
  );
}

/** Nine stickers, 1 for a lit one. */
export function PatternIcon({ pattern, size = 26 }: { pattern: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 26 26" aria-hidden="true">
      {[...pattern].map((c, i) => (
        <rect key={i} x={(i % 3) * 9} y={Math.floor(i / 3) * 9} width="8" height="8" rx="2" className={c === '1' ? 'lit' : undefined} fill={c === '1' ? 'var(--lit)' : 'var(--dim)'} />
      ))}
    </svg>
  );
}

/** An arrow going around. */
export function TurnIcon({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 21 21" fill="none" stroke="var(--lit)" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M17.4 12.2a7 7 0 1 1-2-6.7" /><path d="M16.4 1.6v4.6h-4.6" />
    </svg>
  );
}

export function CubeIcon({ large = false }: { large?: boolean }) {
  return (
    <svg width={large ? 56 : 26} height={large ? 58 : 27} viewBox="0 0 26 27" fill={large ? 'currentColor' : 'var(--lit)'} aria-hidden="true">
      <path d="M13 1l11 5.5-11 5.5L2 6.5z" />
      <path d="M1.5 9L12 14.3V26L1.5 20.5z" opacity=".7" />
      <path d="M24.5 9L14 14.3V26l10.5-5.5z" opacity=".45" />
    </svg>
  );
}
