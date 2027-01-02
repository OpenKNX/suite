import { N_ } from '../i18n.js';
import { calcName, scriptValue } from './inline.js';

export const VALIDATION_FAILED = N_('Der Parameterwert kann nicht gesetzt werden, da die Validierung fehlgeschlagen ist.');
export const MAX_VALIDATION_MESSAGE = 500;

export const VALIDATION_OK_SOURCE = "function (r) { return r === null || r === undefined || r === true || (typeof r === 'number' && r !== 0); }";
export const MESSAGE_LOOKUP_SOURCE = "function (list, k) { var key = '' + k; for (var i = 0; i < list.length; i++) if (list[i][0] === key || list[i][1] === key) return list[i][2]; return ''; }";

export const messagesOf = (model) => (model.messages ?? []).map((m) => [m.name, String(m.id ?? '').split('-').pop(), m.text]);

const BY_REF = Symbol('validationsByRef');
export function validationsOf(model, ref) {
  if (!model?.validations?.length) return [];
  let idx = model[BY_REF];
  if (!idx) {
    idx = new Map();
    for (const v of model.validations) {
      for (const r of v.refs) {
        if (!model.params[r.ref]) continue;
        const list = idx.get(r.ref) ?? [];
        if (!list.includes(v)) list.push(v);
        idx.set(r.ref, list);
      }
    }
    Object.defineProperty(model, BY_REF, { value: idx });
  }
  return idx.get(ref) ?? [];
}

export function validationArgs(model, values, v, changedRef, next) {
  const hit = v.refs.find((r) => r.ref === changedRef) ?? v.refs[0];
  const input = {};
  for (const r of v.refs) {
    const value = r.ref === changedRef ? scriptValue(model, r.ref, { [r.ref]: String(next) }) : scriptValue(model, r.ref, values);
    Object.defineProperty(input, calcName(model, r), { value, enumerable: true, writable: true, configurable: true });
  }
  return { input, changed: calcName(model, hit), prev: scriptValue(model, hit.ref, values), context: v.params ?? {} };
}

export function validationJob(model, values, v, changedRef, next) {
  if (!/^[A-Za-z_$][\w$]*$/.test(v.fn ?? '')) return null;
  const { input, changed, prev, context } = validationArgs(model, values, v, changedRef, next);
  const code = [
    `var ApplicationProgram = { getMessage: function (k) { return (${MESSAGE_LOOKUP_SOURCE})(${JSON.stringify(messagesOf(model))}, k); } };`,
    `var $okxR = ${v.fn}($okxIn, ${JSON.stringify(changed)}, ${JSON.stringify(prev)}, ${JSON.stringify(context)});`,
    `$okxOk = (${VALIDATION_OK_SOURCE})($okxR) ? 1 : 0;`,
    `$okxMsg = !$okxOk && typeof $okxR === 'string' ? $okxR.slice(0, ${MAX_VALIDATION_MESSAGE}) : '';`,
  ].join('\n');
  return { id: v.id, dir: 'check', code, lang: 'js', func: true, names: ['$okxIn'], vals: [input], outs: ['$okxOk', '$okxMsg'] };
}

export function validationVerdict(out) {
  if (!Array.isArray(out) || (out[0] !== 0 && out[0] !== 1) || typeof out[1] !== 'string') return null;
  return { ok: out[0] === 1, message: out[1].slice(0, MAX_VALIDATION_MESSAGE) };
}
