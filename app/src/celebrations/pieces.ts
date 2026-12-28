// Each celebration only says which pieces fly. The player in player.ts draws them all, never longer than about 6 seconds and never in the way
// of a click. The ideas are from public pens on CodePen, named with each one. The code is our own. It comes from design/mockup.html, and the
// numbers and the order of the random ones are the same as there.

import type { CelebrationId } from './names.ts';

export interface Piece {
  /** After how many seconds it starts, and how many it lasts. */
  at?: number;
  life: number;
  /** From where, and how fast, in pixels a second. */
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** How the air slows it down, and how it falls. */
  drag: number;
  g: number;
  /** Its size. */
  s: number;
  shape: 'tile' | 'dot' | 'paper' | 'line' | 'glow' | 'spark' | 'sky' | 'ring' | 'ribbon' | 'cone';
  /** Its color. `c0` is for its first moment, `cc` for later, and `c2` for its other side. */
  c: string;
  c0?: string;
  cc?: string;
  c2?: string;
  /** How fast it spins, and how fast it tumbles. */
  turn?: number;
  tilt?: number;
  /** How long the tail of a line is, in seconds. */
  len?: number;
  /** The tail is dotted. */
  dots?: boolean;
  /** How much smaller it gets. */
  shrink?: number;
  /** It doesn't shine, although the others do. */
  plain?: boolean;
  /** It starts upright. */
  flat?: boolean;
  /** How far a ribbon swings, and where it begins. */
  amp?: number;
  ph?: number;
}

/** The window, the place it starts from with half its width, and the colors. */
export interface Stage {
  W: number;
  H: number;
  x: number;
  y: number;
  w: number;
  accent: string;
  /** The sticker colors, and the same a little lighter for fireworks. White, yellow, red, orange, blue and green. */
  cube: readonly string[];
  fire: readonly string[];
  /** Colors that belong to the celebrations only. */
  own: Record<'rocket' | 'magenta' | 'popper' | 'popperShade', string>;
}

interface Celebration {
  /** Fireworks are made of light: where they overlap, they get brighter. */
  isLight: boolean;
  make: (stage: Stage) => Piece[];
}

const WHITE = 'white';
const FULL = 6.283;
const between = (a: number, b: number) => a + Math.random() * (b - a);
const oneOf = <T>(list: readonly T[]) => list[Math.random() * list.length | 0];
const many = <T>(length: number, make: (i: number) => T) => Array.from({ length }, (_, i) => make(i));
/** Bursts grow with the window. It's 1 at 1100 x 700. */
const grow = (W: number, H: number) => Math.max(0.7, Math.sqrt(W * H / 759000));
/** Speeds in all directions. */
const ball = (n: number, slowest: number, fastest: number) => many(n, (i) => {
  const a = (i + Math.random()) / n * FULL;
  const v = between(slowest, fastest);
  return [Math.cos(a) * v, Math.sin(a) * v] as const;
});
type Spot = readonly [number, number];
/** Places spread over the window, high and low in turn, in any order. */
function spots(n: number, W: number, H: number, lo = 0.13, hi = 0.6): Spot[] {
  const order = [...Array(n).keys()].map((v) => [Math.random(), v]).sort((a, b) => a[0] - b[0]).map((v) => v[1]);
  return order.map((v, i) => [W * (v + 0.5 + between(-0.28, 0.28)) / n, H * (i % 2 ? between(lo, (lo + hi) / 2) : between((lo + hi) / 2, hi))]);
}
/** A rocket goes from the bottom to its place in `T` seconds, slowing down, and then `make` says what bursts there. */
function rocket(H: number, [tx, ty]: Spot, at: number, T: number, c: string, make: (x: number, y: number, at: number) => Piece[], other: Partial<Piece> = {}): Piece[] {
  const x = tx + between(-60, 60);
  const D = ty - H;
  return [{ at, x, y: H, vx: (tx - x) / T, vy: 2 * D / T, g: -2 * D / T / T, drag: 0, life: T, s: 3, shape: 'line', len: 0.16, c, ...other }, ...make(tx, ty, at + T)];
}

/* ===== Firework show, after Sahil Achhava's pen. A small choreography: one, then two, then three, and a row across the whole window at the end =====
   A shell is a ball of stars seen from the front. Stars can change color, drop glitter that hangs in the air, or split into four. */

const placeX = (p: Piece, t: number) => p.x + p.vx * (1 - Math.exp(-p.drag * t)) / p.drag;
const placeY = (p: Piece, t: number) => p.y + p.vy * (1 - Math.exp(-p.drag * t)) / p.drag + p.g * t * t / 2;

