import { SANDBOX_ONLINE_WORKER_SOURCE } from '../core/online-worker-source.js';
import { MAX_TEXT_LENGTH } from '../../shared/core/calc/script-write.js';
import { CONTEXT_PRELUDE, JSON_GROWTH } from './handler-child.js';
import { HARDEN_SOURCE } from './harden-source.js';

export const MAX_MESSAGE = JSON_GROWTH * MAX_TEXT_LENGTH + 65536;

const CONTEXT_SOURCE = `(function () {
${CONTEXT_PRELUDE}  var listener = null, messages = null, host = null, status = 0, body = '', num = Number;
  function out(t) { try { return host(t); } catch { return ''; } }
  G.self = G;
  G.postMessage = function (m) { if (m.type !== 'started') out('!' + text(m)); };
  G.addEventListener = function (type, f) { listener = f; };
  G.XMLHttpRequest = class {
    open() { status = 0; body = ''; }
    send(t) { var r = out('?' + t); if (typeof r === 'string' && r.length > 3) { status = num(apply(cut, r, [0, 3])); body = apply(cut, r, [3]); } }
    get status() { return status; }
    get responseText() { return body; }
  };
${SANDBOX_ONLINE_WORKER_SOURCE}
  return function (step, h, script, request, config) {
    if (messages === null) {
      host = h;
      var conf = parse(config), event = parse(request);
      conf.type = 'online-config'; conf.id = 1;
      event.id = 3;
      messages = [conf, { type: 'init', id: 2, script: script }, event];
      return;
    }
    listener({ data: messages[step] });
  };
})()`;

const THREAD_SOURCE = `'use strict';
const { workerData, receiveMessageOnPort } = require('node:worker_threads');
const vm = require('node:vm');
const { randomUUID } = require('node:crypto');
const { port, flag, locked, script, request, config } = workerData;
if (locked && (!process.permission || ['fs.read', 'fs.write', 'child', 'worker', 'addon', 'wasi'].some((x) => process.permission.has(x)))) throw new Error('Rechte nicht entzogen');
${HARDEN_SOURCE}
const at = new Int32Array(flag), { wait, store } = Atomics;
let busy = false;
const host = (text) => {
  try {
    if (typeof text !== 'string') return '';
    if (text[0] !== '?') { port.postMessage(text); return ''; }
    if (busy) return '';
    busy = true;
    store(at, 0, 0);
    port.postMessage(text);
    for (;;) {
      wait(at, 0, 0);
      const m = receiveMessageOnPort(port);
      if (m) { const r = typeof m.message === 'string' ? m.message : ''; busy = false; return r; }
      store(at, 0, 0);
    }
  } catch { return ''; }
};
Object.freeze(host);
const name = '$okx' + randomUUID().replace(/-/g, '');
const ctx = vm.createContext(Object.create(null), { codeGeneration: { strings: true, wasm: false }, microtaskMode: 'afterEvaluate' });
new vm.Script('const ' + name + ' = ' + ${JSON.stringify(CONTEXT_SOURCE)}).runInContext(ctx);
new vm.Script(name).runInContext(ctx)(0, host, script, request, config);
for (let i = 0; i < 3; i++) {
  if (i === 2) port.postMessage('#');
  try { new vm.Script(name + '(' + i + ')').runInContext(ctx); } catch { break; }
}
`;

export const ONLINE_HOST_SOURCE = `(function (require, ipc) {
  'use strict';
  const { Worker, MessageChannel, receiveMessageOnPort } = require('node:worker_threads');
  const { port1: port, port2 } = new MessageChannel();
  const flag = new SharedArrayBuffer(4), at = new Int32Array(flag);
  let thread = null, timer = null, limit = 0, waiting = false, over = false;
  const arm = () => { clearTimeout(timer); timer = setTimeout(() => end('time'), limit); };
  const end = (why) => {
    if (over) return;
    over = true;
    clearTimeout(timer);
    ipc.send({ end: why });
    if (thread) thread.terminate();
  };
  const take = (t) => {
    if (over || typeof t !== 'string') return;
    if (t.length > start.maxMessage) { end('crash'); return; }
    if (t === '#') { limit = start.computeMs; arm(); return; }
    if (t[0] === '!') { ipc.send({ msg: t.slice(1) }); return; }
    waiting = true;
    clearTimeout(timer);
    ipc.send({ call: t.slice(1) });
  };
  let start = null;
  port.on('message', take);
  ipc.on((m) => {
    if (m.start && !start) {
      start = m.start;
      const locked = !!process.permission;
      const { script, request, config } = start;
      try {
        thread = new Worker(${JSON.stringify(THREAD_SOURCE)}, {
          eval: true, env: {}, ...(locked && { execArgv: ['--permission'] }), workerData: { port: port2, flag, locked, script, request, config }, transferList: [port2],
          resourceLimits: { maxOldGenerationSizeMb: start.memoryMb, maxYoungGenerationSizeMb: 3, stackSizeMb: 1 },
        });
      } catch { end('crash'); return; }
      thread.on('error', (e) => end(e && e.code === 'ERR_WORKER_OUT_OF_MEMORY' ? 'memory' : 'crash'));
      thread.on('exit', () => { for (let x; !over && (x = receiveMessageOnPort(port));) take(x.message); end('done'); });
      limit = start.loadMs;
      arm();
      return;
    }
    if (typeof m.answer === 'string' && waiting && !over) {
      waiting = false;
      arm();
      port.postMessage(m.answer);
      Atomics.store(at, 0, 1);
      Atomics.notify(at, 0);
    }
  });
  ipc.onClose(() => process.exit(0));
  ipc.send({ ready: true });
})`;
