import { runCascade } from '../../../shared/core/calc/plan.js';
import { comsSwitched, hiddenLinks } from '../../../shared/core/upgrade.js';
import { calcJob, acceptParamValue, outputRangeProblem, sameOutput } from '../../../shared/core/calc/inline.js';
import { adoptUpdates, copyValues, createScriptWriter, runHandler, scriptResult } from '../../../shared/core/calc/script-write.js';
import { validationsOf, validationJob, validationVerdict, VALIDATION_FAILED } from '../../../shared/core/calc/validations.js';
import { activeParamRefs } from '../../../shared/core/active-refs.js';
import { isOnlineButton } from '../../../shared/core/param-items.js';
import { effectiveCharset } from '../../../shared/core/charset.js';
import { fitPage, RESULT_MAX_BYTES } from '../../../shared/server/mcp/paging.js';
import { createServerCalc, calcOptionsFor } from '../calc-vm.js';
import { createHandlerVm } from '../handler-vm.js';
import { CANDIDATES_MAX, followModules, q, shownItems, storedChanges, untrusted, NO_MODEL } from './params-set.js';
import { enT } from './common.js';
import { ToolError, gaEntries } from './ids.js';
import { keysLost, KEYS_NOTE } from './tools-aufbau-kit.js';

const MAX_ROUNDS = 200;
const MAX_MS = 30000;
const TEXT_MAX = 1000;
const UNCHANGED = 'Nothing was changed.';

function inDynamic(nodes, id) {
  return (nodes ?? []).some((n) => (n.t === 'btn' && n.id === id) || inDynamic(n.children, id) || (n.whens ?? []).some((w) => inDynamic(w.children, id)));
}

function findButton(model, values, page, wanted) {
  const items = [...shownItems(model, values, page)].flat().filter((x) => x.type === 'button');
  const byId = items.find((x) => x.id === wanted);
  if (byId) return byId;
  const low = wanted.toLowerCase();
  const hits = page === undefined ? [] : [...new Map(items.filter((x) => x.text.toLowerCase() === low).map((x) => [x.id, x])).values()];
  if (hits.length === 1) return hits[0];
  if (hits.length) throw untrusted(`Button ${q(wanted)} is ambiguous on this page; use the id: ${hits.slice(0, CANDIDATES_MAX).map((x) => x.id).join(', ')}.`);
  if (inDynamic(model.dynamic, wanted)) throw untrusted(`Button ${q(wanted)} is not visible${page === undefined ? ' with the current settings' : ' on this page'}.`);
  throw untrusted(`Button ${q(wanted)} not found.${page === undefined ? ' Without page only button ids from editor_device_params_get are accepted.' : ''}`);
}

const PARAMS_MAX = 500;
const RESERVED = 4096;
export function buttonAnswer(head, { changed, unlinked, hidden, shown }, reserved = RESERVED) {
  const fit = (list, build, max = Math.max(1, list.length)) => fitPage(list, { limit: max }, build, { max, maxBytes: RESULT_MAX_BYTES - reserved });
  const totals = { ...head, changed_total: changed.length, hidden_total: unlinked.length + hidden.length, shown_total: shown.length, links_removed_from: unlinked.length };
  const first = (row) => fit(unlinked, (pg) => ({ ...totals, hidden_group_objects: pg.items.map(row) }));
  let base = first((h) => h);
  const short = base.hidden_group_objects.length < unlinked.length;
  if (short) base = first(({ number, links_removed }) => ({ number, links_removed }));
  const lost = base.hidden_group_objects;
  base = fit(changed, (pg) => ({ ...base, changed: pg.items }), PARAMS_MAX);
  const rest = [...hidden.map((com) => ({ com, to: 'hidden' })), ...shown.map((com) => ({ com, to: 'shown' }))];
  const of = (items, to) => items.filter((x) => x.to === to).map((x) => x.com);
  const data = fit(rest, (pg) => ({ ...base, hidden_group_objects: [...lost, ...of(pg.items, 'hidden')], shown_group_objects: of(pg.items, 'shown') }));
  const missing = [
    [data.changed, data.changed_total, 'changed parameters'], [lost, unlinked.length, 'group objects with removed links'],
    [data.hidden_group_objects, data.hidden_total, 'hidden group objects'], [data.shown_group_objects, data.shown_total, 'newly visible group objects'],
  ].filter(([list, total]) => list.length < total).map(([list, total, what]) => `${list.length} of ${total} ${what}`);
  const note = [
    missing.length && `This answer is shortened: it shows ${missing.join(', ')}. Tell the user that the list is incomplete.`,
    short && 'To save space the names and functions of the group objects with removed links are left out.',
  ].filter(Boolean).join(' ');
  return { ...data, ...(note && { note }) };
}