type Kind = 'palm' | 'big' | 'ball' | 'cross' | 'ring';
function shell(x: number, y: number, at: number, R: number, kind: Kind, c: string, c2: string, K: number): Piece[] {
  const all: Piece[] = [
    { at, x, y, vx: 0, vy: 0, drag: 1, g: 0, life: 0.75, s: R * 4.5, shape: 'sky', c },
    { at, x, y, vx: 0, vy: 0, drag: 1, g: 0, life: 0.22, s: R * 1.1, shape: 'glow', c: WHITE },
  ];
  const drag = 2.3;
  const star = (vx: number, vy: number, other: Partial<Piece> = {}) => {
    const p: Piece = { at, x, y, vx, vy, drag, g: 75 * K, life: between(1.15, 1.5), s: 3, len: 0.1, shape: 'line', c, ...other };
    all.push(p);
    return p;
  };
  const glitter = (p: Piece, n: number, color: string) => {
    for (let i = 0; i < n; i++) {
      const t = p.life * (0.08 + 0.8 * (i + Math.random()) / n);
      all.push({ at: at + t, x: placeX(p, t), y: placeY(p, t), vx: between(-14, 14), vy: between(-8, 16), drag: 1.5, g: 26 * K, life: between(0.35, 0.95), s: between(1.2, 2.2), shape: 'spark', c: color });
    }
  };
  /** Evenly over a ball, seen from the front. */
  const sphere = (n: number, each: (vx: number, vy: number, i: number) => void) => {
    for (let i = 0; i < n; i++) {
      const z = 1 - 2 * (i + 0.5) / n;
      const a = i * 2.39996 + between(-0.12, 0.12);
      const q = Math.sqrt(1 - z * z) * R * drag * between(0.95, 1.05);
      each(Math.cos(a) * q, Math.sin(a) * q, i);
    }
  };
  if (kind === 'palm') {
    for (let i = 0; i < 14; i++) {
      const a = i / 14 * FULL + between(-0.15, 0.15);
      const v = R * drag * between(0.75, 1.3);
      // The random numbers in the order of the mockup: first the one for `life` here, then the one of the star.
      const other = { s: 4.5, life: between(1.4, 1.75), g: 150 * K };
      glitter(star(Math.cos(a) * v, Math.sin(a) * v - 60 * K, other), 24, c);
    }
  } else if (kind === 'ring') {
    for (let i = 0; i < 34; i++) {
      const a = i / 34 * FULL;
      const u = Math.cos(a) * R * drag;
      const v = Math.sin(a) * R * drag * 0.42;
      star(u * 0.92 - v * 0.4, u * 0.4 + v * 0.92, { cc: c2 });
    }
    sphere(26, (u, v) => star(u * 0.45, v * 0.45, { c: c2, s: 2.4 }));
  } else if (kind === 'cross') {
    sphere(16, (u, v) => {
      const p = star(u, v, { s: 4, life: 0.62 });
      const t = 0.6;
      const X = placeX(p, t);
      const Y = placeY(p, t);
      for (let k = 0; k < 4; k++) {
        const a = k * 1.5708 + 0.785;
        all.push({ at: at + t, x: X, y: Y, vx: Math.cos(a) * 230 * K, vy: Math.sin(a) * 230 * K, drag: 3, g: 90 * K, life: between(0.55, 0.75), s: 2.4, len: 0.1, shape: 'line', c: c2 });
      }
    });
  } else {
    const isBig = kind === 'big';
    sphere(isBig ? 74 : 46, (u, v, i) => {
      const p = star(u, v, { cc: c2 });
      if (i % (isBig ? 3 : 5) === 0) glitter(p, isBig ? 13 : 7, WHITE);
    });
    if (isBig) sphere(24, (u, v) => star(u * 0.42, v * 0.42, { c: c2, s: 2.4 }));
  }
  return all;
}
/** The way up to a shell, with sparks left behind. */
function climb(H: number, x: number, y: number, at: number, T: number, c: string, K: number): Piece[] {
  const D = y - H;
  const p: Piece = { at, x, y: H, vx: 0, vy: 2 * D / T, g: -2 * D / T / T, drag: 0, life: T, s: 3.4, shape: 'line', len: 0.12, c };
  const all = [p];
  for (let i = 0; i < 16; i++) {
    const t = T * (i + Math.random()) / 16;
    all.push({ at: at + t, x: x + between(-2, 2), y: H + p.vy * t + p.g * t * t / 2, vx: between(-10, 10), vy: between(0, 30), drag: 1.5, g: 30 * K, life: between(0.25, 0.6), s: between(1.2, 2), shape: 'spark', c });
  }
  return all;
}

