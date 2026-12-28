import { createContext } from 'react';
import type { PageId } from './pages.ts';

export type SettingsTab = 'general' | 'appearance' | 'keyboard' | 'data';

/** Goes to another page, from anywhere on one. The settings can open on one of their tabs. */
export const OpenPage = createContext<(page: PageId, tab?: SettingsTab) => void>(() => {});
