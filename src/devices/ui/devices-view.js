import { el } from '../../shared/ui/dom.js';
import { t } from '../../shared/ui/i18n.js';
import { messageBox } from '../../shared/ui/dialog.js';
import { setTip } from '../../shared/ui/tooltip.js';
import { wireTile } from '../../shared/ui/tile-kit.js';
import { createContextMenu } from '../../shared/ui/context-menu.js';
import { MANUAL_ICON, MANUAL_ADD_ICON } from './devices-found.js';
import { createSplitter } from '../../shared/ui/splitter.js';
import { createDeviceProps } from './device/device-props.js';
import { buildTree, searchValues, menuFor, searchInfo, tileInfo, nodeForTab, canAsk, managedKey } from './devices-model.js';
import { createDevicesReiter, FOUND, MANUAL } from './devices-reiter.js';
import { errorText } from './labels.js';
import { chipReadChoice } from './chip-info-model.js';
import { consoleChoice, consoleBusy } from './console/console-model.js';
import { filesChoice } from './files/files-model.js';
import { createDeviceActions, createBusyKeys } from './device-actions.js';
import { UPDATE_ICON, updateTitle, nodeTitle } from './devices-found.js';
import { askChoice, notify } from './dialog-kit.js';
import { createToolbarFit } from '../../shared/ui/toolbar-fit.js';
import { wayStates, pingChoice, pingTargets, pingKeys } from './reachability.js';

const REACH_DOT = { reachable: ['is-ok', 'circle'], unknown: ['is-unknown', 'circle-outline'], unreachable: ['is-down', 'circle'] };
const NO_STATE = { open: false, console: false, files: false };
let localNetworkShown = false;
export const resetLocalNetworkAlert = () => { localNetworkShown = false; };

