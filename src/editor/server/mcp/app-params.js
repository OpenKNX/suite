import { isDeepStrictEqual } from 'node:util';
import { singleLine } from '../../../shared/core/format.js';
import { isOnlineButton } from '../../../shared/core/param-items.js';
import { cellPlacer, isBareChannel } from '../../../shared/core/model.js';
import { atOnce, every } from './slices.js';

function whenOut(list, page) {
  const all = [...new Set(list.map((x) => x.when))];
  return all.includes(page) || all.includes(undefined) ? {} : { when: all.length === 1 ? all[0] : all };
}

const PLACEHOLDER = /\{\{\s*([A-Za-z_]\w*)\s*\}\}/g;

function sectionsOf(tpl) {
  const out = [{ template: null, dynamic: tpl.dynamic ?? [], params: tpl.params, calcs: tpl.calcs, validations: tpl.validations, args: {} }];
  (function add(defs) {
    for (const d of Object.values(defs ?? {})) {
      out.push({ template: d.id, dynamic: d.dynamic, params: d.params, calcs: d.calcs, validations: d.validations, args: d.args });
      add(d.subDefs);
    }
  })(tpl.moduleDefs);
  return out;
}

function typeOut(t) {
  const out = { kind: t.kind };
  for (const k of ['min', 'max', 'step']) if (Number.isFinite(t[k])) out[k] = t[k];
  if (t.kind === 'text') { if (t.size) out.max_bytes = Math.floor(t.size / 8); if (t.pattern) out.pattern = t.pattern; }
  if (t.kind === 'time' && t.unit) out.unit = t.unit;
  if (t.kind === 'ip' && t.version) out.version = t.version;
  if (t.kind === 'color' && t.space) out.space = t.space;
  if (t.enums) out.options = t.enums.map((e) => [e.v, singleLine(e.text)]);
  return out;
}

export const describeApplication = (tpl) => atOnce(describeSteps(tpl));

