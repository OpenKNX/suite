import { createNavHistory } from '../../shared/core/nav-history.js';
import { bindNavKeys } from '../../shared/ui/nav-keys.js';

const TABS = ['log', 'functions', 'templates', 'settings'];

export function parseHash(hash) {
  const [tab, sub] = String(hash ?? '').replace(/^#\/?/, '').split('/');
  if (!TABS.includes(tab)) return null;
  return { tab, ...(tab === 'functions' && sub ? { group: decodeURIComponent(sub) } : {}), ...(tab === 'templates' && sub ? { kind: decodeURIComponent(sub) } : {}), ...(tab === 'settings' ? { area: sub || 'general' } : {}) };
}

export function hashOf({ tab, kind, group, area }) {
  if (tab === 'functions' && group) return `#/functions/${encodeURIComponent(group)}`;
  if (tab === 'templates' && kind) return `#/templates/${encodeURIComponent(kind)}`;
  if (tab === 'settings' && area && area !== 'general') return `#/settings/${encodeURIComponent(area)}`;
  return `#/${tab}`;
}

export function createNav({ back, forward, win = window, apply, signal }) {
  const history = createNavHistory();
  let at = 0;
  const update = () => { back.disabled = !history.canBack(); forward.disabled = !history.canForward(); };
  const step = (dir) => {
    if (dir < 0 ? !history.canBack() : !history.canForward()) return;
    if (dir < 0) win.history.back(); else win.history.forward();
  };
  win.addEventListener('popstate', (e) => {
    const stelle = parseHash(win.location.hash);
    if (!stelle) return;
    const i = e.state?.i;
    if (Number.isInteger(i)) {
      for (let n = Math.abs(i - at); n > 0; n--) history.step(i < at ? -1 : 1);
      at = i;
    } else {
      history.record(hashOf(stelle));
      win.history.replaceState({ i: ++at }, '', win.location.hash);
    }
    update();
    apply(stelle);
  }, { signal });
  back.addEventListener('click', () => step(-1), { signal });
  forward.addEventListener('click', () => step(1), { signal });
  bindNavKeys({ go: step, signal, win });

  return {
    start() {
      const stelle = parseHash(win.location.hash) ?? { tab: 'log' };
      at = win.history.state?.i ?? 0;
      history.record(hashOf(stelle));
      win.history.replaceState({ i: at }, '', hashOf(stelle));
      update();
      return stelle;
    },
    go(stelle) {
      const hash = hashOf(stelle);
      if (history.current()?.hash === hash) return;
      history.record(hash);
      win.history.pushState({ i: ++at }, '', hash);
      update();
    },
    replace(stelle) {
      history.replace(hashOf(stelle));
      win.history.replaceState({ i: at }, '', hashOf(stelle));
      update();
    },
  };
}