export const PIECES: Record<CelebrationId, Celebration> = {
  tiles: {
    isLight: false,
    make: ({ x, y, w, accent }) => many(80, () => ({
      x: x + between(-w, w), y, vx: between(-1020, 1020), vy: between(-1140, -540), drag: 3, g: 660, life: 1.6, s: between(7, 16), turn: between(-4, 4), shape: 'tile',
      c: Math.random() < 0.25 ? WHITE : accent,
    })),
  },
  // the Confirm button, Aaron Iker
  popper: {
    isLight: false,
    make: ({ x, y, cube, own }) => {
      const [ox, oy] = [x - 70, y + 10];
      return [
        { x: ox, y: oy, vx: 0, vy: 0, drag: 1, g: 0, life: 1.5, s: 46, turn: 0, shape: 'cone', flat: true, c: own.popper, c2: own.popperShade },
        ...many(70, (): Piece => {
          const a = (-52 + between(-24, 24)) * Math.PI / 180;
          const v = between(350, 1500);
          return {
            at: 0.12, x: ox + 16, y: oy - 20, vx: Math.cos(a) * v, vy: Math.sin(a) * v, drag: 2.6, g: 520, life: between(1.2, 1.9), s: between(5, 10), turn: between(-5, 5), tilt: between(5, 12),
            shape: oneOf(['tile', 'dot', 'paper'] as const), c: oneOf(cube),
          };
        }),
      ];
    },
  },
  // tsParticles Confetti Fireworks, Matteo Bruni
  pops: {
    isLight: false,
    make: ({ W, H, cube }) => [0, 1].flatMap((s) => many(8, (i) => {
      const x = W * (s ? between(0.7, 0.9) : between(0.1, 0.3));
      const y = H * between(0.05, 0.55);
      return ball(18, 120, 620).map(([vx, vy]): Piece => ({
        at: i * 0.23 + s * 0.06, x, y, vx, vy, drag: 3.2, g: 260, life: between(0.8, 1.3), s: between(6, 11), turn: between(-5, 5), tilt: between(5, 13), shape: oneOf(['tile', 'dot'] as const), c: oneOf(cube),
      }));
    }).flat()),
  },
  // Confetti Cannon, J Scott Smith
  cannon: {
    isLight: false,
    make: ({ W, H, cube }) => [0, 1].flatMap((s) => many(75, () => {
      const a = (-62 + between(-26, 26)) * Math.PI / 180;
      const v = between(700, 2300);
      return {
        at: s * 0.18, x: s ? W + 10 : -10, y: H * 0.96, vx: Math.cos(a) * v * (s ? -1 : 1), vy: Math.sin(a) * v * 1.15, drag: 2.1, g: 430, life: between(2.1, 2.9), s: between(8, 15), turn: between(-3, 3),
        tilt: between(4, 11), shape: 'paper', c: oneOf(cube),
      };
    })),
  },
  // THE CONFETTI ANIMATION, Hemn Chawroka
  streamers: {
    isLight: false,
    make: ({ W, cube }) => [
      ...many(11, (i): Piece => ({
        at: between(0, 0.7), x: W * (i + 0.5) / 11 + between(-30, 30), y: -20, vx: 0, vy: between(330, 470), drag: 0, g: 0, life: 3, s: between(9, 13), turn: 0, shape: 'ribbon', amp: between(16, 34),
        ph: between(0, FULL), c: oneOf(cube), c2: oneOf(cube),
      })),
      ...many(80, (): Piece => ({
        at: between(0, 1.2), x: between(0, W), y: -15, vx: between(-40, 40), vy: between(220, 430), drag: 0, g: 0, life: 2.6, s: between(6, 10), turn: between(-2, 2), tilt: between(4, 10), shape: 'tile',
        c: oneOf(cube),
      })),
    ],
  },
  // canvas basic - firework - happy new year!, Vo Hai Dang
  rockets: {
    isLight: true,
    make: ({ W, H, fire, own }) => {
      const K = grow(W, H);
      return spots(8, W, H).flatMap((spot, i) => {
        const c = fire[i % 6];
        return rocket(H, spot, i * 0.22, 0.62, own.rocket, (x, y, at) => ball(60, 80 * K, 860 * K).map(([vx, vy]) => ({
          at, x, y, vx, vy, drag: 2.7, g: 90, life: between(0.7, 1.15), s: 4, len: 0.13, shape: 'line', c,
        })), { dots: true });
      });
    },
  },
  // Fireworks, winzex
  willow: {
    isLight: true,
    make: ({ W, H, fire }) => {
      const K = grow(W, H);
      return spots(6, W, H, 0.1, 0.42).flatMap((spot, i) => {
        const c = fire[(i * 2 + 1 + (i > 2 ? 1 : 0)) % 6];
        return rocket(H, spot, i * 0.27, 0.55, c, (x, y, at) => ball(85, 50 * K, 1050 * K).map(([vx, vy]) => ({
          at, x, y, vx, vy: vy - 90 * K, drag: 2.4, g: 400 * K, life: between(1.2, 1.8), s: 2.4, len: 0.26, shape: 'line', c: Math.random() < 0.2 ? WHITE : c,
        })));
      });
    },
  },
  // HTML5 canvas and javascript fireworks tutorial, programking
  sparks: {
    isLight: true,
    make: ({ W, H }) => {
      const K = grow(W, H);
      return spots(14, W, H, 0.1, 0.72).flatMap((spot, i) => {
        const hue = between(0, 360);
        return rocket(H, spot, i * 0.13, 0.42, `hsl(${hue} 100% 65%)`, (x, y, at) => ball(36, 120 * K, 1150 * K).map(([vx, vy]) => ({
          at, x, y, vx, vy, drag: 4, g: 70, life: between(0.45, 0.85), s: 2, len: 0.07, shape: 'line', c: `hsl(${hue + between(-25, 25)} 100% ${between(55, 80)}%)`,
        })));
      });
    },
  },
  // Fireworks Three.js, takashi
  bloom: {
    isLight: true,
    make: ({ W, H, fire }) => {
      const K = grow(W, H);
      return spots(6, W, H, 0.16, 0.6).flatMap((spot, i) => {
        const c = fire[(i * 5 + 2) % 6];
        return rocket(H, spot, i * 0.28, 0.6, WHITE, (x, y, at) => many(90, () => {
          const z = between(-1, 1);
          const a = between(0, FULL);
          const q = Math.sqrt(1 - z * z) * between(620, 740) * K;
          return { at, x, y, vx: Math.cos(a) * q, vy: Math.sin(a) * q, drag: 2.6, g: 60, life: between(1, 1.5), s: 30 * K, shape: 'glow', shrink: 0.6, c };
        }), { shape: 'glow', s: 20 });
      });
    },
  },
  // Anime.js Fireworks canvas demo, Julian Garnier
  bubbles: {
    isLight: true,
    make: ({ W, H, fire }) => [[W * 0.45, H * 0.62, 0], [W * 0.18, H * 0.32, 0.26], [W * 0.8, H * 0.3, 0.5], [W * 0.5, H * 0.22, 0.74], [W * 0.86, H * 0.74, 0.96], [W * 0.14, H * 0.76, 1.1]].flatMap(([x, y, at]): Piece[] => [
      { at, x, y, vx: 0, vy: 0, drag: 1, g: 0, life: 1.1, s: 190, shape: 'ring', c: WHITE },
      ...ball(30, 250, 1000).map(([vx, vy]): Piece => ({ at, x, y, vx, vy, drag: 4.6, g: 0, life: between(1, 1.5), s: between(26, 42), shape: 'dot', shrink: 1, plain: true, c: oneOf(fire) })),
    ]),
  },
  // Pure CSS Fireworks, Eddie Lin
  crackers: {
    isLight: true,
    make: ({ W, H, fire }) => [[0.42, 0.34], [0.16, 0.28], [0.74, 0.2], [0.58, 0.5], [0.88, 0.4], [0.3, 0.56]].flatMap(([u, v], i) => ball(60, 60 * grow(W, H), 1150 * grow(W, H)).map(([vx, vy]): Piece => ({
      at: i * 0.3, x: W * u, y: H * v, vx, vy: vy - 60, drag: 3.4, g: 560, life: between(0.9, 1.3), s: 5, shape: 'dot', c: oneOf(fire), c0: WHITE,
    }))),
  },
  show: {
    isLight: true,
    make: ({ W, H, fire, own }) => {
      const K = grow(W, H);
      const [white, yellow, red, orange, blue, green] = fire;
      const { magenta } = own;
      const all: Piece[] = [];
      const go = (u: number, v: number, at: number, R: number, kind: Kind, c: string, c2: string) => {
        const up = climb(H, W * u, H * v, at, 0.6, c, K);
        all.push(...up, ...shell(W * u, H * v, at + 0.6, R * K, kind, c, c2, K));
      };
      go(0.5, 0.34, 0, 190, 'palm', red, yellow);
      go(0.24, 0.36, 0.85, 205, 'big', green, magenta);
      go(0.76, 0.36, 0.95, 205, 'big', magenta, green);
      go(0.5, 0.3, 1.75, 180, 'cross', yellow, white);
      go(0.17, 0.44, 1.9, 150, 'ring', blue, white);
      go(0.83, 0.44, 2, 150, 'ring', orange, yellow);
      // The row: an arc from edge to edge, the middle first.
      [[red, yellow], [blue, white], [red, white], [white, blue], [magenta, white], [green, yellow], [yellow, orange], [red, white], [blue, magenta]].forEach(([c, c2], i) => {
        const d = Math.abs(i - 4);
        go((i + 0.5) / 9, 0.24 + d * d * 0.017, 2.95 + d * 0.07, 118 - d * 7, i === 4 ? 'big' : 'ball', c, c2);
      });
      return all;
    },
  },
};