export function* describeSteps(tpl) {
  const due = every(128);
  const sections = sectionsOf(tpl);
  const helps = new Set(tpl.helpContexts ?? []);
  const help = (id) => (id && helps.has(id) ? { help_id: id } : {});
  const short = (id) => (id.startsWith(`${tpl.id}_`) ? id.slice(tpl.id.length + 1) : id);
  const own = new Map();
  for (const s of sections) for (const ref of Object.keys(s.params)) { own.set(ref, s); if (due()) yield; }

  const types = {};
  const conditions = {};
  const rows = [];
  const items = new Map();
  const places = new Map();
  const active = new Set();
  const elsewhere = new Map();
  const activeAt = (ref, when) => { active.add(ref); (elsewhere.get(ref) ?? elsewhere.set(ref, new Set()).get(ref)).add(when ?? true); };
  const mentioned = new Set();
  const assigned = new Map();
  const argsUsed = new Map(sections.map((s) => [s.template, new Set()]));
  const modules = [];
  const mention = (ref) => { if (ref) mentioned.add(ref); };

  function text(s, value, tpr) {
    for (const m of String(value ?? '').matchAll(PLACEHOLDER)) argsUsed.get(s.template).add(m[1]);
    if (tpr && String(value ?? '').includes('{{')) { mention(tpr); return { text_parameter: tpr }; }
    return {};
  }

  function parameter(s, ref, { node = null, cell = null, hidden = false } = {}) {
    const p = s.params[ref];
    const t = tpl.types[p.type];
    const key = t ? short(p.type) : 'unknown';
    types[key] ??= t ? typeOut(t) : { kind: 'unknown' };
    const base = p.baseValue && s.args[p.baseValue]?.name;
    if (base) argsUsed.get(s.template).add(base);
    const unit = singleLine(p.suffix);
    const item = {
      id: ref, name: p.name ?? '', ...(p.text && { text: p.text }), ...text(s, p.text, p.tpr), type: key, default: p.value, ...(p.initial !== undefined && p.initial !== p.value && { initial_value: p.initial }), ...(base && { default_plus_argument: base }),
      ...(unit && { unit }), ...help(node?.help), ...(p.access === 'Read' && { read_only: true }),
      ...((hidden || p.access === 'None' || t?.kind === 'raw') && { never_shown: true }), ...cell,
    };
    text(s, p.suffix);
    items.set(ref, item);
    return item;
  }

  function* section(s) {
    const put = (page, item) => { page.rows.push(item); return item; };
    const newPage = (props, parents) => ({ ...props, ...(s.template && { template: s.template }), parents, rows: [], children: [] });
    const root = newPage({}, []);

    function* walk(nodes, page, when, at) { for (const n of nodes) { if (due()) yield; yield* node(n, page, when, at); } }
    function* node(n, page, when, at) {
      const cond = (id) => (id === page.when ? {} : { when: id });
      const cell = at.place && n.cell ? cellOut(s, at, n) : at.cell;
      switch (n.t) {
        case 'choose':
          mention(n.ref);
          for (const w of n.whens) {
            const id = `c${w.wid}`;
            const not = n.whens.filter((x) => x !== w && !x.def && x.test !== undefined).map((x) => x.test);
            conditions[id] = { parameter: n.ref, ...(w.def || w.test === undefined ? { default: true, not } : { test: w.test }), ...(when && { and: when }) };
            yield* walk(w.children, page, id, at);
          }
          return;
        case 'p': {
          active.add(n.ref);
          if (!own.has(n.ref)) return;
          const hidden = at.hidden || (!page.id && !s.template && !tpl.preEts4);
          const list = places.get(n.ref);
          if (list) { list.push({ page, when }); if (!hidden && items.get(n.ref).never_shown) unhide(n.ref); return; }
          places.set(n.ref, [{ page, when }]);
          put(page, parameter(own.get(n.ref), n.ref, { node: n, cell, hidden }));
          return;
        }
        case 'sep':
          if (n.access !== 'None' && !at.hidden && n.text) put(page, { heading: singleLine(n.text), ...text(s, n.text, n.tpr), ...help(n.help), ...cell, ...cond(when) });
          return;
        case 'btn':
          if (n.access !== 'None' && !at.hidden) put(page, { button: singleLine(n.text) || n.handler || '', id: n.id, ...(isOnlineButton(n) && { online: true }), ...text(s, n.text, n.tpr), ...cell, ...cond(when) });
          return;
        case 'as':
          if (n.source) { activeAt(n.source, when); mention(n.source); }
          if (n.target) active.add(n.target);
          mention(n.target);
          if (n.target) (assigned.get(n.target) ?? assigned.set(n.target, []).get(n.target)).push({ ...(n.source ? { from: n.source } : { value: n.value ?? '' }), ...(when && { when }) });
          return;
        case 'module': {
          const item = put(page, { module: n.id, template: n.def, ...(at.repeat && { repeat: at.repeat }), ...cond(when) });
          modules.push({ item, node: n });
          return;
        }
        case 'repeat':
          mention(n.ref);
          yield* walk(n.children, page, when, { ...at, repeat: [...(at.repeat ?? []), { count: n.count, ...(n.ref && { plus_parameter: n.ref }) }] });
          return;
        case 'ch': case 'pb': case 'cib': {
          if (n.pref) activeAt(n.pref, when);
          const none = n.t === 'pb' && n.access === 'None';
          const hidden = at.hidden || (none && !(tpl.preEts4 && !n.inline));
          if (n.t === 'cib' || isBareChannel(tpl, null, n) || (n.t === 'pb' && (n.inline || none || hidden))) {
            const grid = n.layout === 'Grid' || n.layout === 'Table';
            yield* walk(n.children, page, when, { ...at, hidden, cell, ...(grid ? { grid: n, place: cellPlacer(n) } : {}) });
            return;
          }
          const sub = newPage({
            id: n.id, title: n.text ?? '', ...text(s, n.text, n.tpr), kind: n.t === 'ch' ? 'channel' : 'page', ...(page.id && { parent: page.id }), ...(at.repeat && { repeat: at.repeat }),
            when, ...help(n.help),
          }, page.id ? [...page.parents, page.id] : []);
          sub.show = cond(when);
          page.children.push(sub);
          const grid = n.layout === 'Grid' || n.layout === 'Table';
          yield* walk(n.children, sub, when, { hidden, ...(grid && { grid: n, place: cellPlacer(n) }) });
        }
      }
    }
    yield* walk(s.dynamic, root, undefined, { hidden: false });
    (function collect(page) {
      if (page.rows.length || page.id) for (const item of page.rows.length ? page.rows : [null]) rows.push({ page, item });
      for (const c of page.children) collect(c);
    })(root);
  }

  function unhide(ref) {
    const p = own.get(ref).params[ref];
    if (p.access !== 'None' && tpl.types[p.type]?.kind !== 'raw') delete items.get(ref).never_shown;
  }
  function cellOut(s, { grid, place }, n) {
    const { r, c } = place(n);
    const head = (x) => { if (x?.text?.trim()) { text(s, x.text); return singleLine(x.text); } return ''; };
    const row = head(grid.rows?.[r - 1]);
    const column = head(grid.cols?.[c - 1]);
    return { cell: `${r},${c}`, ...(row && { row_header: row }), ...(column && { column_header: column }) };
  }

  for (const s of sections) yield* section(s);
  for (const s of sections) {
    for (const c of s.calcs ?? []) { if (due()) yield; for (const r of [...(c.L ?? []), ...(c.R ?? [])]) mention(r.ref); }
    for (const v of s.validations ?? []) { if (due()) yield; for (const r of v.refs) mention(r.ref); }
  }
  const extra = new Map();
  for (const ref of mentioned) {
    if (due()) yield;
    const s = own.get(ref);
    if (!s || items.has(ref)) continue;
    const page = extra.get(s) ?? extra.set(s, { parents: [], not_on_a_page: true, ...(s.template && { template: s.template }) }).get(s);
    rows.push({ page, item: parameter(s, ref, { hidden: true }) });
  }

  for (const [ref, list] of places) {
    if (due()) yield;
    const item = items.get(ref);
    const [{ page }] = list;
    Object.assign(item, whenOut(list.filter((x) => x.page === page), page.when));
    const others = list.filter((x) => x.page !== page);
    if (others.length) item.also_on = others.map((x) => ({ page: x.page.id ?? null, ...(x.when && { when: x.when }) }));
  }
  for (const [ref, list] of assigned) if (items.has(ref)) items.get(ref).assigned = list;
  for (const s of sections) {
    for (const c of s.calcs ?? []) { if (due()) yield; for (const r of [...(c.L ?? []), ...(c.R ?? [])]) if (items.has(r.ref)) items.get(r.ref).calculation = true; }
    for (const v of s.validations ?? []) { if (due()) yield; for (const r of v.refs) if (items.has(r.ref)) items.get(r.ref).validation = true; }
  }
  for (const c of Object.values(conditions)) {
    if (due()) yield;
    if (!active.has(c.parameter)) c.never = true;
    const at = elsewhere.get(c.parameter);
    if (at && items.has(c.parameter)) items.get(c.parameter).active_when = at.has(true) ? true : [...at];
  }
  for (const { item, node: n } of modules) {
    if (due()) yield;
    const def = sections.find((s) => s.template === n.def);
    const used = argsUsed.get(n.def);
    const args = {};
    for (const a of n.args) {
      const name = def?.args[a.ref]?.name;
      if (name && used.has(name) && !a.allocator && !a.base) args[name] = a.tvalue ?? a.value ?? '';
    }
    if (Object.keys(args).length) item.args = args;
  }
  return { rows, items, places, conditions, types, notUsed: own.size - items.size };
}

