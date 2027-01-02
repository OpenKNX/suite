import { el } from './dom.js';

export function createPowerSwitch({ label, titleOn, titleOff, value, set, onError = () => {} }) {
  const ac = new AbortController();
  const knob = el('span', 'power-switch-knob', {}, el('span', 'mdi mdi-power', { 'aria-hidden': 'true' }));
  const button = el('button', 'power-switch', { type: 'button', role: 'switch', 'aria-label': label }, el('span', 'power-switch-track', {}, knob));
  let busy = false;
  let destroyed = false;

  function update() {
    if (destroyed) return;
    const on = value() === true;
    button.setAttribute('aria-checked', String(on));
    button.disabled = busy || typeof value() !== 'boolean';
    button.title = on ? titleOn() : titleOff();
  }

  button.addEventListener('click', async () => {
    if (busy || destroyed || typeof value() !== 'boolean') return;
    const want = value() !== true;
    const hadFocus = document.activeElement === button;
    busy = true;
    update();
    try {
      await set(want);
    } catch (e) {
      if (destroyed) return;
      onError(e);
    }
    if (destroyed) return;
    busy = false;
    update();
    if (hadFocus && button.isConnected) button.focus();
  }, { signal: ac.signal });
  update();

  return {
    element: button,
    update,
    destroy() { destroyed = true; ac.abort(); button.remove(); },
  };
}
