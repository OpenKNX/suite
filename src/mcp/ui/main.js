import { startSuiteClient } from '../../shared/ui/suite-client.js';
import { setUiLang, t, N_ } from '../../shared/ui/i18n.js';
import { uiLangForLang, NP_ } from '../../shared/core/i18n.js';
import { installOverlayScrollbars } from '../../shared/ui/overlay-scrollbar.js';
import { createTooltips } from '../../shared/ui/tooltip.js';
import { createDragCursor } from '../../shared/ui/drag-cursor.js';
import { createAppContextMenu } from '../../shared/ui/app-context-menu.js';
import { createLogoMenu } from '../../shared/ui/logo-menu.js';
import { createLogout } from '../../shared/ui/logout.js';
import { createLogin } from '../../shared/ui/login.js';
import { linkSuiteHome } from '../../shared/ui/suite-home-link.js';
import { setLogoTooltip } from '../../shared/ui/logo-tooltip.js';
import { ask } from '../../shared/ui/dialog.js';
import { createStatusNotify } from '../../shared/ui/status-notify.js';
import { createTabScroller } from '../../shared/ui/tab-scroller.js';
import { createShellTab, renderShellTabs } from '../../shared/ui/shell-tab.js';
import { createCrumbBar } from '../../shared/ui/crumb-bar.js';
import { createPowerSwitch } from '../../shared/ui/power-switch.js';
import { createServerStatus } from '../../shared/ui/server-status.js';
import { createFindKey } from '../../shared/ui/find-key.js';
import { wireStoreOffline, probeVia } from '../../shared/ui/store-offline.js';
import { splashDone } from '../../shared/ui/splash-done.js';
import { wireSeasonTitle } from '../../shared/ui/season-decor.js';
import { createMcpFunctions } from '../../shared/ui/mcp-functions.js';
import { createApi } from './api.js';
import { createMcpAccessStore } from './mcp-access.js';
import { createLogModel } from './log-model.js';
import { createLogView } from './log-view.js';
import { createTemplatesPage, knownKind, kindName, promptOf } from './templates-page.js';
import { createSettingsPage } from './settings-page.js';
import { createInstructionsPage } from './instructions-page.js';
import { createNav } from './nav.js';
import { TEMPLATE_KINDS } from './template-kinds.js';

const TABS = [
  { key: 'log', icon: 'format-list-bulleted-square', title: NP_('MCP', 'Protokoll'), tip: N_('Die Aufrufe des Agenten') },
  { key: 'functions', icon: 'format-list-checks', title: N_('Funktionen'), tip: N_('Was der Agent darf') },
  { key: 'templates', icon: 'text-box-multiple-outline', title: N_('Agents'), tip: N_('Agents mit der Suite verbinden, eigene Anweisungen') },
  { key: 'settings', icon: 'cog-outline', title: N_('Einstellungen'), tip: N_('Sprache, Darstellung und Tokens'), fixedRight: true },
];

const splashStep = (text, pct) => globalThis.__splash?.step?.(text, pct);
const asked = new URLSearchParams(location.search).get('lang');
const askedLang = asked === 'de' || asked === 'en' ? asked : null;
const applyLang = (lang) => {
  setUiLang(lang);
  globalThis.__splash?.lang?.(lang);
  document.title = t('OpenKNX MCP');
};
applyLang(askedLang ?? uiLangForLang('', navigator.languages?.length ? navigator.languages : [navigator.language].filter(Boolean)));

installOverlayScrollbars();
createTooltips();
createDragCursor(window, { files: false, nativeFields: true });
const api = createApi();
api.auth.restore();
const login = createLogin({ api, logo: 'src/shared/assets/logo-badge.svg', productName: 'MCP', hint: t('Bitte Passwort eingeben, um OpenKNX MCP zu öffnen.') });
await login.ensure({ tolerate: (e) => e?.code === 'network' || e?.status === 404 }).catch(() => { });
login.watch();
splashStep(N_('Einstellungen …'), 74);
if (!askedLang) {
  const stored = await api.language.get().catch(() => null);
  if (stored) applyLang(uiLangForLang(stored.lang ?? ''));
}
splashStep(N_('Oberfläche wird aufgebaut …'), 88);

const notify = createStatusNotify({ statusEl: document.getElementById('status'), ask });
const onStatus = (msg, err) => notify.setStatus(msg, err);
const access = createMcpAccessStore(api.mcpAccess);
let instructions = null;
const model = createLogModel({ api, onAccess: () => access.read({ quiet: true }), onInstructions: (part, revision) => (part === undefined ? instructions?.reload() : instructions?.receive(part, revision)) });

const logout = createLogout({ api, onStatus, busy: () => false,
  settle: async () => { const settled = api.watchWrites(); const saved = await instructions?.flush(); return saved !== false && (await settled()) !== false; } });
const logoMenu = createLogoMenu(document.body, { onStatus, logout });
let serverStatus = null;
let suiteLink = null;
api.about().then((about) => { logoMenu.update({ about }); linkSuiteHome(about); setLogoTooltip(about, t('OpenKNX MCP')); suiteLink = startSuiteClient({ suite: about?.suite === true, app: 'mcp' }); serverStatus?.attach(suiteLink); wireSeasonTitle(about); }).catch(() => {});
createAppContextMenu({ onStatus });

