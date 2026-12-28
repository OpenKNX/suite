import { contextBridge, ipcRenderer } from 'electron';
import { NETWORK_CHANNELS } from './network-bridge.mjs';
import '../../shared/desktop-kit/theme-preload.mjs';

try {
  contextBridge.exposeInMainWorld('openknxNetwork', Object.freeze({
    get: () => ipcRenderer.invoke(NETWORK_CHANNELS.get),
    apply: (value) => ipcRenderer.invoke(NETWORK_CHANNELS.apply, value),
  }));
} catch { }