export function* sameSteps(a, b) {
  const due = every(128);
  if (a.rows.length !== b.rows.length || a.places.size !== b.places.size || a.notUsed !== b.notUsed || !isDeepStrictEqual(a.types, b.types)) return false;
  const [pa, pb] = [new Map(), new Map()];
  const head = ({ rows: _r, children: _c, ...page }) => page;
  for (let i = 0; i < a.rows.length; i++) {
    if (due()) yield;
    const [x, y] = [a.rows[i], b.rows[i]];
    if (pa.get(x.page) !== pb.get(y.page) || !isDeepStrictEqual(x.item, y.item)) return false;
    if (pa.has(x.page)) continue;
    if (!isDeepStrictEqual(head(x.page), head(y.page))) return false;
    pa.set(x.page, pa.size);
    pb.set(y.page, pb.size);
  }
  for (const [ref, list] of a.places) {
    if (due()) yield;
    const other = b.places.get(ref);
    if (other?.length !== list.length || list.some((x, i) => x.when !== other[i].when || pa.get(x.page) !== pb.get(other[i].page))) return false;
  }
  const ids = Object.keys(a.conditions);
  if (ids.length !== Object.keys(b.conditions).length) return false;
  for (const id of ids) {
    if (due()) yield;
    if (!isDeepStrictEqual(a.conditions[id], b.conditions[id])) return false;
  }
  return true;
}

