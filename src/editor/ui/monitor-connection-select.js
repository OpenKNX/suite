import { el } from '../../shared/ui/dom.js';
import { t } from '../../shared/ui/i18n.js';
import { N_ } from '../../shared/core/i18n.js';
import { SECURE_BADGE_CLS } from '../../shared/ui/secure-shield.js';
import { usbDetails } from '../../shared/ui/usb-info.js';
import { followTopic } from '../../shared/ui/live-topics.js';
import { createToolMenu } from '../../shared/ui/tool-menu.js';
import { connectionOptions, withDeviceNames, secureRow, isCloud, isUsb, linkIcons, offIcon, keyText, usbRow, linkedRow, addressGear, editGear, LIVE_POLL_MS, createLivePoll } from '../../shared/ui/connection-select.js';

const AUTOMATIC = '__auto';
const AUTOMATIC_ICON = 'auto-fix';
const MANAGE = '__manage';
const TIPS = {
  monitor: {
    autoUnreach: N_('Schnittstelle dieses Monitors: Automatisch ({name}) – zurzeit nicht erreichbar. Sie bleibt; erst nach längerer Zeit ohne Antwort nimmt die Automatik eine andere.'),
    auto: N_('Schnittstelle dieses Monitors: Automatisch ({name})'),
    autoIdle: N_('Schnittstelle dieses Monitors: Automatisch – wird beim Start gewählt'),
    unreach: N_('Schnittstelle dieses Monitors: {name} – nicht erreichbar. Die Wahl bleibt, es wird keine andere Verbindung genommen.'),
    usbMissing: N_('Schnittstelle dieses Monitors: {name} – nicht angesteckt. Die Wahl bleibt, es wird keine andere Verbindung genommen.'),
    chosen: N_('Schnittstelle dieses Monitors: {name}'),
  },
  tool: {
    autoUnreach: N_('Schnittstelle dieses Bereichs: Automatisch ({name}) – zurzeit nicht erreichbar. Sie bleibt; erst nach längerer Zeit ohne Antwort nimmt die Automatik eine andere.'),
    auto: N_('Schnittstelle dieses Bereichs: Automatisch ({name})'),
    autoIdle: N_('Schnittstelle dieses Bereichs: Automatisch – wird beim Start gewählt'),
    unreach: N_('Schnittstelle dieses Bereichs: {name} – nicht erreichbar. Die Wahl bleibt, es wird keine andere Verbindung genommen.'),
    usbMissing: N_('Schnittstelle dieses Bereichs: {name} – nicht angesteckt. Die Wahl bleibt, es wird keine andere Verbindung genommen.'),
    chosen: N_('Schnittstelle dieses Bereichs: {name}'),
  },
};

