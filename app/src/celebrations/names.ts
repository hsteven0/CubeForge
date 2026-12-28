/** What flies after a new best time: from the timer, or across the whole window. In the order of Settings. */
export const CELEBRATIONS = {
  timer: { tiles: 'Cube tiles', popper: 'Party popper' },
  window: {
    pops: 'Side pops', cannon: 'Cannons', streamers: 'Streamers', rockets: 'Rockets', willow: 'Willow', sparks: 'Sparklers', bloom: 'Soft glow', bubbles: 'Bubble pop',
    crackers: 'Firecrackers', show: 'Firework show',
  },
} as const;
export type CelebrationId = keyof typeof CELEBRATIONS.timer | keyof typeof CELEBRATIONS.window;
export const CELEBRATION_IDS = [...Object.keys(CELEBRATIONS.timer), ...Object.keys(CELEBRATIONS.window)] as CelebrationId[];
