import { createI18n, uiLangForLang, N_ } from '../../core/i18n.js';
import { productTitle } from '../../core/version-label.js';

export const TITLES = { editor: { name: 'Editor' }, devices: { text: N_('Gerätemanager') }, virtual: { name: 'Virtual' } };

export const START_PATH = '/_start/';
export const START_FILES = Object.freeze({
  'start.css': 'text/css; charset=utf-8',
  'logo-mono.svg': 'image/svg+xml',
  'editor.svg': 'image/svg+xml',
  'devices.svg': 'image/svg+xml',
  'virtual.svg': 'image/svg+xml',
});

const SPLASH_RULES = ['#ld-splash', '#ld-splash .ld-logo', '#ld-splash .ld-logo img', '#ld-splash .ld-name'];
export const START_ICON = 48;
const START_RULES = `body { margin: 0; }
#ld-splash .start-tools { display: flex; flex-wrap: wrap; justify-content: center; gap: 12px; max-width: 90vw; }
#ld-splash .start-tool { display: flex; flex-direction: column; align-items: center; min-width: 140px; padding: 14px 12px 12px; border-radius: 6px; color: inherit; text-decoration: none; }
#ld-splash .start-tool .start-icon { width: ${START_ICON}px; height: ${START_ICON}px; display: block; box-sizing: content-box; padding: 12px; background: #5fae59; border-radius: 5px; box-shadow: 2px 3px 4px rgba(0,0,0,.22); transition: transform .08s, box-shadow .08s; }
#ld-splash .start-tool:hover .start-icon { transform: translate(2px, 3px); box-shadow: none; }
#ld-splash .start-tool .start-name { margin-top: 10px; font-size: 18px; }
#ld-splash .start-tool:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
`;

export function startCss(splashCss) {
  const rules = new Map();
  const plain = String(splashCss).replace(/\/\*[\s\S]*?\*\//g, '');
  for (const m of plain.matchAll(/([^{}]+)\{([^{}]*)\}/g)) rules.set(m[1].trim(), m[2].trim());
  const picked = SPLASH_RULES.map((sel) => {
    if (!rules.has(sel)) throw new Error(`splash.css: rule ${sel} missing (start page of the image)`);
    return `${sel} { ${rules.get(sel)} }`;
  });
  return `${picked.join('\n')}\n${START_RULES}`;
}

export function langOfAcceptLanguage(header) {
  const tags = String(header ?? '').split(',').map((part, i) => {
    const [tag, ...params] = part.trim().split(';');
    const q = params.map((p) => /^\s*q\s*=\s*([0-9.]+)\s*$/i.exec(p)).find(Boolean);
    return { tag: tag.trim(), q: q ? Number(q[1]) : 1, i };
  }).filter((e) => e.tag && e.tag !== '*' && e.q > 0).sort((a, b) => b.q - a.q || a.i - b.i).map((e) => e.tag);
  return uiLangForLang('', tags);
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function startPage({ apps = [], lang = 'de', about = null } = {}) {
  const { t, lang: code } = createI18n(lang);
  const tiles = apps.filter((n) => Object.hasOwn(TITLES, n)).map((n) => `<a class="start-tool" href="${n}/"><img class="start-icon" src="_start/${n}.svg" alt="" aria-hidden="true"><span class="start-name">${esc(TITLES[n].name ?? t(TITLES[n].text))}</span></a>`);
  return `<!doctype html>
<html lang="${code}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>OpenKNX Suite</title>
<link rel="stylesheet" href="_start/start.css">
</head>
<body>
<div id="ld-splash">
<div class="ld-logo"${about ? ` title="${esc(productTitle(t, 'OpenKNX Suite', about))}"` : ''}><img src="_start/logo-mono.svg" alt="" aria-hidden="true"></div>
<div class="ld-name"><strong>OpenKNX</strong> Suite</div>
<nav class="start-tools" aria-label="${esc(t('Werkzeuge'))}">${tiles.join('')}</nav>
</div>
</body>
</html>
`;
}