export function createMonitorConnectionSelect(host, { mode = 'group', id = mode, getState, setConnection, onManage = null, onError = null, pollMs = 3000, livePollMs = LIVE_POLL_MS, shown = () => true, usbContext = null, onAddress = null, live = null } = {}) {
  let alive = true;
  let rounds = 0;
  let picking = 0;
  let locked = false;
  let state = { chosen: null, active: null, bound: null, unreachable: false, options: [], links: {}, uses: null, busmonitorKey: null };
  const names = new Map();
  const deviceNames = new Map();
  let ownPick = null;
  const bus = mode === 'busmon';
  const tips = TIPS[mode === 'linescan' || mode === 'progmode' || mode === 'device' ? 'tool' : 'monitor'];
  const menu = createToolMenu();
  const icon = el('span', 'mdi conn-ic', { 'aria-hidden': 'true' });
  const label = el('span', 'ui-sel-text');
  const button = el('div', 'ui-sel tool-select conn-sel monitor-conn-sel', { role: 'combobox', tabindex: '0', 'aria-haspopup': 'menu', 'aria-expanded': 'false', 'aria-label': t('Schnittstelle') },
    el('span', 'ui-sel-body', {}, icon, label));
  button.dataset.mode = mode;
  if (id !== mode) button.dataset.instance = id;
  host.replaceChildren(button);

  const optOf = (key) => withDeviceNames(state.options, deviceNames, ownPick).find((o) => o.key === key) ?? names.get(key) ?? null;
  const nameOf = (key) => (key ? optOf(key)?.label ?? keyText(key) : '');
  const fullOf = (key) => (key ? optOf(key)?.full ?? keyText(key) : '');
  const isRouting = (o) => String(o.key).startsWith('routing:');

  function entries() {
    const list = withDeviceNames(state.options, deviceNames, ownPick);
    const a = state.chosen;
    if (a && !list.some((o) => o.key === a)) {
      const text = t('{name} (nicht verfügbar)', { name: names.get(a)?.label ?? keyText(a) });
      list.push({ id: `own:${a}`, key: a, label: text, name: text, icon: offIcon(a), off: true, missing: true, own: true, ...(isCloud(a) && { secure: 'tunnel' }) });
    }
    return list;
  }
  const selectedId = () => (state.chosen === null ? AUTOMATIC : (entries().find((o) => o.key === state.chosen)?.id ?? null));
  function menuItems() {
    const list = entries();
    const inBusmon = (o) => !bus && !!state.busmonitorKey && o.key === state.busmonitorKey && !isRouting(o);
    const context = usbContext?.() ?? null;
    const row = (o) => linkedRow(usbRow(secureRow(inBusmon(o) ? { kind: o.id, label: t('{name} (Busmonitor)', { name: o.label }), icon: o.icon, title: t('Die Schnittstelle ist im Busmonitor-Modus.') }
      : bus && o.router ? { kind: o.id, label: t('{name} (Router – kein Busmonitor)', { name: o.label }), icon: o.icon, disabled: true, title: t('Ein Router unterstützt keinen Busmonitor.') }
        : { kind: o.id, label: o.label, icon: o.icon }, o), o, context), o.key, state.uses);
    const found = list.filter((o) => !o.own);
    const own = list.filter((o) => o.own);
    const first = { kind: AUTOMATIC, label: t('Automatisch'), icon: AUTOMATIC_ICON };
    const manage = onManage ? [{ separator: true }, { kind: MANAGE, label: t('Verbindungen verwalten …'), icon: 'cog-outline' }] : [];
    return [first, { separator: true }, ...found.map((o) => ({ ...row(o), ...addressGear(o, onAddress, () => { refresh(); }) })), ...(found.length && own.length ? [{ separator: true }] : []), ...own.map((o) => ({ ...row(o), ...editGear(o, onManage) })), ...manage];
  }

  const usbSig = () => JSON.stringify(state.options.filter((o) => o.usb).map((o) => usbDetails(o.usb, usbContext?.() ?? null)));
  const stateSig = () => JSON.stringify([state, ownPick, usbSig()]);
  let drawn = '';
  let drawnUsb = '';
  function apply() {
    if (live) { drawn = stateSig(); drawnUsb = usbSig(); }
    const automatic = state.chosen === null;
    const cur = automatic ? state.bound : state.chosen;
    const ls = cur ? state.links[cur] : null;
    const lost = state.unreachable && (automatic || (ls !== 'open' && ls !== 'busy'));
    const st = !cur ? null : ls === 'busy' ? 'busy' : ls === 'open' ? 'on' : ls === 'error' || lost ? 'err' : 'idle';
    const [on, busy, off] = linkIcons(cur);
    icon.className = `mdi mdi-${st === 'err' ? off : st === 'busy' ? busy : st ? on : AUTOMATIC_ICON} conn-ic${isCloud(cur) ? ` ${SECURE_BADGE_CLS}` : ''}`;
    button.classList.remove('st-on', 'st-busy', 'st-idle', 'st-err');
    if (st) button.classList.add(`st-${st}`);
    const unreach = !automatic && lost;
    label.textContent = automatic ? (cur ? t('Automatisch ({name})', { name: nameOf(cur) }) : t('Automatisch')) : nameOf(state.chosen);
    button.classList.toggle('is-unreachable', lost && (!automatic || !!cur));
    button.classList.toggle('is-none', automatic && !cur);
    const effective = cur ? fullOf(cur) : '';
    const stText = { on: t('verbunden'), busy: t('verbunden – in Benutzung'), idle: t('nicht verbunden'), err: t('gestört') }[st];
    const base = automatic && effective && state.unreachable ? t(tips.autoUnreach, { name: effective })
      : automatic ? (effective ? t(tips.auto, { name: effective }) : t(tips.autoIdle))
      : unreach && isCloud(state.chosen) ? t('Gewählte Verbindung über die KNX Cloud: {name} – das Gerät steht nicht mehr im Projekt. Bitte eine andere Verbindung wählen.', { name: fullOf(state.chosen) })
      : unreach && isUsb(state.chosen) ? t(tips.usbMissing, { name: fullOf(state.chosen) })
      : unreach ? t(tips.unreach, { name: fullOf(state.chosen) })
      : t(tips.chosen, { name: fullOf(state.chosen) });
    const usb = isUsb(cur) ? usbDetails(optOf(cur)?.usb, usbContext?.() ?? null, { live: st === 'on' || st === 'busy' }) : '';
    const info = [stText && !unreach ? `${base} – ${stText}` : base, usb].filter(Boolean).join('\n');
    button.title = locked ? `${t('Zum Ändern den Monitor anhalten')}
${info}` : info;
    button.classList.toggle('is-disabled', locked);
    if (locked) { button.setAttribute('aria-disabled', 'true'); button.removeAttribute('tabindex'); } else { button.removeAttribute('aria-disabled'); button.tabIndex = 0; }
  }

  async function refresh(get = null) {
    if (!alive || !shown()) return;
    const round = ++rounds;
    try {
      const s = await getState(get);
      if (round !== rounds || picking) return;
      const m = s?.monitors?.[id];
      if (!alive || !m) return;
      const options = connectionOptions(s?.result, { multicast: s?.multicast, cloud: m.cloud, usb: s?.usb });
      for (const o of options) { if (!o.own || (names.get(o.key)?.own ?? true)) names.set(o.key, o); if (!o.own) deviceNames.set(o.key, o.name); }
      state = { chosen: m.chosen ?? null, active: m.active ?? null, bound: m.bound ?? null, unreachable: !!m.unreachable, options, links: s?.links ?? {}, uses: s?.uses ?? null, busmonitorKey: s?.busmonitorKey ?? null };
      if (!live || stateSig() !== drawn) apply();
      liveMenu();
    } catch { }
  }
  let shownItems = '';
  function liveMenu() {
    if (!menu.isOpen(button)) return;
    const items = menuItems();
    const sig = JSON.stringify(items);
    if (sig === shownItems) return;
    shownItems = sig;
    menu.update({ items, selected: selectedId() });
  }
  const delay = () => (menu.isOpen(button) ? livePollMs : pollMs);
  const channel = () => {
    if (!alive || !shown() || !host.isConnected) return null;
    if (usbSig() !== drawnUsb) { apply(); liveMenu(); }
    return live.channel();
  };
  const poll = live ? followTopic(live.topics, channel, refresh, { fallbackMs: delay }) : createLivePoll(() => refresh(), delay);

  async function pick(id) {
    if (id === MANAGE) { onManage?.(); return; }
    const key = id === AUTOMATIC ? null : id.replace(/^own:/, '');
    const before = state;
    ownPick = id.startsWith('own:') ? key : null;
    state = { ...state, chosen: key, unreachable: false };
    apply();
    picking++;
    try { await setConnection(key); } catch (e) {
      if (alive) { state = before; apply(); }
      onError?.(t('Die Verbindung konnte nicht gewählt werden: {error}', { error: e instanceof TypeError || !e?.message ? t('Server nicht erreichbar.') : e.message }));
    } finally { picking--; }
    await refresh();
  }

  function openMenu(focus) {
    if (!alive || locked) return;
    if (menu.isOpen(button)) { menu.close(); return; }
    const items = menuItems();
    shownItems = JSON.stringify(items);
    menu.open({
      items, anchor: button, owner: button, selected: selectedId(),
      check: true, tips: true, cls: 'tool-menu-split connection-menu', minWidth: button.getBoundingClientRect().width, focus, onPick: pick,
    });
    poll.now();
  }
  button.addEventListener('click', (e) => openMenu(e.detail === 0));
  button.addEventListener('keydown', (e) => {
    if (!locked && ['Enter', ' ', 'ArrowDown', 'ArrowUp', 'F4'].includes(e.key)) { e.preventDefault(); if (!menu.isOpen(button)) openMenu(true); }
  });
  apply();
  poll.start();

  return {
    button, menu, nameOf: (key) => optOf(key)?.name ?? null,
    refresh: () => (live && poll.sync() ? Promise.resolve() : refresh()),
    follow: () => { if (live) poll.sync(); },
    setLocked(on) { if (!alive || locked === !!on) return; locked = !!on; if (locked) menu.close(); apply(); },
    isLocked: () => locked,
    destroy() {
      if (!alive) return;
      alive = false;
      poll.stop();
      menu.destroy();
      host.replaceChildren();
    },
  };
}
