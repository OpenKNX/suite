import { el } from './dom.js';
import { isDeleteKey, isRenameKey, typing } from './keys.js';
import { withoutStraySeparators } from './context-menu.js';
import { refreshTip } from './tooltip.js';

export function createToolMenu() {
  let cur = null;
  let alive = true;

  function close() { cur?.close(); }

  function open({ items = [], anchor, owner = anchor, onPick, selected = null, check = false, multi = false, minWidth = 0, cls = '', focus = false, onRemove, tips = false }) {
    close();
    if (!alive || !items.length || !anchor) return;
    const ac = new AbortController();
    const m = el('div', `tool-menu ${cls}`.trim(), { role: 'menu', ...(tips && { 'data-tooltips': '' }) });
    let picks = [];
    let rows = [];
    let active = -1;
    let byKey = false;
    function build(rawList, sel) {
      const list = withoutStraySeparators(rawList);
      const radio = !multi && sel !== null;
      const on = (it) => (multi ? Boolean(it.checked) : it.kind === sel);
      const activeKind = active >= 0 ? picks[active]?.kind : undefined;
      picks = list.filter((it) => !it.separator);
      const old = tips ? rows : [];
      rows = picks.map((it) => {
        const row = el('div', 'tool-menu-item' + (on(it) ? ' is-selected' : '') + (it.disabled ? ' is-disabled' : ''),
          { ...(it.disabled && { 'aria-disabled': 'true' }), ...(it.title && { title: it.title }), role: multi ? 'menuitemcheckbox' : radio && !it.command ? 'menuitemradio' : 'menuitem', 'data-kind': it.kind, ...(it.action && { 'data-action': it.action }), ...(((radio && !it.command) || multi) && { 'aria-checked': String(on(it)) }) },
          check || multi ? el('span', `tool-menu-check mdi${on(it) ? ' mdi-check' : ''}`, { 'aria-hidden': 'true' }) : null,
          el('span', `tool-menu-icon mdi mdi-${it.icon} ${it.iconCls ?? ''}`.trim()), el('span', '', { text: it.label }),
          it.extra && !it.disabled ? el('button', 'tool-menu-extra', { type: 'button', tabindex: '-1', title: it.extra.title, 'aria-label': it.extra.title, 'data-action': 'extra' }, el('span', `mdi mdi-${it.extra.icon}`)) : null,
          it.remove ? el('button', 'tool-menu-remove', { type: 'button', tabindex: '-1', title: it.remove.title, 'aria-label': it.remove.title, 'data-action': 'remove' }, el('span', 'mdi mdi-close')) : null);
        const keep = old.find((r) => r.dataset.kind === String(it.kind));
        if (keep) { refreshRow(keep, row); keep.toolItem = it; return keep; }
        row.toolItem = it;
        row.addEventListener('mousedown', (e) => { if (e.target.closest?.('.tool-menu-remove, .tool-menu-extra')) e.preventDefault(); });
        row.addEventListener('click', (e) => {
          const item = row.toolItem;
          if (item.extra && !item.disabled && e.target.closest?.('.tool-menu-extra')) { e.stopPropagation(); extra(item); return; }
          if (item.remove && e.target.closest?.('.tool-menu-remove')) { e.stopPropagation(); remove(item.kind); return; }
          if (!item.disabled) pick(item.kind);
        });
        row.addEventListener('pointermove', () => { setActive(rows.indexOf(row)); byKey = false; });
        return row;
      });
      let next = 0;
      const seps = tips ? [...m.querySelectorAll('.tool-menu-sep')] : [];
      const nodes = list.map((it) => (it.separator ? seps.shift() ?? el('div', 'tool-menu-sep', { role: 'separator' }) : rows[next++]));
      if (!tips) m.replaceChildren(...nodes);
      else {
        nodes.forEach((n, i) => { if (m.children[i] !== n) m.insertBefore(n, m.children[i] ?? null); });
        while (m.children.length > nodes.length) m.lastElementChild.remove();
      }
      active = -1;
      if (activeKind !== undefined) { const i = picks.findIndex((it) => it.kind === activeKind); if (i >= 0) setActive(i); }
    }
    build(items, selected);
    function refreshRow(row, fresh) {
      for (const name of ['class', 'role', 'data-action', 'aria-disabled', 'aria-checked']) {
        const v = fresh.getAttribute(name);
        if (v === null) row.removeAttribute(name); else if (row.getAttribute(name) !== v) row.setAttribute(name, v);
      }
      const title = fresh.getAttribute('title');
      if (title === null) { row.removeAttribute('title'); if (row.dataset.tooltipTitle !== undefined) { delete row.dataset.tooltipTitle; refreshTip(row); } }
      else if (title !== (row.getAttribute('title') ?? row.dataset.tooltipTitle)) row.setAttribute('title', title);
      const same = row.childNodes.length === fresh.childNodes.length && [...row.childNodes].every((n, i) => n.isEqualNode(fresh.childNodes[i]));
      if (!same) row.replaceChildren(...fresh.childNodes);
    }
    function setActive(i) {
      active = Math.max(0, Math.min(rows.length - 1, i));
      rows.forEach((r, j) => r.classList.toggle('is-active', j === active));
    }
    function extra(it) { doClose(); if (alive) it.extra.onAction?.(it.kind); }
    function remove(kind) {
      if (!onRemove) return;
      const at = picks.findIndex((it) => it.kind === kind);
      const marked = active >= 0 && byKey;
      const left = onRemove(kind);
      if (!Array.isArray(left) || !left.length) { doClose(); return; }
      selected = selected === kind ? null : selected;
      active = -1;
      build(left, selected);
      if (marked) setActive(Math.min(at < 0 ? 0 : at, rows.length - 1));
    }
    function pick(kind) { if (multi) { if (alive) onPick?.(kind); return; } doClose(); if (alive) onPick?.(kind); }
    function doClose(refocus = false) {
      ac.abort();
      m.remove();
      owner?.classList.remove('is-open');
      owner?.setAttribute?.('aria-expanded', 'false');
      if (cur?.element === m) cur = null;
      if (refocus) owner?.focus?.();
    }
    const full = document.fullscreenElement;
    (anchor.closest?.('dialog[open]') ?? (full && full !== document.documentElement && full !== document.body && full.contains(anchor) ? full : null) ?? document.body).append(m);
    const r = anchor.getBoundingClientRect();
    const btn = owner?.closest?.('.tool-split') ?? anchor;
    const width = Math.max(minWidth, btn.getBoundingClientRect().width, r.width);
    if (width) m.style.minWidth = `${Math.round(width)}px`;
    m.style.left = `${Math.round(Math.max(0, Math.min(r.left, innerWidth - m.getBoundingClientRect().width - 2)))}px`;
    const mh = m.getBoundingClientRect().height;
    const below = innerHeight - Math.round(r.bottom) - 2;
    const above = Math.round(r.top) - 2;
    if (mh <= below) m.style.top = `${Math.round(r.bottom)}px`;
    else {
      const up = above > below;
      const room = Math.max(0, up ? above : below);
      if (mh > room) { m.style.maxHeight = `${room}px`; m.style.overflowY = 'auto'; }
      m.style.top = `${up ? Math.round(r.top) - Math.min(mh, room) : Math.round(r.bottom)}px`;
    }
    owner?.classList.add('is-open');
    owner?.setAttribute?.('aria-expanded', 'true');
    if (focus) { setActive(Math.max(0, picks.findIndex((it) => it.kind === selected))); byKey = true; }
    const o = { signal: ac.signal, capture: true };
    document.addEventListener('pointerdown', (e) => { if (!m.contains(e.target) && !owner?.contains(e.target)) doClose(); }, o);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.preventDefault(); doClose(true); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); byKey = true; setActive(active + 1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); byKey = true; setActive(active < 0 ? rows.length - 1 : active - 1); }
      else if (e.key === 'Home') { e.preventDefault(); byKey = true; setActive(0); }
      else if (e.key === 'End') { e.preventDefault(); byKey = true; setActive(rows.length - 1); }
      else if ((e.key === 'Enter' || e.key === ' ') && (active >= 0 || !typing(e.target))) { e.preventDefault(); e.stopPropagation(); if (active >= 0 && !picks[active].disabled) pick(picks[active].kind); }
      else if (isRenameKey(e) && byKey && active >= 0 && picks[active].extra && !picks[active].disabled) { e.preventDefault(); e.stopPropagation(); extra(picks[active]); }
      else if (isDeleteKey(e) && byKey && active >= 0 && picks[active].remove) { e.preventDefault(); e.stopPropagation(); remove(picks[active].kind); }
      else if (e.key === 'Tab') doClose();
    }, o);
    window.addEventListener('blur', () => doClose(), { signal: ac.signal });
    document.addEventListener('fullscreenchange', () => doClose(), { signal: ac.signal });
    cur = { element: m, owner, close: () => doClose(), update: ({ items: list, selected: sel = selected } = {}) => { if (list?.length) build(list, sel); } };
  }

  return {
    open, close,
    update: (o) => { cur?.update(o); },
    isOpen: (owner) => !!cur && (!owner || cur.owner === owner),
    get element() { return cur?.element ?? null; },
    destroy() { if (!alive) return; close(); alive = false; },
  };
}
