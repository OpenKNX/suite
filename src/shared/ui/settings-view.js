import { el, NO_AUTOFILL } from './dom.js';
import { t, tn, pt, uiLang, locale } from './i18n.js';
import { fmtSize } from './import-dialog.js';
import { openTelegramLogDialog } from './telegram-log-dialog.js';
import { renderConnectionsSection } from './connections-section.js';
import { renderKeyringSection } from './keyring-section.js';
import { numberSpinner, parseNumber, fieldEdits } from './number-spinner.js';
import { renderApduMaxSection } from './apdu-max-section.js';
import { renderAboutSection as renderAbout } from './about-section.js';
import { createSettingsBackupModel, renderSettingsBackupSection } from './settings-backup-section.js';

import { renderModelCacheSection } from './model-cache-section.js';
import { createMasterSection } from './master-section.js';
import { renderThirdPartySection } from './third-party-section.js';
import { renderExtensionsSection } from './extensions-section.js';
import { renderSearchFoldersSection } from './search-folders-section.js';
import { createViewFrame } from './side-nav.js';
import { uiSelect, labelSelect } from './ui-select.js';
import { renderLogCard } from './log-card.js';
import { sectionHead, globalHead, resetButton, renderLanguageSection, renderThemeSection } from './settings-card.js';
import { createNetworkAccess } from './network-access-section.js';
import { N_, uiLangForLang, langOfSettings } from '../core/i18n.js';
import { LANGUAGES } from '../core/ui-language.js';
import { BACKUP_DEFAULTS, BACKUP_LIMITS, CHECKPOINT_MINUTES, normalizeBackup } from '../core/backup.js';
import { DIAGNOSTICS_LIMITS, normalizeDiagnostics } from '../core/diagnostics-settings.js';
import { DEFAULT_IDLE_LOCK_MINUTES, IDLE_LOCK_LIMITS, idleLockMinutesOf } from '../core/idle-lock.js';
import { effectiveCharset, DEFAULT_CHARSET, CHARSET_IDS, ETS_CHARSET_IDS, isSettingCharset, charsetLabel } from '../core/charset.js';
import { currentSettings, settingsSource } from '../platform/settings.js';
import { developerModeOn, developerModeSelectable } from '../platform/developer-mode.js';
import { descriptionInNameOn } from '../platform/description-in-name.js';
import { renderDeviceNameSection } from './device-name-section.js';
import { welcomeOn } from '../platform/welcome.js';

export { LANGUAGES };

function uiLangFor(lang) {
  return uiLangForLang(lang, navigator.languages?.length ? navigator.languages : [navigator.language].filter(Boolean));
}

const langSetting = (s) => langOfSettings(s);

export function loadSettings() {
  try { const v = currentSettings(); return v && typeof v === 'object' ? v : {}; } catch { return {}; }
}
function saveSettings(patch, done) {
  const source = settingsSource();
  let r;
  try { r = source.save(patch); } catch { r = false; }
  const finish = (ok) => done(!!ok, t(source.failText));
  if (r && typeof r.then === 'function') r.then(finish, () => finish(false));
  else finish(r);
}

const CHARSET_TEXTE = { 'iso-8859-15': N_('ISO 8859-15 (Latin-9, mit €)') };
const CHARSET_NAMEN = { 'iso-8859-1': 'ISO 8859-1 (Latin-1)' };
export const CHARSETS = CHARSET_IDS.map((value) => (CHARSET_TEXTE[value] ? { value, label: CHARSET_TEXTE[value] } : { value, label: CHARSET_NAMEN[value] ?? charsetLabel(value), own: true }));

export function deviceCharset(ctx, st = ctx.S) {
  const setting = loadSettings().charset;
  const project = st?.prj ? { charset: ctx.projectCharset?.(st.prj) } : null;
  return effectiveCharset(st?.model, { project, setting });
}

export async function followSettings(ctx) {
  const src = settingsSource();
  const api = ctx.config?.api;
  if (src.kind !== 'server' || !api?.settings?.get) return undefined;
  await src.settled?.();
  const sent = src.saves?.();
  const next = await api.settings.get({ background: true });
  if (src.saves?.() !== sent) return 'again';
  const before = src.get();
  const stable = (v) => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort()) : x));
  if (stable(next) !== stable(before)) {
    src.replace(next);
    ctx.onDescriptionInNameChanged?.();
    if (stable(next?.extensionsDisabled) !== stable(before.extensionsDisabled)) ctx.memo?.extensions?.host?.applyDisabled();
  }
  await ctx.followSearchFolders?.();
  await Promise.allSettled([...document.querySelectorAll('#settings .settings-section')].map((section) => section.syncSettings?.()));
  return undefined;
}

