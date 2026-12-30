/** A small mouse with the part that is meant in the accent color. */
export function MouseIcon({ part }: { part: 'left' | 'twice' | 'right' }) {
  return (
    <svg width="44" height="30" viewBox="0 0 44 30" aria-hidden="true" className="mouse-icon">
      <path d="M22 2.5a8 8 0 00-8 8V12h16v-1.5a8 8 0 00-8-8z" className="top" />
      <path d={part === 'right' ? 'M22.8 2.5a8 8 0 017.2 8V12h-7.2z' : 'M21.2 2.5a8 8 0 00-7.2 8V12h7.2z'} className="meant" />
      <rect x="14" y="2.5" width="16" height="25" rx="8" className="line" />
      <path d="M14 12h16M22 2.5V12" className="line" />
      {part === 'twice' && <text x="38" y="10" fontSize="10" fontWeight="750" textAnchor="middle" className="meant">2×</text>}
    </svg>
  );
}
