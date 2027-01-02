import path from 'node:path';
import { FOLDER_CHANNEL } from './folder-channel.mjs';
import { fromMainFrame } from './main-frame.mjs';

export function createFolderPicker({ dialog, contents, windowOf, isOwnUrl, title, log = () => {} }) {
  const open = new Set();

  const trusted = (event) => contents().some((c) => fromMainFrame(event, c, isOwnUrl));

  return async function pick(event, current) {
    if (!trusted(event)) return null;
    const win = windowOf(event.sender);
    if (!win || open.has(win)) return null;
    open.add(win);
    try {
      const r = await dialog.showOpenDialog(win, {
        title: title(), properties: ['openDirectory', 'createDirectory'],
        ...(typeof current === 'string' && path.isAbsolute(current) ? { defaultPath: current } : {}),
      });
      return (!r.canceled && r.filePaths[0]) || null;
    } catch (e) {
      log(`Ordner auswählen: ${e?.message ?? e}`);
      return null;
    } finally {
      open.delete(win);
    }
  };
}

export function attachFolderPicker({ ipcMain, ...options }) {
  ipcMain.handle(FOLDER_CHANNEL, createFolderPicker(options));
}
