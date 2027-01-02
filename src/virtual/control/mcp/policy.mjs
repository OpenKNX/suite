import { VIRTUAL_ACTIONS } from './actions.mjs';
import { createMcpAccessStore } from '../../bridge/server-mcp.mjs';
import { createI18n, DICTS, N_ } from '../../bridge/editor-core.mjs';
import virtualEn from '../../i18n/en/virtual.js';

export function createMcpPolicy(control, { access = null } = {}) {
  const store = access ?? createMcpAccessStore();
  const read = () => {
    const r = control.settings();
    if (!r?.persistent) throw new Error('settings not readable');
    return r.settings;
  };
  const { t } = createI18n('en', { dicts: { en: { ...DICTS.en, ...virtualEn } } });
  store.register('virtual', { label: N_('Virtual'), catalog: VIRTUAL_ACTIONS, translate: t, legacy: () => { const s = read(); return { allowed: s.mcpAllowed === true, levels: s.mcpLevels }; } });
  return {
    access: store,
    current() {
      try { read(); } catch { return { enabled: false, allowed: new Set(), actions: {} }; }
      const { active, actions } = store.current('virtual');
      return { enabled: active, allowed: VIRTUAL_ACTIONS.allowed({ mcpActions: actions }), actions };
    },
  };
}
