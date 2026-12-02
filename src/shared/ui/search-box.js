import { t } from './i18n.js';
import { createToolMenu } from './tool-menu.js';
import { createSearchBuilder } from './search-builder.js';
import { compileQuery, parseQuery } from '../core/search-query.js';
import { viewStorage } from '../platform/view-storage.js';

export const SEARCH_DELAY_MS = 150;
export const SEARCH_DELAY_MIN_ROWS = 250;
export const HISTORY_IDLE_MS = 5000;
export const SEARCH_HISTORY_KEY = 'openknx.search.history';
const LEGACY_PREFIX = 'openknx.search.';
export const SEARCH_HISTORY_MAX = 20;
export const searchDelayFor = (rows) => (rows >= SEARCH_DELAY_MIN_ROWS ? SEARCH_DELAY_MS : 0);

export function createSearchBox(box, { onChange = () => {}, value, history: keep = true, theme: themeOpt, themeFields, fields, gaStyle, builder: withBuilder = true, named = true, delay = 0, themeWide = false } = {}) {
  let props = { onChange, fields, gaStyle, builder: withBuilder, named, themeWide };
  let themed = themeFields;
  let theme = themeOpt ?? box.dataset.history ?? box.querySelector('input')?.id ?? 'feld';
  const ac = new AbortController();
  const on = (target, type, fn) => target.addEventListener(type, fn, { signal: ac.signal });

  const input = box.querySelector('input');
  const menu = createToolMenu();
  const field = document.createElement('span');
  field.className = 'search-field';
  const icon = document.createElement('span');
  icon.className = 'search-icon mdi mdi-magnify';
  const clear = document.createElement('button');
  clear.type = 'button'; clear.className = 'search-clear'; clear.title = t('Suche löschen'); clear.hidden = true;
  clear.innerHTML = '<span class="mdi mdi-close"></span>';
  const drop = document.createElement('button');
  drop.type = 'button'; drop.className = 'search-drop'; drop.title = t('Letzte Suchbegriffe'); drop.tabIndex = -1;
  drop.innerHTML = '<span class="mdi mdi-chevron-down"></span>';
  input.replaceWith(field);
  field.append(icon, input, clear);
  box.append(field, drop);

  const fitsHere = (v) => !parseQuery(v, props.named === false ? [] : (props.fields ?? [])).unknown.length;
  const fitsTheme = (v) => (themed ? !parseQuery(v, themed).unknown.length : fitsHere(v));
  const legacyHistory = () => {
    const st = viewStorage();
    const names = typeof st.keys === 'function' ? st.keys() : Array.from({ length: st.length }, (_, i) => st.key(i));
    const themed = SEARCH_HISTORY_KEY + '.';
    const lists = [];
    const keys = [SEARCH_HISTORY_KEY, ...names.filter((n) => typeof n === 'string' && n.startsWith(LEGACY_PREFIX) && n !== SEARCH_HISTORY_KEY && !n.startsWith(themed)).sort()];
    for (const k of keys) {
      try {
        const h = JSON.parse(st.getItem(k) || 'null');
        if (Array.isArray(h) && h.every((x) => typeof x === 'string')) lists.push(h.filter((x) => x.trim() && fitsTheme(x)));
      } catch { }
    }
    const out = [];
    for (let i = 0; out.length < SEARCH_HISTORY_MAX && lists.some((l) => i < l.length); i++) {
      for (const l of lists) if (i < l.length && !out.includes(l[i]) && out.length < SEARCH_HISTORY_MAX) out.push(l[i]);
    }
    return out;
  };
  const themeKey = () => `${SEARCH_HISTORY_KEY}.${theme}`;
  const stored = () => {
    if (!keep) return [];
    try {
      const raw = viewStorage().getItem(themeKey());
      if (raw === null || raw === undefined) {
        const merged = legacyHistory();
        if (merged.length) viewStorage().setItem(themeKey(), JSON.stringify(merged));
        return merged;
      }
      const h = JSON.parse(raw);
      return Array.isArray(h) ? h.filter((x) => typeof x === 'string') : [];
    } catch { return []; }
  };
  const history = () => stored().filter(props.themeWide ? fitsTheme : fitsHere);
  const fill = () => { drop.disabled = !history().length; };
  const hasPrivateTerm = () => {
    const priv = props.named === false ? [] : (props.fields ?? []).filter((f) => f.history === false).map((f) => f.key);
    if (!priv.length) return false;
    return compileQuery(input.value, props.fields, { gaStyle: props.gaStyle, named: true }).terms.some((x) => priv.includes(x.field));
  };
  let own = null;
  let idleTimer = null;
  const cancelIdle = () => { if (idleTimer !== null) { clearTimeout(idleTimer); idleTimer = null; } };
  const remember = () => {
    cancelIdle();
    const v = input.value.trim();
    if (!v || !keep || hasPrivateTerm()) return;
    check();
    if (regexMsg) return;
    let h = stored();
    if (own !== null && own !== v) h = h.filter((x) => x !== own);
    const isNew = own === v || !h.includes(v);
    h = [v, ...h.filter((x) => x !== v)].slice(0, SEARCH_HISTORY_MAX);
    own = isNew ? v : null;
    try { viewStorage().setItem(themeKey(), JSON.stringify(h)); } catch { }
    fill();
  };
  const commit = () => { remember(); own = null; };
  const show = () => { box.classList.toggle('is-active', !!input.value.trim()); clear.hidden = !input.value; };
  let baseTitle = null;
  let regexMsg = null;
  let extMsg = null;
  const paint = () => {
    const msg = regexMsg ?? extMsg;
    if (msg) {
      if (baseTitle === null) baseTitle = input.getAttribute('title') ?? '';
      input.title = msg;
    } else if (baseTitle !== null) {
      if (baseTitle) input.title = baseTitle; else input.removeAttribute('title');
      baseTitle = null;
    }
    box.classList.toggle('is-invalid', !!msg);
  };
  const check = () => {
    const fieldsOn = props.fields?.length > 0;
    const query = fieldsOn ? compileQuery(input.value, props.fields, { gaStyle: props.gaStyle, named: props.named !== false }) : null;
    const bad = query?.errors?.[0];
    regexMsg = bad ? t('Ungültiger regulärer Ausdruck: {term}', { term: bad.term }) : null;
    paint();
    return query;
  };
  let timer = null;
  const cancel = () => { if (timer !== null) { clearTimeout(timer); timer = null; } };
  const changed = () => { cancel(); show(); const query = check(); if (query) props.onChange(input.value, query); else props.onChange(input.value); };
  const typed = () => {
    const wait = typeof delay === 'function' ? delay() : delay;
    if (!(wait > 0)) { changed(); return; }
    cancel(); show(); check();
    timer = setTimeout(() => { timer = null; changed(); }, wait);
  };
  const flush = () => { if (timer !== null) changed(); };
  const armIdle = () => { cancelIdle(); if (keep) idleTimer = setTimeout(() => { idleTimer = null; remember(); }, HISTORY_IDLE_MS); };
  const touched = () => { if (idleTimer !== null) armIdle(); };
  on(input, 'input', () => { typed(); armIdle(); });
  on(input, 'keyup', touched);
  on(input, 'click', touched);
  on(input, 'select', touched);
  on(input, 'change', () => { flush(); commit(); });
  let pressed = false;
  let blurred = false;
  const UP = ['pointerup', 'pointercancel'];
  const onUp = () => {
    for (const ev of UP) document.removeEventListener(ev, onUp, true);
    pressed = false;
    if (blurred) { blurred = false; setTimeout(flush, 0); }
  };
  const stopWatch = () => document.removeEventListener('pointerdown', onDown, true);
  function onDown(e) {
    if (!input.isConnected) { stopWatch(); return; }
    if (input.contains(e.target)) return;
    pressed = true;
    for (const ev of UP) document.addEventListener(ev, onUp, { capture: true, signal: ac.signal });
  }
  const watch = () => document.addEventListener('pointerdown', onDown, { capture: true, signal: ac.signal });
  on(input, 'focus', () => { fill(); watch(); });
  if (document.activeElement === input) watch();
  on(input, 'blur', () => {
    commit();
    stopWatch();
    if (pressed) blurred = true; else flush();
  });
  const openMenu = (focus = false) => {
    fill();
    const items = history().map((v) => ({ kind: v, label: v, icon: 'history' }));
    if (!items.length) return;
    menu.open({ items, anchor: box, owner: drop, minWidth: box.getBoundingClientRect().width, cls: 'search-menu', focus,
      onPick: (v) => { input.value = v; changed(); commit(); input.focus(); } });
  };
  on(input, 'keydown', (e) => {
    if (e.defaultPrevented) return;
    if (e.key === 'Escape') { cancelIdle(); own = null; input.value = ''; changed(); }
    if (e.key === 'Enter') { flush(); commit(); }
    if (e.key === 'ArrowDown' && !menu.isOpen()) { e.preventDefault(); openMenu(true); }
  });
  on(clear, 'click', () => { cancelIdle(); own = null; input.value = ''; changed(); input.focus(); });
  on(drop, 'click', () => { if (menu.isOpen(drop)) menu.close(); else { input.focus(); openMenu(); } });
  fill();

  let builder = null;
  let helpBtn = null;
  const applyText = (text) => { input.value = text; changed(); commit(); input.focus(); };
  const toggleBuilder = () => {
    builder ??= createSearchBuilder();
    if (builder.isOpen()) { builder.close(); return; }
    builder.open({ anchor: box, owner: helpBtn, fields: props.fields, gaStyle: props.gaStyle, text: input.value, onApply: applyText, restoreFocus: input });
  };
  const syncHelp = () => {
    const want = props.fields?.length > 0 && props.builder !== false;
    box.classList.toggle('has-help', want);
    if (want && !helpBtn) {
      helpBtn = document.createElement('button');
      helpBtn.type = 'button'; helpBtn.className = 'search-help'; helpBtn.title = t('Suche zusammenstellen'); helpBtn.tabIndex = 0;
      helpBtn.setAttribute('aria-haspopup', 'dialog');
      helpBtn.innerHTML = '<span class="mdi mdi-filter-variant"></span>';
      helpBtn.addEventListener('click', toggleBuilder, { signal: ac.signal });
      drop.before(helpBtn);
    } else if (!want && helpBtn) {
      builder?.close();
      helpBtn.remove(); helpBtn = null;
    }
    check();
  };
  syncHelp();

  const set = (v) => { cancel(); cancelIdle(); own = null; input.value = v ?? ''; show(); check(); };
  if (value !== undefined) set(value);

  return {
    set,
    flush,
    setError(text) { extMsg = text || null; paint(); },
    update(next = {}) {
      if ('themeFields' in next) themed = next.themeFields;
      if ('themeWide' in next) props = { ...props, themeWide: !!next.themeWide };
      if ('theme' in next && next.theme && next.theme !== theme) { commit(); theme = next.theme; fill(); }
      if (next.onChange) props = { ...props, onChange: next.onChange };
      if ('fields' in next || 'gaStyle' in next || 'builder' in next || 'named' in next) {
        props = { ...props, ...('fields' in next && { fields: next.fields }), ...('gaStyle' in next && { gaStyle: next.gaStyle }), ...('builder' in next && { builder: next.builder }), ...('named' in next && { named: next.named }) };
        syncHelp();
      }
      if ('value' in next) set(next.value);
    },
    destroy() {
      ac.abort();
      cancel();
      cancelIdle();
      extMsg = null;
      menu.destroy();
      builder?.destroy();
      props = { ...props, fields: undefined };
      syncHelp();
      field.replaceWith(input);
      drop.remove();
      box.classList.remove('is-active', 'is-invalid', 'has-help');
    },
  };
}