export function createButtonSave(ctx) {
  const { projects } = ctx;
  return function save({ prj, read }, d, r, head, reserved) {
    const links = read().devices.find((x) => x.id === d.id)?.links;
    const lost = hiddenLinks(r.model, r.before, r.after, links, r.finalModel);
    const names = new Map(gaEntries(read().groupAddresses).map((e) => [e.id, e.text]));
    const cut = (key, v) => (v.length > TEXT_MAX ? { [key]: v.slice(0, TEXT_MAX), truncated: true } : { [key]: v });
    const { params } = scriptResult(r.before, r.changed.map((ref) => [ref, r.after[ref]]));
    const com = (c) => ({ number: c.number, name: c.text, function: c.fn });
    const switched = comsSwitched(r.model, r.before, r.after, r.finalModel);
    const gone = new Set(lost.map((h) => h.com));
    const answer = buttonAnswer(head, {
      changed: params.map((p) => ({ id: p.ref, text: r.finalModel.params[p.ref].text ?? '', ...cut('old', p.before), ...cut('value', p.after) })),
      unlinked: lost.map((h) => ({ ...com(h), links_removed: h.gas.map((g) => names.get(g) ?? g) })),
      hidden: switched.hidden.filter((c) => !gone.has(c.com)).map(com), shown: switched.shown.map(com),
    }, reserved);
    if (!r.changed.length) return { ...answer, unchanged: true };
    const unlink = [...gone];
    const keys = unlink.length ? keysLost(read().groupAddresses, ctx.guarded(() => projects.groupKeyLosses(prj, { unlink: { device: d.id, coms: unlink } }))) : {};
    ctx.guarded(() => projects.putDeviceState(prj, d.id, { ...r.old, values: r.stored }, { appId: d.appId, base: r.old?.changedAt ?? 'none', ...(unlink.length && { unlink }) }));
    return { ...answer, ...keys, ...(keys.group_keys_lost && { notes: [KEYS_NOTE] }) };
  };
}

