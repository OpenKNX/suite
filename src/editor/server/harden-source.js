export const HARDEN_SOURCE = `  delete Object.getPrototypeOf(Function).constructor;
  let nodeError, importError = null;
  try { require(''); } catch (e) { nodeError = e; }
  new vm.Script("imp" + "ort('x').catch((e) => hold(e))").runInContext(vm.createContext({ __proto__: null, hold(e) { importError = e; } }, { microtaskMode: 'afterEvaluate' }));
  if (!(importError instanceof Error)) throw new Error('import() nicht abgesichert');
  const seen = new Set();
  const reach = [Object, Function.prototype, Error, AggregateError, EvalError, RangeError, ReferenceError, SyntaxError, TypeError, URIError, Object.getPrototypeOf(nodeError), Object.getPrototypeOf(importError)];
  while (reach.length) {
    const o = reach.pop();
    if ((typeof o !== 'object' && typeof o !== 'function') || o === null || seen.has(o)) continue;
    seen.add(o);
    for (const k of Reflect.ownKeys(o)) { const d = Object.getOwnPropertyDescriptor(o, k); reach.push(d.value, d.get, d.set); }
    reach.push(Object.getPrototypeOf(o));
  }
  for (const o of seen) Object.freeze(o);
  process.on('unhandledRejection', () => {});
`;