export function rowsOfPages({ items, places }, chosen) {
  const away = new Map();
  for (const [id, list] of places) {
    if (chosen.has(list[0].page)) continue;
    for (const page of new Set(list.map((x) => x.page))) {
      if (!chosen.has(page)) continue;
      const { when: _w, also_on: _a, ...item } = items.get(id);
      (away.get(page) ?? away.set(page, []).get(page)).push({ page, item: { ...item, page: list[0].page.id, ...whenOut(list.filter((x) => x.page === page), page.when) } });
    }
  }
  return [...chosen].flatMap((page) => [...(page.rows.length || away.has(page) ? page.rows : [null]).map((item) => ({ page, item })), ...(away.get(page) ?? [])]);
}

export function pageRows({ rows, places }) {
  const count = new Map();
  for (const list of places.values()) for (const page of new Set(list.map((x) => x.page))) count.set(page, (count.get(page) ?? 0) + 1);
  const out = new Map();
  for (const { page, item } of rows) {
    if (page.not_on_a_page) { count.set(page, (count.get(page) ?? 0) + 1); }
    if (!out.has(page)) out.set(page, []);
    if (item?.module) out.get(page).push(item);
  }
  return [...out].flatMap(([page, modules]) => {
    const short = { ...page, parameters: count.get(page) ?? 0 };
    return (modules.length ? modules : [null]).map((item) => ({ page: short, item }));
  });
}

export function pageOut({ conditions, types, items: known, places }, rows, first, others = false) {
  const usedTypes = {};
  const usedConditions = {};
  const condition = (id) => { for (let k = id; k && !usedConditions[k]; k = conditions[k].and) usedConditions[k] = conditions[k]; };
  const used = (item) => {
    if (item.type) usedTypes[item.type] = types[item.type];
    for (const w of [item.when ?? [], item.active_when ?? []].flat()) if (w !== true) condition(w);
    for (const x of [...(item.also_on ?? []), ...(item.assigned ?? [])]) condition(x.when);
  };
  const pages = [];
  let last = null;
  for (const { page, item } of rows) {
    if (page !== last) {
      last = page;
      const { rows: _r, children: _c, parents: _p, show, when: _w, ...head } = page;
      condition(show?.when);
      pages.push({ ...head, ...show, ...(!pages.length && first === page && { continued: true }), items: [] });
    }
    if (!item) continue;
    pages.at(-1).items.push(item);
    used(item);
  }
  for (const p of pages) if (p.parameters !== undefined && !p.items.length) delete p.items;
  if (!others) return { types: usedTypes, conditions: usedConditions, pages };
  const seen = new Set(rows.map((r) => r.item?.id));
  const condition_parameters = [];
  for (let more = true; more;) {
    more = false;
    for (const { parameter } of Object.values(usedConditions)) {
      if (seen.has(parameter) || !known.has(parameter)) continue;
      seen.add(parameter);
      more = true;
      const { cell: _c, row_header: _r, column_header: _h, when: _w, also_on: _a, ...item } = known.get(parameter);
      const list = places.get(parameter);
      const out = { ...item, ...(list ? { ...(list[0].page.id && { page: list[0].page.id }), ...whenOut(list) } : { not_on_a_page: true }) };
      condition_parameters.push(out);
      used(out);
    }
  }
  return { types: usedTypes, conditions: usedConditions, ...(condition_parameters.length && { condition_parameters }), pages };
}
