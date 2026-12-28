// Plays the chosen celebration in the colors that are on the page now.

import type { CelebrationId } from '../celebrations/names.ts';
import { playCelebration } from '../celebrations/player.ts';
import { COLORS } from '../cube/colors.ts';
import { sixDigits } from '../cube3d/look.ts';
import { stickerColors } from './appearance.ts';

export function celebrate(id: CelebrationId, from: Element): void {
  const page = document.documentElement;
  const values = getComputedStyle(page);
  const read = (name: string) => sixDigits(values.getPropertyValue(name));
  const stickers = stickerColors();
  const cube = COLORS.map((c) => stickers[c]);
  playCelebration(id, from.getBoundingClientRect(), {
    isLightTheme: page.dataset.theme === 'light',
    accent: read('--accent'),
    cube,
    fire: cube.map((hex) => `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).map((v) => Math.round(v + (255 - v) * 0.22)).join(',')})`),
    own: { rocket: read('--firework-rocket'), magenta: read('--firework-magenta'), popper: read('--popper'), popperShade: read('--popper-shade') },
    inside: read('--popper-inside'), silver: read('--firework-silver'), gold: read('--firework-gold'),
  });
}
