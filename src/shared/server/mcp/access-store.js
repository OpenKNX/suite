import fs from 'node:fs';
import { writeFileAtomicDurable } from '../durable-write.js';
import { N_, NP_ } from '../../core/i18n.js';
import { stripCtx } from '../../core/i18n/context.js';
import en from '../../core/i18n/en/mcp.js';

export class McpAccessError extends Error {
  constructor(code, status) {
    super(`mcp access: ${code}`);
    this.name = 'McpAccessError';
    this.code = code;
    this.status = status;
  }
}

const NAME = /^[a-z][a-z0-9_]{0,99}$/;
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const both = (text, translate) => ({ de: stripCtx(text), en: translate?.(text) ?? en[text] ?? stripCtx(text) });

const FIXED = [
  ['general', N_('Grundfunktionen'), [
    ['about', N_('Übersicht'), N_('Nennt Version, Schalterstand und erlaubte Funktionen.'), N_('Zeigt Version, Schalterstand und erlaubte Funktionen')],
    ['guide', N_('Anleitung'), N_('Liefert die Regeln für die Arbeit des Assistenten.'), N_('Liefert die Regeln für die Arbeit des Assistenten')],
    ['connections', NP_('MCP', 'Verbindungen'), N_('Listet Schnittstellen, Router und eigene Tunnel auf'), N_('Listet Schnittstellen, Router und eigene Tunnel auf')],
    ['dpts', N_('Datentypen'), N_('Listet DPT mit Einheit und Wertebereich auf'), N_('Listet DPT mit Einheit und Wertebereich auf')],
  ], [
    ['tempfile', N_('Dateiablage'), [
      ['tempfile_list', N_('Auflisten'), N_('Listet die eigenen Dateien der vorübergehenden Ablage.'), N_('Listet eigene Dateien auf, sie bleiben einen Tag')],
      ['tempfile_upload', N_('Hochladen'), N_('Nimmt eine Datei des Assistenten über eine Einmal-Adresse an.'), N_('Lädt eine Datei des Assistenten in die Ablage')],
      ['tempfile_download', NP_('MCP', 'Herunterladen'), N_('Gibt eine Datei der Ablage über eine Einmal-Adresse heraus.'), N_('Gibt eine Datei aus der Ablage heraus')],
      ['tempfile_delete', N_('Löschen'), N_('Entfernt eine Datei aus der Ablage.'), N_('Löscht eine eigene Datei aus der Ablage')],
    ]],
  ]],
];
const FIXED_FORMER = { connection_list: 'connections', dpt_list: 'dpts' };
const fixedTopic = ([id, label, actions, sub]) => ({
  id, label: both(label),
  actions: actions.map(([name, short, text, hint]) => ({ name, short: both(short), label: both(text), hint: both(hint), kind: 'read', allowed: true, default: true, fixed: true })),
  ...(sub && { topics: sub.map(fixedTopic) }),
});
const basics = () => ({ id: 'basics', label: both(N_('Allgemein')), topics: FIXED.map(fixedTopic) });