const views = document.getElementById('views');
const ctx = { config: { api: { about: api.about, update: api.update, mcpToken: api.mcpToken, mcpAccess: api.mcpAccess } }, setStatus: onStatus };

const scroller = createTabScroller(document.getElementById('shell-tabs'));
let current = 'log';
function drawTabs() {
  const tab = (def) => createShellTab({ key: def.key, icon: def.icon, title: t(def.title), tip: t(def.tip), active: def.key === current, cls: def.fixedRight ? `is-${def.key}` : '', state: null,
    onClick: () => open({ tab: def.key }) });
  const left = TABS.filter((d) => !d.fixedRight).map(tab);
  left[0].classList.add('is-home');
  renderShellTabs(scroller, [], TABS.filter((d) => d.fixedRight).map(tab), { fixedLeft: left });
}

let logView = null;
let functions = null;
let group = 'basics';
let templates = null;
let settings = null;
let kind = TEMPLATE_KINDS[0].id;
let area = 'general';

const crumbBar = createCrumbBar(document.querySelector('.shell-toolbar'), { onNavigate: (c) => open({ tab: c.key }) });
function drawCrumbs() {
  const def = TABS.find((d) => d.key === current);
  const list = [{ label: t(def.title), key: def.key, icon: def.icon }];
  if (current === 'functions' && functions?.areaTitle()) list.push({ label: functions.areaTitle(), key: 'functions' });
  if (current === 'templates') list.push({ label: kindName(kind), key: 'templates' });
  crumbBar.update(list);
  crumbBar.setHidden(false);
}

const stelle = () => ({ tab: current, ...(current === 'functions' && group ? { group } : {}), ...(current === 'templates' ? { kind } : {}), ...(current === 'settings' ? { area } : {}) });

function show(next) {
  current = next.tab;
  if (current === 'functions' && next.group) group = next.group;
  if (current === 'templates' && next.kind && knownKind(next.kind)) kind = next.kind;
  if (current === 'settings') area = next.area ?? area;
  if (current === 'log') {
    if (!logView) { logView = createLogView({ model, access }); views.append(logView.element); }
  } else if (current === 'functions' && !functions) {
    functions = createMcpFunctions({ area: group, onArea: (id) => { group = id; nav.go(stelle()); drawCrumbs(); }, onChange: (actions) => access.patch({ actions }).catch((e) => onStatus(e.message, true)) });
    views.append(functions.element);
    functions.update(access.view(), { error: access.error() });
  } else if (current === 'templates' && !templates) {
    instructions = createInstructionsPage({ api: api.instructions, setStatus: onStatus });
    templates = createTemplatesPage({ ctx, kind, instructions: instructions.element, onKind: (id) => open({ tab: 'templates', kind: id }), onTokens: () => open({ tab: 'settings', area: 'access' }) });
    views.append(templates.element);
  } else if (current === 'settings' && !settings) {
    settings = createSettingsPage({ ctx, api, setStatus: onStatus, area, onArea: (id) => { area = id; nav.go(stelle()); } });
    views.append(settings.element);
  }
  logView?.setVisible(current === 'log');
  if (functions) { functions.setArea(group); functions.element.hidden = current !== 'functions'; }
  if (templates) { templates.setKind(kind); templates.setVisible(current === 'templates'); }
  instructions?.show(current === 'templates' ? promptOf(kind) : null);
  if (settings) { settings.setArea(area); settings.setVisible(current === 'settings'); area = settings.area(); }
  drawTabs();
  drawCrumbs();
}
function open(next) {
  show(next);
  nav.go(stelle());
}

const back = document.getElementById('nav-back');
const forward = document.getElementById('nav-forward');
back.title = t('Zurück');
forward.title = t('Vor');
const nav = createNav({ back, forward, apply: show });
show(nav.start());
nav.replace(stelle());

const power = createPowerSwitch({
  label: t('MCP aktiv'),
  titleOn: () => t('MCP ausschalten'),
  titleOff: () => t('MCP einschalten'),
  value: () => access.view()?.active ?? null,
  set: (want) => access.patch({ active: want }),
  onError: (e) => onStatus(e.message, true),
});
document.getElementById('mcp-power').append(power.element);
access.subscribe(() => {
  power.update();
  functions?.update(access.view(), { error: access.error() });
  if (current === 'functions') drawCrumbs();
});
access.read();
const reread = () => { if (document.hidden) return; access.read({ quiet: true }); if (current === 'templates' && promptOf(kind)) instructions?.reload(); };
window.addEventListener('focus', reread);
document.addEventListener('visibilitychange', reread);

serverStatus = createServerStatus(document.getElementById('server-status'), api.busy);
serverStatus.attach(suiteLink);
createFindKey();
wireStoreOffline({ store: model.connection, probe: probeVia(() => api.about()), reload: () => { api.auth.stash(); location.reload(); } });
window.addEventListener('pagehide', () => { model.destroy(); logView?.destroy(); functions?.destroy(); instructions?.destroy(); templates?.destroy(); settings?.destroy(); power.destroy(); serverStatus.destroy(); notify.destroy(); });
document.body.removeAttribute('aria-busy');
splashDone();
