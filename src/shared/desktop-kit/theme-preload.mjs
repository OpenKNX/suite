import { ipcRenderer } from 'electron';
import { createViewMirror, THEME_KEY, SEASON_KEY, SEASON_HIDDEN_KEY, SEASON_PICKER_KEY, THEME_CHANNELS } from './view-mirror.mjs';

try {
  createViewMirror({
    keys: [THEME_KEY, SEASON_KEY, SEASON_HIDDEN_KEY, SEASON_PICKER_KEY],
    storage: window.localStorage,
    load: () => ipcRenderer.sendSync(THEME_CHANNELS.load),
    send: (entries) => ipcRenderer.send(THEME_CHANNELS.save, entries),
    listen: (type, fn) => window.addEventListener(type, fn),
    every: (fn, ms) => setInterval(fn, ms),
  }).start();
} catch { }
