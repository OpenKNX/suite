import { contextBridge, ipcRenderer } from 'electron';
import { FOLDER_CHANNEL } from './folder-channel.mjs';

try {
  contextBridge.exposeInMainWorld('openknxFolder', Object.freeze({
    pick: (current) => ipcRenderer.invoke(FOLDER_CHANNEL, current),
  }));
} catch { }
