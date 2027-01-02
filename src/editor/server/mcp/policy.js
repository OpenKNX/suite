import { EDITOR_ACTIONS } from './actions.js';
import { BASICS_ACTIONS, deriveBasics } from './basics-actions.js';
import { BASICS_DEFS } from './basics-defs.js';
import { createMcpAccessStore } from '../../../shared/server/mcp/access-store.js';
import { createI18n, N_ } from '../../../shared/core/i18n.js';

const closed = () => ({ enabled: false, allowed: new Set(), actions: {} });

export function createMcpPolicy({ settings, access = null }) {
  const store = access ?? createMcpAccessStore();
  const read = () => (settings.getSettingsStrict ? settings.getSettingsStrict() : settings.getSettings());
  const { t } = createI18n('en');
  store.register('editor', {
    label: N_('Editor'), catalog: EDITOR_ACTIONS, translate: t,
    legacy: () => { const s = read(); return { allowed: s.mcpAllowed === true, levels: s.mcpLevels }; },
  });
  store.register('basics', {
    label: N_('Allgemein'), catalog: BASICS_ACTIONS, translate: t, tools: () => BASICS_DEFS,
    legacy: () => ({ allowed: false }),
    derive: (data, used) => deriveBasics(data, used, () => ({ allowed: read().mcpAllowed === true })),
  });
  function basics() {
    try { read(); } catch { return new Set(); }
    const { active, actions } = store.current('basics');
    return new Set(active ? BASICS_ACTIONS.names.filter((n) => actions[n]) : []);
  }
  function current(live) {
    try { read(); } catch { return closed(); }
    const { active, actions } = store.current('editor');
    return { enabled: active, allowed: EDITOR_ACTIONS.allowed({ mcpActions: actions }, live), actions };
  }
  return { access: store, current, basics };
}
