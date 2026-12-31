import type { ReactNode } from 'react';

const WORDS: [word: string, about: string][] = [
  ['Other grips', 'A thumb at the bottom or on the back, picked up the same way.'],
  ['Regrip', 'Letting go for a moment to hold the cube another way.'],
  ['B turn', 'A turn of the back. Slower and easier to get wrong.'],
  ['Slow turns', 'Half turns of the front or back.'],
  ['Bars', 'How easy it is to turn, next to the others here.'],
  ['Hard to see', 'Harder to plan than most with as many moves.'],
];

/** What the words on the Cross page mean, next to the shortcuts. */
export function CrossWords() {
  return (
    <>
      <h3>Words on this page</h3>
      <div className="grips">
        <figure><Hands /><figcaption><b>Home grip</b>Both thumbs in front</figcaption></figure>
        <figure><Hands isOnTop /><figcaption><b>Right thumb on top</b>Left hand in home grip</figcaption></figure>
      </div>
      <dl>{WORDS.map(([word, about]) => [<dt key={word}>{word}</dt>, <dd key={about}>{about}</dd>])}</dl>
    </>
  );
}

const Mirrored = ({ children }: { children: ReactNode }) => <g transform="matrix(-1 0 0 1 140 0)">{children}</g>;
const Palm = () => <path d="M92 42c10-7 22-4 27 6 6 12 9 26 13 44h-27c-4-8-9-12-13-17z" className="skin" />;
const Thumb = ({ x, y, angle }: { x: number; y: number; angle: number }) => (
  <g transform={`translate(${x} ${y}) rotate(${angle})`}>
    <rect x="0" y="-7.5" width="38" height="15" rx="7.5" className="skin" />
    <path d="M3.5-3.8h6.5a3.8 3.8 0 0 1 0 7.6H3.5a3 3 0 0 1-1-1.5v-4.6a3 3 0 0 1 1-1.5z" className="nail" />
  </g>
);

/** Two hands with a cube, only as far as it's needed to see where the thumbs are. */
function Hands({ isOnTop = false }: { /** The right thumb. */ isOnTop?: boolean }) {
  return (
    <svg viewBox="0 0 140 92" className="two-hands" aria-hidden="true">
      <Mirrored><Palm /></Mirrored>
      {isOnTop ? <path d="M92 32c9-9 22-7 28 3 7 13 9 34 12 57h-25c-3-10-10-16-15-22z" className="skin" /> : <Palm />}
      <path d="M46 34h48l-8-13H54z" className="side top" /><path d="M46 34h48v48H46z" className="side" />
      <path d="M62 34v48M78 34v48M46 50h48M46 66h48M56.7 21 62 34M83.3 21 78 34M50 27.5h40" className="grid" />
      <Mirrored><Thumb x={76} y={54} angle={22} /></Mirrored>
      {isOnTop ? <Thumb x={74} y={25} angle={12} /> : <Thumb x={76} y={54} angle={22} />}
    </svg>
  );
}