export function createButtonKit({ projects, calcSpawn, settingCharset = () => undefined }) {
  const calcs = new Map();
  const calcOf = (budget) => { if (!calcs.has(budget)) calcs.set(budget, createServerCalc({ ...calcOptionsFor(calcSpawn), ...(budget && { budget }) })); return calcs.get(budget); };

  function scriptSteps(model, session, hint) {
    const state = { halted: null };
    const halt = (what, name) => {
      state.halted ??= new ToolError(`A ${what} of the application (${q(name)}) could not be run here. ${hint}`, { untrusted: true, failed: true });
      throw state.halted;
    };
    async function compute(job) {
      if (!session || !job) return undefined;
      const known = session.execChange(job);
      if (known !== undefined) return known;
      try { await session.fill(); } catch { return undefined; }
      return session.execChange(job);
    }
    const writer = (values, options) => createScriptWriter(model, values, {
      ...options,
      async validate(ref, text) {
        if (state.halted) throw state.halted;
        for (const v of validationsOf(model, ref)) {
          const verdict = validationVerdict(await compute(validationJob(model, values, v, ref, text)));
          if (!verdict) halt('validation', v.name ?? v.fn);
          if (!verdict.ok) return { ok: false, message: verdict.message || VALIDATION_FAILED, ...(!verdict.message && { key: VALIDATION_FAILED }) };
        }
        return { ok: true };
      },
      calculate: (triggers, set) => runCascade(model, values, triggers, async (calc, dir) => {
        const job = calcJob(model, calc, dir, values);
        if (!job) { if (calc[dir].fn && !model.script) return []; return halt('calculation', calc.name); }
        const out = await compute(job);
        if (out === undefined) halt('calculation', calc.name);
        const changed = [];
        if (!Array.isArray(out) || out.length !== job.outRefs.length) throw new Error('calculation failed');
        job.outRefs.forEach((ref, i) => {
          const value = acceptParamValue(model, ref, out[i]);
          if (value === null || outputRangeProblem(model, ref, value)) throw new Error('calculation failed');
          if (!sameOutput(model, ref, values[ref], value)) { set(ref, value); changed.push(ref); }
        });
        return changed;
      }),
    });
    return { state, writer };
  }

  async function find(prj, dev, { button, page }) {
    const held = await projects.devicesAhead?.(prj, [dev]);
    const data = projects.deviceParamModel(prj, dev);
    if (!data) throw new ToolError(NO_MODEL);
    const { model, values: before } = data;
    const old = projects.getDeviceState(prj, dev);
    const item = findButton(model, before, page, button.trim());
    return { held, data, old, item, name: q(item.text) };
  }

  function runtime(prj, { data }, { hint = `${UNCHANGED} Use the button in the editor.`, budget } = {}) {
    const { model, values, lang } = data;
    const charset = effectiveCharset(model, { project: projects.readProjectShared(prj), setting: settingCharset() }).charset;
    const active = activeParamRefs(model, values);
    const session = model.calcs?.length || model.validations?.length ? calcOf(budget).session({ lang, script: model.script, change: true }) : null;
    const { state, writer } = scriptSteps(model, session, hint);
    return { active, charset, session, state, writer: (copy) => writer(copy, { active, charset }) };
  }

  function outcome(prj, dev, { data, old, item }, { updates, history }, noRoom) {
    const { model, values: before } = data;
    const cur = copyValues(before);
    adoptUpdates(model, cur, updates, history);
    const next = followModules(projects, prj, dev, model, cur, noRoom);
    return { button: { id: item.id, text: item.text }, old, model, before, after: next.cur, finalModel: next.model, ...storedChanges(old, before, next.model, next.cur) };
  }
  return { find, runtime, outcome };
}

export function createButtonPlanner({ projects, calcSpawn, settingCharset }) {
  const kit = createButtonKit({ projects, calcSpawn, settingCharset });
  let handlerVm = null;
  const handlerOf = () => (handlerVm ??= createHandlerVm({ startChild: calcSpawn }));

  return async function press(prj, dev, { button, page }) {
    const found = await kit.find(prj, dev, { button, page });
    const { name, data: { model, values: before }, item: { node } } = found;
    if (isOnlineButton(node)) throw untrusted(`Button ${name} works on the device (online): it sends commands over the bus, which this tool does not do. ${UNCHANGED} Use editor_device_params_button_online for it.`);
    if (!node.handler || !model.script) throw untrusted(`Button ${name} has no action that could be run. ${UNCHANGED}`);

    const { active, session, state, writer } = kit.runtime(prj, found);
    const handler = handlerOf().open(model.script);
    let res;
    try {
      res = await runHandler(model, before, node, {
        active, maxRounds: MAX_ROUNDS, maxMs: MAX_MS,
        launch: (...args) => (state.halted ? { lost: true, error: state.halted } : handler.launch(...args)),
        writer,
      });
    } catch (e) {
      if (!state.halted) throw e;
    } finally {
      handler.close();
      session?.close();
    }
    if (state.halted) throw state.halted;
    if (res.error) {
      const e = res.error;
      const text = (e.key ? enT(e.key, e.params) : e.message).trim();
      throw new ToolError(`Button ${name} failed: ${text}${/[.!?]$/.test(text) ? '' : '.'} ${UNCHANGED}`, { untrusted: true, failed: true });
    }
    return kit.outcome(prj, dev, found, res, () => untrusted(`Button ${name} is not possible: the application has no room for that many module instances. ${UNCHANGED}`));
  };
}