function followNumber(spin, value, state) {
  const input = spin.input;
  if (document.activeElement === input || input.spinner?.pending?.()) {
    if (!input.dataset.follow) {
      input.dataset.follow = '1';
      input.addEventListener('blur', () => { delete input.dataset.follow; setTimeout(() => followNumber(spin, value, state), 0); }, { once: true });
    }
    return;
  }
  state.show(value());
}
const followSelect = (sel, value) => { if (sel.value !== value) sel.value = value; };

const frames = new WeakMap();

const accesses = new WeakMap();
const contexts = new WeakMap();

export function releaseSettingsView(host) {
  accesses.get(host)?.stop();
}

export function renderSettingsView(host, ctx) {
  const editor = !!ctx.config?.features?.projects;
  const suiteHead = editor ? globalHead('suite') : sectionHead;
  const sharedHead = editor ? globalHead('shared') : sectionHead;
  contexts.set(host, ctx);
  if (!accesses.has(host)) {
    const now = () => contexts.get(host);
    accesses.set(host, createNetworkAccess({ fail: (text) => now().setStatus(text, true), sectionHead: suiteHead }));
  }
  const access = accesses.get(host);
  const s = loadSettings();
  const save = (patch, sel, stored) => saveSettings(patch, (ok, failText) => {
    if (!ok) ctx.setStatus(failText, true);
    if (!ok) sel.value = stored();
    charsetReset?.update();
  });
  const select = (id, options, value, onChange) => {
    const sel = uiSelect('project-input project-select', { id },
      options.map((o) => ({ value: o.value, label: o.own ? o.label : t(o.label), selected: value === o.value })));
    sel.addEventListener('change', () => onChange(sel.value, sel));
    const box = el('div', 'project-select-box settings-field', {}, sel, el('span', 'project-select-chevron mdi mdi-chevron-down'));
    box.control = sel;
    return box;
  };
  const field = (id, label, control, hint, extra = null) => {
    const lab = el('label', 'project-setting-label', { for: id, text: label });
    labelSelect(lab, control.querySelector?.('.ui-sel'));
    return el('div', 'project-setting', {}, lab, hint ? el('p', 'settings-hint', { text: hint }) : null, control, extra);
  };

  const onLang = (v, sel) => {
    const pending = uiLangFor(v) !== uiLang();
    const patch = { lang: v || null };
    saveSettings(patch, (ok, failText) => {
      ctx.setStatus(ok ? (pending ? t('Gespeichert. Die Oberfläche wechselt nach dem Neuladen der Seite, Katalog und Geräte beim nächsten Öffnen.')
        : t('Gespeichert. Gilt für den Katalog und für Geräte, die ab jetzt geöffnet werden.'))
        : failText, !ok);
      if (ok) {
        langSection.setReloadPending(pending);
        ctx.refreshCatalog?.();
      } else sel.value = langSetting(loadSettings());
      langSection.reset.update();
    });
  };
  const langSection = renderLanguageSection({ sectionHead: suiteHead, id: 'settings-lang', value: () => langSetting(loadSettings()), onChange: onLang,
    onReload: async () => {
      let ok = false;
      try { ok = (await ctx.flushSaves?.()) !== false; } catch { ok = false; }
      if (ok) location.reload();
    } });
  langSection.syncSettings = () => { followSelect(langSection.select, langSetting(loadSettings())); langSection.reset.update(); };
  const descSection = renderDeviceNameSection({ sectionHead: sharedHead, checked: descriptionInNameOn(), onChange: (box) => saveSettings({ descriptionInName: box.checked ? true : null }, (ok, failText) => {
    if (!ok) ctx.setStatus(failText, true);
    if (!ok) box.checked = descriptionInNameOn();
    else ctx.onDescriptionInNameChanged?.();
    descSection.refreshReset();
  }), onReset: true });
  descSection.syncSettings = () => { const box = descSection.querySelector('input'); box.checked = descriptionInNameOn(); descSection.refreshReset(); };
  const charsetStored = () => (isSettingCharset(loadSettings().charset) ? loadSettings().charset : DEFAULT_CHARSET);
  const charsetReset = resetButton('charset-default', () => charsetStored() === DEFAULT_CHARSET, () => {
    charsetBox.control.value = DEFAULT_CHARSET;
    saveSettings({ charset: null }, (ok, failText) => {
      if (!ok) ctx.setStatus(failText, true);
      if (!ok) charsetBox.control.value = charsetStored();
      charsetReset.update();
    });
  });
  const charsetBox = select('settings-charset', CHARSETS.filter((o) => ETS_CHARSET_IDS.includes(o.value)), isSettingCharset(s.charset) ? s.charset : DEFAULT_CHARSET,
    (v, sel) => save({ charset: v }, sel, charsetStored));
  const charsetSection = el('section', 'settings-section', { 'data-section': 'charset' },
      sectionHead('format-letter-case', t('Zeichensatz'), charsetReset),
      field('settings-charset', t('Zeichensatz für die Übertragung'),
        charsetBox,
        ctx.config?.features?.projects
          ? t('Gilt für Geräte ohne Projekt und als Vorgabe für neue Projekte. Vorrang haben der Zeichensatz des Projekts (Projekt-Eigenschaften) und eine Vorgabe der Produktdatei. Bestimmt die Bytes von Text-Parametern; Eingaben in UTF-8 werden umgesetzt.')
          : ctx.config?.features?.singleProject
            ? t('Gilt für Geräte aus dem Katalog. Vorrang haben der Zeichensatz eines geöffneten Projekts und eine Vorgabe der Produktdatei. Bestimmt die Bytes von Text-Parametern; Eingaben in UTF-8 werden umgesetzt.')
            : t('Bestimmt die Bytes von Text-Parametern im Speicherabbild und später bei der Übertragung. Gibt die Produktdatei einen Zeichensatz vor, gilt dieser. Eingaben erfolgen in UTF-8 und werden umgesetzt.')));

  charsetSection.syncSettings = () => { followSelect(charsetBox.control, charsetStored()); charsetReset.update(); };

  const devBox = el('input', 'form-check', { type: 'checkbox', id: 'settings-developer-mode' });
  devBox.checked = developerModeOn(ctx);
  const devReset = resetButton('developer-default', () => !devBox.checked, () => { devBox.checked = false; devBox.dispatchEvent(new Event('change')); });
  devBox.addEventListener('change', () => { devReset.update(); saveSettings({ developerMode: devBox.checked ? true : null }, (ok, failText) => {
    if (!ok) ctx.setStatus(failText, true);
    if (!ok) devBox.checked = developerModeOn(ctx);
    devReset.update();
  }); });
  const developerSection = el('section', 'settings-section', { 'data-section': 'developer' },
    sectionHead('code-braces', t('Entwicklermodus'), devReset),
    el('div', 'project-setting', {},
      el('p', 'settings-hint', { text: t('Der Entwicklermodus schaltet einige Funktionen frei, die vor allem für Entwickler von Geräten wichtig sind. Dazu gehört der Reiter „Speicher“, der zeigt, was beim Programmieren ins Gerät geschrieben wird.') }),
      el('label', 'settings-check', { for: 'settings-developer-mode' }, devBox, el('span', '', { text: t('Entwicklermodus einschalten') }))));

  developerSection.syncSettings = () => { devBox.checked = developerModeOn(ctx); devReset.update(); };

  const welcomeBox = el('input', 'form-check', { type: 'checkbox', id: 'settings-show-welcome' });
  welcomeBox.checked = welcomeOn(ctx.config);
  const welcomeReset = resetButton('welcome-default', () => welcomeBox.checked, () => { welcomeBox.checked = true; welcomeBox.dispatchEvent(new Event('change')); });
  welcomeBox.addEventListener('change', () => { welcomeReset.update(); saveSettings({ showWelcome: welcomeBox.checked ? null : false }, (ok, failText) => {
    if (!ok) ctx.setStatus(failText, true);
    if (!ok) welcomeBox.checked = welcomeOn(ctx.config);
    welcomeReset.update();
  }); });
  const welcomeSection = el('section', 'settings-section', { 'data-section': 'welcome' },
    sectionHead('information-outline', t('Willkommenshinweis'), welcomeReset),
    el('div', 'project-setting', {},
      el('p', 'settings-hint', { text: t('Zeigt beim Start des Editors den Hinweis „Willkommen beim OpenKNX Editor“.') }),
      el('label', 'settings-check', { for: 'settings-show-welcome' }, welcomeBox, el('span', '', { text: t('Willkommenshinweis beim Start anzeigen') }))));

  welcomeSection.syncSettings = () => { welcomeBox.checked = welcomeOn(ctx.config); welcomeReset.update(); };

  const areas = [
    { id: 'general', icon: 'cog-outline', title: t('Allgemein'),
      build: () => [langSection, charsetSection, ...((ctx.config?.features?.projects || ctx.config?.features?.about) && ctx.config.api?.about ? [renderAbout(ctx, { sectionHead })] : []), renderThemeSection({ sectionHead: suiteHead }), descSection, ...(ctx.config?.features?.welcome ? [welcomeSection] : []), ...(developerModeSelectable(ctx) ? [developerSection] : []), ...(ctx.config?.features?.projects ? [renderIdleLockSection(ctx)] : []), ...(ctx.config?.features?.projects && ctx.config.api?.modelCache ? [renderModelCacheSection(ctx, { sectionHead })] : []), ...(ctx.config?.features?.projects && ctx.config?.api?.master ? [masterCard()] : [])] },
    ctx.config?.features?.diagnostics && ctx.config.api?.diagnostics?.connections
      ? { id: 'connections', icon: 'ethernet-cable', title: t('Verbindungen'), build: () => [renderConnectionsSection(ctx, { sectionHead: sharedHead }), ...(ctx.config.api?.keyring ? [renderKeyringSection(ctx, { sectionHead: suiteHead })] : []), ...(ctx.config.api?.apduMax ? [renderApduMaxSection(ctx, { sectionHead: sharedHead })] : []), renderProgrammingSection(ctx, { sectionHead })] } : null,
    ctx.config?.features?.projects && ctx.config.api?.searchFolders
      ? { id: 'search-folders', icon: 'folder-search-outline', title: t('Suchordner'), build: () => [renderSearchFoldersSection(ctx, { sectionHead })] } : null,
    ctx.config?.features?.onlineCatalog && ctx.config.api?.productSearch
      ? { id: 'third-party', icon: 'handshake-outline', title: t('Drittanbieter'), build: () => [renderThirdPartySection(ctx, { sectionHead, saveSettings, loadSettings })] } : null,
    ctx.config?.features?.extensionSettings && ctx.config?.modules?.extensions
      ? { id: 'extensions', icon: 'puzzle-outline', title: t('Erweiterungen'), build: () => [renderExtensionsSection(ctx, { sectionHead, saveSettings, loadSettings })] } : null,
    ctx.config?.features?.diagnostics
      ? { id: 'diagnostics', icon: 'stethoscope', title: t('Diagnose'), build: () => [renderDiagnosticsSection(ctx), ...(ctx.config.api?.diagnostics?.telegramLog ? [renderTelegramLogSection(ctx)] : [])] } : null,
    ctx.config?.features?.projects && ctx.config.api?.backups
      ? { id: 'backup', icon: 'backup-restore', title: t('Sicherung'), build: () => renderBackupSections(ctx, { suiteHead }) } : null,
    ctx.config?.features?.wipeData && ctx.config.api?.storage
      ? { id: 'storage', icon: 'database-outline', title: pt('Einstellungen', 'Speicher'), build: () => [renderStorageSection(ctx)] } : null,
  ].filter(Boolean);
  const addAccess = () => {
    if (areas.some((x) => x.id === 'access')) return;
    const at = areas.findIndex((x) => ['diagnostics', 'backup', 'storage'].includes(x.id));
    areas.splice(at < 0 ? areas.length : at, 0, { ...access.item(), build: () => access.nodes() });
  };
  const beforeAccess = () => areas[areas.findIndex((x) => x.id === 'access') - 1].id;
  if (access.available) addAccess();
  if (ctx.settingsArea === 'programming') ctx.settingsArea = 'connections';
  const waiting = ctx.settingsArea === 'access' && !access.available && access.pending;
  if (!waiting && !areas.some((x) => x.id === ctx.settingsArea)) ctx.settingsArea = areas[0].id;

  const content = el('div', 'settings-sections', {});
  let master = null;
  const masterCard = () => {
    master = createMasterSection({ api: ctx.config.api.master, sectionHead: suiteHead, showError: (text) => ctx.setStatus?.(text, true) });
    return master.element;
  };
  let backup = [];
  const endCards = () => {
    master?.destroy();
    master = null;
    for (const c of backup.splice(0)) c.destroy?.();
  };
  const show = (id) => {
    endCards();
    ctx.settingsArea = id;
    content.dataset.area = id;
    const cards = areas.find((x) => x.id === id).build();
    if (id === 'backup') backup = [...cards];
    access.keepFocus(() => content.replaceChildren(...cards));
    ctx.settingsAreaTitle = () => areas.find((x) => x.id === id).title;
    ctx.renderSettingsContext?.();
  };
  const frame = createViewFrame({ icon: 'cog-outline', title: t('Einstellungen'), items: areas, selected: waiting ? areas[0].id : ctx.settingsArea,
    onSelect: (id) => { show(id); ctx.navigateArea?.('settings', id); }, cls: 'settings-frame', tabbed: true });
  frame.main.append(el('div', 'settings-page', {}, content));
  frames.get(host)?.destroy();
  frames.set(host, { destroy() { endCards(); frame.destroy(); } });
  access.keepFocus(() => {
    host.replaceChildren(frame.element);
    show(waiting ? areas[0].id : ctx.settingsArea);
  });
  if (waiting) ctx.settingsArea = 'access';
  access.listen(() => {
    addAccess();
    frame.setItem(access.item(), beforeAccess());
    if (ctx.settingsArea === 'access' && content.dataset.area !== 'access') { frame.select('access'); show('access'); }
    else if (content.dataset.area === 'access') access.fill(content);
  });
  access.start();
}

