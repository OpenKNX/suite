import { checkArgs, schema } from '../../../shared/server/mcp/args.js';
import { ToolError, gaEntries } from './ids.js';
import { createForce } from './confirm.js';
import { FORCE_PROP, FORCE_NOTE } from '../../../shared/server/mcp/confirm.js';

export { FORCE_PROP };

const LEASE_PROP = { type: 'string', minLength: 1, maxLength: 64, description: 'lease_id from editor_edit_begin.' };
export const FORCE_WHEN = 'If there is something to warn about, nothing is changed and the answer holds it and force: show it to the user and only after agreement call again with the same arguments and force. Otherwise the call runs at once.';

export function writeTool({ properties, required = [], ...def }, { destructive = false } = {}) {
  return {
    ...def,
    inputSchema: schema({ lease_id: LEASE_PROP, ...properties }, ['lease_id', ...required]),
    annotations: { readOnlyHint: false, destructiveHint: destructive, idempotentHint: false, openWorldHint: false },
  };
}

export const listProp = (properties, required, description, max = 500) => ({ type: 'array', minItems: 1, maxItems: max, description, items: schema(properties, required) });

export function items(args, key, prop) {
  const list = args[key];
  if (list === undefined) return [];
  if (!Array.isArray(list) || list.length < 1 || list.length > prop.maxItems) throw new ToolError(`Invalid arguments: "${key}" needs 1 to ${prop.maxItems} entries.`);
  return list.map((entry, i) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) throw new ToolError(`Invalid arguments: ${key}[${i}] is not an object.`);
    try { checkArgs({ inputSchema: prop.items }, entry); } catch (e) { throw new ToolError(`${key}[${i}]: ${e.message}`); }
    return entry;
  });
}
export function strings(args, key, max = 500) {
  const list = args[key];
  if (list === undefined) return [];
  if (!Array.isArray(list) || !list.length || list.length > max || list.some((x) => typeof x !== 'string' || !x || x.length > 400)) throw new ToolError(`Invalid arguments: "${key}" needs 1 to ${max} texts.`);
  return list;
}

const KEYS_MAX = 50;
export function keysLost(tree, ids) {
  if (!ids?.length) return {};
  const texts = new Map(gaEntries(tree).map((e) => [e.id, e.text]));
  return { group_keys_lost: { total: ids.length, addresses: ids.slice(0, KEYS_MAX).map((id) => texts.get(id) ?? null) } };
}
export const KEYS_NOTE = 'group_keys_lost: the group key of these group addresses is deleted (communication becomes unencrypted). editor_history_undo restores the same key as long as the project stays open and the change is still in the undo history (not past a later change of the user). After that it is gone: securing the addresses again creates a new key and all linked devices need a download.';

const stable = (v) => (Array.isArray(v) ? v.map(stable) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, stable(v[k])])) : v);

export function mutationKit(ctx, { lease }) {
  const { projects } = ctx;
  const force = createForce();
  const taken = new WeakMap();
  const service = () => { if (!lease) throw new ToolError('Changing projects is not available.'); return lease; };

  function change(args, label, fn, opts = {}) {
    const svc = service();
    const row = ctx.projectOf(svc.projectOf(args.lease_id));
    const failed = (e) => { taken.get(args)?.(); throw e; };
    let out;
    try { out = svc.withLease(args.lease_id, label, (prj, { signal } = {}) => fn({ prj, row, signal, read: () => projects.readProjectShared(prj) }), opts); } catch (e) { return failed(e); }
    return typeof out?.then === 'function' ? out.catch(failed) : out;
  }

  function keyOf(args, tool, prj, skip, sig) {
    const { lease_id: _l, force: _f, ...rest } = args;
    for (const k of skip) delete rest[k];
    return JSON.stringify([tool, prj, projects.stateId(prj), stable(rest), sig]);
  }
  const again = (args, tool, prj, preview, sig = null) => force({ tool, key: keyOf(args, tool, prj, [], sig), preview, note: FORCE_NOTE }).answer;

  function confirmed(args, tool, prj, preview, skip = [], sig = null) {
    const r = force({ tool, given: args.force, key: keyOf(args, tool, prj, skip, sig), preview, note: FORCE_NOTE });
    if (r.answer) return r.answer;
    taken.set(args, r.back);
    return null;
  }

  return { again, change, confirmed, projects };
}
