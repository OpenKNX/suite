import { DEVICES_ACTIONS } from './actions.mjs';
import { createMcpAccessStore } from '../../../shared/server/mcp/access-store.js';
import { createI18n, DICTS, N_ } from '../../../shared/core/i18n.js';
import devicesEn from '../../i18n/en/devices.js';

export function createMcpPolicy({ store, access = null }) {
  const granted = access ?? createMcpAccessStore();
  const read = () => {
    const r = store?.read();
    if (!r?.ok) throw new Error('settings not readable');
    return r.data;
  };
  const { t } = createI18n('en', { dicts: { en: { ...DICTS.en, ...devicesEn } } });
  granted.register('devices', { label: N_('Gerätemanager'), catalog: DEVICES_ACTIONS, translate: t, legacy: () => { const d = read(); return { allowed: d.mcpAllowed === true, levels: d.mcpLevels }; } });
  return {
    access: granted,
    current() {
      try { read(); } catch { return { enabled: false, allowed: new Set(), actions: {} }; }
      const { active, actions } = granted.current('devices');
      return { enabled: active, allowed: DEVICES_ACTIONS.allowed({ mcpActions: actions }), actions };
    },
  };
}
