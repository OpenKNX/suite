import { createContextMenu } from './context-menu.js';
import { t } from './i18n.js';

function menuItems(windows) {
  if (!windows.length) return [{ action: 'open', icon: 'arrow-right', label: t('Öffnen') }];
  return [
    ...windows.map(({ id, title }) => ({ action: `show:${id}`, icon: 'window-maximize', label: title, title })),
    { separator: true },
    { action: 'another', icon: 'card-multiple-outline', label: t('Weiteres Fenster öffnen') },
  ];
}

export function wireStartWindows({ doc = document, bridge = globalThis.openknxWindows } = {}) {
  const tile = doc.querySelector('a.start-tool[href="editor/"]');
  if (!bridge || !tile) return null;
  const menu = createContextMenu();
  const ac = new AbortController();
  let request = 0;
  const pick = (action) => {
    const call = action === 'open' ? () => bridge.startEditor() : action === 'another' ? () => bridge.openEditor() : () => bridge.showEditor(Number(action.slice('show:'.length)));
    new Promise((resolve) => { resolve(call()); }).catch(() => {});
  };
  tile.addEventListener('contextmenu', async (e) => {
    e.preventDefault();
    const r = tile.getBoundingClientRect();
    const [x, y] = e.clientX || e.clientY ? [e.clientX, e.clientY] : [r.left, r.bottom];
    const mine = ++request;
    menu.close();
    let answer;
    try { answer = await bridge.listEditors(); } catch { return; }
    if (mine !== request || ac.signal.aborted || !Array.isArray(answer?.windows)) return;
    menu.open(menuItems(answer.windows), x, y, pick, { target: tile, extras: false });
  }, { signal: ac.signal });
  return { destroy() { ac.abort(); menu.destroy(); } };
}