function wireNumberField(ctx, spin, { min, max, stored, patchOf, onChange }) {
  const input = spin.input;
  const state = fieldEdits(input);
  let pending = null;
  let seq = 0;
  const show = () => state.show(pending ?? stored());
  const commit = () => {
    if (state.untouched()) { show(); return; }
    const n = parseNumber(input.value, true);
    if (n === null || n < min || n > max) {
      ctx.setStatus(t('Ungültiger Wert: ganze Zahl von {min} bis {max} erwartet.', { min, max }), true);
      show();
      return;
    }
    state.take();
    if (n === (pending ?? stored())) return;
    pending = n;
    const mine = ++seq;
    saveSettings(patchOf(n), (ok, failText) => {
      if (mine !== seq) return;
      pending = null;
      if (!ok) ctx.setStatus(failText, true);
      if (!ok || !state.edited()) state.show(stored());
      onChange?.();
    });
  };
  input.addEventListener('change', commit);
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') commit(); });
  input.addEventListener('blur', () => { if (state.edited()) commit(); });
  return { follow: () => followNumber(spin, () => pending ?? stored(), state), show };
}

function renderBackupSections(ctx, { suiteHead }) {
  const model = ctx.config.api.settingsBackup ? createSettingsBackupModel(ctx.config.api.settingsBackup) : null;
  const projects = renderProjectBackupSection(ctx, model);
  return [...(model ? [renderSettingsBackupSection(ctx, { sectionHead: suiteHead, model })] : []), projects];
}

