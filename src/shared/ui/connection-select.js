import { el } from './dom.js';
import { t } from './i18n.js';
import { createToolMenu } from './tool-menu.js';
import { isTunnel, routingInterfaces, isRouterTunnel, routingSecuredBySearch, KNXIP_MULTICAST, FAMILY, CONNECTION_AUTO } from '../core/knxip.js';
import { SECURE_BADGE_CLS } from './secure-shield.js';

const AUTO_ICON = 'radar';
const MANUAL_ICON = 'pencil-box-outline';
export const MANUAL_OFF_ICON = 'pencil-off-outline';
const CLOUD_ICON = 'cloud-outline';
const CLOUD_OFF_ICON = 'cloud-off-outline';
const CLOUD_BUSY_ICON = 'cloud-sync-outline';
export const isCloud = (key) => String(key).startsWith('cloud:');
export const linkIcons = (key) => (isCloud(key) ? [CLOUD_ICON, CLOUD_BUSY_ICON, CLOUD_OFF_ICON] : ['lan-connect', 'lan-pending', 'lan-disconnect']);
export const offIcon = (key) => (isCloud(key) ? CLOUD_OFF_ICON : key.startsWith('routing:') ? 'lan-disconnect' : MANUAL_OFF_ICON);
const AUTOMATIC_ICON = 'auto-fix';
const tunnelIcon = (d) => (d.connection || d.manual ? (d.unreachable ? MANUAL_OFF_ICON : MANUAL_ICON) : AUTO_ICON);

const securedFamily = (d, id) => (d?.secured ?? []).some((f) => f.id === id && f.version > 0);
export const tunnelSecure = (d) => securedFamily(d, FAMILY.TUNNELLING);
export const secureText = (kind) => (kind === 'tunnel' ? t('Gesicherter Tunnel (KNX IP Secure)') : kind === 'routing' ? t('Gesichertes Routing (Backbone verschlüsselt)') : '');
export const secureRow = (row, o) => (o?.secure ? { ...row, iconCls: SECURE_BADGE_CLS, title: row.title ? `${row.title} – ${secureText(o.secure)}` : secureText(o.secure) } : row);

const tunnelLabel = (d, name, nat) => `${name} (${d.control.ip}:${d.control.port} ${d.connection?.protocol === 'tcp' ? 'Tcp' : 'Udp'}${d.individualAddress ? ` - ${d.individualAddress}` : ''}) ${nat ? t('(Tunnel, NAT)') : t('(Tunnel)')}`;

export function connectionOptions(result, { multicast = null, cloud = null } = {}) {
  const devices = (result?.devices ?? []).filter((d) => d.control);
  const keyOf = (d) => `tunnel:${d.control.ip}:${d.control.port}`;
  const auto = devices.filter((d) => isTunnel(d) && !d.manual).map((d) => ({
    id: keyOf(d), key: keyOf(d), label: tunnelLabel(d, d.name || d.control.ip, false), name: d.name || d.control.ip, icon: AUTO_ICON, own: false, ...(isRouterTunnel(result, keyOf(d)) && { router: true }), ...(tunnelSecure(d) && { secure: 'tunnel' }),
  }));
  const remote = (cloud ?? []).map((c) => ({
    id: c.key, key: c.key, label: `${c.name || plainKey(c.key)}${c.individualAddress ? ` (${c.individualAddress})` : ''} ${t('(Tunnel, Cloud)')}`, name: c.name || plainKey(c.key), icon: CLOUD_ICON, own: false, secure: 'tunnel',
  }));
  const routing = routingInterfaces(result).map((i) => ({
    id: `routing:${i.name}`, key: `routing:${i.name}`, label: `${i.name} (${multicast || KNXIP_MULTICAST}) ${t('(Routing)')}`, name: i.name, icon: AUTO_ICON, own: false, ...(routingSecuredBySearch(result, i) && { secure: 'routing' }),
  }));
  const own = devices.filter((d) => d.connection || d.manual).map((d) => {
    const name = d.connection?.name || d.name || d.control.ip;
    return { id: `own:${keyOf(d)}`, key: keyOf(d), label: tunnelLabel(d, name, d.connection?.nat), name, icon: tunnelIcon({ connection: true, unreachable: d.unreachable }), own: true, ...(isRouterTunnel(result, keyOf(d)) && { router: true }), ...(tunnelSecure(d) && { secure: 'tunnel' }) };
  });
  return [...auto, ...remote, ...routing, ...own];
}

