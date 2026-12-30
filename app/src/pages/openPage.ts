import { createContext } from 'react';
import type { Method, PageId } from './pages.ts';

export type SettingsTab = 'general' | 'appearance' | 'keyboard' | 'data';

/** Goes to another page, from anywhere on one. The settings can open on one of their tabs. */
export const OpenPage = createContext<(page: PageId, tab?: SettingsTab) => void>(() => {});
/** Switches to the other method, on the page where someone was last. */
export const ChooseMethod = createContext<(method: Method) => void>(() => {});