export function createMcpAccessStore({ file = null, bakFile = null, rename = null, log = () => {} } = {}) {
  const areas = new Map();
  const listeners = new Set();

  const valid = (v) => isObject(v) && v.version === 1 && typeof v.active === 'boolean' && isObject(v.actions) && isObject(v.areas);
  const readOne = (f) => {
    let text;
    try { text = fs.readFileSync(f, 'utf8'); } catch (e) { return e?.code === 'ENOENT' ? { missing: true } : { bad: true }; }
    try { const v = JSON.parse(text); return valid(v) ? { value: v } : { bad: true }; } catch { return { bad: true }; }
  };
  function load() {
    const state = readState();
    if (!state.data) return state;
    const done = (id) => state.data.areas[id]?.names ?? 0;
    const actions = [...areas].reduce((map, [id, a]) => a.catalog?.migrate?.(map, done(id)) ?? map, state.data.actions);
    return { ...state, data: { ...state.data, actions } };
  }
  function readState() {
    if (!file) return { data: null, broken: false };
    const main = readOne(file);
    if (main.value) return { data: main.value, broken: false, mainUsable: true };
    const bak = readOne(bakFile);
    if (bak.value) return { data: bak.value, broken: false };
    return { data: null, broken: Boolean(main.bad || bak.bad) };
  }

  const anyUsed = (data) => data?.used ?? [...areas.values()].some((a) => { try { return a.legacy().allowed === true; } catch { return false; } });

  function effective(id, state) {
    const area = areas.get(id);
    const { names, defaultOf } = area.catalog;
    const all = (fn) => Object.fromEntries(names.map((n) => [n, fn(n)]));
    if (state.broken) return all(() => false);
    const stored = state.data?.areas[id];
    if (stored) {
      const saved = state.data.actions;
      const known = (n) => Object.hasOwn(saved, n);
      return all((n) => (known(n) ? saved[n] === true : !stored.off && defaultOf(n)));
    }
    if (area.derive) { try { return { ...all(() => false), ...area.derive(state.data, anyUsed(state.data)) }; } catch { return all(() => false); } }
    let old;
    try { old = area.legacy(); } catch { return all(() => false); }
    if (old.allowed === true) return area.catalog.effective({ mcpLevels: old.levels ?? [] });
    return anyUsed(state.data) ? all(() => false) : all(defaultOf);
  }
  const activeOf = (state) => (state.broken ? false : state.data ? state.data.active : anyUsed(null));

  function current(id) {
    const state = load();
    return { active: activeOf(state), actions: areas.has(id) ? effective(id, state) : {} };
  }

  function view() {
    const state = load();
    const out = [basics()];
    for (const [id, area] of areas) {
      const map = effective(id, state);
      const defs = new Map((area.tools?.() ?? []).map((t) => [t.name, t]));
      const topics = [];
      for (const topic of area.catalog.topics) {
        const entry = {
          id: topic.id, label: both(topic.label, area.translate),
          actions: area.catalog.names.filter((n) => area.catalog.topicOf(n) === topic.id && defs.has(n)).map((n) => ({
            name: n, short: both(area.catalog.shortOf(n), area.translate), label: both(defs.get(n).label ?? n, area.translate), kind: area.catalog.kindOf(n), allowed: map[n], default: area.catalog.defaultOf(n), ...(area.catalog.hintOf(n) && { hint: both(area.catalog.hintOf(n), area.translate) }),
          })),
        };
        if (!topic.parent) { topics.push(entry); continue; }
        let block = topics.find((x) => x.id === topic.parent.id);
        if (!block) topics.push(block = { id: topic.parent.id, label: both(topic.parent.label, area.translate), topics: [] });
        block.topics.push(entry);
      }
      if (id === 'basics') out[0].topics.push(...topics);
      else if (id === 'instructions') out[0].topics.splice(1, 0, ...topics);
      else out.push({ id, label: both(area.label, area.translate), topics });
    }
    const former = Object.assign({ ...FIXED_FORMER }, ...[...areas.values()].map((a) => a.catalog.former));
    return { active: activeOf(state), ...(state.broken && { damaged: true }), former, areas: out };
  }

  function patch(change) {
    if (!isObject(change) || !Object.keys(change).length || Object.keys(change).some((k) => !['active', 'actions'].includes(k))) throw new McpAccessError('invalid', 400);
    const { active, actions } = change;
    if (active !== undefined && typeof active !== 'boolean') throw new McpAccessError('invalid', 400);
    const areaOf = (name) => [...areas.keys()].find((id) => areas.get(id).catalog.names.includes(name));
    if (actions !== undefined && (!isObject(actions) || !Object.entries(actions).every(([n, v]) => NAME.test(n) && areaOf(n) && (v === null || typeof v === 'boolean')))) throw new McpAccessError('invalid', 400);
    if (active !== undefined || actions !== undefined) {
      if (!file) throw new McpAccessError('unsaved', 409);
      save(change);
    }
    const now = view();
    for (const fn of listeners) { try { fn({ active: now.active }); } catch (e) { log(`Warning: mcp access: ${e?.message ?? e}`); } }
    return now;
  }

  function save({ active, actions = {} }) {
    const state = load();
    for (const [id, area] of areas) { if (!state.data?.areas[id]) { try { area.legacy(); } catch { throw new McpAccessError('unsaved', 409); } } }
    const next = {
      version: 1,
      active: active ?? activeOf(state),
      used: state.data?.used ?? anyUsed(state.data),
      actions: { ...(state.data?.actions ?? {}) },
      areas: { ...(state.data?.areas ?? {}) },
    };
    for (const [id, area] of areas) {
      const touched = Object.keys(actions).filter((n) => area.catalog.names.includes(n));
      if (next.areas[id] && !touched.length) continue;
      const map = effective(id, state);
      for (const n of touched) map[n] = actions[n] ?? area.catalog.defaultOf(n);
      for (const n of area.catalog.names) { if (area.catalog.kindOf(n) === 'read' && map[n] === area.catalog.defaultOf(n)) delete next.actions[n]; else next.actions[n] = map[n]; }
      next.areas[id] = { off: !Object.values(map).some(Boolean) };
    }
    for (const [id, area] of areas) {
      const names = Math.max(area.catalog.revision, state.data?.areas[id]?.names ?? 0);
      if (names) next.areas[id] = { ...next.areas[id], names };
    }
    const data = `${JSON.stringify(next, null, 2)}\n`;
    if (state.broken && fs.existsSync(file)) fs.renameSync(file, `${file}.damaged-${new Date().toISOString().replace(/[:.]/g, '-')}`);
    const opts = rename ? { rename } : {};
    writeFileAtomicDurable(file, data, { ...opts, backup: state.mainUsable ? bakFile : null });
    try { writeFileAtomicDurable(bakFile, data, opts); } catch (e) { log(`Warning: mcp access: could not update backup: ${e?.message ?? e}`); }
  }

  return {
    register(id, area) { areas.set(id, { ...areas.get(id), ...area }); },
    active: () => activeOf(load()),
    current,
    view,
    patch,
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  };
}
