import { contextBridge, ipcRenderer } from 'electron';
import { NETWORK_CHANNELS } from './network-bridge.mjs';
import { WINDOW_CHANNELS } from './window-bridge.mjs';
import { AUTOSTART_CHANNELS } from './autostart-bridge.mjs';
import '../../shared/desktop-kit/theme-preload.mjs';
import '../../shared/desktop-kit/folder-preload.mjs';

try {
  contextBridge.exposeInMainWorld('openknxNetwork', Object.freeze({
    get: () => ipcRenderer.invoke(NETWORK_CHANNELS.get),
    apply: (value) => ipcRenderer.invoke(NETWORK_CHANNELS.apply, value),
  }));
  contextBridge.exposeInMainWorld('openknxWindows', Object.freeze({
    openEditor: () => ipcRenderer.invoke(WINDOW_CHANNELS.openEditor),
    startEditor: () => ipcRenderer.invoke(WINDOW_CHANNELS.startEditor),
    listEditors: () => ipcRenderer.invoke(WINDOW_CHANNELS.listEditors),
    showEditor: (id) => ipcRenderer.invoke(WINDOW_CHANNELS.showEditor, id),
  }));
  contextBridge.exposeInMainWorld('openknxAutostart', Object.freeze({
    get: () => ipcRenderer.invoke(AUTOSTART_CHANNELS.get),
    set: (on) => ipcRenderer.invoke(AUTOSTART_CHANNELS.set, on),
  }));
} catch { }
