import * as model from '../core/model.js';
import { findPage, findPath, hasCoTreeFlag, allObjs } from '../core/model.js';
import { singleLine } from '../core/format.js';
import { createDeviceQuery } from './device-search-fields.js';
import { deviceSearchText } from './device-search-state.js';
import { $, el } from './dom.js';
import { highlightOn } from './highlight-layer.js';
import { markedText } from './search-highlight.js';
import { t, locale } from './i18n.js';
import { createContextMenu } from './context-menu.js';
import { foldMenu, foldChanges, isFoldAction, FOLD_TOGGLE } from './fold-menu.js';
import { revealOpenedSubtree } from './reveal-row.js';
import { appTitle } from '../device/app-title.js';
import { normalizeMulti, nextTreeSelection } from '../core/multi-page.js';

export function findPageByName(pages, text) {
  const norm = (s) => singleLine(s).trim().toLowerCase();
  const whole = norm(text);
  if (!whole) return null;
  const parts = String(text).split('/').map(norm);
  const walk = (list, trail, match) => {
    for (const p of list) {
      const here = [...trail, p];
      if (match(here)) return { id: p.id, path: here.map((x) => x.id) };
      const f = walk(p.children, here, match);
      if (f) return f;
    }
    return null;
  };
  const single = walk(pages, [], (here) => norm(here[here.length - 1].title) === whole);
  if (single || parts.length < 2 || parts.some((x) => !x)) return single;
  return walk(pages, [], (here) => {
    if (norm(here[here.length - 1].title) !== parts[parts.length - 1]) return false;
    let i = 0;
    for (const a of here.slice(0, -1)) if (i < parts.length - 1 && norm(a.title) === parts[i]) i++;
    return i === parts.length - 1;
  });
}

export function pagePathFor(pages, id) {
  const trail = (function find(list, up) {
    for (const p of list) {
      const here = [...up, p];
      if (p.id === id) return here;
      const f = find(p.children, here);
      if (f) return f;
    }
    return null;
  })(pages, []);
  if (!trail) return null;
  const names = trail.map((p) => singleLine(p.title).trim());
  for (let k = 0; k < names.length; k++) {
    const cand = names.slice(names.length - 1 - k).join('/');
    if (findPageByName(pages, cand)?.id === id) return cand;
  }
  return null;
}

