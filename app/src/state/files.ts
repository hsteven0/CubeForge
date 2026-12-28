// Saving files for other programs, on whichever platform this is.

import type { Files } from '../platform/platform.ts';

export let files: Files;
export const startFiles = (platform: Files): void => { files = platform; };
