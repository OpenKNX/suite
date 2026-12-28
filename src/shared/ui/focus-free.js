export function whenFocusFree(own, fn) {
  const active = document.activeElement;
  const over = active?.closest?.('dialog[open]');
  if (over && !over.contains(own)) { over.addEventListener('close', () => queueMicrotask(() => { if (own.isConnected) whenFocusFree(own, fn); }), { once: true }); return; }
  if (!active || active === document.body || active === over || own.contains(active)) fn();
}
