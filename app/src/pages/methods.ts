import type { Method } from './pages.ts';

interface About {
  name: string;
  text: string;
  facts: string[];
  /** For the picture of a cube seen from a corner: in which step each sticker of the top and of the other two sides gets solved, row by row. */
  top: number[];
  sides: number[];
  /** Up to this step it's in color while nobody points at it. */
  lit: number;
}

export const ABOUT_METHODS: Record<Method, About> = {
  beginner: {
    name: 'Beginner', text: 'Learn to solve any cube, one piece at a time.', facts: ['7 steps', '6 short algorithms'],
    top: [5, 4, 5, 4, 4, 4, 5, 4, 5], sides: [6, 7, 6, 3, 0, 3, 2, 1, 2], lit: 2,
  },
  cfop: {
    name: 'CFOP', text: 'The fast method that most speedcubers use.', facts: ['4 steps', '119 cases'],
    top: Array(9).fill(3) as number[], sides: [4, 4, 4, 2, 0, 2, 2, 1, 2], lit: 3,
  },
};
