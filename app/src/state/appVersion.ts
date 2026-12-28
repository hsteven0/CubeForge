/** From package.json, the only place it's written. The tests run without it. */
declare const __VERSION__: string | undefined;
export const VERSION = typeof __VERSION__ === 'string' ? __VERSION__ : 'test';
