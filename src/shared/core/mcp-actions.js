export const MCP_KINDS = Object.freeze(['read', 'write', 'destructive']);
const NAME = /^[a-z][a-z0-9_]{0,99}$/;
const MAX_STORED = 1000;

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

const SUMMARY_MAX = 200;
export function firstSentence(text) {
  const all = String(text ?? '').trim();
  const sentence = /^[\s\S]*?[.!?](?=\s+[A-Z]|$)/.exec(all)?.[0] ?? all;
  return sentence.length > SUMMARY_MAX ? `${sentence.slice(0, SUMMARY_MAX - 1).trimEnd()}…` : sentence;
}

export function defineMcpActions({ prefix, topics, helpers = {}, legacy, renamed = [] }) {
  const actions = new Map();
  for (const [topic, , entries] of topics) {
    for (const [entry, label, hint = null] of entries) {
      const [short, kind, ...flags] = entry.split(' ');
      actions.set(`${prefix}${short}`, Object.freeze({ kind, topic, flags: new Set(flags), short: label, hint }));
    }
  }
  const helperMap = new Map(Object.entries(helpers).map(([short, [need, kind]]) => [`${prefix}${short}`, { need, kind }]));
  const required = new Map(Object.entries(legacy.required).map(([short, levels]) => [`${prefix}${short}`, levels.split(' ')]));
  const names = Object.freeze([...actions.keys()]);
  const topicList = Object.freeze(topics.map(([id, label, , parent]) => Object.freeze({ id, label, ...(parent && { parent: Object.freeze({ id: parent[0], label: parent[1] }) }) })));
  const isRead = (name) => actions.get(name)?.kind === 'read';
  const defaultOf = (name) => { const a = actions.get(name); return !!a && (a.flags.has('on') || (a.kind === 'read' && !a.flags.has('off'))); };

  const steps = renamed.map((step) => Object.entries(step).map(([old, now]) => [`${prefix}${old}`, [now].flat().map((n) => `${prefix}${n}`)]));
  function migrate(stored, done = 0) {
    let out = stored;
    for (const step of steps.slice(done)) {
      if (!isObject(out) || !step.some(([old]) => own(out, old))) continue;
      const before = out;
      out = { ...before };
      for (const [old] of step) delete out[old];
      for (const [old, now] of step) if (own(before, old)) for (const n of now) if (!own(out, n)) out[n] = before[old];
    }
    return out;
  }
  const former = {};
  steps.forEach((step, i) => {
    for (const [old] of step) {
      if (actions.has(old)) continue;
      const [now] = Object.keys(migrate({ [old]: true }, i));
      if (now) former[old] = now;
    }
  });

  function clean(stored) {
    if (stored === undefined || stored === null) return undefined;
    if (!isObject(stored)) return Object.fromEntries(names.filter(defaultOf).map((n) => [n, false]));
    const out = {};
    for (const [k, v] of Object.entries(stored).slice(0, MAX_STORED)) if (NAME.test(k)) out[k] = v === true;
    return out;
  }

  function effective(settings = {}) {
    const stored = clean(settings?.mcpActions);
    if (stored) return Object.fromEntries(names.map((n) => [n, own(stored, n) ? stored[n] : defaultOf(n)]));
    if (settings?.mcpLevels === undefined || settings.mcpLevels === null) return Object.fromEntries(names.map((n) => [n, defaultOf(n)]));
    const levels = legacy.levelsOf(settings.mcpLevels);
    return Object.fromEntries(names.map((n) => [n, required.has(n) ? required.get(n).every((l) => levels.has(l)) : isRead(n)]));
  }

  function allowed(settings, live = {}) {
    const map = effective(settings);
    const set = new Set(names.filter((n) => map[n]));
    const flagged = (flag) => [...set].some((n) => actions.get(n)?.flags.has(flag));
    const open = { lease: flagged('lease'), job: flagged('job'), answer: flagged('answer') };
    for (const [name, { need }] of helperMap) if (open[need]) set.add(name);
    if (live.lease) set.add(`${prefix}edit_end`);
    if (live.job) { set.add(`${prefix}job_get`); set.add(`${prefix}job_cancel`); }
    return set;
  }

  const kindOf = (name) => actions.get(name)?.kind ?? helperMap.get(name)?.kind ?? null;
  const topicOf = (name) => actions.get(name)?.topic ?? null;
  const describe = (tools) => tools.map((t) => ({ ...t, kind: kindOf(t.name), topic: topicOf(t.name) }));

  const shortOf = (name) => actions.get(name)?.short ?? name;

  const hintOf = (name) => actions.get(name)?.hint ?? null;

  return Object.freeze({ migrate, revision: steps.length, former: Object.freeze(former), hintOf, names, helperNames: Object.freeze([...helperMap.keys()]), topics: topicList, flagsOf: (n) => actions.get(n)?.flags ?? new Set(), kindOf, topicOf, defaultOf, clean, effective, allowed, shortOf, describe });
}
