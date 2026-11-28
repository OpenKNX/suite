
import { INLINE_RUNNER_SOURCE } from '../core/calc/inline.js';
import { JSCRIPT_RELAX_SOURCE } from '../core/calc/jscript.js';

export const SANDBOX_ALLOWED_GLOBALS = [
  'Object', 'Function', 'Array', 'Number', 'Boolean', 'String', 'Symbol', 'BigInt', 'Math', 'JSON', 'Reflect', 'Proxy', 'Promise', 'Map', 'Set', 'WeakMap', 'WeakSet',
  'Date', 'RegExp', 'Error', 'EvalError', 'RangeError', 'ReferenceError', 'SyntaxError', 'TypeError', 'URIError', 'AggregateError',
  'ArrayBuffer', 'DataView', 'Int8Array', 'Uint8Array', 'Uint8ClampedArray', 'Int16Array', 'Uint16Array', 'Int32Array', 'Uint32Array',
  'Float16Array', 'Float32Array', 'Float64Array', 'BigInt64Array', 'BigUint64Array', 'Iterator',
  'globalThis', 'self', 'eval', 'isFinite', 'isNaN', 'parseFloat', 'parseInt', 'decodeURI', 'decodeURIComponent', 'encodeURI', 'encodeURIComponent', 'escape', 'unescape',
  'Infinity', 'NaN', 'undefined', 'constructor',
];

export const SANDBOX_ENV_GLOBALS = ['Log', 'info', 'warn', 'warning', 'error', 'debug', 'trace', 'log', 'print', 'ApplicationProgram'];