export function createDevicesView({ host, store, contextHost = null, contextSep = null, toolsHost = null, onError = (e) => messageBox(errorText(e), { kind: 'error' }), onOpenConsole = () => null, onOpenFiles = () => null, onNote = () => {}, onBeforeFlash = async () => {}, onSelect = () => {}, onList = () => {}, askPassword, deviceState = () => NO_STATE }) {
  let alive = true;
  let localNetworkTimer = null;
  let selected = null;
  let tree = null;
  const reiter = createDevicesReiter({ store, showNote: onNote, onChange: (key) => { redraw(); onList(key); }, onSearch: () => redraw(), ...(askPassword ? { askPassword } : {}) });
  const ac = new AbortController();
  let menuNow = null;
  const build = (mode) => {
    const full = buildTree(store.state, mode);
    const q = reiter.query();
    const [group] = full.nodes;
    if (q.empty) return { ...full, total: group.kids.length, filtered: false };
    return { ...full, total: group.kids.length, filtered: true, nodes: [{ ...group, kids: group.kids.filter((n) => q.match((k) => searchValues(n, store.state)[k])) }] };
  };

  const busy = createBusyKeys();
  const actions = createDeviceActions({ store, onError, onNote, onBeforeFlash, alive: () => alive, onOpenFiles: (node) => { onOpenFiles(node); }, hooks: { busy, redraw: () => { if (alive) drawTiles(); } } });

  const notice = el('div', 'devices-notice', { role: 'alert', hidden: true });
  const hints = el('div', 'devices-hints');
  const tiles = el('div', 'home-tiles', { role: 'list' });
  const emptyHint = el('p', 'empty-hint devices-empty');
  const section = el('section', 'devices-section', {}, hints, tiles, emptyHint);
  const body = el('div', 'home-body devices-body', {}, section);
  const main = el('div', 'project-home devices-main', {}, reiter.element, notice, body);
  const props = createDeviceProps({
    store,
    onAction: (action, node) => run(action, node),
    toolState: () => toolState(),
  });
  const element = el('div', 'devices-frame', {}, main, props.element, props.rail);
  host.append(element);
  const splitter = createSplitter(props.element, { key: 'devices-props', edge: 'left', min: 220, max: () => Math.max(220, element.clientWidth - 300), standard: () => 320 });

  const button = (action, icon, text, title) => {
    const b = el('button', 'tool-btn', { type: 'button', 'data-action': action, title }, el('span', `mdi mdi-${icon}`, { 'aria-hidden': 'true' }), el('span', 'tool-btn-text', { text }));
    b.addEventListener('click', () => run(action, nodeNow()), { signal: ac.signal });
    return b;
  };
  const buttons = {
    create: button('create', MANUAL_ADD_ICON, t('Manuelles Gerät anlegen'), t('Ein Gerät von Hand anlegen; es steht danach in der manuellen Liste')),
    pingKnx: button('pingKnx', 'access-point-network', t('Alle PAs pingen'), t('Alle Geräte des Reiters über ihre Physikalische Adresse (KNX) anpingen')),
    pingIp: button('pingIp', 'ip-network-outline', t('Alle IPs pingen'), t('Alle Geräte des Reiters über ihre IP-Adresse anpingen')),
    usb: button('usb', 'usb-port', t('Remote-USB verbinden'), t('Im Browser eine lokale USB-Schnittstelle über Web Serial freigeben')),
  };
  const usbSep = el('span', 'tool-sep');
  const nodeNow = () => (selected ? tree.byKey.get(selected) ?? null : null);
  buttons.create.dataset.fitPrio = '1';
  toolsHost?.replaceChildren(buttons.usb, buttons.create, usbSep, buttons.pingKnx, buttons.pingIp);
  const toolFit = toolsHost ? createToolbarFit(toolsHost, { grow: toolsHost.parentElement?.querySelector('.view-tools-host') ?? null }) : null;

  function openConsole(node) {
    if (!alive) return;
    const c = consoleChoice(node, store.state, { portOfUsb: (id) => store.portOfUsb(id) });
    if (!c.usb.enabled) { onNote(c.usb.hint ?? t('Das Gerät hat keinen USB-Anschluss, den Devices öffnen kann')); return; }
    onOpenConsole(node);
  }

  async function run(action, node) {
    if (!alive) return;
    if (action === 'console') { if (node) openConsole(node); return; }
    if (action === 'pingKnx') { await pingAll('knx'); return; }
    if (action === 'pingIp') { await pingAll('ip'); return; }
    if (action === 'ping-knx' || action === 'ping-ip') { if (node) await pingWay(node, action === 'ping-knx' ? 'knx' : 'ip'); return; }
    const r = await actions.run(action, node);
    if (!alive) return;
    if (action === 'create' && r) { await reiter.setActive('manual'); if (alive) select(managedKey(r.id)); }
    else if (action === 'adopt' && r) select(managedKey(r.id));
    else if (action === 'remove' && r) select(null);
  }

  const pinging = { knx: null, ip: null };
  const pageNodes = () => tree.nodes.flatMap((g) => g.kids);
  async function pingAll(way) {
    const nodes = pageNodes();
    if (pinging[way] || !alive || !pingTargets(nodes, store.state, way).requests.length) return;
    const state = { done: 0, total: 0 };
    pinging[way] = state;
    drawTools();
    const mark = (r, on) => { for (const k of pingKeys(r)) (on ? busy.add(k) : busy.delete(k)); if (alive) drawTiles(); };
    const wayKey = (r) => pingKeys(r).find((k) => k.startsWith(`${way}:`));
    try {
      await actions.pingAll(nodes, way, {
        skip: (r) => busy.has(wayKey(r)),
        onStart: (r) => mark(r, true), onDone: (r) => mark(r, false),
        onProgress: (done, total) => { state.done = done; state.total = total; if (alive) drawTools(); },
      });
    } finally { pinging[way] = null; if (alive) { drawTools(); drawTiles(); } }
  }

  async function pingWay(node, way) {
    if (!alive || pingKeys(pingChoice(node, store.state, way)).some((k) => busy.has(k))) return;
    await actions.run('ping', node, way);
  }

  function menuEntries(node) {
    const env = { ...actions.flashEnv(), consoleOpen: consoleBusy(node, store) };
    const base = menuFor(node, store.state, env).filter((x) => !x.separator);
    const byAction = new Map(base.map((x) => [x.action, x]));
    const c = consoleChoice(node, store.state, { portOfUsb: (id) => store.portOfUsb(id) });
    const files = filesChoice(node, store.state);
    const pk = pingChoice(node, store.state, 'knx');
    const pi = pingChoice(node, store.state, 'ip');
    const pick = (a) => byAction.get(a);
    const ask = pick('ask') && { ...pick('ask'), disabled: pick('ask').disabled || env.consoleOpen };
    const manual = (pick('adopt') || pick('edit')) ? [
      pick('remove') ?? pick('adopt'),
      pick('edit') ?? { action: 'edit', icon: 'pencil-outline', label: t('Bearbeiten …'), disabled: true, title: t('Erst übernehmen, dann bearbeiten') },
    ].filter(Boolean) : [];
    return [
      manual.length ? { icon: MANUAL_ICON, label: t('Manuelle Liste'), items: manual } : null,
      { icon: 'access-point-network', label: t('Anpingen'), items: [
        { action: 'ping', icon: 'radar', label: t('Beide anpingen'), disabled: !(pk.enabled && pi.enabled), title: pk.hint ?? pi.hint ?? undefined },
        { action: 'ping-knx', icon: 'access-point-network', label: t('PA anpingen'), disabled: !pk.enabled, title: pk.hint ?? undefined },
        { action: 'ping-ip', icon: 'ip-network-outline', label: t('IP anpingen'), disabled: !pi.enabled, title: pi.hint ?? undefined },
      ] },
      { icon: 'console', label: t('Konsole'), items: [
        { action: 'console', icon: 'usb-port', label: t('USB'), shortcut: 'open', disabled: !c.usb.enabled, title: c.usb.hint ?? undefined },
        { action: 'console-knx', icon: 'access-point-network', label: t('KNX'), disabled: true, title: t('Diese Funktion ist noch nicht fertig') },
        { action: 'console-net', icon: 'lan-connect', label: t('Netzwerk'), disabled: true, title: t('Diese Funktion ist noch nicht fertig') },
      ] },
      ask, pick('chipinfo'), pick('flash'),
      { action: 'files', icon: 'file-tree-outline', label: t('Dateien (KNX)'), disabled: !files.enabled, title: files.hint ?? undefined },
    ].filter(Boolean);
  }

  const ctxMenu = createContextMenu();
  function openMenu(x, y, node) {
    menuNow?.close();
    const mark = (e) => (e.items ? { ...e, items: e.items.map(mark) } : e.action === 'remove' ? { ...e, iconCls: 'is-danger' } : e);
    ctxMenu.open(menuEntries(node).map(mark), x, y, (action) => run(action, node), { target: [...section.querySelectorAll('.project-tile')].find((n) => n.dataset.key === node.key)?.querySelector('.tile-name') ?? null });
    menuNow = ctxMenu;
  }

  section.addEventListener('contextmenu', (e) => {
    if (e.target.closest('.project-tile')) return;
    if (reiter.mode() !== MANUAL) return;
    e.preventDefault();
    menuNow?.close();
    ctxMenu.open([{ action: 'create', icon: MANUAL_ADD_ICON, label: t('Manuelles Gerät anlegen') }], e.clientX, e.clientY, (action) => run(action, null));
    menuNow = ctxMenu;
  }, { signal: ac.signal });

  const icon = (name, cls = '', extra = {}) => el('span', `mdi mdi-${name}${cls ? ` ${cls}` : ''}`, { 'aria-hidden': 'true', ...extra });

  function tile(node) {
    const info = tileInfo(node, store.state);
    const st = deviceState(node) ?? NO_STATE;
    const ways = wayStates(node, store.state);
    const marks = [
      ...(info.update ? [el('span', 'devices-mark is-update', { title: updateTitle(info.update) }, icon(UPDATE_ICON))] : []),
      ...(st.console ? [el('span', 'devices-mark', { title: t('Konsole offen') }, icon('console'))] : []),
      ...(st.files ? [el('span', 'devices-mark', { title: t('Dateien offen') }, icon('file-tree-outline'))] : []),
    ];
    const wayDot = (w, way, what) => {
      if (!w) return null;
      const c = pingChoice(node, store.state, way);
      const running = pingKeys(c).some((k) => busy.has(k));
      const tip = `${w.text} – ${c.enabled ? t('Klicken zum Anpingen') : c.hint} (${what})`;
      const b = el('button', `devices-state ${REACH_DOT[w.id][0]}${running ? ' is-running' : ''}`, { type: 'button', tabindex: '-1', title: tip, 'aria-label': tip, 'data-way': way, ...(c.enabled && !running ? {} : { disabled: '' }) }, icon(running ? 'loading' : REACH_DOT[w.id][1], running ? 'mdi-spin' : ''));
      for (const type of ['click', 'dblclick', 'mousedown']) b.addEventListener(type, (e) => e.stopPropagation());
      b.addEventListener('click', () => pingWay(node, way));
      b.addEventListener('keydown', (e) => e.stopPropagation());
      b.addEventListener('contextmenu', (e) => e.stopPropagation());
      return b;
    };
    const parts = [
      info.address ? [wayDot(ways.knx, 'knx', t('PA {address}', { address: info.address })), t('PA {address}', { address: info.address })] : null,
      info.where ? [info.where === ways.ipTarget ? wayDot(ways.ip, 'ip', `IP ${info.where}`) : null, info.where] : null,
    ].filter(Boolean);
    const whereNodes = parts.flatMap(([dot, text], i) => [...(i ? [document.createTextNode(' · ')] : []), ...(dot ? [dot, document.createTextNode(' ')] : []), document.createTextNode(text)]);
    const origins = (reiter.mode() === MANUAL || (reiter.mode() === FOUND && info.origins.includes('man'))) ? ['man'] : [];
    const image = el('div', 'tile-image is-placeholder', {},
      el('span', 'devices-glyph', {}, icon(info.icon, 'tile-placeholder')),
      ...(origins.length ? [el('span', 'devices-ribbon', { title: t('Gemerkt (von Hand angelegt oder übernommen)'), 'aria-label': t('Gemerkt (von Hand angelegt oder übernommen)'), role: 'img' }, icon('check'))] : []),
      ...(info.ways.length ? [el('span', 'devices-ways', {}, ...info.ways.map((w) => el('span', `devices-way is-${w.id}`, { title: w.title, text: w.label })))] : []),
      ...(marks.length ? [el('span', 'devices-marks', {}, ...marks)] : []));
    const version = info.version ? t('Version {v}', { v: info.version }) : null;
    const cls = ['project-tile', 'device-tile', node.key === selected && 'is-selected', st.open && 'is-open'].filter(Boolean).join(' ');
    const n = el('div', cls, { role: 'listitem', tabindex: '0', 'data-key': node.key, 'aria-current': String(node.key === selected), ...(node.tip ? {} : { title: node.title ?? nodeTitle(node) }) },
      image,
      el('div', 'tile-info', {},
        el('div', 'tile-line', {}, el('span', 'tile-name', { text: info.name })),
        el('div', 'devices-sub', { text: [info.art, version].filter(Boolean).join(' · ') }),
        el('div', 'tile-dates devices-where', {}, ...whereNodes)));
    if (node.tip) setTip(n, () => node.tip, { label: (node.title ?? nodeTitle(node)).replace(/\n+/g, ', ') });
    wireTile(n, {
      select: () => select(node.key), open: () => openConsole(node), menu: (x, y) => openMenu(x, y, node),
      remove: () => { if (node.managed) run('remove', node); },
    });
    return n;
  }

  const systemBridge = () => (typeof globalThis.window?.openknxSystem?.openLocalNetworkSettings === 'function' ? globalThis.window.openknxSystem : null);

  function alertLocalNetwork(info) {
    if (localNetworkShown || !alive) return;
    if (document.querySelector('dialog[open]')) {
      if (!localNetworkTimer) localNetworkTimer = setTimeout(() => { localNetworkTimer = null; if (alive) drawTiles(); }, 1500);
      return;
    }
    localNetworkShown = true;
    const text = `${info.text} ${info.steps.join(' › ')}`;
    const bridge = systemBridge();
    if (info.canOpenSettings && bridge) {
      askChoice(text, { title: info.title, buttons: [{ label: t('Systemeinstellungen öffnen'), value: 'open', primary: true }, { label: t('OK'), value: false }] })
        .then((v) => (v === 'open' ? bridge.openLocalNetworkSettings() : null)).catch((e) => onError(e));
    } else notify(text, { title: info.title }).catch((e) => onError(e));
  }

  function drawTiles() {
    const [group] = tree.nodes;
    const mode = group.mode;
    tiles.replaceChildren(...group.kids.map(tile));
    tiles.hidden = !group.kids.length;
    tiles.setAttribute('aria-label', group.label);
    section.dataset.group = mode;
    const info = searchInfo(store.state, { desktop: Boolean(systemBridge()) });
    const warnTip = [info.localNetwork ? [info.localNetwork.title, info.localNetwork.text, info.localNetwork.steps.join(' › '), info.localNetwork.detail].filter(Boolean).join('\n') : '', ...info.lines, ...info.errors].filter(Boolean).join('\n');
    reiter.update({ counts: tree.counts, found: { title: [info.search, warnTip].filter(Boolean).join('\n') } });
    hints.replaceChildren();
    if (info.localNetwork) alertLocalNetwork(info.localNetwork);
    emptyHint.hidden = group.kids.length > 0;
    emptyHint.textContent = emptyHint.hidden ? '' : tree.filtered && tree.total > 0 ? t('Keine Treffer.') : mode === 'project' ? t('Das Projekt enthält keine OpenKNX-Geräte.')
      : mode === FOUND ? t('Im Netzwerk und an USB wurde noch kein OpenKNX-Gerät gefunden. Die Suche läuft weiter.')
        : t('Noch keine Geräte. Lege eines mit „Manuelles Gerät anlegen“ an oder übernimm ein gefundenes Gerät über das Kontextmenü.');
  }

  function drawNotice() {
    const n = store.state.storage?.notice;
    notice.hidden = !n;
    notice.textContent = n ? t(n.text, n.params ?? undefined) : '';
    notice.classList.toggle('is-locked', Boolean(store.state.storage?.locked));
  }

  function toolState() {
    const node = nodeNow();
    const inConsole = consoleBusy(node, store);
    const chip = chipReadChoice(node, store.state, { ...actions.flashEnv(), consoleOpen: inConsole });
    return {
      ask: { disabled: !canAsk(node, store.state) || inConsole, title: undefined },
      chipinfo: { disabled: !chip.enabled, title: chip.hint ?? t('Chip, Hardware-Seriennummer, Flash und Sicherheitszustand eines ESP32 aus dem Bootloader lesen (das Gerät startet dabei neu)') },
    };
  }

  function drawTools() {
    const node = nodeNow();
    buttons.usb.hidden = !(store.state.webSerial && store.state.usbAvailable);
    for (const [b, way, text] of [[buttons.pingKnx, 'knx', t('Alle Geräte des Reiters über ihre Physikalische Adresse (KNX) anpingen')], [buttons.pingIp, 'ip', t('Alle Geräte des Reiters über ihre IP-Adresse anpingen')]]) {
      const all = pingTargets(pageNodes(), store.state, way);
      const run = pinging[way];
      const mine = Boolean(run);
      b.disabled = mine || !all.requests.length;
      b.title = mine ? (way === 'knx' ? t('Alle PAs pingen ({done}/{total})', { done: run.done, total: run.total }) : t('Alle IPs pingen ({done}/{total})', { done: run.done, total: run.total })) : all.hint ?? text;
      b.querySelector('.mdi').className = `mdi mdi-${mine ? 'loading mdi-spin' : way === 'knx' ? 'access-point-network' : 'ip-network-outline'}`;
      b.querySelector('.tool-btn-text').textContent = mine ? b.title : way === 'knx' ? t('Alle PAs pingen') : t('Alle IPs pingen');
    }
    const name = node ? nodeTitle(node) : '';
    if (contextHost) contextHost.textContent = name;
    if (contextSep) contextSep.hidden = !name;
    props.syncTools();
  }

  const idsOf = (node) => (node?.found ? node.found.sources.map((s) => node.found[s].id) : []);
  let selectedIds = [];
  const shown = () => tree.nodes[0].kids;
  const inList = (key) => shown().some((n) => n.key === key);
  function followed() {
    const hit = shown().find((n) => n.found && idsOf(n).some((id) => selectedIds.includes(id)));
    return hit?.key ?? null;
  }

  function redraw() {
    tree = build(reiter.mode());
    if (selected && !inList(selected)) selected = followed();
    selectedIds = idsOf(nodeNow());
    drawTiles();
    drawNotice();
    props.show(nodeNow());
    drawTools();
  }

  function select(key) {
    if (!alive) return;
    if (key && !inList(key)) tree = build(reiter.mode());
    if (key && !inList(key)) return;
    selected = key;
    selectedIds = idsOf(nodeNow());
    for (const x of tiles.children) {
      x.classList.toggle('is-selected', x.dataset.key === key);
      x.setAttribute('aria-current', String(x.dataset.key === key));
    }
    props.show(nodeNow());
    drawTools();
    onSelect(key);
  }

  const off = store.on((ev) => {
    if (!alive) return;
    if (ev.kind === 'knx' || ev.kind === 'filesSupport') drawTools();
    else if (ev.kind !== 'connection' && ev.kind !== 'flash' && ev.kind !== 'files' && ev.kind !== 'assetload' && ev.kind !== 'hello' && ev.kind !== 'reload' && !(ev.kind === 'console' && ev.event.type !== 'status')) redraw();
  });
  tree = build(FOUND);
  redraw();

  return {
    element, select, selected: () => selected,
    list: () => reiter.active(), listLabel: () => reiter.labelOf(reiter.active()), listIcon: () => reiter.iconOf(reiter.active()),
    setList: (key) => {
      const done = reiter.setActive(key, { quiet: true });
      redraw();
      return done.then((ok) => { if (ok && alive) redraw(); return ok; });
    },
    restoreList: (preferred) => reiter.refresh().then(() => reiter.restore(preferred)),
    nodeForTab: (tabKey) => nodeForTab(tree, tabKey), nodeByKey: (key) => tree.byKey.get(key) ?? null,
    refresh: () => { if (alive) { drawTiles(); drawTools(); } },
    destroy() {
      alive = false; clearTimeout(localNetworkTimer); off(); actions.destroy(); menuNow?.close(); ctxMenu.destroy(); ac.abort(); toolFit?.destroy(); splitter.destroy(); props.destroy(); reiter.destroy(); element.remove();
      toolsHost?.replaceChildren();
      if (contextHost) contextHost.textContent = '';
      if (contextSep) contextSep.hidden = true;
    },
  };
}
