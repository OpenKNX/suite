
export const WINDOW_CHANNELS = Object.freeze({
  openEditor: 'suite-window:open-editor', startEditor: 'suite-window:start-editor', listEditors: 'suite-window:list-editors', showEditor: 'suite-window:show-editor',
});

export function createWindowBridge({ trusted, blocked = () => false, openEditor, startEditor, listEditors, showEditor, log = () => {} }) {
  function guarded(event, what, run) {
    if (!trusted(event)) return { error: 'forbidden' };
    if (blocked()) return { error: 'busy' };
    try { return run(); } catch (e) {
      log(`${what}: ${e?.message ?? e}`);
      return { error: 'failed' };
    }
  }
  return {
    async openEditor(event) { return guarded(event, 'Weiteres Editor-Fenster', () => { openEditor(); return { ok: true }; }); },
    async startEditor(event) { return guarded(event, 'Editor-Fenster öffnen', () => { startEditor(); return { ok: true }; }); },
    async listEditors(event) { return guarded(event, 'Liste der Editor-Fenster', () => ({ windows: listEditors() })); },
    async showEditor(event, id) {
      return guarded(event, 'Editor-Fenster nach vorn holen', () => {
        if (!Number.isInteger(id)) return { error: 'invalid' };
        return showEditor(id) ? { ok: true } : { error: 'gone' };
      });
    },
  };
}