export const followSettingsBackup = () => document.querySelector('#settings [data-section="settings-backup"]')?.syncSettings();

function renderProjectBackupSection(ctx, model) {
  const stored = () => normalizeBackup(loadSettings().backup);
  const intervalText = (n) => (n === 0 ? t('Aus') : n % 60 === 0 && n >= 60 ? tn(n / 60, '1 Stunde', '{n} Stunden') : tn(n, '1 Minute', '{n} Minuten'));
  const field = (id, label, control) => {
    const lab = el('label', 'project-setting-label', { for: id, text: label });
    labelSelect(lab, control.querySelector('.ui-sel'));
    return el('div', 'project-setting', {}, lab, control);
  };

  const sel = uiSelect('project-input project-select', { id: 'settings-backup-checkpoint' },
    CHECKPOINT_MINUTES.map((n) => ({ value: String(n), label: intervalText(n), selected: stored().checkpoint === n })));
  sel.addEventListener('change', () => saveSettings({ backup: { checkpoint: Number(sel.value) } }, (ok, failText) => {
    if (!ok) { ctx.setStatus(failText, true); sel.value = String(stored().checkpoint); }
    reset.update();
  }));
  const intervalBox = el('div', 'project-select-box settings-field', {}, sel, el('span', 'project-select-chevron mdi mdi-chevron-down'));

  const fields = {};
  const number = (key, label, unit) => {
    const [min, max] = BACKUP_LIMITS[key];
    const spin = numberSpinner({ id: `settings-backup-${key}`, min, max, value: String(stored()[key]), boxClass: 'settings-number-input', attrs: NO_AUTOFILL });
    fields[key] = wireNumberField(ctx, spin, { min, max, stored: () => stored()[key], patchOf: (n) => ({ backup: { [key]: n } }), onChange: () => reset.update() });
    return field(`settings-backup-${key}`, label, el('div', 'settings-number', {}, spin.element, el('span', 'settings-unit', { text: unit })));
  };

  const reset = resetButton('backup-defaults', () => Object.keys(BACKUP_DEFAULTS).every((k) => stored()[k] === BACKUP_DEFAULTS[k]), () => saveSettings({ backup: { ...BACKUP_DEFAULTS } }, (ok, failText) => {
    if (!ok) ctx.setStatus(failText, true);
    if (ok) { sel.value = String(stored().checkpoint); for (const f of Object.values(fields)) f.show(); }
    reset.update();
  }), { plural: true });

  const group = (title, hint, ...nodes) => el('div', 'settings-group', {}, el('h4', 'settings-group-title', { text: title }), el('p', 'settings-hint', { text: hint }), ...nodes);
  const checks = model ? projectCopyChecks(ctx, model) : null;
  const section = el('section', 'settings-section settings-backup', { 'data-section': 'backup' },
    sectionHead('briefcase-outline', t('Projektsicherung'), reset),
    el('div', 'settings-groups', {},
      group(t('Checkpoints'), t('Entstehen bei Änderungen, solange das Projekt geöffnet ist, und bleiben 24 Stunden.'), field('settings-backup-checkpoint', t('Höchstens alle'), intervalBox)),
      group(t('Tägliche Sicherung'), t('Entsteht einmal täglich bei Änderungen. Ältere werden entfernt, die jüngste bleibt immer.'),
        el('div', 'settings-backup-row', {}, number('keepDays', t('Je Tag eine für'), t('Tage')), number('keepWeeks', t('Danach je Woche eine für'), t('Wochen'))))),
    checks?.element);
  section.syncSettings = () => { followSelect(sel, String(stored().checkpoint)); for (const f of Object.values(fields)) f.follow(); reset.update(); };
  section.destroy = () => checks?.off();
  return section;
}

