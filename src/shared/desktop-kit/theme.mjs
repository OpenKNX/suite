import path from 'node:path';
import { createViewStore, attachViewStore } from './view-store.mjs';
import { THEME_KEY, THEME_CHANNELS } from './view-mirror.mjs';

export { THEME_KEY, THEME_CHANNELS };
export const THEME_FILE = 'theme.json';
export const LIGHT_BACKGROUND = '#ffffff';
export const DARK_BACKGROUND = '#313537';

export const themeChoice = (entries) => (entries?.[THEME_KEY] === 'dark' || entries?.[THEME_KEY] === 'light' ? entries[THEME_KEY] : 'auto');

export const windowBackground = (choice, systemDark) => (choice === 'dark' || (choice !== 'light' && systemDark) ? DARK_BACKGROUND : LIGHT_BACKGROUND);

export function attachTheme({ ipcMain, dir, isTrusted, log = () => {} }) {
  const store = createViewStore(path.join(dir, THEME_FILE), { log });
  attachViewStore({ ipcMain, store, isTrusted, log, channels: THEME_CHANNELS });
  return { background: (systemDark) => windowBackground(themeChoice(store.entries()), systemDark) };
}
