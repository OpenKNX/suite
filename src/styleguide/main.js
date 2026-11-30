import { el } from '../shared/ui/dom.js';
import { installOverlayScrollbars } from '../shared/ui/overlay-scrollbar.js';
import { createTooltips } from '../shared/ui/tooltip.js';
import { createDemoCtx } from './demo.js';
import { SECTIONS } from './sections.js';
import { buildDptAll } from './dpt-all.js';

function memoryStorage() {
  const m = new Map();
  return {
    get length() { return m.size; },
    key: (i) => [...m.keys()][i] ?? null,
    getItem: (k) => (m.has(String(k)) ? m.get(String(k)) : null),
    setItem: (k, v) => { m.set(String(k), String(v)); },
    removeItem: (k) => { m.delete(String(k)); },
    clear: () => m.clear(),
  };
}
Object.defineProperty(window, 'localStorage', { value: memoryStorage(), configurable: true });
installOverlayScrollbars();
createTooltips();

const FORCE = [
  [/:hover(?![\w-])/g, '[data-force~="hover"]'],
  [/:focus-visible(?![\w-])/g, '[data-force~="focus-visible"]'],
  [/:focus-within(?![\w-])/g, '[data-force~="focus-within"]'],
  [/:focus(?![\w-])/g, '[data-force~="focus"]'],
];
export function forceStates(sheets = [...document.styleSheets, ...document.adoptedStyleSheets]) {
  let n = 0;
  const visit = (sheet) => {
    let rules;
    try { rules = sheet.cssRules; } catch { return; }
    for (let i = rules.length - 1; i >= 0; i--) {
      const r = rules[i];
      if (r.styleSheet) visit(r.styleSheet);
      else if (r.cssRules && !r.selectorText) visit(r);
      else if (r.selectorText && /:(hover|focus)/.test(r.selectorText)) {
        const sel = FORCE.reduce((s, [re, rep]) => s.replace(re, rep), r.selectorText);
        sheet.insertRule(`${sel} { ${r.style.cssText} }`, i + 1);
        n++;
      }
    }
  };
  for (const s of sheets) visit(s);
  return n;
}

function snapButtons() {
  document.querySelectorAll('.tool-btn:not(.icon-only)').forEach((b) => {
    b.style.minWidth = '';
    const w = b.getBoundingClientRect().width;
    if (w) b.style.minWidth = `${Math.ceil(w)}px`;
  });
}

async function start() {
  document.documentElement.dataset.building = '1';
  if (document.readyState !== 'complete') await new Promise((r) => addEventListener('load', r, { once: true }));
  forceStates();

  const main = document.getElementById('sg-main');
  const nav = document.getElementById('sg-nav');
  const page = new URLSearchParams(location.search).get('seite');
  if (page === 'dpt-alle') nav.append(el('a', 'sg-nav-link sg-nav-page', { href: './', text: '← Komponenten' }));
  nav.append(el('a', 'sg-nav-link sg-nav-page', { href: '?seite=dpt-alle', text: 'Alle Datenpunkttypen' }));
  if (page === 'dpt-alle') {
    main.className += ' sg-main--wide';
    main.replaceChildren();
    const info = buildDptAll(main);
    main.dataset.page = 'dpt-alle';
    main.dataset.count = String(info.count);
    delete document.documentElement.dataset.building;
    document.documentElement.dataset.ready = '1';
    return;
  }
  const env = { ctx: null, after: [] };
  env.ctx = createDemoCtx({ render: () => {} });

  let group = null;
  for (const s of SECTIONS) {
    if (s.group !== group) { group = s.group; nav.append(el('div', 'sg-nav-group', { text: group })); }
    nav.append(el('a', 'sg-nav-link', { href: `#sg-${s.name}`, text: s.title }));
    const body = el('div', 'sg-body');
    const section = el('section', 'sg-section', { id: `sg-${s.name}`, 'data-section': s.name },
      el('header', 'sg-head', {}, el('h2', '', { text: s.title }), el('code', 'sg-file', { text: s.css })),
      el('p', 'sg-intro', { text: s.intro }),
      el('p', 'sg-api', {}, el('span', '', { text: 'API: ' }), el('code', '', { text: s.api })),
      body);
    main.append(section);
    const after = s.build(body, env);
    if (typeof after === 'function') env.after.push(after);
  }

  await document.fonts.ready;
  await new Promise((r) => requestAnimationFrame(() => r()));
  for (const fn of env.after) await fn();
  snapButtons();
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
  document.activeElement?.blur?.();
  delete document.documentElement.dataset.building;
  const target = location.hash && document.getElementById(location.hash.slice(1));
  if (target) target.scrollIntoView(); else window.scrollTo(0, 0);
  document.documentElement.dataset.ready = '1';
}

start();
