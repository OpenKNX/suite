import { el } from '../../shared/ui/dom.js';
import { t } from '../../shared/ui/i18n.js';
import { createTabScroller } from '../../shared/ui/tab-scroller.js';
import { DEVICE_ICON } from '../../shared/ui/device-icon.js';

export const CONSOLE_ICON = 'console';
export const FILES_ICON = 'file-tree-outline';

export const TABS = [
  { key: 'devices', icon: DEVICE_ICON, fixed: false, title: () => t('Geräte'), tip: () => t('Die Geräte, die der OpenKNX Gerätemanager kennt') },
  { key: 'catalog', icon: 'package-variant-closed', fixed: false, title: () => t('Katalog'), tip: () => t('Die OpenKNX-Anwendungen und ihre Releases') },
  { key: 'settings', icon: 'cog-outline', fixed: true, title: () => t('Einstellungen'), tip: () => t('Einstellungen des OpenKNX Gerätemanagers, z. B. der Schlüsselbund für gesicherte KNX-Schnittstellen') },
];

const stateIcon = (def) => (def.state === 'busy' ? 'loading' : def.state === 'error' ? 'alert-outline' : def.icon);
const tipOf = (def) => {
  const base = typeof def.tip === 'function' ? def.tip() : (def.tip ?? def.title);
  return def.stateTip ? `${base} – ${def.stateTip}` : base;
};

export const tabIcon = (key) => TABS.find((d) => d.key === key)?.icon;

export function createDevicesTabs({ host, onOpen = () => {}, onClose = () => {} }) {
  const scroller = createTabScroller(host);
  const extra = [];
  let active = TABS[0].key;

  function tab(def, closable = false) {
    const isActive = def.key === active;
    const title = def.title();
    const b = el('div', `shell-tab${isActive ? ' active' : ''}${def.fixed ? ` is-${def.key}` : ''}`, { role: 'tab', 'aria-selected': String(isActive), title: tipOf(def), 'data-tab': def.key },
      el('span', `shell-tab-icon mdi mdi-${stateIcon(def)}${def.state ? ` is-${def.state}` : ''}`),
      el('span', 'shell-tab-text', { 'data-title': title }, el('span', 'shell-tab-title', { text: title })));
    b.addEventListener('click', () => { select(def.key); onOpen(def.key); });
    if (closable) {
      const x = el('button', 'shell-tab-close', { type: 'button', title: t('Schließen') });
      x.addEventListener('click', (e) => { e.stopPropagation(); onClose(def.key); });
      b.append(x);
      b.addEventListener('mousedown', (e) => { if (e.button === 1) e.preventDefault(); });
      b.addEventListener('auxclick', (e) => { if (e.button !== 1) return; e.preventDefault(); e.stopPropagation(); onClose(def.key); });
    }
    return b;
  }

  function render() {
    const list = [...TABS.filter((d) => !d.fixed).map((d) => tab(d)), ...extra.map((d) => tab({ ...d, title: () => d.title, tip: () => d.tip ?? d.title }, true))];
    list[0]?.classList.add('is-home');
    scroller.render(list, TABS.filter((d) => d.fixed).map((d) => tab(d)));
  }

  const known = (key) => TABS.some((d) => d.key === key) || extra.some((d) => d.key === key);

  function select(key) {
    if (!known(key) || key === active) return;
    active = key;
    const e = extra.find((d) => d.key === key);
    if (e?.state === 'error') { e.state = null; e.stateTip = ''; }
    render();
  }

  render();
  return {
    select, has: known, active: () => active,
    titleOf: (key) => { const d = TABS.find((x) => x.key === key); return d ? d.title() : (extra.find((x) => x.key === key)?.title ?? null); },
    add(def) {
      if (known(def.key)) return;
      extra.push(def);
      render();
    },
    setState(key, state, tip = '') {
      const d = extra.find((x) => x.key === key);
      if (!d || (d.state ?? null) === (state ?? null) && (d.stateTip ?? '') === tip) return;
      d.state = state ?? null;
      d.stateTip = state ? tip : '';
      const node = [...host.querySelectorAll('[data-tab]')].find((n) => n.dataset.tab === key);
      if (!node) return;
      const icon = node.querySelector('.shell-tab-icon');
      if (icon) icon.className = `shell-tab-icon mdi mdi-${stateIcon(d)}${d.state ? ` is-${d.state}` : ''}`;
      node.title = tipOf({ ...d, tip: d.tip ?? d.title });
    },
    retitle(key, title, tip = title) {
      const d = extra.find((x) => x.key === key);
      if (!d || (d.title === title && (d.tip ?? d.title) === tip)) return;
      d.title = title;
      d.tip = tip;
      render();
    },
    remove(key) {
      const i = extra.findIndex((d) => d.key === key);
      if (i < 0) return null;
      extra.splice(i, 1);
      if (active === key) active = TABS[0].key;
      render();
      return active;
    },
    destroy() { scroller.destroy(); },
  };
}