function projectCopyChecks(ctx, model) {
  const check = (key, label, reason) => {
    const id = `suite-backup-${key}`;
    const box = el('input', 'form-check', { type: 'checkbox', id });
    box.addEventListener('change', () => { model.save({ [key]: box.checked }).catch((e) => ctx.setStatus(e.message, true)); });
    const row = el('label', 'settings-check', { for: id }, box, el('span', '', { text: label }));
    const sync = () => {
      const why = model.ready() ? reason(model.saved()) : '';
      box.checked = model.value(key) === true;
      box.disabled = !model.ready() || why !== '';
      for (const node of [row, box]) if (why) node.title = why; else node.removeAttribute('title');
    };
    return { row, sync };
  };
  const copy = check('copyProjects', t('Projektsicherungen zusätzlich in den Ordner der Sicherung kopieren (ohne Checkpoints)'), (s) => (s.dir ? '' : t('Zuerst in der Karte „Sicherung“ einen Ordner wählen.')));
  const encrypt = check('encryptProjects', t('Unverschlüsselte Projekte dort mit dem Passwort der Sicherung verschlüsseln'),
    (s) => (!s.copyProjects ? t('Zuerst das Kopieren der Projektsicherungen einschalten.') : !s.passwordSet ? t('Zuerst in der Karte „Sicherung“ ein Passwort festlegen.') : ''));
  const sync = () => { copy.sync(); encrypt.sync(); };
  sync();
  return { element: el('div', 'settings-backup-copy', {}, copy.row, encrypt.row), off: model.on(sync) };
}

