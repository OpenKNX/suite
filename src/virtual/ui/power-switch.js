import { createPowerSwitch as createSwitch, t } from './bridge/editor-ui.mjs';
import { errorText } from './labels.js';

export function createPowerSwitch({ api, store, notify }) {
  let destroyed = false;
  const power = createSwitch({
    label: t('Virtual'), titleOn: () => t('Virtual ausschalten'), titleOff: () => t('Virtual einschalten'),
    value: () => store.state.enabled,
    set: async (want) => {
      const r = await api.setEnabled(want);
      if (destroyed) return;
      if (typeof r?.enabled === 'boolean') store.state.enabled = r.enabled;
      if (r?.coupling) store.state.coupling = r.coupling;
    },
    onError: (e) => notify.setStatus(errorText(e), true),
  });
  const off = store.on((ev) => { if (ev.kind === 'enabled' || ev.kind === 'load') power.update(); });

  return {
    element: power.element,
    update: power.update,
    destroy() { destroyed = true; off(); power.destroy(); },
  };
}
