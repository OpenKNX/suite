import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import esbuild from 'esbuild';
import { LAYOUT } from '../../src/shared/repo/layout.mjs';
import { CTX_SEP } from '../../src/shared/core/i18n/context.js';
import { glyphSvg } from '../../src/shared/desktop-kit/werkzeug-zeichen.mjs';
import { suiteStufeSvg } from '../../src/shared/desktop-kit/suite-zeichen.mjs';
import { startCss, START_FILES, START_ICON } from '../../src/shared/server/suite/start-page.js';

const minifyCss = (css) => esbuild.transformSync(css, { loader: 'css', minify: true, legalComments: 'none' }).code;

const quoted = (code) => new Set(code.split(/["'`]/));

export function usedTexts(code, en) {
  const parts = quoted(code);
  const has = (s) => (/["'`\\\n]/.test(s) ? [JSON.stringify(s), `'${s}'`, `\`${s}\``].some((x) => code.includes(x)) : parts.has(s));
  return Object.keys(en).filter((key) => key.split(CTX_SEP).every(has));
}

export function usedIcons(code, mdiCss) {
  const parts = quoted(code);
  const classes = new Set([...code.matchAll(/\bmdi-([a-z0-9-]+)/g)].map((m) => m[1]));
  const starts = [...code.matchAll(/\bmdi-([a-z0-9-]+-)\$\{/g)].map((m) => m[1]);
  return [...mdiCss.matchAll(/\.mdi-([a-z0-9-]+)::before/g)].map((m) => m[1]).filter((n) => classes.has(n) || parts.has(n) || starts.some((s) => n.startsWith(s)));
}

const DIALOG_CSS = ['checkbox', 'overlay-scrollbar', 'toolbar', 'buttons', 'catalog', 'controls', 'column-table', 'dialog', 'dialog-frame', 'help-pane', 'input-button', 'search-box', 'search-builder', 'form-dialog', 'project-bar', 'project-window', 'topology-tree', 'project-props', 'side-nav', 'settings-view', 'hex-input', 'device-info', 'select', 'todo-panel', 'active-area', 'update-action', 'update-dialog', 'licenses-dialog', 'suite-settings', 'folder-dialog'];

export function mdiSubsetCss(mdiCss, icons) {
  const head = mdiCss.slice(0, mdiCss.indexOf('.mdi-ab-testing')).replace(/src:url\([^)]*\) format\("woff2"\),url\([^)]*\) format\("woff"\)/, 'src:url("mdi.woff2") format("woff2")');
  const rules = icons.map((n) => {
    const m = new RegExp(`\\.mdi-${n}::before\\{content:"[^"]*"\\}`).exec(mdiCss);
    if (!m) throw new Error(`MDI-Symbol fehlt: ${n}`);
    return m[0];
  });
  const spin = /\.mdi-spin:before\{[^}]*\}/.exec(mdiCss)?.[0];
  const frames = /@keyframes mdi-spin\{(?:[^{}]|\{[^{}]*\})*\}/.exec(mdiCss)?.[0];
  if (!spin || !frames) throw new Error('MDI: mdi-spin fehlt');
  return `${head}${rules.join('')}${spin}${frames}.mdi.mdi-spin::before{animation-delay:var(--spin-phase,0s)}`;
}

export function dataImages(css) {
  const names = new Map();
  const out = css.replace(/url\("data:image\/svg\+xml,([^"]*)"\)/g, (all, data) => {
    if (!names.has(data)) names.set(data, `image-${names.size + 1}.svg`);
    return `url("${names.get(data)}")`;
  });
  return { css: out, images: Object.fromEntries([...names].map(([data, name]) => [name, decodeURIComponent(data)])) };
}

export function themeScript(splashJs) {
  const part = /\/\*! theme:begin \*\/\r?\n([\s\S]*?)\/\*! theme:end \*\//.exec(splashJs)?.[1];
  if (!part) throw new Error('splash.js: Abschnitt theme fehlt (Startseite der Suite)');
  return esbuild.transformSync(part, { loader: 'js', minify: true, legalComments: 'none', target: 'es2022' }).code;
}

function dialogCss(at, mdiCss, icons) {
  const read = (rel) => fs.readFileSync(at(rel), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const d = LAYOUT.shared.design;
  return [read(`${d}/tokens.css`), read(`${d}/tokens-dark.css`), ...DIALOG_CSS.map((n) => read(`${d}/components/${n}.css`).replaceAll('../../assets/openknx-logo-on-dark.svg', 'openknx-logo-on-dark.svg')),
    'dialog.dlg { font-family: var(--font-family); font-variant-emoji: text; line-height: var(--line-height); }',
    'body > .topology-menu { z-index: 100001; font-family: var(--font-family); font-size: var(--font-size); font-variant-emoji: text; line-height: var(--line-height); }',
    'body > .topology-menu .topology-menu-item { max-width: min(360px, calc(100vw - 2px)); box-sizing: border-box; } body > .topology-menu .topology-menu-label { min-width: 0; overflow: hidden; text-overflow: ellipsis; }',
    mdiSubsetCss(mdiCss, icons)].join('\n');
}

const START_ENTRY = `import { wireStartUpdate } from './src/shared/ui/start-update.js';
import { wireStartSettings } from './src/shared/ui/start-settings.js';
import { wireStartClients } from './src/shared/ui/start-clients.js';
import { quietLinks } from './src/shared/ui/quiet-link.js';
import { wireSeasonStart } from './src/shared/ui/season-start.js';
import { wireStartWindows } from './src/shared/ui/start-windows.js';
import { installOverlayScrollbars } from './src/shared/ui/overlay-scrollbar.js';
installOverlayScrollbars();
quietLinks(document, 'a.start-link');
wireStartSettings({ update: wireStartUpdate() });
wireStartClients();
wireSeasonStart();
wireStartWindows();
`;

export async function startScript(root) {
  const { en } = await import(pathToFileURL(path.join(root, 'src/shared/core/i18n/en/index.js')).href);
  const bundle = async (dict, opts) => {
    const smallDict = {
      name: 'start-dict',
      setup(b) {
        b.onResolve({ filter: /i18n[\\/]en[\\/]index\.js$/ }, () => ({ path: 'start-dict', namespace: 'start-dict' }));
        b.onLoad({ filter: /.*/, namespace: 'start-dict' }, () => ({ contents: `export const en = ${JSON.stringify(dict)}; export const PARTS = {}; export default en;`, loader: 'js' }));
      },
    };
    const r = await esbuild.build({
      stdin: { contents: START_ENTRY, resolveDir: root, sourcefile: 'start-entry.js' },
      bundle: true, format: 'esm', target: 'es2022', legalComments: 'none', write: false, plugins: [smallDict], logLevel: 'silent', ...opts,
    });
    return r.outputFiles[0].text;
  };
  const code = await bundle({}, { charset: 'utf8' });
  const texts = usedTexts(code, en);
  return { js: await bundle(Object.fromEntries(texts.map((k) => [k, en[k]])), { minify: true }), code, texts };
}

export async function writeStartFiles(root, dir) {
  const at = (rel) => path.join(root, ...rel.split('/'));
  fs.mkdirSync(dir, { recursive: true });
  const { js, code } = await startScript(root);
  const mdiCss = fs.readFileSync(at(`${LAYOUT.shared.assets}/vendor/mdi/css/materialdesignicons.min.css`), 'utf8');
  const icons = usedIcons(code + fs.readFileSync(at('src/shared/server/suite/start-page.js'), 'utf8'), mdiCss);
  const svg = (rel) => fs.readFileSync(at(rel), 'utf8').replace(/<!--[\s\S]*?-->\s*/g, '');
  const { css, images } = dataImages(dialogCss(at, mdiCss, icons));
  const files = {
    'start.css': minifyCss(`${startCss(fs.readFileSync(at(`${LAYOUT.shared.boot}/splash.css`), 'utf8'))}\n${css}`),
    ...images,
    'logo-mono.svg': svg(`${LAYOUT.shared.assets}/logo-mono.svg`),
    'favicon.svg': suiteStufeSvg(16, svg(`${LAYOUT.shared.assets}/favicon.svg`)),
    'editor.svg': glyphSvg('editor', START_ICON).replace(/<!--[\s\S]*?-->\s*/g, ''),
    'devices.svg': glyphSvg('devices', START_ICON).replace(/<!--[\s\S]*?-->\s*/g, ''),
    'virtual.svg': glyphSvg('virtual', START_ICON).replace(/<!--[\s\S]*?-->\s*/g, ''),
    'mcp.svg': glyphSvg('mcp', START_ICON).replace(/<!--[\s\S]*?-->\s*/g, ''),
    'theme.js': themeScript(fs.readFileSync(at(`${LAYOUT.shared.boot}/splash.js`), 'utf8')),
    'openknx-logo-on-light.svg': svg(`${LAYOUT.shared.assets}/openknx-logo-on-light.svg`),
    'openknx-logo-on-dark.svg': svg(`${LAYOUT.shared.assets}/openknx-logo-on-dark.svg`),
    'licenses.txt': fs.readFileSync(at('LICENSES.md')),
    'start.js': js,
    'mdi.woff2': fs.readFileSync(at(`${LAYOUT.shared.assets}/vendor/mdi/fonts/materialdesignicons-webfont.woff2`)),
  };
  const unknown = Object.keys(files).find((name) => !Object.hasOwn(START_FILES, name));
  if (unknown) throw new Error(`Datei der Startseite steht nicht in START_FILES: ${unknown}`);
  for (const name of Object.keys(START_FILES)) {
    if (!files[name]) throw new Error(`Datei der Startseite fehlt im Build: ${name}`);
    fs.writeFileSync(path.join(dir, name), files[name]);
  }
}