function renderIdleLockSection(ctx) {
  const [min, max] = IDLE_LOCK_LIMITS;
  const stored = () => idleLockMinutesOf(loadSettings());
  const spin = numberSpinner({ id: 'settings-idle-lock', min, max, value: String(stored()), boxClass: 'settings-number-input', attrs: NO_AUTOFILL });
  const value = wireNumberField(ctx, spin, { min, max, stored, patchOf: (n) => ({ idleLockMinutes: n === DEFAULT_IDLE_LOCK_MINUTES ? null : n }), onChange: () => reset.update() });
  const reset = resetButton('idle-lock-default', () => stored() === DEFAULT_IDLE_LOCK_MINUTES, () => saveSettings({ idleLockMinutes: null }, (ok, failText) => {
    if (!ok) ctx.setStatus(failText, true);
    value.show();
    reset.update();
  }));
  const section = el('section', 'settings-section settings-idle-lock', { 'data-section': 'idle-lock' },
    sectionHead('lock-outline', t('Verschlüsselte Projekte'), reset),
    el('div', 'project-setting', {},
      el('label', 'project-setting-label', { for: 'settings-idle-lock', text: t('Bei Inaktivität sperren nach') }),
      el('p', 'settings-hint', { text: t('Ein geöffnetes verschlüsseltes Projekt wird nach so vielen Minuten ohne Bedienung gesperrt; danach fragt der Editor wieder nach dem Passwort. 0 = nie sperren. Während eines Programmier- oder Online-Auftrags wird nicht gesperrt.') }),
      el('div', 'settings-number', {}, spin.element, el('span', 'settings-unit', { text: t('Minuten') }))));
  section.syncSettings = () => { value.follow(); reset.update(); };
  return section;
}

function renderDiagnosticsSection(ctx) {
  const stored = () => normalizeDiagnostics(loadSettings().diagnostics);
  const [min, max] = DIAGNOSTICS_LIMITS.maxTelegrams;
  const spin = numberSpinner({ id: 'settings-diag-maxTelegrams', min, max, value: String(stored().maxTelegrams), boxClass: 'settings-number-input', attrs: NO_AUTOFILL });
  const value = wireNumberField(ctx, spin, { min, max, stored: () => stored().maxTelegrams, patchOf: (n) => ({ diagnostics: { maxTelegrams: n } }), onChange: () => reset.update() });

  const reset = resetButton('diagnostics-defaults', () => stored().maxTelegrams === normalizeDiagnostics(null).maxTelegrams, () => saveSettings({ diagnostics: null }, (ok, failText) => {
    if (!ok) ctx.setStatus(failText, true);
    if (ok) value.show();
    reset.update();
  }));

  const section = el('section', 'settings-section settings-diagnostics', { 'data-section': 'diagnostics' },
    sectionHead('stethoscope', t('Telegrammpuffer'), reset),
    el('div', 'project-setting', {},
      el('label', 'project-setting-label', { for: 'settings-diag-maxTelegrams', text: t('Höchstzahl Telegramme je Monitor') }),
      el('p', 'settings-hint', { text: t('Gruppen- und Busmonitor halten ihre Telegramme in einem Ringpuffer; ist er voll, fallen die ältesten heraus. Gilt je Monitor und sofort. 100.000 Telegramme belegen rund 5 MiB im Server und 25 MiB im Browser (Busmonitor 45 MiB).') }),
      el('div', 'settings-number', {}, spin.element, el('span', 'settings-unit', { text: t('Telegramme') }))));
  section.syncSettings = () => { value.follow(); reset.update(); };
  return section;
}