export const buildWorkerSource = (ext = {}) => `'use strict';
(function () {
  var G = self;
  var send = G.postMessage.bind(G);
  var listen = G.addEventListener.bind(G);
  var gEval = G.eval;
  var apply = Reflect.apply, ownKeys = Reflect.ownKeys, del = Reflect.deleteProperty, getProto = Object.getPrototypeOf,
      gopd = Object.getOwnPropertyDescriptor, defProp = Object.defineProperty, create = Object.create, hasOwn = Object.prototype.hasOwnProperty,
      sIndexOf = String.prototype.indexOf, Str = String, Err = Error, Prx = Proxy;
  function dataDesc(v) { var d = create(null); d.value = v; d.writable = true; d.enumerable = true; d.configurable = true; return d; }
  function accDesc(en, g, st) { var d = create(null); d.enumerable = en; d.get = g; d.set = st; return d; }
  function add(a, v) { defProp(a, a.length, dataDesc(v)); }
  function put(o, k, v) { defProp(o, k, dataDesc(v)); }
  var runInline = null, inlineErr = '', inlineScript = '';
  try { runInline = gEval(${JSON.stringify(INLINE_RUNNER_SOURCE)})(G); } catch (e) { inlineErr = Str(e && e.message ? e.message : e); }
  var jscriptRelax = null;
  try { jscriptRelax = gEval(${JSON.stringify('(' + JSCRIPT_RELAX_SOURCE + ')')}); } catch (e) { }
  var ALLOW = create(null);
  var ALLOWED = ${JSON.stringify(SANDBOX_ALLOWED_GLOBALS) };
  for (var ai = 0; ai < ALLOWED.length; ai++) ALLOW[ALLOWED[ai]] = 1;
${ext.pre ?? ''}
  var lockDetail = '';
  (function () {
    var failed = '';
    for (var o = G; o && o !== Object.prototype; o = getProto(o)) {
      var keys = ownKeys(o);
      for (var i = 0; i < keys.length; i++) {
        var k = keys[i];
        if (typeof k !== 'string' || ALLOW[k]) continue;
        var d = gopd(o, k);
        if (apply(del, null, [o, k]) && !apply(hasOwn, o, [k])) continue;
        if (d && 'value' in d && !d.writable && (typeof d.value === 'number' || typeof d.value === 'string')) continue;
        failed += (failed ? ', ' : '') + k;
      }
    }
    lockDetail = failed;
  })();
  var Log = {};
  var logNames = ['info', 'warn', 'warning', 'error', 'debug', 'trace', 'log', 'print'];
  for (var li = 0; li < logNames.length; li++) { Log[logNames[li]] = function () {}; G[logNames[li]] = Log[logNames[li]]; }
  G.Log = Log;
  var msgs = [];
  function getMessage(k) {
    for (var i = 0; i < msgs.length; i++) if (msgs[i][0] === Str(k) || msgs[i][1] === Str(k)) return msgs[i][2];
    return '';
  }
  G.ApplicationProgram = { getMessage: getMessage };
  var ownErr = null, ownCode = '', ownName = '';
  function fail(code, name, text) {
    ownCode = code; ownName = name;
    ownErr = new Err(text !== undefined ? text : code === 'offline' ? 'Online-Zugriff (Geräteverbindung) ist hier nicht möglich' : name + '() wird hier nicht unterstützt');
    throw ownErr;
  }
  function guard(name, target, quiet) {
    var handler = create(null);
    handler.get = function (t, k) {
      if (k in t) return t[k];
      if (typeof k === 'symbol' || k === 'then' || k === 'toJSON') return undefined;
      return quiet ? function () {} : function () { fail('unsupported', name + '.' + Str(k)); };
    };
    return new Prx(target, handler);
  }
  var textOf = function (e, full) { try { return full ? Str(e) : Str(e && e.message ? e.message : e); } catch (x) { return null; } };
  var textReply = function (type, id, e, full) {
    var t = textOf(e, full);
    return t === null ? { type: type, id: id, error: 'Fehler', code: 'thrown' } : { type: type, id: id, error: t };
  };
  var errReply = function (id, e) {
    if (ownErr !== null && e === ownErr) return { type: 'result', id: id, error: 'Fehler', code: ownCode, name: ownName };
    return textReply('result', id, e, false);
  };
${ext.api ?? ''}
  function onMessage(ev) {
    var m = ev.data || {};
    if (lockDetail) { send({ type: ${ext.readyOn ?? "m.type === 'init'"} ? 'ready' : 'result', id: m.id, code: 'locked', detail: lockDetail }); return; }
${ext.config ?? ''}
    if (m.type === 'init') {
${ext.init ?? ''}
      try {
        try { gEval(m.script); }
        catch (e0) {
          if (!(e0 instanceof SyntaxError) || !jscriptRelax) throw e0;
          var rs = jscriptRelax(m.script);
          if (rs === m.script) throw e0;
          gEval(rs);
        }
        send({ type: 'ready', id: m.id });
      }
      catch (e) { send(textReply('ready', m.id, e, true)); }
      return;
    }
    if (m.type === 'event') {
      var f = G[m.fn];
      if (typeof f !== 'function') { send({ type: 'result', id: m.id, error: 'Fehler', code: 'missing', name: Str(m.fn) }); return; }
      var refs = m.refs, vals = m.vals, act = m.act, nms = m.names, orig = [];
      msgs = m.msgs || [];
      ownErr = null;
      var idx = create(null), byName = create(null), objs = create(null);
      for (var i = 0; i < refs.length; i++) {
        add(orig, vals[i]);
        idx[refs[i]] = i;
        if (!byName[nms[i]]) byName[nms[i]] = [];
        add(byName[nms[i]], i);
      }
      var obj = function (i) {
        if (objs[i]) return objs[i];
        var o = { parameterRefId: refs[i], name: nms[i], isActive: !!act[i] };
        var rd = function () { return vals[i]; }, wr = function (v) { vals[i] = v; };
        defProp(o, 'value', accDesc(true, rd, wr));
        defProp(o, 'Value', accDesc(false, rd, wr));
        return (objs[i] = o);
      };
      var getByName = function (n) {
          var l = byName[n];
          if (!l) throw new Err('Parameter „' + n + '“ nicht gefunden');
          var c = [], pick;
          for (var a = 0; a < l.length; a++) if (!m.inst || apply(sIndexOf, refs[l[a]], [m.inst + '_']) === 0) add(c, l[a]);
          if (!c.length) c = l;
          for (var b = 0; b < c.length && pick === undefined; b++) if (act[c[b]]) pick = c[b];
          return obj(pick !== undefined ? pick : c[0]);
      };
      var getById = function (id) {
          if (idx[id] === undefined) throw new Err('Parameter-Referenz „' + id + '“ nicht gefunden');
          return obj(idx[id]);
      };
      var device = guard('device', { getParameterByName: getByName, GetParameterByName: getByName, getParameterById: getById, GetParameterById: getById, getMessage: getMessage });
      var offline = function () { fail('offline', ''); };
      var online = ${ext.onlineExpr ?? `guard('online', { connect: offline, disconnect: offline, invokeFunctionProperty: offline, readFunctionProperty: offline,
        writeProperty: offline, readProperty: offline, getMaxApduLength: offline })`};
      var progress = ${ext.progressExpr ?? `guard('progress', { setText: function () {}, setProgress: function () {}, isCanceled: function () { return false; } }, true)`};
      var cr = [], cv = [];
      try {
        f(device, online, progress, m.context);
        ${ext.flush ?? ''}
        for (var k = 0; k < vals.length; k++) if (vals[k] !== orig[k]) { add(cr, refs[k]); add(cv, vals[k]); }
        send({ type: 'result', id: m.id, output: { refs: cr, vals: cv } });
      } catch (e) {
        ${ext.flush ?? ''}
        var rep = errReply(m.id, e);
        ${ext.partial ?? ''}
        send(rep);
      }
      return;
    }
    if (m.type === 'validate') {
      var vf = G[m.fn];
      if (typeof vf !== 'function') { send({ type: 'result', id: m.id, error: 'Fehler', code: 'missing', name: Str(m.fn) }); return; }
      msgs = m.msgs || [];
      try {
        var r = vf(m.input, m.changed, m.prev, m.context);
        var ok = r === null || r === undefined || r === true || (typeof r === 'number' && r !== 0);
        send({ type: 'result', id: m.id, output: { ok: ok, message: ok ? '' : (typeof r === 'string' ? r : '') } });
      } catch (e) { send(textReply('result', m.id, e, false)); }
      return;
    }
    if (m.type === 'script') { inlineScript = typeof m.script === 'string' ? m.script : ''; send({ type: 'result', id: m.id, output: '' }); return; }
    if (m.type === 'inline') {
      if (!runInline) { send({ type: 'result', id: m.id, error: inlineErr || 'Fehler' }); return; }
      try { send({ type: 'result', id: m.id, output: runInline((m.func ? inlineScript + '\\n' : '') + Str(m.code), m.names, m.vals, m.outs) }); }
      catch (e) { send(textReply('result', m.id, e, true)); }
      return;
    }
    if (m.type === 'call') {
      var fn = G[m.fn];
      if (typeof fn !== 'function') { send({ type: 'result', id: m.id, error: 'Fehler', code: 'missing', name: Str(m.fn) }); return; }
      var out = m.output, outKeys = ownKeys(out);
      try {
        fn(m.input, out, m.context);
        var res = {};
        for (var q = 0; q < outKeys.length; q++) if (typeof outKeys[q] === 'string') put(res, outKeys[q], out[outKeys[q]]);
        send({ type: 'result', id: m.id, output: res });
      } catch (e) { send(textReply('result', m.id, e, true)); }
    }
  }
  listen('message', function (ev) {
    try { onMessage(ev); }
    catch (x) { var m = ev.data || {}; send({ type: ${ext.readyOn ?? "m.type === 'init'"} ? 'ready' : 'result', id: m.id, error: 'Fehler', code: 'thrown' }); }
  });
  send({ type: 'started' });
})();`;

export const SANDBOX_WORKER_SOURCE = buildWorkerSource();
