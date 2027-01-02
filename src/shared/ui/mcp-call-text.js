import { el } from './dom.js';
import { t, tn, uiLang } from './i18n.js';
import { N_ } from '../core/i18n.js';
import { propsList } from './props-shell.js';

export const CALL_STATES = {
  ok: { icon: 'check', cls: 'is-ok', label: N_('Fertig') },
  run: { icon: 'loading mdi-spin', cls: 'is-run', label: N_('Läuft') },
  ask: { icon: 'help-circle-outline', cls: 'is-ask', label: N_('Rückfrage'), text: N_('Rückfrage an den Agenten, nicht ausgeführt') },
  warn: { icon: 'alert-outline', cls: 'is-warn', label: N_('Warnung'), text: N_('Abgelehnt, nichts ausgeführt') },
  error: { icon: 'alert-circle-outline', cls: 'is-error', label: N_('Fehler') },
  aborted: { icon: 'cancel', cls: 'is-aborted', label: N_('Abgebrochen') },
};
const APPS = { basics: N_('Allgemein'), editor: N_('Editor'), devices: N_('Gerätemanager'), virtual: N_('Virtual') };
export const appName = (app) => (APPS[app] ? t(APPS[app]) : app);

export const CALL_RANGES = { hour: 3600e3, day: 86400e3, all: Infinity };
export const callRangeOptions = () => [{ value: 'hour', label: t('Letzte Stunde') }, { value: 'day', label: t('Letzte 24 Stunden') }, { value: 'all', label: t('Alle') }];

const FILTER = {
  all: () => true,
  run: (e) => e.state === 'run',
  changes: (e, kindOf) => ['write', 'destructive'].includes(kindOf(e.tool)),
  attention: (e) => ['error', 'warn', 'ask'].includes(e.state),
};
export function matchesCall(e, { range = 'all', filter = 'all', kindOf = () => '', query = null, value = null } = {}) {
  if (e.state !== 'run' && e.at < Date.now() - CALL_RANGES[range]) return false;
  if (!FILTER[filter](e, kindOf)) return false;
  if (!query || query.empty) return true;
  return query.match((key) => value[key]);
}

export function groupCalls(entries) {
  const rows = [];
  let last = null;
  for (const e of [...entries].sort((a, b) => a.id - b.id)) {
    const key = e.state === 'run' ? null : JSON.stringify([e.tool, e.app, e.token, e.state, e.what, e.args, e.result]);
    if (key !== null && key === last) {
      const g = rows.at(-1);
      rows[rows.length - 1] = { ...e, id: g.id, lastId: e.id, count: (g.count ?? 1) + 1, firstAt: g.firstAt ?? g.at };
    } else rows.push(e);
    last = key;
  }
  return rows;
}

const COUNT = /^(\d+) (Eintrag|Einträge|Feld|Felder)$/;
const HELPERS = {
  editor_edit_begin: N_('Bearbeitung: Beginnen'), editor_edit_end: N_('Bearbeitung: Beenden'),
  editor_job_get: N_('Vorgang: Stand abfragen'), editor_job_cancel: N_('Vorgang: Abbrechen'), editor_job_answer: N_('Vorgang: Rückfrage beantworten'),
};

const REASONS = {
  'guide_hash is missing or outdated: read the rules with the tool guide and pass its guide_hash.': N_('Erst die Anleitung lesen (guide), dann noch einmal aufrufen.'),
  'Unknown function.': N_('Abgelehnt: Die Funktion gibt es nicht.'),
  'Not allowed: the user has switched off this function. It can be allowed in the OpenKNX Suite under MCP, tab "Functions"; then it works at once.': N_('Abgelehnt: Die Funktion ist ausgeschaltet.'),
  'Not allowed: MCP is switched off.': N_('Abgelehnt: MCP ist ausgeschaltet.'),
};
export const serverText = (text) => {
  if (Object.hasOwn(REASONS, text)) return t(REASONS[text]);
  const m = COUNT.exec(text);
  if (!m) return text;
  const n = Number(m[1]);
  return m[2].startsWith('Eintr') ? tn(n, '{n} Eintrag', '{n} Einträge') : tn(n, '{n} Feld', '{n} Felder');
};

export const durationText = (ms) => {
  const n = new Intl.NumberFormat(uiLang(), { maximumFractionDigits: 1 });
  if (ms < 1000) return `${n.format(Math.max(0, Math.round(ms)))} ms`;
  if (ms < 60e3) return `${n.format(ms / 1000)} s`;
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} min`;
};
export const runningText = (at) => durationText(Math.max(0, Math.floor((Date.now() - at) / 1000)) * 1000).replace(/^0 ms$/, '0 s');
export const durationOf = (e) => (e.state === 'run' ? runningText(e.at) : e.ms === null || e.ms === undefined ? '' : durationText(e.ms));
export const timeText = (at) => {
  const d = new Date(at);
  const time = d.toLocaleTimeString(uiLang(), { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  return d.toDateString() === new Date().toDateString() ? time : `${d.toLocaleDateString(uiLang(), { day: '2-digit', month: '2-digit', year: 'numeric' })} ${time}`;
};

export function createToolNames(getView) {
  let names = new Map();
  let kinds = new Map();
  let former = {};
  let namesOf = null;
  const current = (tool) => (!names.has(tool) && Object.hasOwn(former, tool) ? former[tool] : tool);
  function read() {
    const view = getView();
    if (view === namesOf) return;
    namesOf = view;
    names = new Map();
    kinds = new Map();
    former = view?.former ?? {};
    const word = (text) => text?.[uiLang()] ?? text?.de ?? '';
    const named = (topic, short) => {
      const head = word(topic.label);
      const [name, group] = [short, head].map((x) => x.toLowerCase());
      return !name || !group || topic.id === 'general' || name.includes(group) ? short : `${head}: ${short}`;
    };
    const walk = (list) => { for (const x of list) { for (const a of x.actions ?? []) { names.set(a.name, named(x, word(a.short))); kinds.set(a.name, a.kind); } walk(x.topics ?? []); } };
    for (const area of view?.areas ?? []) walk(area.topics);
  }
  return {
    nameOf(tool) { read(); return names.get(current(tool)) || (Object.hasOwn(HELPERS, tool) ? t(HELPERS[tool]) : tool); },
    kindOf(tool) { read(); return kinds.get(current(tool)) ?? ''; },
  };
}

export function callDetails(e, { nameOf }) {
  const state = CALL_STATES[e.state] ?? CALL_STATES.ok;
  const section = (title, ...nodes) => el('section', 'details-section', {}, el('h3', '', { text: title }), ...nodes);
  return [
    el('div', 'details-head', {}, el('h2', '', { text: nameOf(e.tool) }), el('div', 'muted', { text: `${appName(e.app)} · ${e.tool}` })),
    section(t('Aufruf'), propsList([
      [t('Zustand'), t(state.text ?? state.label)],
      ...(e.count ? [[t('Anzahl'), String(e.count)], [t('Beginn'), `${timeText(e.firstAt)} – ${timeText(e.at)}`]] : [[t('Beginn'), timeText(e.at)]]),
      [t('Dauer'), el('span', 'mcp-props-duration', { text: durationOf(e) || '–' })],
      [t('Token'), e.token],
    ])),
    ...(e.args?.length ? [section(t('Angaben'), propsList(e.args.map(([name, text]) => [name, serverText(text)])))] : []),
    ...(e.result ? [section(t('Ergebnis'), el('p', 'mcp-props-result', { text: serverText(e.result) }))] : []),
  ];
}