function renderProgrammingSection(ctx, { sectionHead }) {
  const stored = () => loadSettings().tablesAllDevices === true;
  const box = el('input', 'project-check', { id: 'settings-tables-all-devices', type: 'checkbox', ...NO_AUTOFILL });
  box.checked = stored();
  box.addEventListener('change', () => {
    const on = box.checked;
    saveSettings({ tablesAllDevices: on ? true : null }, (ok, failText) => {
      if (ctx.setStatus) ctx.setStatus(ok ? (on ? t('Optimierte OpenKNX-Programmierung gilt für alle Geräte.') : t('Optimierte OpenKNX-Programmierung gilt nur für OpenKNX-Geräte.')) : failText, !ok);
      if (!ok) box.checked = stored();
    });
  });
  const section = el('section', 'settings-section settings-programming', { 'data-section': 'programming' },
    sectionHead('chip', t('Programmierung')),
    el('div', 'project-setting is-check', {},
      el('p', 'settings-hint', { text: t('Die optimierte OpenKNX-Programmierung lässt beim Teilladen die Adress- und Assoziationstabelle aus oder schreibt nur die Änderungen, überbrückt kleine Lücken und schaltet je Objekt nach geschätzter Dauer auf das ganze Schreiben um – sofern die Ladeprozedur des Geräts es erlaubt. Ohne das Häkchen gilt das nur für OpenKNX-Geräte. Nicht jedes Gerät ist dafür geprüft; die Bedingungen der Ladeprozedur gelten weiter.') }),
      el('label', 'project-check-row', { for: 'settings-tables-all-devices' }, box, el('span', '', { text: t('Optimierte OpenKNX-Programmierung für alle Geräte anwenden') }))));
  section.syncSettings = () => { box.checked = stored(); };
  return section;
}

function renderTelegramLogSection(ctx) {
  const api = () => ctx.config.api.diagnostics.telegramLog;
  const stored = () => loadSettings().telegramLog === true;
  const card = renderLogCard({ sectionHead, section: 'telegram-log', cls: 'settings-telegram-log', id: 'settings-diag-telegramLog', action: 'telegram-log-download',
    title: t('Telegramm-Protokoll'),
    hint: t('Für die Fehlersuche: schreibt jedes Telegramm, das der Editor beim Programmieren, Lesen und beim Linien-Scan sendet und empfängt, mit Beginn und Ende jeder Aktion in telegram.log. Gruppen- und Busmonitor schreiben nicht hinein. Der Schalter wirkt sofort.'),
    checkLabel: t('Telegramme in telegram.log schreiben'), checked: stored(),
    loadStatus: async () => ({ exists: !!(await api().status())?.exists }),
    onToggle: (box, card) => {
      const on = box.checked;
      saveSettings({ telegramLog: on }, (ok, failText) => {
        ctx.setStatus(ok ? (on ? t('Die Telegramme der Werkzeug-Verbindung werden in telegram.log geschrieben.') : t('Das Telegramm-Protokoll ist ausgeschaltet.')) : failText, !ok);
        if (!ok) box.checked = stored();
        else card.refresh();
      });
    },
    onDownload: () => { openTelegramLogDialog(document.body, { api: api(), setStatus: ctx.setStatus }); } });
  card.syncSettings = () => { if (card.box.checked !== stored()) { card.box.checked = stored(); card.refresh(); } };
  return card;
}

export function fmtStorage(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return '–';
  return fmtSize(bytes);
}

export async function pageMemory(win = globalThis) {
  const perf = win.performance;
  if (win.crossOriginIsolated && typeof perf?.measureUserAgentSpecificMemory === 'function') {
    try {
      const r = await perf.measureUserAgentSpecificMemory();
      if (Number.isFinite(r?.bytes)) return { bytes: r.bytes, kind: 'measure' };
    } catch { }
  }
  const used = perf?.memory?.usedJSHeapSize;
  return Number.isFinite(used) ? { bytes: used, kind: 'heap' } : null;
}

export function openProjectRows(info, list) {
  if (Array.isArray(info?.projects)) return info.projects;
  return Array.isArray(list) ? list.map((p) => ({ id: p.id, name: p.name })) : [];
}

