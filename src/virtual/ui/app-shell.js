import { el, t, ask, createTabScroller, createShellTab, renderShellTabs, createServerStatus, createCrumbPath } from './bridge/editor-ui.mjs';
import { errorText } from './labels.js';
import { createPlantView } from './plant-view.js';
import { createTelegramView } from './telegram-view.js';
import { createSettingsView } from './settings-page.js';
import { createVirtualNav } from './nav.js';

const FIXED = [
  { key: 'busmonitor', icon: 'lan-pending', title: () => t('Busmonitor'), tip: () => t('Alle Telegramme einer Linie') },
  { key: 'groupmonitor', icon: 'format-list-text', title: () => t('Gruppenmonitor'), tip: () => t('Gruppentelegramme einer Linie') },
  { key: 'settings', icon: 'cog-outline', title: () => t('Einstellungen'), tip: () => t('Einstellungen von OpenKNX Virtual') },
];

export function createAppShell({ api, store, tabsHost, viewsHost, langOverride = null, onSettings = () => {} }) {
  const scroller = createTabScroller(tabsHost);
  const views = new Map();
  let active = 'plant';
  let alive = true;
  let tabSig = '';

  const ac = new AbortController();
  const here = () => (active !== 'plant' ? { win: active } : views.get('plant') ? { win: active, ...views.get('plant').navState() } : null);
  const navBack = el('button', 'nav-btn', { type: 'button', id: 'nav-back', disabled: true }, el('span', 'mdi mdi-arrow-left'));
  const navForward = el('button', 'nav-btn', { type: 'button', id: 'nav-forward', disabled: true }, el('span', 'mdi mdi-arrow-right'));
  const navTools = el('span', 'nav-tools', { id: 'nav-tools' }, navBack, navForward);
  const serverEl = el('span', 'server-status', { id: 'server-status', role: 'img', hidden: true });
  const serverStatus = createServerStatus(serverEl, api.busy);

  const crumbs = el('div', 'project-crumbs');
  const pathbar = el('nav', 'project-bar virtual-pathbar', {}, crumbs);
  const pageBar = el('div', 'cat-top virtual-navbar', {}, el('div', 'cat-toolbar view-toolbar virtual-headbar', {}, pathbar));
  const crumbPath = createCrumbPath(crumbs);
  let crumbSig = '';
  function drawPageBar() {
    const view = FIXED.find((f) => f.key === active);
    const sig = JSON.stringify([active, view.title()]);
    if (sig === crumbSig) return;
    crumbSig = sig;
    pathbar.setAttribute('aria-label', t('Pfad'));
    crumbPath.update([{ label: view.title(), icon: view.icon }]);
  }

  function placeBar(focused) {
    navBack.title = t('Zurück');
    navForward.title = t('Vor');
    const view = views.get(active)?.element;
    let bar = null;
    if (active === 'plant') bar = view?.querySelector('.virtual-headbar');
    else if (view) {
      drawPageBar();
      if (view.firstElementChild !== pageBar) view.prepend(pageBar);
      bar = pageBar.firstElementChild;
    }
    if (!bar) { navTools.remove(); serverEl.remove(); return; }
    if (bar.firstElementChild !== navTools) bar.prepend(navTools);
    if (bar.lastElementChild !== serverEl) bar.append(serverEl);
    if (focused && document.activeElement !== focused) focused.focus({ preventScroll: true });
  }
  const nav = createVirtualNav({
    back: navBack, forward: navForward, signal: ac.signal,
    go: (st) => {
      if (st.win === 'plant' && st.key && views.get('plant') && !views.get('plant').navApply(st)) return false;
      if (!views.get(st.win) && !store.state.loaded) return false;
      open(st.win);
      return true;
    },
  });

  const failure = el('div', 'virtual-failure', { hidden: true, role: 'alert' });
  viewsHost.append(failure);

  function build(key, keep = {}) {
    if (key === 'plant') return createPlantView({ host: viewsHost, api, store, restore: keep.plant ?? null, onNav: () => { if (!nav.applying()) nav.record(here()); } });
    if (key === 'busmonitor') return createTelegramView({ host: viewsHost, api, store, kind: 'all', storeKey: 'busmonitor', feed: keep.feed ?? null });
    if (key === 'groupmonitor') return createTelegramView({ host: viewsHost, api, store, kind: 'group', storeKey: 'groupmonitor', feed: keep.feed ?? null });
    if (key === 'settings') return createSettingsView({ host: viewsHost, api, store, langOverride, onSettings, area: keep.area });
    return null;
  }

  function show() {
    const ready = store.state.loaded;
    const focused = navTools.contains(document.activeElement) ? document.activeElement : null;
    failure.hidden = ready || !store.state.error;
    if (!ready) { for (const v of views.values()) v.element.hidden = true; return; }
    if (!views.has(active)) { const v = build(active); if (v) views.set(active, v); }
    for (const [key, v] of views) { v.element.hidden = key !== active; if (key !== active) v.hide?.(); }
    views.get(active)?.show?.();
    placeBar(focused);
  }

  const titleOf = (key) => {
    if (key === 'plant') return t('Anlage');
    return FIXED.find((f) => f.key === key)?.title() ?? key;
  };

  const tab = (key, icon, { cls = '', tip = null } = {}) => createShellTab({ key, icon, title: titleOf(key), tip, active: key === active, cls,
    onClick: () => { if (key !== active) { open(key); nav.record(here()); } } });

  function renderTabs() {
    if (!alive) return;
    const sig = JSON.stringify([active, t('Anlage'), FIXED.map((f) => f.title())]);
    if (sig === tabSig) return;
    tabSig = sig;
    const home = tab('plant', 'sitemap-outline', { cls: 'is-home' });
    const fixed = FIXED.map((f) => tab(f.key, f.icon, { tip: f.tip() }));
    renderShellTabs(scroller, [], fixed, { fixedLeft: [home] });
  }

  function open(key) {
    if (!alive) return;
    active = key;
    show();
    renderTabs();
  }

  function relabel() {
    if (!alive) return;
    tabSig = '';
    serverStatus.refresh();
    crumbSig = '';
    for (const [key, v] of [...views]) {
      const keep = { feed: v.feed ?? null, area: v.area?.(), plant: key === 'plant' ? v.state?.() : null };
      v.destroy({ keepFeed: !!v.feed });
      views.delete(key);
      const next = store.state.loaded ? build(key, keep) : null;
      if (next) views.set(key, next);
    }
    show();
    renderTabs();
    drawConnection();
  }

  let closedShown = false;
  async function dropDialog() {
    const again = await ask(t('Verbindung zur Anlage getrennt'), { kind: 'error', title: t('OpenKNX Virtual'), buttons: [{ label: t('Erneut versuchen'), value: true, primary: true }, { label: t('Schließen'), value: false }] });
    if (again && alive) store.reload();
  }
  function drawConnection() {
    const s = store.state;
    if (s.loaded && s.connection === 'closed') { if (!closedShown) { closedShown = true; dropDialog(); } } else closedShown = false;
    if (!s.loaded && s.error) {
      const retry = el('button', 'msg-btn', { type: 'button', text: t('Erneut versuchen') });
      retry.addEventListener('click', () => { failure.hidden = true; store.reload(); });
      failure.replaceChildren(el('div', 'virtual-failure-text', { text: errorText(s.error) }), retry);
    }
  }

  const off = store.on((ev) => {
    if (!alive) return;
    if (ev.kind === 'coupling') return;
    if (ev.kind === 'connection') { drawConnection(); return; }
    drawConnection();
    show();
    if (!nav.current()) nav.record(here());
    renderTabs();
  });

  renderTabs();
  show();
  drawConnection();
  nav.record(here());

  return {
    open,
    attachLink: (link) => serverStatus.attach(link),
    relabel,
    destroy() {
      alive = false;
      ac.abort();
      off();
      serverStatus.destroy();
      crumbPath.destroy();
      for (const v of views.values()) v.destroy();
      views.clear();
      scroller.destroy();
    },
  };
}
