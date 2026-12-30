import type { CSSProperties } from 'react';
import { ABOUT_METHODS } from '../pages/methods.ts';
import type { Method } from '../pages/pages.ts';

type Point = readonly [x: number, y: number];
/** Half the width of a sticker on screen, half the height of one on top, and the height of one on a side. */
const [WIDE, FLAT, HIGH] = [17.3, 10, 20];
const GAP = 0.07;
/** Where each side begins, and which way its rows and columns go. */
const SIDES: readonly (readonly [from: Point, column: Point, row: Point])[] = [
  [[60, 4], [WIDE, FLAT], [-WIDE, FLAT]],
  [[60 - 3 * WIDE, 4 + 3 * FLAT], [WIDE, FLAT], [0, HIGH]],
  [[60, 4 + 6 * FLAT], [WIDE, -FLAT], [0, HIGH]],
];

function outline(side: number, i: number): string {
  const [from, column, row] = SIDES[side];
  const [x, y] = [i % 3, Math.floor(i / 3)];
  const at = (a: number, b: number) => [0, 1].map((k) => (from[k] + column[k] * a + row[k] * b).toFixed(1)).join();
  return `M${at(x + GAP, y + GAP)}L${at(x + 1 - GAP, y + GAP)}L${at(x + 1 - GAP, y + 1 - GAP)}L${at(x + GAP, y + 1 - GAP)}Z`;
}

/** A cube seen from a corner. In color, it fills up in the order of the method's steps when someone points at the card around it. */
export function MethodCube({ method, size, inColor = false }: { method: Method; size: number; inColor?: boolean }) {
  const { top, sides, lit } = ABOUT_METHODS[method];
  return (
    <svg className={`method-cube ${inColor ? 'in-color' : ''}`} width={size} height={Math.floor(size * 1.07)} viewBox="6 2 108 126" aria-hidden="true">
      {[top, sides, sides].flatMap((steps, side) => steps.map((step, i) => (
        // The center on top is always there.
        <path key={`${side} ${i}`} d={outline(side, i)} className={`side-${side} ${step > lit && !(side === 0 && i === 4) ? 'later' : ''}`} style={{ '--step': step } as CSSProperties} />
      )))}
    </svg>
  );
}