export function createTree(ctx) {
  let treeMenu = null;
  let reveal = null;
  let revealTimer = 0;
  function markReveal(area, key, on = true) {
    reveal = on ? { area, key } : null;
    clearTimeout(revealTimer);
    revealTimer = setTimeout(() => { reveal = null; }, 0);
  }
  const deviceQuery = createDeviceQuery();
  const isChanged = (node) => model.isChanged(ctx.S.model, ctx.S.values, ctx.S.defaults, node, ctx.memo.changed);

  const ownChanged = (node) => model.ownChanged(ctx.S.model, ctx.S.values, ctx.S.defaults, node);

  const isShown = (n) => model.isShown(ctx.S.model, ctx.S.values, n);

  const hasOwnContent = (page) => model.hasOwnContent(ctx.S.model, ctx.S.values, page);

  function renderTree(area = 'main') {
    const host = area === 'split' ? ctx.splitTree?.() : (ctx.treeHost?.() ?? $('#tree'));
    if (!host) return;
    ctx.scheduleSave?.();
    const top = host.scrollTop;
    host.replaceChildren();
    host.classList.remove('tree--flat');
    const V = area === 'split' ? ctx.S.split : ctx.S;
    if (!V.expanded) { V.expanded = new Set(ctx.S.expanded); V.expandedInit = !!ctx.S.expandedInit; }
    let autoSel = false;
    const choice0 = [V.selected.params, V.selected.coms, V.mem?.seg].join('\u0000');
    const tree = { expanded: V.expanded, rerender: () => renderTree(area), area, multi: V.tab === 'params' };
    const select = (sync = true) => { ctx.setActiveArea?.(area); ctx.render(false, area); if (sync) ctx.syncDeviceHash?.(ctx.S, area); };
    if (V.tab === 'params') {
      const pages = pagesOnce();
      ctx.S.pages = pages;
      const flat = [];
      (function walk(list) { for (const p of list) { flat.push(p); walk(p.children); } })(pages);
      if (!V.expandedInit && pages[0]) { if (!V.expanded.size) V.expanded.add(pages[0].id); V.expandedInit = true; }
      if (area === 'split') {
        V.selected.params ??= ctx.S.selected.params;
        if (V.selected.params && V.revealed !== V.selected.params) {
          for (const p of (findPath(pages, V.selected.params) ?? []).slice(0, -1)) V.expanded.add(p.id);
          V.revealed = V.selected.params;
        }
      }
      const multi = normalizeMulti(V, flat);
      const cur = flat.find((p) => p.id === V.selected.params);
      if (multi) { } else if (!cur) V.selected.params = (flat.find(hasOwnContent) ?? flat[0])?.id ?? null;
      else if (cur.kind === 'ch' && cur.children.length) V.selected.params = (cur.children.find(hasOwnContent) ?? cur.children[0]).id;
      const q = deviceQuery('pages', deviceSearchText(ctx, area, 'params'), {}, area);
      const matchSelf = (p) => q.match((k) => (k === 'name' ? p.title : undefined));
      const whole = (list) => list.map((p) => ({ ...p, children: whole(p.children), forceOpen: p.children.length > 0 }));
      const prune = (list) => list.map((p) => {
        if (matchSelf(p)) return { ...p, children: whole(p.children), forceOpen: p.children.length > 0 };
        const kids = prune(p.children);
        return kids.length ? { ...p, children: kids, forceOpen: true } : null;
      }).filter(Boolean);
      const shown = q ? prune(pages) : pages;
      V.searchNoPage = false;
      if (q && !multi) {
        const kept = new Set();
        (function ids(list) { for (const p of list) { kept.add(p.id); ids(p.children); } })(shown);
        const cur2 = flat.find((p) => p.id === V.selected.params);
        const shownPage = cur2?.kind === 'ch' && cur2.children.length ? (cur2.children.find(hasOwnContent) ?? cur2.children[0]) : cur2;
        if (!shownPage || !kept.has(shownPage.id)) {
          const matched = new Set();
          (function walk(list, inherited) { for (const p of list) { const m = inherited || matchSelf(p); if (m) matched.add(p.id); walk(p.children, m); } })(pages, false);
          const hit = flat.find((p) => kept.has(p.id) && matched.has(p.id) && hasOwnContent(p));
          if (hit) { V.selected.params = hit.id; V.revealed = undefined; autoSel = true; } else V.searchNoPage = true;
        }
      }
      if (q) (function open(list) { for (const p of list) if (p.forceOpen) { V.expanded.add(p.id); open(p.children); } })(shown);
      host.classList.toggle('tree--flat', pages.length > 0 && !pages.some((p) => p.children.length));
      host.append(treeList(shown, (p) => ({
        key: p.id, label: p.title, mark: q ? { query: q, field: 'name' } : null, icon: p.icon, kids: p.children, selected: p.id === V.selected.params || !!multi?.some((m) => m.id === p.id), active: p.id === V.selected.params, kind: p.kind, changed: ownChanged(p.node), changedDeep: isChanged(p.node),
        onSelect: (e) => {
          if (e && (e.ctrlKey || e.metaKey || e.shiftKey)) {
            const rowIds = [];
            (function rows(list) { for (const x of list) { rowIds.push(x.id); if (x.children.length && V.expanded.has(x.id)) rows(x.children); } })(shown);
            const ids = multi ? multi.map((m) => m.id) : [V.selected.params];
            const rep = (x) => (!hasOwnContent(x) && x.children.length ? (x.children.find(hasOwnContent) ?? x.children[0]) : x);
            const byId = new Map(flat.map((x) => [x.id, x]));
            const ctrl = e.ctrlKey || e.metaKey;
            const next = nextTreeSelection({ ids, anchor: V.multi?.anchor ?? V.selected.params, base: V.multi?.base ?? [] }, ctrl && !e.shiftKey ? rep(p).id : p.id, { ctrl, shift: e.shiftKey }, rowIds, { lead: true });
            if (!next.ids.length) { next.ids = [rep(p).id]; next.anchor = next.active = rep(p).id; next.base = []; }
            const mapOf = (list) => [...new Set(list.map((id) => rep(byId.get(id) ?? p).id))];
            const mapped = mapOf(next.ids);
            const active = rep(byId.get(next.active) ?? p).id;
            V.multi = { ids: mapped, anchor: next.anchor, active, base: mapOf(next.base) };
            V.selected.params = active;
            select(false);
            return;
          }
          V.multi = null;
          if (!hasOwnContent(p) && p.children.length) {
            if (!findPage(p.children, V.selected.params)) V.selected.params = (p.children.find(hasOwnContent) ?? p.children[0]).id;
          } else V.selected.params = p.id;
          select();
        },
      }), 0, tree));
    } else if (V.tab === 'coms') {
      ctx.S.useCoFlag ??= hasCoTreeFlag(ctx.S.model.dynamic);
      const root = { key: 'root', title: appTitle(ctx.S), icon: null, ...ctx.buildComTree(ctx.S.model.dynamic, ctx.S.useCoFlag) };
      ctx.S.comRoot = root;
      const flat = [root];
      (function walk(g) { for (const c of g.groups) { flat.push(c); walk(c); } })(root);
      if (!flat.find((g) => g.key === V.selected.coms)) V.selected.coms = 'root';
      ctx.S.comFlat = flat;
      host.append(treeList([root], (g) => ({
        key: g.key, label: g.title, icon: g.icon, count: allObjs(g).length, kids: g.groups, kind: g.key === 'root' ? 'root' : 'group',
        selected: g.key === V.selected.coms,
        onSelect: () => { V.selected.coms = g.key; V.highlightCo = null; select(); },
      }), 0, tree));
    } else if (V.tab === 'memory') {
      const segs = ctx.S.model.segments ?? [];
      if (!segs.some((s) => s.id === V.mem.seg)) V.mem.seg = (segs.find((s) => s.name === 'Parameters') ?? segs[0])?.id ?? null;
      host.append(treeList(segs, (s) => ({
        key: 'seg' + s.id, label: t('{name} ({size} Byte)', { name: s.name, size: s.size.toLocaleString(locale()) }), icon: 'memory', kind: 'seg',
        selected: s.id === V.mem.seg,
        onSelect: () => { V.mem.seg = s.id; V.mem.byte = null; V.mem.sel = null; select(); },
      }), 0, tree));
    } else {
      const chans = ctx.buildChannels();
      host.append(treeList(chans, (c) => ({
        key: 'c' + c.id, label: c.title, icon: c.icon, kind: 'ch', selected: false, onSelect: () => {},
      }), 0, tree));
    }
    if (top) host.scrollTop = top;
    if (reveal?.area === area) {
      const li = [...host.querySelectorAll('li.tree-node')].find((x) => x.dataset.key === reveal.key);
      if (li) revealOpenedSubtree(host, li);
    }
    if ([V.selected.params, V.selected.coms, V.mem?.seg].join('\u0000') !== choice0) {
      if (autoSel) { const st = ctx.S; queueMicrotask(() => ctx.syncDeviceHash?.(st, area)); }
      else ctx.pullDeviceHash?.(ctx.S, area);
    }
  }

  function pagesOnce() {
    const m = ctx.memo.pagesOf;
    if (m && ctx.memo.changed && m.changed === ctx.memo.changed && m.st === ctx.S && m.model === ctx.S.model) return m.pages;
    const pages = ctx.buildPages(ctx.S.model.dynamic);
    ctx.memo.pagesOf = { changed: ctx.memo.changed, st: ctx.S, model: ctx.S.model, pages };
    return pages;
  }

  function treeList(items, describe, depth = 0, tree = { expanded: ctx.S.expanded, rerender: () => renderTree(), area: 'main' }) {
    if (depth === 0) {
      const foldables = [];
      const paths = new Map();
      (function walk(list, up) {
        for (const it of list) {
          const d = describe(it);
          const path = [...up, d.key];
          paths.set(d.key, path);
          if (d.kids?.length && d.kind !== 'root') foldables.push({ key: d.key, path, open: tree.expanded.has(d.key) });
          if (d.kids?.length) walk(d.kids, path);
        }
      })(items, []);
      tree.folds = { foldables, paths };
    }
    const ul = el('ul', `tree-list tree-list--depth${Math.min(depth, 3)}`, { role: 'group' });
    for (const it of items) {
      const d = describe(it);
      const hasKids = !!d.kids?.length;
      const open = tree.expanded.has(d.key) || d.key === 'root';
      const li = el('li', `tree-node tree-node--${d.kind}` + (depth === 0 ? ' tree-node--top' : '') + (open ? ' open' : '') + (hasKids ? ' has-children' : ''),
        { role: 'treeitem', 'aria-expanded': hasKids ? String(open) : false, 'data-key': d.key });
      const labelEl = (x) => {
        const marked = x.mark ? markedText(x.label, x.mark) : null;
        return marked ? el('span', 'tree-label', {}, marked) : el('span', 'tree-label', { text: singleLine(x.label) || (x.kind === 'ch' ? '' : t('(ohne Namen)')) });
      };
      const row = el('div', 'tree-item' + (d.selected ? ' selected' : '') + (highlightOn(ctx, tree.area) && (depth === 0 ? d.changedDeep : d.changed) ? ' is-changed' : ''));
      const tog = el('span', 'tree-toggle mdi ' + (hasKids && d.kind !== 'root' ? (open ? 'mdi-minus' : 'mdi-plus') : ''));
      const toggle = () => { tree.expanded.has(d.key) ? tree.expanded.delete(d.key) : tree.expanded.add(d.key); };
      tog.addEventListener('click', (e) => { e.stopPropagation(); const was = tree.expanded.has(d.key); toggle(); markReveal(tree.area, d.key, hasKids && !was); tree.rerender(); });
      row.append(tog, ctx.iconEl(d.icon, 'tree-icon') ?? el('span', 'tree-icon tree-icon--empty'), labelEl(d));
      if (d.count !== undefined) row.append(el('span', 'tree-count', { text: d.count }));
      if (tree.multi) row.addEventListener('mousedown', (e) => { if (e.shiftKey) e.preventDefault(); });
      row.addEventListener('click', (e) => {
        if (tree.multi && (e.ctrlKey || e.metaKey || e.shiftKey)) { d.onSelect(e); return; }
        const was = tree.expanded.has(d.key);
        if (hasKids && depth === 0 && !(d.active ?? d.selected)) toggle(); else if (hasKids) tree.expanded.add(d.key);
        markReveal(tree.area, d.key, hasKids && !was && tree.expanded.has(d.key));
        d.onSelect();
      });
      row.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        const folds = tree.folds ?? { foldables: [], paths: new Map() };
        const items = [
          { action: 'open', icon: 'folder-open-outline', label: t('Öffnen'), gesture: 'click' },
          ...(folds.foldables.length ? [{ separator: true }, ...foldMenu(folds.foldables, d.key, folds.paths.get(d.key))] : []),
        ];
        treeMenu ??= createContextMenu();
        treeMenu.open(items, e.clientX, e.clientY, (action) => {
          if (action === 'open') { const was = tree.expanded.has(d.key); if (hasKids) tree.expanded.add(d.key); markReveal(tree.area, d.key, hasKids && !was); d.onSelect(); return; }
          if (!isFoldAction(action)) return;
          const changes = foldChanges(folds.foldables, action, d.key, folds.paths.get(d.key));
          const opening = action === FOLD_TOGGLE && changes.length === 1 && !tree.expanded.has(changes[0]);
          for (const k of changes) tree.expanded.has(k) ? tree.expanded.delete(k) : tree.expanded.add(k);
          markReveal(tree.area, changes[0], opening);
          tree.rerender();
        }, { target: e.target });
      });
      li.append(row);
      if (hasKids && open) {
        const sub = el('div', 'tree-children');
        sub.append(treeList(d.kids, describe, depth + 1, tree));
        li.append(sub);
      }
      ul.append(li);
    }
    return ul;
  }

  return { isChanged, ownChanged, isShown, hasOwnContent, renderTree, treeList };
}
