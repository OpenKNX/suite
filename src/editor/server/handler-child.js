import { SANDBOX_WORKER_SOURCE } from '../../shared/core/calc/sandbox-worker.js';
import { MAX_ERROR_LENGTH, MAX_PROTOCOL_TEXT, MAX_WRITES } from '../../shared/core/calc/script-write.js';

export const JSON_GROWTH = 6;
export const MAX_REPLY = JSON_GROWTH * MAX_PROTOCOL_TEXT + 256 * MAX_WRITES;

const OFF_HEAP = ['ArrayBuffer', 'DataView', 'Int8Array', 'Uint8Array', 'Uint8ClampedArray', 'Int16Array', 'Uint16Array', 'Int32Array', 'Uint32Array', 'Float16Array', 'Float32Array', 'Float64Array', 'BigInt64Array', 'BigUint64Array'];

export const CONTEXT_PRELUDE = `  'use strict';
  var G = globalThis, parse = JSON.parse, quote = JSON.stringify, isArray = Array.isArray, ownKeys = Reflect.ownKeys, apply = Reflect.apply, cut = String.prototype.slice;
  function text(v) {
    if (typeof v === 'string') return quote(v);
    if (typeof v === 'boolean') return v ? 'true' : 'false';
    if (typeof v === 'number') return v - v === 0 ? quote(v) : 'null';
    if (typeof v !== 'object' || v === null) return 'null';
    var s, i;
    if (isArray(v)) { s = '['; for (i = 0; i < v.length; i++) s += (i ? ',' : '') + text(v[i]); return s + ']'; }
    var keys = ownKeys(v);
    s = '';
    for (i = 0; i < keys.length; i++) if (typeof keys[i] === 'string' && v[keys[i]] !== undefined) {
      var x = v[keys[i]];
      if (typeof x === 'string' && (keys[i] === 'error' || keys[i] === 'name')) x = apply(cut, x, [0, keys[i] === 'name' ? 200 : ${MAX_ERROR_LENGTH}]);
      s += (s ? ',' : '') + quote(keys[i]) + ':' + text(x);
    }
    return '{' + s + '}';
  }
  var off = ${JSON.stringify(OFF_HEAP)};
  for (var o = 0; o < off.length; o++) delete G[off[o]];
`;

const CONTEXT_SOURCE = `(function () {
${CONTEXT_PRELUDE}  var listener = null, reply = '', messages = null;
  G.self = G;
  G.postMessage = function (m) { if (m.type !== 'started') reply = text(m); };
  G.addEventListener = function (type, f) { listener = f; };
${SANDBOX_WORKER_SOURCE}
  return function (step, script, request, fixed, fx) {
    if (messages === null) {
      var init = parse(fixed), event = parse(request);
      init.type = 'init'; init.id = 1; init.script = script;
      event.id = 2; event.fx = parse(fx);
      messages = [init, event];
      return '';
    }
    reply = '';
    listener({ data: messages[step] });
    return reply;
  };
})()`;

export const HANDLER_CHILD_SOURCE = `(function (vm, randomUUID) {
  'use strict';
  const name = '$okx' + randomUUID().replace(/-/g, '');
  const source = new vm.Script('const ' + name + ' = ' + ${JSON.stringify(CONTEXT_SOURCE)});
  const load = new vm.Script(name), steps = [new vm.Script(name + '(0)'), new vm.Script(name + '(1)')];
  return function (m) {
    const ctx = vm.createContext(Object.create(null), { codeGeneration: { strings: true, wasm: false }, microtaskMode: 'afterEvaluate' });
    source.runInContext(ctx);
    load.runInContext(ctx)(0, m.script, m.request, m.fixed, m.fx);
    const out = { init: null, event: null };
    const step = (i) => { try { const r = steps[i].runInContext(ctx, { timeout: m.timeout }); if (typeof r === 'string' && r.length > m.maxReply) { out.tooLong = true; return null; } return typeof r === 'string' ? r : null; } catch (e) { return null; } };
    out.init = step(0);
    if (out.init !== null) out.event = step(1);
    return out;
  };
})`;
