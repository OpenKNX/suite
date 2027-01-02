export function createPointerHold(areas, { signal } = {}) {
  let held = false;
  let waiting = null;
  let drag = null;
  const release = () => {
    if (!held) return;
    held = false;
    if (waiting) setTimeout(() => { if (held || signal?.aborted) return; const fn = waiting; waiting = null; fn?.(); }, 0);
  };
  const end = () => { drag = null; release(); };
  const releaseUnlessDragging = () => { if (!drag || drag.defaultPrevented) release(); };
  for (const a of areas) a?.addEventListener('pointerdown', () => { held = true; drag = null; }, { signal, capture: true });
  document.addEventListener('dragstart', (e) => { drag = e; }, { signal, capture: true });
  for (const type of ['pointerup', 'dragend', 'drop']) document.addEventListener(type, end, { signal, capture: true });
  document.addEventListener('pointercancel', releaseUnlessDragging, { signal, capture: true });
  globalThis.addEventListener?.('blur', releaseUnlessDragging, { signal });
  return {
    defer(fn) {
      if (!held) { waiting = null; return false; }
      waiting = fn;
      return true;
    },
  };
}
