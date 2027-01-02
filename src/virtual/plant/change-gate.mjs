import { AsyncLocalStorage } from 'node:async_hooks';

export const changeGate = new AsyncLocalStorage();
export function gated(fn) {
  const check = changeGate.getStore();
  return check ? () => { check(); return fn(); } : fn;
}