function renderStorageSection(ctx) {
  const api = ctx.config.api;
  const row = (label, value, key) => el('div', 'project-setting-row', { 'data-key': key },
    el('span', 'project-setting-label', { text: label }), el('span', 'project-setting-value', { text: value }));
  const grid = (cls = 'settings-stats') => el('div', `settings-values ${cls}`);
  const group = (key, title, ...children) => el('div', 'settings-group', { 'data-group': key },
    el('h4', 'settings-group-title', { text: title }), ...children);
  const pending = () => t('wird ermittelt …');

  const catalogGrid = grid();
  const catalogHint = el('p', 'settings-hint', { text: t('Die Belegung laut Browser umfasst alles, was diese Seite im Browser abgelegt hat, und ist eine Näherung des Browsers.') });
  const projectsStats = grid();
  const memoryGrid = grid();
  const memoryHint = el('p', 'settings-hint', { hidden: true });
  const memoryGroup = group('memory', t('Arbeitsspeicher der Seite'), memoryGrid, memoryHint);
  memoryGroup.hidden = true;
  const button = el('button', 'tool-btn settings-refresh', { type: 'button' }, el('span', 'mdi mdi-refresh'), el('span', '', { text: pt('Einstellungen', 'Aktualisieren') }));

  let req = 0;
  async function refresh() {
    const my = ++req;
    button.disabled = true;
    catalogGrid.replaceChildren(row(t('Belegung laut Browser'), pending(), 'usage'), row(t('Produkte'), pending(), 'products'),
      row(t('knxprod-Dateien'), pending(), 'files'), row(t('Applikationen'), pending(), 'apps'));
    projectsStats.replaceChildren(row(t('Belegt (Schätzung)'), pending(), 'projects-memory'), row(t('Projekte'), pending(), 'projects-count'));
    const [catalog, info, list, memory] = await Promise.allSettled([
      api.catalog.list(),
      api.storage.info(),
      ctx.config.features?.singleProject && api.projects?.list ? api.projects.list() : null,
      pageMemory(),
    ]);
    if (my !== req) return;
    button.disabled = false;
    const entries = catalog.status === 'fulfilled' && Array.isArray(catalog.value) ? catalog.value : null;
    const s = info.status === 'fulfilled' ? info.value : null;
    const unknown = t('nicht verfügbar');
    const count = (f) => (entries ? entries.reduce((n, p) => n + f(p), 0).toLocaleString(locale()) : unknown);
    const rows = [
      row(t('Belegung laut Browser'), s?.usage != null ? fmtStorage(s.usage) : unknown, 'usage'),
      row(t('Produkte'), count((p) => p.items?.length || 1), 'products'),
      row(t('knxprod-Dateien'), entries ? fmtStorage(entries.reduce((n, p) => n + (p.size ?? 0), 0)) : unknown, 'files'),
      row(t('Applikationen'), count((p) => p.apps?.length ?? 0), 'apps'),
    ];
    if (s?.indexedDB != null) rows.push(row(t('davon IndexedDB'), fmtStorage(s.indexedDB), 'indexeddb'));
    catalogGrid.replaceChildren(...rows);

    const projects = openProjectRows(s, list.status === 'fulfilled' ? list.value : null);
    const est = projects.length ? (projects.every((p) => p.estimate != null) ? projects.reduce((n, p) => n + p.estimate, 0) : null) : 0;
    projectsStats.replaceChildren(row(t('Belegt (Schätzung)'), est != null ? fmtStorage(est) : unknown, 'projects-memory'),
      row(t('Projekte'), projects.length.toLocaleString(locale()), 'projects-count'));

    const mem = memory.status === 'fulfilled' ? memory.value : null;
    memoryGroup.hidden = !mem;
    if (mem) {
      memoryGrid.replaceChildren(row(t('Belegt'), fmtStorage(mem.bytes), 'memory'));
      memoryHint.hidden = mem.kind !== 'heap';
      memoryHint.textContent = mem.kind === 'heap' ? t('Wert von Chrome: nur Hauptseite, ohne Worker.') : '';
    }
  }
  button.addEventListener('click', () => { refresh(); });
  refresh();

  return el('section', 'settings-section settings-storage', { 'data-section': 'storage' },
    sectionHead('database-outline', pt('Einstellungen', 'Speicher'), button),
    el('div', 'settings-groups', {},
    group('catalog', t('Katalog im Browser'), catalogGrid, catalogHint),
    group('projects', t('Geöffnete Projekte'), projectsStats,
      el('p', 'settings-hint', { text: t('Projekte liegen nur im Arbeitsspeicher; Schließen des Reiters oder Neuladen der Seite gibt ihn frei. Datei und gelesene Applikationen ergeben eine Schätzung des belegten Speichers.') })),
    memoryGroup));
}