const MANAGE = '__manage';
const AUTOMATIC = '__auto';
export const LIVE_POLL_MS = 500;

export function createLivePoll(fetch, delay) {
  let timer = null;
  let alive = true;
  let busy = false;
  let again = false;
  async function tick() {
    clearTimeout(timer); timer = null;
    if (!alive) return;
    if (busy) { again = true; return; }
    busy = true;
    try { await fetch(); } finally { busy = false; }
    if (!alive) return;
    if (again) { again = false; tick(); return; }
    timer = setTimeout(tick, delay());
  }
  return { start: tick, now: tick, stop() { alive = false; clearTimeout(timer); timer = null; } };
}
export const plainKey = (k) => String(k).replace(/^(tunnel|routing|cloud):/, '');

export function withDeviceNames(options, deviceNames, ownKey = null) {
  return options.map((o) => (o.own && o.key !== ownKey && deviceNames.has(o.key) && !options.some((x) => !x.own && x.key === o.key) ? { ...o, name: deviceNames.get(o.key) } : o));
}

export function createConnectionSelect(host, { api, pollMs = 3000, livePollMs = LIVE_POLL_MS, onManage = null, onError = null, separator = true } = {}) {
  let alive = true;
  let epoch = 0;
  const blank = () => ({ active: null, chosen: null, auto: false, automatic: false, unreachable: false, bound: null, options: [], ownPick: false, link: 'idle', busmonitorKey: null });
  let state = { active: null, chosen: null, auto: false, automatic: false, unreachable: false, bound: null, options: [], ownPick: false, link: 'idle', busmonitorKey: null };
  const names = new Map();
  const deviceNames = new Map();
  const nameOf = (key) => withDeviceNames(state.options, deviceNames, state.ownPick ? state.chosen : null).find((o) => o.key === key)?.name ?? names.get(key) ?? plainKey(key);
  const menu = createToolMenu();
  const icon = el('span', 'mdi conn-ic', { 'aria-hidden': 'true' });
  const label = el('span', 'ui-sel-text');
  const button = el('div', 'ui-sel tool-select conn-sel', { id: 'connection-select', role: 'combobox', tabindex: '0', 'aria-haspopup': 'menu', 'aria-expanded': 'false' },
    el('span', 'ui-sel-body', {}, icon, label));
  host.replaceChildren(...(separator ? [el('span', 'tool-sep', { 'aria-hidden': 'true' })] : []), button);
  host.hidden = false;

  function entries() {
    const list = withDeviceNames(state.options, deviceNames, state.ownPick ? state.chosen : null).map((o) => (state.auto && !o.own && o.key === state.active ? { ...o, label: t('{name} – automatisch', { name: o.label }) } : o));
    const a = state.chosen;
    if (a && !state.options.some((o) => o.key === a)) {
      const text = t('{name} (nicht verfügbar)', { name: names.get(a) ?? plainKey(a) });
      list.push({ id: `own:${a}`, key: a, label: text, name: text, icon: offIcon(a), own: true, ...(isCloud(a) && { secure: 'tunnel' }) });
    }
    return list;
  }
  function selectedEntry() {
    const same = entries().filter((o) => o.key === state.active);
    if (!same.length && state.automatic && state.active) { const name = nameOf(state.active); return { id: state.active, key: state.active, label: name, name, icon: AUTO_ICON, own: false }; }
    return same.find((o) => o.own === state.ownPick) ?? same[0] ?? null;
  }
  function shownEntry() {
    const key = state.bound && state.bound !== state.active ? state.bound : null;
    if (!key) return selectedEntry();
    const same = entries().filter((o) => o.key === key);
    const name = nameOf(key);
    return same.find((o) => o.own === state.ownPick) ?? same[0] ?? { id: key, key, label: name, name, icon: AUTO_ICON, own: false };
  }
  function menuItems() {
    const list = entries();
    const found = list.filter((o) => !o.own);
    const own = list.filter((o) => o.own);
    const row = (o) => secureRow(state.busmonitorKey && o.key === state.busmonitorKey && !String(o.key).startsWith('routing:')
      ? { kind: o.id, label: t('{name} (Busmonitor)', { name: o.label }), icon: o.icon, title: t('Die Schnittstelle ist im Busmonitor-Modus.') }
      : { kind: o.id, label: o.label, icon: o.icon }, o);
    const manage = onManage ? [{ separator: true }, { kind: MANAGE, label: t('Verbindungen verwalten …'), icon: 'cog-outline' }] : [];
    const automatic = [{ kind: AUTOMATIC, label: t('Automatisch'), icon: AUTOMATIC_ICON }, ...(list.length ? [{ separator: true }] : [])];
    return [...automatic, ...found.map(row), ...(found.length && own.length ? [{ separator: true }] : []), ...own.map(row), ...manage];
  }

  const checkedId = () => (state.automatic ? AUTOMATIC : selectedEntry()?.id ?? null);

  function linkState(cur, boundShown, unreach) {
    if (!cur) return 'none';
    if (boundShown) return 'busy';
    if (unreach) return 'err';
    if (state.link === 'error') return 'err';
    if ((state.auto && state.chosen) || cur.icon === MANUAL_OFF_ICON || cur.icon === 'lan-disconnect') return 'err';
    return state.link === 'busy' ? 'busy' : state.link === 'open' ? 'on' : 'idle';
  }
  function apply() {
    const cur = shownEntry();
    const boundShown = !!cur && !!state.bound && cur.key === state.bound && state.bound !== state.active;
    const unreach = !!cur && !boundShown && state.unreachable && (cur.key === state.chosen || (state.automatic && cur.key === state.active));
    const st = linkState(cur, boundShown, unreach);
    const secure = cur ? (cur.secure ?? state.options.find((o) => o.key === cur.key && o.secure)?.secure ?? null) : null;
    const [on, busy, off] = linkIcons(cur?.key);
    icon.className = `mdi mdi-${st === 'busy' ? busy : st === 'on' || st === 'idle' ? on : off} conn-ic${secure ? ` ${SECURE_BADGE_CLS}` : ''}`;
    const sec = secure ? ` – ${secureText(secure)}` : '';
    const automatic = state.automatic;
    const autoKey = boundShown ? cur.key : (state.active ?? null);
    label.textContent = automatic ? (cur && autoKey && st !== 'idle' ? t('Automatisch ({name})', { name: nameOf(autoKey) }) : t('Automatisch')) : !cur ? t('Keine Verbindung') : unreach || boundShown ? nameOf(cur.key) : cur.name;
    button.classList.remove('st-on', 'st-busy', 'st-idle', 'st-err', 'is-none');
    button.classList.add(st === 'none' ? 'is-none' : `st-${st}`);
    button.classList.toggle('is-auto', !!cur && state.auto && !state.automatic && !boundShown);
    button.classList.toggle('is-unreachable', unreach);
    const stText = { on: t('verbunden'), busy: t('verbunden – in Benutzung'), idle: t('nicht verbunden'), err: t('gestört') }[st];
    const plain = cur ? (state.options.find((o) => o.id === cur.id)?.label ?? cur.label) : '';
    if (unreach && automatic) { button.title = t('Automatisch – genutzt: {name} – zurzeit nicht erreichbar. Sie bleibt; erst nach längerer Zeit ohne Antwort nimmt die Automatik eine andere.', { name: nameOf(cur.key) }) + sec; return; }
    if (unreach && isCloud(cur.key)) { button.title = t('Gewählte Verbindung über die KNX Cloud: {name} – das Gerät steht nicht mehr im Projekt. Bitte eine andere Verbindung wählen.', { name: nameOf(cur.key) }) + sec; return; }
    if (unreach) { button.title = t('Gewählte Verbindung (KNXnet/IP): {name} – zurzeit nicht erreichbar. Die Wahl bleibt; erst nach längerer Zeit ohne Antwort wird eine andere genommen.', { name: nameOf(cur.key) }) + sec; return; }
    if (boundShown) { button.title = t('Ein laufender Auftrag nutzt: {name} – gewählt: {chosen}', { name: nameOf(cur.key), chosen: state.chosen ? nameOf(state.chosen) : (state.active ? nameOf(state.active) : '–') }) + sec; return; }
    if (automatic) {
      if (cur && st === 'idle') { button.title = t('Automatisch – nicht verbunden, die Verbindung wird erst bei Bedarf gewählt.') + sec; return; }
      const base = cur ? t('Automatisch – genutzt: {name}', { name: plain }) : t('Automatisch – noch keine KNXnet/IP-Verbindung gefunden, die Suche läuft weiter.');
      button.title = (stText && cur ? `${base} – ${stText}` : base) + sec;
      return;
    }
    const base = !cur ? t('Noch keine KNXnet/IP-Verbindung gefunden – die Suche läuft weiter.')
      : state.auto && state.chosen ? t('Aktiv genutzte Verbindung (KNXnet/IP): {name} – automatisch, weil „{chosen}“ nicht verfügbar ist', { name: plain, chosen: plainKey(state.chosen) })
        : state.auto ? t('Aktiv genutzte Verbindung (KNXnet/IP): {name} – automatisch gewählt', { name: plain })
          : t('Aktiv genutzte Verbindung (KNXnet/IP): {name}', { name: plain });
    button.title = (stText ? `${base} – ${stText}` : base) + sec;
  }

  function show(s) {
    const options = connectionOptions(s?.result, { multicast: s?.multicast, cloud: s?.cloud });
    for (const o of options) { if (!o.own || !names.has(o.key)) names.set(o.key, o.name); if (!o.own) deviceNames.set(o.key, o.name); }
    state = { ...state, active: s?.active ?? null, chosen: s?.chosen ?? null, auto: !!s?.auto, automatic: !!s?.automatic, unreachable: !!s?.unreachable, bound: s?.tools?.bound ?? null, options, link: s?.link ?? 'idle', busmonitorKey: s?.busmonitorKey ?? null };
    if (alive) { apply(); liveMenu(); }
  }
  async function refresh() {
    const round = epoch;
    try {
      const s = await api.state();
      if (round !== epoch) return;
      show(s);
    } catch { }
  }
  let shownItems = '';
  function liveMenu() {
    if (!menu.isOpen(button)) return;
    const items = menuItems();
    const sig = JSON.stringify(items);
    if (sig === shownItems) return;
    shownItems = sig;
    menu.update({ items, selected: checkedId() });
  }
  const poll = createLivePoll(refresh, () => (menu.isOpen(button) ? livePollMs : pollMs));

  async function pick(id) {
    if (id === MANAGE) { onManage?.(); return; }
    const before = state;
    const round = epoch;
    const automatic = id === AUTOMATIC;
    const key = automatic ? CONNECTION_AUTO : id.replace(/^own:/, '');
    state = automatic ? { ...state, chosen: null, auto: true, automatic: true, unreachable: false }
      : { ...state, active: key, chosen: key, auto: false, automatic: false, unreachable: false, ownPick: id.startsWith('own:') };
    apply();
    try { await api.setActive(key); } catch (e) {
      if (alive && round === epoch) { state = before; apply(); }
      onError?.(t('Die Verbindung konnte nicht gewählt werden: {error}', { error: e instanceof TypeError || !e?.message ? t('Server nicht erreichbar.') : e.message }));
    }
    if (round === epoch) await refresh();
  }

  function openMenu(focus) {
    if (!alive) return;
    if (menu.isOpen(button)) { menu.close(); return; }
    const items = menuItems();
    shownItems = JSON.stringify(items);
    menu.open({
      items, anchor: button, owner: button, selected: checkedId(),
      check: true, cls: 'tool-menu-split connection-menu', minWidth: button.getBoundingClientRect().width, focus, onPick: pick,
    });
    poll.now();
  }
  button.addEventListener('click', (e) => openMenu(e.detail === 0));
  button.addEventListener('keydown', (e) => {
    if (['Enter', ' ', 'ArrowDown', 'ArrowUp', 'F4'].includes(e.key)) { e.preventDefault(); if (!menu.isOpen(button)) openMenu(true); }
  });
  apply();
  poll.start();

  return {
    button, menu, refresh,
    show,
    reset() { epoch++; state = blank(); names.clear(); deviceNames.clear(); shownItems = ''; if (menu.isOpen(button)) menu.close(); if (alive) apply(); },
    destroy() {
      if (!alive) return;
      alive = false;
      poll.stop();
      menu.destroy();
      host.replaceChildren();
    },
  };
}
